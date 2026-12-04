import type { Contact } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import type { Clock } from "../../clock/clock.js";
import { dateColumnToIso } from "../../clock/timezone.js";
import { withTransaction } from "../../db/pool.js";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import * as appRepo from "../applications/repo.js";
import * as companyRepo from "../companies/repo.js";
import { logActivity } from "../reminders/auto.js";
import * as repo from "./repo.js";

function toContactDto(row: {
  id: string;
  company_id: string | null;
  company_name?: string | null;
  name: string;
  role_title: string;
  email: string | null;
  phone: string;
  linkedin_url: string;
  notes: string;
  last_contacted_on: Date | string | null;
  created_at: Date;
  updated_at: Date;
}): Contact {
  return {
    id: row.id,
    company_id: row.company_id,
    ...(row.company_name !== undefined ? { company_name: row.company_name } : {}),
    name: row.name,
    role_title: row.role_title,
    email: row.email,
    phone: row.phone,
    linkedin_url: row.linkedin_url,
    notes: row.notes,
    last_contacted_on: dateColumnToIso(row.last_contacted_on),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

export async function listContacts(
  db: Kysely<DB>,
  userId: string,
  opts: { q?: string; company_id?: string; limit: number; offset: number },
) {
  const { items, total } = await repo.listContacts(db, userId, opts);
  return {
    items: items.map(toContactDto),
    total,
    limit: opts.limit,
    offset: opts.offset,
  };
}

export async function createContact(
  db: Kysely<DB>,
  userId: string,
  input: {
    company_id?: string | null;
    name: string;
    role_title: string;
    email?: string | null;
    phone: string;
    linkedin_url: string;
    notes: string;
    last_contacted_on?: string | null;
  },
): Promise<Contact> {
  if (input.company_id) {
    const comp = await companyRepo.findCompanyById(db, userId, input.company_id);
    if (!comp) throw new AppError(404, "not_found", "Referenced company not found.");
  }
  const created = await repo.createContact(db, userId, {
    company_id: input.company_id ?? null,
    name: input.name,
    role_title: input.role_title,
    email: input.email ?? null,
    phone: input.phone,
    linkedin_url: input.linkedin_url,
    notes: input.notes,
    last_contacted_on: input.last_contacted_on ?? null,
  });
  const full = await repo.findContactById(db, userId, created.id);
  return toContactDto(full ?? created);
}

export async function updateContact(
  db: Kysely<DB>,
  userId: string,
  id: string,
  patch: Record<string, unknown>,
): Promise<Contact> {
  const existing = await repo.findContactById(db, userId, id);
  if (!existing) throw new AppError(404, "not_found", "Contact not found.");

  if (typeof patch.company_id === "string") {
    const comp = await companyRepo.findCompanyById(db, userId, patch.company_id);
    if (!comp) throw new AppError(404, "not_found", "Referenced company not found.");
  }

  if (Object.keys(patch).length > 0) {
    await repo.updateContact(db, userId, id, patch);
  }
  const updated = await repo.findContactById(db, userId, id);
  if (!updated) throw new AppError(404, "not_found", "Contact not found.");
  return toContactDto(updated);
}

export async function deleteContact(db: Kysely<DB>, userId: string, id: string): Promise<void> {
  const deleted = await repo.deleteContact(db, userId, id);
  if (!deleted) throw new AppError(404, "not_found", "Contact not found.");
}

export async function replaceApplicationContacts(
  db: Kysely<DB>,
  clock: Clock,
  userId: string,
  applicationId: string,
  contacts: Array<{ contact_id: string; relationship: string }>,
) {
  const appRow = await appRepo.findApplicationById(db, userId, applicationId);
  if (!appRow) throw new AppError(404, "not_found", "Application not found.");

  const now = clock.now();
  await withTransaction(db, async (trx) => {
    const ownsAll = await repo.verifyOwnedContactIds(
      trx,
      userId,
      contacts.map((c) => c.contact_id),
    );
    if (!ownsAll) {
      throw new AppError(404, "not_found", "One or more contacts were not found.");
    }
    await repo.replaceApplicationContacts(trx, applicationId, contacts);
    await appRepo.updateApplicationFields(trx, userId, applicationId, { last_activity_at: now });
    await logActivity(trx, {
      userId,
      applicationId,
      kind: "contact_linked",
      summary: `Updated linked contacts (${contacts.length})`,
      occurredAt: now,
    });
  });

  return appRepo.listApplicationContacts(db, userId, applicationId);
}
