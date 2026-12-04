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
    .leftJoin("applications as a", (join) =>
      join
        .onRef("a.company_id", "=", "c.id")
        .on("a.user_id", "=", userId)
        .on("a.archived_at", "is", null),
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
      sql<string>`count(a.id)`.as("application_count"),
    ])
    .groupBy("c.id")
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

export async function countApplicationsForCompany(
  db: DbClient,
  userId: string,
  companyId: string,
): Promise<number> {
  const row = await db
    .selectFrom("applications")
    .select(sql<string>`count(*)`.as("c"))
    .where("user_id", "=", userId)
    .where("company_id", "=", companyId)
    .executeTakeFirst();
  return Number(row?.c ?? 0);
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
