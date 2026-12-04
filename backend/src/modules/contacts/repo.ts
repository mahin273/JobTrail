import { sql } from "kysely";
import type { DbClient } from "../../db/pool.js";

export async function listContacts(
  db: DbClient,
  userId: string,
  opts: { q?: string; company_id?: string; limit: number; offset: number },
) {
  let base = db
    .selectFrom("contacts as ct")
    .leftJoin("companies as c", "c.id", "ct.company_id")
    .where("ct.user_id", "=", userId);

  if (opts.company_id) {
    base = base.where("ct.company_id", "=", opts.company_id);
  }
  if (opts.q && opts.q.trim()) {
    const pattern = `%${opts.q.trim()}%`;
    base = base.where((eb) =>
      eb.or([
        eb("ct.name", "ilike", pattern),
        eb("ct.role_title", "ilike", pattern),
        eb("ct.email", "ilike", pattern),
        eb("c.name", "ilike", pattern),
      ]),
    );
  }

  const countRow = await base
    .select(sql<string>`count(*)`.as("total"))
    .executeTakeFirst();
  const total = Number(countRow?.total ?? 0);

  const items = await base
    .select([
      "ct.id",
      "ct.company_id",
      "c.name as company_name",
      "ct.name",
      "ct.role_title",
      "ct.email",
      "ct.phone",
      "ct.linkedin_url",
      "ct.notes",
      "ct.last_contacted_on",
      "ct.created_at",
      "ct.updated_at",
    ])
    .orderBy("ct.name", "asc")
    .limit(opts.limit)
    .offset(opts.offset)
    .execute();

  return { items, total };
}

export async function findContactById(db: DbClient, userId: string, id: string) {
  return db
    .selectFrom("contacts as ct")
    .leftJoin("companies as c", "c.id", "ct.company_id")
    .select([
      "ct.id",
      "ct.company_id",
      "c.name as company_name",
      "ct.name",
      "ct.role_title",
      "ct.email",
      "ct.phone",
      "ct.linkedin_url",
      "ct.notes",
      "ct.last_contacted_on",
      "ct.created_at",
      "ct.updated_at",
    ])
    .where("ct.id", "=", id)
    .where("ct.user_id", "=", userId)
    .executeTakeFirst();
}

export async function verifyOwnedContactIds(
  db: DbClient,
  userId: string,
  ids: string[],
): Promise<boolean> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return true;
  const rows = await db
    .selectFrom("contacts")
    .select("id")
    .where("user_id", "=", userId)
    .where("id", "in", unique)
    .execute();
  return rows.length === unique.length;
}

export async function createContact(
  db: DbClient,
  userId: string,
  input: {
    company_id: string | null;
    name: string;
    role_title: string;
    email: string | null;
    phone: string;
    linkedin_url: string;
    notes: string;
    last_contacted_on: string | null;
  },
) {
  return db
    .insertInto("contacts")
    .values({
      user_id: userId,
      company_id: input.company_id,
      name: input.name,
      role_title: input.role_title,
      email: input.email,
      phone: input.phone,
      linkedin_url: input.linkedin_url,
      notes: input.notes,
      last_contacted_on: input.last_contacted_on as unknown as Date | null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}

export async function updateContact(
  db: DbClient,
  userId: string,
  id: string,
  patch: Record<string, unknown>,
) {
  return db
    .updateTable("contacts")
    .set(patch)
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .returningAll()
    .executeTakeFirst();
}

export async function deleteContact(db: DbClient, userId: string, id: string): Promise<boolean> {
  const res = await db
    .deleteFrom("contacts")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return Number(res.numDeletedRows) > 0;
}

export async function replaceApplicationContacts(
  db: DbClient,
  applicationId: string,
  links: Array<{ contact_id: string; relationship: string }>,
): Promise<void> {
  await db
    .deleteFrom("application_contacts")
    .where("application_id", "=", applicationId)
    .execute();

  if (links.length > 0) {
    await db
      .insertInto("application_contacts")
      .values(
        links.map((l) => ({
          application_id: applicationId,
          contact_id: l.contact_id,
          relationship: l.relationship,
        })),
      )
      .execute();
  }
}
