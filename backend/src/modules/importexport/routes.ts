import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CsvCommitRequestSchema,
  CsvCommitResponseSchema,
  CsvPreviewResponseSchema,
  DateFormatPrefSchema,
  ErrorResponseSchema,
  ImportBatchListResponseSchema,
  JsonExportSchema,
  UuidSchema,
} from "@jobtrail/contracts";
import type { Context } from "hono";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import type { Env } from "../../config/env.js";
import type { DB } from "../../db/types.js";
import {
  type AuthVariables,
  createAuthMiddleware,
  requireJwtOnly,
} from "../../http/auth-middleware.js";
import { AppError } from "../../http/errors.js";
import type { AppVariables } from "../../http/middleware.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import * as service from "./service.js";

export function registerImportExportRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const ctx: service.ImportExportContext = { db: deps.db, clock: deps.clock };
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const previewRoute = createRoute({
    method: "post",
    path: "/api/v1/import/csv/preview",
    tags: ["Import/Export"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "CSV preview with auto-mapped columns and warnings",
        content: { "application/json": { schema: CsvPreviewResponseSchema } },
      },
      400: { description: "Invalid CSV", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(previewRoute, async (c) => {
    const contentType = c.req.header("content-type") ?? "";
    let csvText = "";
    let dateFormat: z.infer<typeof DateFormatPrefSchema> = "auto";

    if (contentType.includes("multipart/form-data")) {
      const form = await c.req.parseBody();
      const file = form.file;
      if (file instanceof File) {
        csvText = await file.text();
      } else if (typeof file === "string") {
        csvText = file;
      }
      if (typeof form.date_format === "string") {
        const parsed = DateFormatPrefSchema.safeParse(form.date_format);
        if (parsed.success) dateFormat = parsed.data;
      }
    } else {
      const json = (await c.req.json()) as { csv_text?: string; date_format?: string };
      csvText = json.csv_text ?? "";
      const parsed = DateFormatPrefSchema.safeParse(json.date_format ?? "auto");
      if (parsed.success) dateFormat = parsed.data;
    }

    if (!csvText) {
      throw new AppError(400, "validation_failed", "CSV file or csv_text is required.");
    }
    const result = service.previewCsvImport({ csvText, dateFormat });
    return c.json(result, 200);
  });

  const commitRoute = createRoute({
    method: "post",
    path: "/api/v1/import/csv/commit",
    tags: ["Import/Export"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CsvCommitRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "CSV committed",
        content: { "application/json": { schema: CsvCommitResponseSchema } },
      },
      422: { description: "Row validation errors", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(commitRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const res = await service.commitCsvImport(ctx, userId, body);
    return c.json(res, 201);
  });

  const batchesRoute = createRoute({
    method: "get",
    path: "/api/v1/import/batches",
    tags: ["Import/Export"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "List recent import batches",
        content: { "application/json": { schema: ImportBatchListResponseSchema } },
      },
    },
  });

  app.openapi(batchesRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const items = await service.listImportBatches(ctx, userId);
    return c.json({ items }, 200);
  });

  const undoBatchRoute = createRoute({
    method: "delete",
    path: "/api/v1/import/batches/{id}",
    tags: ["Import/Export"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Import batch undone",
        content: {
          "application/json": {
            schema: z.object({ deleted_applications: z.number().int() }),
          },
        },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(undoBatchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const res = await service.undoImportBatch(ctx, userId, id);
    return c.json(res, 200);
  });

  const importJsonRoute = createRoute({
    method: "post",
    path: "/api/v1/import/json",
    tags: ["Import/Export"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: JsonExportSchema } },
      },
    },
    responses: {
      201: {
        description: "JSON export imported",
        content: {
          "application/json": {
            schema: z.object({ imported_applications: z.number().int() }),
          },
        },
      },
    },
  });

  app.openapi(importJsonRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const res = await service.importJsonSnapshot(ctx, userId, body);
    return c.json(res, 201);
  });

  const exportJsonRoute = createRoute({
    method: "get",
    path: "/api/v1/export.json",
    tags: ["Import/Export"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "Full JSON export",
        content: { "application/json": { schema: JsonExportSchema } },
      },
    },
  });

  app.openapi(exportJsonRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const dump = await service.exportJson(ctx, userId);
    c.header("Content-Disposition", 'attachment; filename="jobtrail-export.json"');
    return c.json(dump, 200);
  });

  const exportCsvRoute = createRoute({
    method: "get",
    path: "/api/v1/export.csv",
    tags: ["Import/Export"],
    middleware: [authMiddleware, jwtOnly] as const,
    responses: {
      200: {
        description: "Flat CSV export",
        content: { "text/csv": { schema: z.string() } },
      },
    },
  });

  app.openapi(exportCsvRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const csv = await service.exportCsv(ctx, userId);
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="jobtrail-export.csv"');
    return c.text(csv, 200);
  });
}
