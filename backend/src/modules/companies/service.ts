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
  const count = await repo.countApplicationsForCompany(db, userId, id);
  return toCompanyDto({ ...row, application_count: count });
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
  return toCompanyDto({ ...created, application_count: 0 });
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
  const count = await repo.countApplicationsForCompany(db, userId, id);
  return toCompanyDto({ ...updated, application_count: count });
}

export async function deleteCompany(db: Kysely<DB>, userId: string, id: string): Promise<void> {
  const existing = await repo.findCompanyById(db, userId, id);
  if (!existing) throw new AppError(404, "not_found", "Company not found.");

  const appCount = await repo.countApplicationsForCompany(db, userId, id);
  if (appCount > 0) {
    throw new AppError(
      409,
      "conflict",
      "Cannot delete a company that still has applications.",
    );
  }
  await repo.deleteCompany(db, userId, id);
}
