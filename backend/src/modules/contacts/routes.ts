import { createRoute, type OpenAPIHono, z } from "@hono/zod-openapi";
import {
  ContactListResponseSchema,
  ContactSchema,
  CreateContactRequestSchema,
  ErrorResponseSchema,
  OkResponseSchema,
  PaginationQuerySchema,
  ReplaceApplicationContactsRequestSchema,
  UpdateContactRequestSchema,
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

export function registerContactRoutes(
  app: OpenAPIHono<{ Variables: AppVariables }>,
  deps: { db: Kysely<DB>; env: Env; clock: Clock; limiter: InMemoryRateLimiter },
) {
  const authMiddleware = createAuthMiddleware(deps);
  const jwtOnly = requireJwtOnly();

  const listRoute = createRoute({
    method: "get",
    path: "/api/v1/contacts",
    tags: ["Contacts"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      query: PaginationQuerySchema.extend({
        q: z.string().trim().max(100).optional(),
        company_id: UuidSchema.optional(),
      }),
    },
    responses: {
      200: {
        description: "List contacts",
        content: { "application/json": { schema: ContactListResponseSchema } },
      },
    },
  });

  app.openapi(listRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const query = c.req.valid("query");
    const res = await service.listContacts(deps.db, userId, query);
    return c.json(res, 200);
  });

  const createContactRoute = createRoute({
    method: "post",
    path: "/api/v1/contacts",
    tags: ["Contacts"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: CreateContactRequestSchema } },
      },
    },
    responses: {
      201: {
        description: "Created contact",
        content: { "application/json": { schema: ContactSchema } },
      },
      404: { description: "Company not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(createContactRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const body = c.req.valid("json");
    const created = await service.createContact(deps.db, userId, body);
    return c.json(created, 201);
  });

  const patchRoute = createRoute({
    method: "patch",
    path: "/api/v1/contacts/{id}",
    tags: ["Contacts"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: UpdateContactRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Updated contact",
        content: { "application/json": { schema: ContactSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(patchRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const updated = await service.updateContact(deps.db, userId, id, body);
    return c.json(updated, 200);
  });

  const deleteRoute = createRoute({
    method: "delete",
    path: "/api/v1/contacts/{id}",
    tags: ["Contacts"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: { params: z.object({ id: UuidSchema }) },
    responses: {
      200: {
        description: "Deleted contact",
        content: { "application/json": { schema: OkResponseSchema } },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(deleteRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    await service.deleteContact(deps.db, userId, id);
    return c.json({ ok: true as const }, 200);
  });

  const linkContactsRoute = createRoute({
    method: "put",
    path: "/api/v1/applications/{id}/contacts",
    tags: ["Applications"],
    middleware: [authMiddleware, jwtOnly] as const,
    request: {
      params: z.object({ id: UuidSchema }),
      body: {
        required: true,
        content: { "application/json": { schema: ReplaceApplicationContactsRequestSchema } },
      },
    },
    responses: {
      200: {
        description: "Application contacts updated",
        content: {
          "application/json": {
            schema: z.object({
              items: z.array(
                z.object({
                  id: UuidSchema,
                  name: z.string(),
                  role_title: z.string(),
                  email: z.string().nullable(),
                  relationship: z.string(),
                }),
              ),
            }),
          },
        },
      },
      404: { description: "Not found", content: { "application/json": { schema: ErrorResponseSchema } } },
    },
  });

  app.openapi(linkContactsRoute, async (c) => {
    const userId = (c as unknown as Context<{ Variables: AuthVariables }>).get("userId");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const items = await service.replaceApplicationContacts(
      deps.db,
      deps.clock,
      userId,
      id,
      body.contacts,
    );
    return c.json({ items }, 200);
  });
}
