import type { Company } from "@jobtrail/contracts";
import type { Kysely } from "kysely";
import type { DB } from "../../db/types.js";
import { AppError } from "../../http/errors.js";
import * as repo from "./repo.js";

function toCompanyDto(row: {
  id: string;
  name: string;
  website: string;
  careers_url: string;
  location: string;
  notes: string;
  created_at: Date;
  updated_at: Date;
  application_count?: string | number;
  archived_application_count?: string | number;
  contact_count?: string | number;
}): Company {
  return {
    id: row.id,
    name: row.name,
    website: row.website,
    careers_url: row.careers_url,
    location: row.location,
    notes: row.notes,
    ...(row.application_count !== undefined
      ? { application_count: Number(row.application_count) }
      : {}),
    ...(row.archived_application_count !== undefined
      ? { archived_application_count: Number(row.archived_application_count) }
      : {}),
    ...(row.contact_count !== undefined
      ? { contact_count: Number(row.contact_count) }
      : {}),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

export async function listCompanies(
  db: Kysely<DB>,
  userId: string,
  opts: { q?: string; limit: number; offset: number },
) {
  const { items, total } = await repo.listCompanies(db, userId, opts);
  return {
    items: items.map(toCompanyDto),
    total,
    limit: opts.limit,
    offset: opts.offset,
  };
}

export async function getCompany(db: Kysely<DB>, userId: string, id: string): Promise<Company> {
  const row = await repo.findCompanyById(db, userId, id);
  if (!row) throw new AppError(404, "not_found", "Company not found.");
  const counts = await repo.getCompanyRelationCounts(db, userId, id);
  return toCompanyDto({
    ...row,
    application_count: counts.activeApplications,
    archived_application_count: counts.archivedApplications,
    contact_count: counts.contacts,
  });
}

export async function createCompany(
  db: Kysely<DB>,
  userId: string,
  input: {
    name: string;
    website: string;
    careers_url: string;
    location: string;
    notes: string;
  },
): Promise<Company> {
  const existing = await repo.findCompanyByLowerName(db, userId, input.name);
  if (existing) {
    throw new AppError(409, "conflict", "A company with this name already exists.");
  }
  const created = await repo.createCompany(db, userId, input);
  return toCompanyDto({
    ...created,
    application_count: 0,
    archived_application_count: 0,
    contact_count: 0,
  });
}

export async function updateCompany(
  db: Kysely<DB>,
  userId: string,
  id: string,
  patch: {
    name?: string;
    website?: string;
    careers_url?: string;
    location?: string;
    notes?: string;
  },
): Promise<Company> {
  const existing = await repo.findCompanyById(db, userId, id);
  if (!existing) throw new AppError(404, "not_found", "Company not found.");

  if (patch.name !== undefined && patch.name.toLowerCase() !== existing.name.toLowerCase()) {
    const dup = await repo.findCompanyByLowerName(db, userId, patch.name);
    if (dup && dup.id !== id) {
      throw new AppError(409, "conflict", "A company with this name already exists.");
    }
  }

  const updated =
    Object.keys(patch).length > 0
      ? await repo.updateCompany(db, userId, id, patch)
      : existing;
  if (!updated) throw new AppError(404, "not_found", "Company not found.");
  const counts = await repo.getCompanyRelationCounts(db, userId, id);
  return toCompanyDto({
    ...updated,
    application_count: counts.activeApplications,
    archived_application_count: counts.archivedApplications,
    contact_count: counts.contacts,
  });
}

export async function deleteCompany(
  db: Kysely<DB>,
  userId: string,
  id: string,
  opts?: { cascade?: boolean },
): Promise<void> {
  await db.transaction().execute(async (trx) => {
    const existing = await repo.findCompanyById(trx, userId, id);
    if (!existing) throw new AppError(404, "not_found", "Company not found.");

    const counts = await repo.getCompanyRelationCounts(trx, userId, id);
    const totalApps = counts.activeApplications + counts.archivedApplications;

    if (totalApps > 0 && !opts?.cascade) {
      throw new AppError(
        409,
        "conflict",
        "Cannot delete a company that still has applications.",
      );
    }

    if (totalApps > 0 && opts?.cascade) {
      // Delete applications explicitly first because applications.company_id uses ON DELETE RESTRICT;
      // child tables (events, notes, interviews, reminders, activities, links) cascade from applications,
      // and contacts.company_id is unlinked via ON DELETE SET NULL when the company row is deleted.
      await repo.deleteApplicationsForCompany(trx, userId, id);
    }

    await repo.deleteCompany(trx, userId, id);
  });
}
