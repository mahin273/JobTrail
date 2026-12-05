import { sql } from "kysely";
import type { DbClient } from "../../db/pool.js";

export async function listCompanies(
  db: DbClient,
  userId: string,
  opts: { q?: string; limit: number; offset: number },
) {
  let baseQuery = db
    .selectFrom("companies as c")
    .where("c.user_id", "=", userId);

  if (opts.q && opts.q.trim().length > 0) {
    const pattern = `%${opts.q.trim()}%`;
    baseQuery = baseQuery.where("c.name", "ilike", pattern);
  }

  const countRow = await baseQuery
    .select(sql<string>`count(*)`.as("total"))
    .executeTakeFirst();
  const total = Number(countRow?.total ?? 0);

  const items = await baseQuery
    .leftJoin(
      db
        .selectFrom("applications")
        .select([
          "company_id",
          sql<string>`count(*) FILTER (WHERE archived_at IS NULL)`.as("active_count"),
          sql<string>`count(*) FILTER (WHERE archived_at IS NOT NULL)`.as("archived_count"),
        ])
        .where("user_id", "=", userId)
        .groupBy("company_id")
        .as("app_counts"),
      "app_counts.company_id",
      "c.id",
    )
    .leftJoin(
      db
        .selectFrom("contacts")
        .select(["company_id", sql<string>`count(*)`.as("contact_count")])
        .where("user_id", "=", userId)
        .where("company_id", "is not", null)
        .groupBy("company_id")
        .as("ct_counts"),
      "ct_counts.company_id",
      "c.id",
    )
    .select([
      "c.id",
      "c.name",
      "c.website",
      "c.careers_url",
      "c.location",
      "c.notes",
      "c.created_at",
      "c.updated_at",
      sql<string>`coalesce(app_counts.active_count, 0)`.as("application_count"),
      sql<string>`coalesce(app_counts.archived_count, 0)`.as("archived_application_count"),
      sql<string>`coalesce(ct_counts.contact_count, 0)`.as("contact_count"),
    ])
    .orderBy("c.name", "asc")
    .limit(opts.limit)
    .offset(opts.offset)
    .execute();

  return { items, total };
}

export async function findCompanyById(db: DbClient, userId: string, id: string) {
  return db
    .selectFrom("companies")
    .selectAll()
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
}

export async function findCompanyByLowerName(db: DbClient, userId: string, name: string) {
  return db
    .selectFrom("companies")
    .selectAll()
    .where("user_id", "=", userId)
    .where(sql<boolean>`lower(name) = lower(${name})`)
    .executeTakeFirst();
}

export async function createCompany(
  db: DbClient,
  userId: string,
  input: {
    name: string;
    website: string;
    careers_url: string;
    location: string;
    notes: string;
  },
) {
  return db
    .insertInto("companies")
    .values({
      user_id: userId,
      name: input.name,
      website: input.website,
      careers_url: input.careers_url,
      location: input.location,
      notes: input.notes,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function findOrCreateCompanyByName(db: DbClient, userId: string, rawName: string) {
  const name = rawName.trim();
  const existing = await findCompanyByLowerName(db, userId, name);
  if (existing) return existing;

  // Handle concurrent insert race via ON CONFLICT DO NOTHING then re-select
  await db
    .insertInto("companies")
    .values({ user_id: userId, name })
    .onConflict((oc) => oc.doNothing())
    .execute();

  const row = await findCompanyByLowerName(db, userId, name);
  if (!row) {
    throw new Error(`Failed to resolve company '${name}'`);
  }
  return row;
}

export async function updateCompany(
  db: DbClient,
  userId: string,
  id: string,
  patch: {
    name?: string;
    website?: string;
    careers_url?: string;
    location?: string;
    notes?: string;
  },
) {
  return db
    .updateTable("companies")
    .set(patch)
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .returningAll()
    .executeTakeFirst();
}

export async function getCompanyRelationCounts(
  db: DbClient,
  userId: string,
  companyId: string,
): Promise<{
  activeApplications: number;
  archivedApplications: number;
  contacts: number;
}> {
  const [appRow, contactRow] = await Promise.all([
    db
      .selectFrom("applications")
      .select([
        sql<string>`count(*) FILTER (WHERE archived_at IS NULL)`.as("active"),
        sql<string>`count(*) FILTER (WHERE archived_at IS NOT NULL)`.as("archived"),
      ])
      .where("user_id", "=", userId)
      .where("company_id", "=", companyId)
      .executeTakeFirst(),
    db
      .selectFrom("contacts")
      .select(sql<string>`count(*)`.as("c"))
      .where("user_id", "=", userId)
      .where("company_id", "=", companyId)
      .executeTakeFirst(),
  ]);
  return {
    activeApplications: Number(appRow?.active ?? 0),
    archivedApplications: Number(appRow?.archived ?? 0),
    contacts: Number(contactRow?.c ?? 0),
  };
}

export async function deleteApplicationsForCompany(
  db: DbClient,
  userId: string,
  companyId: string,
): Promise<number> {
  const res = await db
    .deleteFrom("applications")
    .where("user_id", "=", userId)
    .where("company_id", "=", companyId)
    .executeTakeFirst();
  return Number(res.numDeletedRows);
}

export async function deleteCompany(
  db: DbClient,
  userId: string,
  id: string,
): Promise<boolean> {
  const res = await db
    .deleteFrom("companies")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return Number(res.numDeletedRows) > 0;
}
