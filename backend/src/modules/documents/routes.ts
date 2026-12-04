import type { DocumentLink } from "@jobtrail/contracts";
import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CreateDocumentRequestSchema,
  DocumentKindSchema,
  DocumentListResponseSchema,
  DocumentSchema,
  ErrorResponseSchema,
  OkResponseSchema,
  UpdateDocumentRequestSchema,
  UuidSchema,
} from "@jobtrail/contracts";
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
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";

function toDocumentDto(row: {
  id: string;
  kind: string;
  label: string;
  url: string;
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
    version_note: row.version_note,
    is_default: row.is_default,
    archived_at: row.archived_at ? row.archived_at.toISOString() : null,
    created_at: row.created_at.toISOString(),
  };
}

export function registerDocumentRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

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
        description: "List document links",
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
      .where("user_id", "=", userId);

    if (kind) q = q.where("kind", "=", kind);
    if (archived === "exclude") q = q.where("archived_at", "is", null);
    else if (archived === "only") q = q.where("archived_at", "is not", null);

    const rows = await q
      .orderBy("is_default", "desc")
      .orderBy("created_at", "desc")
      .execute();
    return c.json({ items: rows.map(toDocumentDto) }, 200);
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
          version_note: body.version_note,
          is_default: body.is_default,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    });

    return c.json(toDocumentDto(created), 201);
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
        description: "Updated document link",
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
        description: "Deleted document link",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const res = await deps.db
      .deleteFrom("documents")
      .where("id", "=", id)
      .where("user_id", "=", userId)
      .executeTakeFirst();
    if (Number(res.numDeletedRows) === 0) {
      throw new AppError(404, "not_found", "Document not found.");
    }
    return c.json({ ok: true as const }, 200);
  });
}
