import crypto from "node:crypto";
import type { DocumentLink } from "@jobtrail/contracts";
import {
  ConfirmDocumentUploadRequestSchema,
  CreateDocumentRequestSchema,
  DocumentDownloadUrlResponseSchema,
  DocumentKindSchema,
  DocumentListResponseSchema,
  DocumentSchema,
  DocumentUploadUrlRequestSchema,
  DocumentUploadUrlResponseSchema,
  ErrorResponseSchema,
  MAX_DOCUMENT_UPLOAD_BYTES,
  OkResponseSchema,
  UpdateDocumentRequestSchema,
  UuidSchema,
} from "@jobtrail/contracts";
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import type { Context } from "hono";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import {
  type AuthVariables,
  createAuthMiddleware,
  requireJwtOnly,
} from "../../http/auth-middleware.js";
import { AppError } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import type { Logger } from "../../logger/logger.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import { sanitizePdfFileName, type DocumentStorage } from "./storage.js";

const PRESIGNED_URL_TTL_SECONDS = 300;

function toDocumentDto(row: {
  id: string;
  kind: string;
  label: string;
  url: string;
  storage_key: string | null;
  file_name: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  version_note: string;
  is_default: boolean;
  archived_at: Date | null;
  created_at: Date;
}): DocumentLink {
  return {
    id: row.id,
    kind: row.kind as DocumentLink["kind"],
    label: row.label,
    url: row.url,
    has_file: Boolean(row.storage_key),
    file_name: row.file_name,
    mime_type: row.mime_type,
    size_bytes: row.size_bytes,
    version_note: row.version_note,
    is_default: row.is_default,
    archived_at: row.archived_at ? row.archived_at.toISOString() : null,
    created_at: row.created_at.toISOString(),
  };
}

export function registerDocumentRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: {
    db: Kysely<DB>;
    env: Env;
    clock: Clock;
    limiter: InMemoryRateLimiter;
    logger: Logger;
    documentStorage: DocumentStorage;
  },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();
  const storage = deps.documentStorage;

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/documents",
    tags: ["Documents"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: z.object({
        kind: DocumentKindSchema.optional(),
        archived: z.enum(["exclude", "only", "include"]).default("exclude"),
      }),
    },
    responses: {
      200: {
        description: "List documents",
        content: { "application/json": { schema: DocumentListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { kind, archived } = c.req.valid("query");
    let q = deps.db
      .selectFrom("documents")
      .selectAll()
      .where("user_id", "=", userId)
      .where("upload_status", "=", "ready");

    if (kind) q = q.where("kind", "=", kind);
    if (archived === "exclude") q = q.where("archived_at", "is", null);
    else if (archived === "only") q = q.where("archived_at", "is not", null);

    const rows = await q
      .orderBy("is_default", "desc")
      .orderBy("created_at", "desc")
      .execute();
    return c.json(
      {
        items: rows.map(toDocumentDto),
        storage_enabled: storage.isConfigured,
      },
      200,
    );
  });

  const createDocRoute = createRoute({
    method: "post",
    path: "/api/v1/documents",
    tags: ["Documents"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CreateDocumentRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Created document link",
        content: { "application/json": { schema: DocumentSchema } },
      },
    },
  });

  app.openapi(createDocRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");

    const created = await withTransaction(deps.db, async (trx) => {
      if (body.is_default) {
        await trx
          .updateTable("documents")
          .set({ is_default: false })
          .where("user_id", "=", userId)
          .where("kind", "=", body.kind)
          .where("is_default", "=", true)
          .execute();
      }
      return trx
        .insertInto("documents")
        .values({
          user_id: userId,
          kind: body.kind,
          label: body.label,
          url: body.url,
          upload_status: "ready",
          version_note: body.version_note,
          is_default: body.is_default,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    });

    return c.json(toDocumentDto(created), 201);
  });

  const uploadUrlRoute = createRoute({
    method: "post",
    path: "/api/v1/documents/upload-url",
    tags: ["Documents"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: DocumentUploadUrlRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Presigned S3 upload URL",
        content: { "application/json": { schema: DocumentUploadUrlResponseSchema } },
      },
      503: {
        description: "Object storage not configured",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(uploadUrlRoute, async (c) => {
    if (!storage.isConfigured) {
      throw new AppError(
        503,
        "unavailable",
        "Object storage is not configured on this server.",
      );
    }

    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");

    await storage.ensureBucketCors([deps.env.PUBLIC_BASE_URL]);

    const docId = crypto.randomUUID();
    const storageKey = `users/${userId}/documents/${docId}.pdf`;
    const fileName = sanitizePdfFileName(body.file_name);

    const uploadUrl = await storage.createPresignedPutUrl({
      key: storageKey,
      contentType: body.content_type,
      expiresInSeconds: PRESIGNED_URL_TTL_SECONDS,
    });

    await deps.db
      .insertInto("documents")
      .values({
        id: docId,
        user_id: userId,
        kind: body.kind,
        label: body.label,
        url: "",
        storage_key: storageKey,
        file_name: fileName,
        mime_type: body.content_type,
        size_bytes: body.size_bytes,
        upload_status: "pending",
        version_note: body.version_note,
        is_default: false,
      })
      .execute();

    return c.json(
      {
        document_id: docId,
        upload_url: uploadUrl,
        expires_in: PRESIGNED_URL_TTL_SECONDS,
      },
      201,
    );
  });

  const confirmUploadRoute = createRoute({
    method: "post",
    path: "/api/v1/documents/{id}/confirm",
    tags: ["Documents"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: false,
        content: { "application/json": { schema: ConfirmDocumentUploadRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Confirmed document upload",
        content: { "application/json": { schema: DocumentSchema } },
      },
      400: {
        description: "Missing or invalid PDF upload",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      404: {
        description: "Not found",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      503: {
        description: "Object storage not configured",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(confirmUploadRoute, async (c) => {
    if (!storage.isConfigured) {
      throw new AppError(
        503,
        "unavailable",
        "Object storage is not configured on this server.",
      );
    }

    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json") ?? {};

    const existing = await deps.db
      .selectFrom("documents")
      .selectAll()
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .executeTakeFirst();

    if (!existing) {
      throw new AppError(404, "not_found", "Document not found.");
    }
    if (!existing.storage_key) {
      throw new AppError(400, "bad_request", "Document has no pending file upload.");
    }

    const inspected = await storage.inspectPdfObject(existing.storage_key);
    if (!inspected) {
      throw new AppError(400, "bad_request", "Uploaded file was not found in storage.");
    }
    if (
      !inspected.isPdf ||
      inspected.sizeBytes <= 0 ||
      inspected.sizeBytes > MAX_DOCUMENT_UPLOAD_BYTES
    ) {
      await storage.deleteObject(existing.storage_key).catch((err) => {
        deps.logger.warn("s3_invalid_object_cleanup_failed", {
          document_id: id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
      await deps.db
        .deleteFrom("documents")
        .where("id", "=", id)
        .where("user_id", "=", userId)
        .execute();
      throw new AppError(
        400,
        "validation_failed",
        "Uploaded file must be a valid PDF up to 10 MB.",
      );
    }

    const confirmed = await withTransaction(deps.db, async (trx) => {
      if (body.is_default) {
        await trx
          .updateTable("documents")
          .set({ is_default: false })
          .where("user_id", "=", userId)
          .where("kind", "=", existing.kind)
          .where("is_default", "=", true)
          .where("id", "!=", id)
          .execute();
      }
      return trx
        .updateTable("documents")
        .set({
          upload_status: "ready",
          size_bytes: inspected.sizeBytes,
          ...(body.is_default !== undefined ? { is_default: body.is_default } : {}),
        })
        .where("id", "=", id)
        .where("user_id", "=", userId)
        .returningAll()
        .executeTakeFirstOrThrow();
    });

    return c.json(toDocumentDto(confirmed), 200);
  });

  const downloadUrlRoute = createRoute({
    method: "get",
    path: "/api/v1/documents/{id}/download-url",
    tags: ["Documents"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Presigned S3 download URL",
        content: { "application/json": { schema: DocumentDownloadUrlResponseSchema } },
      },
      400: {
        description: "Document has no uploaded file",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      404: {
        description: "Not found",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
      503: {
        description: "Object storage not configured",
        content: { "application/json": { schema: ErrorResponseSchema } },
      },
    },
  });

  app.openapi(downloadUrlRoute, async (c) => {
    if (!storage.isConfigured) {
      throw new AppError(
        503,
        "unavailable",
        "Object storage is not configured on this server.",
      );
    }

    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");

    const doc = await deps.db
      .selectFrom("documents")
      .selectAll()
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .where("upload_status", "=", "ready")
      .executeTakeFirst();

    if (!doc) {
      throw new AppError(404, "not_found", "Document not found.");
    }
    if (!doc.storage_key) {
      throw new AppError(400, "bad_request", "This document has no uploaded file.");
    }

    const url = await storage.createPresignedGetUrl({
      key: doc.storage_key,
      fileName: doc.file_name || `${doc.label}.pdf`,
      expiresInSeconds: PRESIGNED_URL_TTL_SECONDS,
    });

    return c.json(
      {
        url,
        expires_in: PRESIGNED_URL_TTL_SECONDS,
        file_name: doc.file_name,
      },
      200,
    );
  });

  const patchRoute = createRoute({
    method: "patch",
    path: "/api/v1/documents/{id}",
    tags: ["Documents"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateDocumentRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated document",
        content: { "application/json": { schema: DocumentSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const updated = await withTransaction(deps.db, async (trx) => {
      const existing = await trx
        .selectFrom("documents")
        .selectAll()
        .where("id", "=", id)
        .where("user_id", "=", userId)
        .where("upload_status", "=", "ready")
        .executeTakeFirst();
      if (!existing) {
        throw new AppError(404, "not_found", "Document not found.");
      }

      const targetKind = body.kind ?? existing.kind;
      const willBeArchived = body.archived === true;
      const wantsDefault = body.is_default === true && !willBeArchived;

      if (wantsDefault) {
        await trx
          .updateTable("documents")
          .set({ is_default: false })
          .where("user_id", "=", userId)
          .where("kind", "=", targetKind)
          .where("is_default", "=", true)
          .where("id", "!=", id)
          .execute();
      }

      const patch: Record<string, unknown> = {};
      if (body.kind !== undefined) patch.kind = body.kind;
      if (body.label !== undefined) patch.label = body.label;
      if (body.url !== undefined) patch.url = body.url;
      if (body.version_note !== undefined) patch.version_note = body.version_note;
      if (body.is_default !== undefined) patch.is_default = wantsDefault;
      if (body.archived !== undefined) {
        patch.archived_at = body.archived ? deps.clock.now() : null;
        if (body.archived) patch.is_default = false;
      }

      if (Object.keys(patch).length === 0) return existing;
      return trx
        .updateTable("documents")
        .set(patch)
        .where("id", "=", id)
        .where("user_id", "=", userId)
        .returningAll()
        .executeTakeFirstOrThrow();
    });

    return c.json(toDocumentDto(updated), 200);
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/documents/{id}",
    tags: ["Documents"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Deleted document",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const existing = await deps.db
      .selectFrom("documents")
      .select(["id", "storage_key"])
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .executeTakeFirst();

    if (!existing) {
      throw new AppError(404, "not_found", "Document not found.");
    }

    await deps.db
      .deleteFrom("documents")
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .executeTakeFirst();

    if (existing.storage_key && storage.isConfigured) {
      await storage.deleteObject(existing.storage_key).catch((err) => {
        deps.logger.warn("s3_delete_failed", {
          document_id: id,
          error: err instanceof Error ? err.message : String(err),
        });
      });
    }

    return c.json({ ok: true as const }, 200);
  });
}
