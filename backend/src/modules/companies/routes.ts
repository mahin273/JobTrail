import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  CompanyListResponseSchema,
  CompanySchema,
  CreateCompanyRequestSchema,
  ErrorResponseSchema,
  OkResponseSchema,
  PaginationQuerySchema,
  UpdateCompanyRequestSchema,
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
import type { AppVariables } from "../../http/middleware.js";
import type { InMemoryRateLimiter } from "../../ratelimit/limiter.js";
import * as service from "./service.js";

export function registerCompanyRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/companies",
    tags: ["Companies"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: PaginationQuerySchema.extend({
        q: z.string().trim().max(100).optional(),
      }),
    },
    responses: {
      200: {
        description: "List companies",
        content: { "application/json": { schema: CompanyListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const query = c.req.valid("query");
    const res = await service.listCompanies(deps.db, userId, query);
    return c.json(res, 200);
  });

  const createCompanyRoute = createRoute({
    method: "post",
    path: "/api/v1/companies",
    tags: ["Companies"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CreateCompanyRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Created company",
        content: { "application/json": { schema: CompanySchema } },
      },
      409: { description: "Duplicate company name", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(createCompanyRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const company = await service.createCompany(deps.db, userId, body);
    return c.json(company, 201);
  });

  const getRoute = createRoute({
    method: "get",
    path: "/api/v1/companies/{id}",
    tags: ["Companies"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Company detail",
        content: { "application/json": { schema: CompanySchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(getRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const company = await service.getCompany(deps.db, userId, id);
    return c.json(company, 200);
  });

  const patchRoute = createRoute({
    method: "patch",
    path: "/api/v1/companies/{id}",
    tags: ["Companies"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateCompanyRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated company",
        content: { "application/json": { schema: CompanySchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
      409: { description: "Conflict", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const company = await service.updateCompany(deps.db, userId, id, body);
    return c.json(company, 200);
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/companies/{id}",
    tags: ["Companies"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      query: z.object({ cascade: z.string().optional() }),
    },
    responses: {
      200: {
        description: "Deleted company",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
      409: { description: "Has applications", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const { cascade } = c.req.valid("query");
    await service.deleteCompany(deps.db, userId, id, { cascade: cascade === "true" });
    return c.json({ ok: true as const }, 200);
  });
}
