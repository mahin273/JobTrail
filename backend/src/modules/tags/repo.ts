import type { DbClient } from "../../db/pool.js";

export async function listTags(db: DbClient, userId: string) {
  return db
    .selectFrom("tags")
    .select(["id", "name", "color"])
    .where("user_id", "=", userId)
    .orderBy("name", "asc")
    .execute();
}

export async function findTagById(db: DbClient, userId: string, id: string) {
  return db
    .selectFrom("tags")
    .select(["id", "name", "color"])
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
}

export async function findTagByName(db: DbClient, userId: string, name: string) {
  return db
    .selectFrom("tags")
    .select(["id", "name", "color"])
    .where("user_id", "=", userId)
    .where("name", "=", name)
    .executeTakeFirst();
}

export async function findTagsByIds(db: DbClient, userId: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .selectFrom("tags")
    .select(["id", "name", "color"])
    .where("user_id", "=", userId)
    .where("id", "in", ids)
    .execute();
}

export async function createTag(
  db: DbClient,
  userId: string,
  input: { name: string; color: string },
) {
  return db
    .insertInto("tags")
    .values({ user_id: userId, name: input.name, color: input.color })
    .returning(["id", "name", "color"])
    .executeTakeFirstOrThrow();
}

export async function findOrCreateTagByName(db: DbClient, userId: string, rawName: string) {
  const name = rawName.trim();
  const existing = await findTagByName(db, userId, name);
  if (existing) return existing;
  await db
    .insertInto("tags")
    .values({ user_id: userId, name, color: "slate" })
    .onConflict((oc) => oc.doNothing())
    .execute();
  const row = await findTagByName(db, userId, name);
  if (!row) throw new Error(`Failed to resolve tag '${name}'`);
  return row;
}

export async function updateTag(
  db: DbClient,
  userId: string,
  id: string,
  patch: { name?: string; color?: string },
) {
  return db
    .updateTable("tags")
    .set(patch)
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .returning(["id", "name", "color"])
    .executeTakeFirst();
}

export async function deleteTag(db: DbClient, userId: string, id: string): Promise<boolean> {
  const res = await db
    .deleteFrom("tags")
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  return Number(res.numDeletedRows) > 0;
}
