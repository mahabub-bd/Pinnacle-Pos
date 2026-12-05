import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { AppError, newId } from './db';
import { getPrisma, withPrismaTransaction, type PrismaTx } from './prisma';
import type { Unit } from './types';

function toSlug(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `unit-${randomUUID().slice(0, 6)}`;
}

function normalizeColor(color: string | undefined, fallback = '#0b6b3e'): string {
  const trimmed = color?.trim() ?? '';
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

function normalizeAbbreviation(abbreviation: string | undefined): string {
  // Abbreviations are stored on `products.unit`, so keep them a single short token.
  return (abbreviation ?? '').trim().replace(/\s+/g, ' ').slice(0, 16);
}

const DEFAULT_UNIT_COLOR = '#0b6b3e';

/**
 * Aggregates product counts and stock valuation per unit so the Units page can
 * show how much of the catalog (and inventory value) each unit of measure covers.
 */
async function unitStats(db: PrismaTx | Awaited<ReturnType<typeof getPrisma>>) {
  const grouped = await db.product.groupBy({
    by: ['unitId'],
    _count: { _all: true },
    _sum: { stockQty: true },
  });

  const stats = new Map<string, { productCount: number; totalStockQty: number }>();
  for (const row of grouped) {
    if (!row.unitId) continue;
    stats.set(row.unitId, {
      productCount: row._count._all,
      totalStockQty: row._sum.stockQty ?? 0,
    });
  }

  // Stock cost value needs a per-row multiply, which groupBy cannot express.
  const priced = await db.product.findMany({
    where: { unitId: { not: null } },
    select: { unitId: true, stockQty: true, costPriceMinor: true },
  });
  const valueByUnit = new Map<string, number>();
  for (const p of priced) {
    if (!p.unitId) continue;
    const value = Math.max(0, p.stockQty) * Number(p.costPriceMinor);
    valueByUnit.set(p.unitId, (valueByUnit.get(p.unitId) ?? 0) + value);
  }

  return { stats, valueByUnit };
}

export async function listUnits(filters?: {
  search?: string;
  activeOnly?: boolean;
}): Promise<Unit[]> {
  const db = await getPrisma();
  const where: Prisma.UnitWhereInput = {};
  if (filters?.activeOnly) where.active = true;
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { abbreviation: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { slug: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [units, { stats, valueByUnit }] = await Promise.all([
    db.unit.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    unitStats(db),
  ]);

  return units.map((u) => {
    const stat = stats.get(u.id);
    return {
      id: u.id,
      name: u.name,
      abbreviation: u.abbreviation,
      slug: u.slug,
      description: u.description,
      color: u.color,
      active: u.active,
      sortOrder: u.sortOrder,
      productCount: stat?.productCount ?? 0,
      totalStockQty: stat?.totalStockQty ?? 0,
      stockCostValueMinor: valueByUnit.get(u.id) ?? 0,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  });
}

export async function createUnit(input: {
  name: string;
  abbreviation: string;
  description?: string | null;
  color?: string;
  sortOrder?: number;
  active?: boolean;
}): Promise<Unit> {
  const name = input.name?.trim() ?? '';
  if (!name) throw new AppError('Unit name is required.');
  const abbreviation = normalizeAbbreviation(input.abbreviation);
  if (!abbreviation) throw new AppError('Unit abbreviation is required.');

  const created = await withPrismaTransaction(async (tx) => {
    const dupName = await tx.unit.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (dupName) throw new AppError(`Unit "${name}" already exists.`, 409);

    const dupAbbr = await tx.unit.findFirst({
      where: { abbreviation: { equals: abbreviation, mode: 'insensitive' } },
      select: { id: true },
    });
    if (dupAbbr) throw new AppError(`Unit abbreviation "${abbreviation}" already exists.`, 409);

    let slug = toSlug(name);
    const dupSlug = await tx.unit.findUnique({ where: { slug }, select: { id: true } });
    if (dupSlug) slug = `${slug}-${randomUUID().slice(0, 4)}`;

    return tx.unit.create({
      data: {
        id: newId('unit'),
        name,
        abbreviation,
        slug,
        description: input.description?.trim() || null,
        color: normalizeColor(input.color, DEFAULT_UNIT_COLOR),
        sortOrder: Number.isFinite(input.sortOrder)
          ? Math.max(0, Math.round(Number(input.sortOrder)))
          : 0,
        active: input.active ?? true,
      },
    });
  });

  return {
    id: created.id,
    name: created.name,
    abbreviation: created.abbreviation,
    slug: created.slug,
    description: created.description,
    color: created.color,
    active: created.active,
    sortOrder: created.sortOrder,
    productCount: 0,
    totalStockQty: 0,
    stockCostValueMinor: 0,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function updateUnit(
  id: string,
  input: {
    name?: string;
    abbreviation?: string;
    description?: string | null;
    color?: string;
    sortOrder?: number;
    active?: boolean;
  },
): Promise<Unit> {
  const saved = await withPrismaTransaction(async (tx) => {
    const existing = await tx.unit.findUnique({ where: { id } });
    if (!existing) throw new AppError('Unit not found.', 404);

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new AppError('Unit name cannot be empty.');

    const nextAbbr =
      input.abbreviation !== undefined
        ? normalizeAbbreviation(input.abbreviation)
        : existing.abbreviation;
    if (!nextAbbr) throw new AppError('Unit abbreviation cannot be empty.');

    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dupName = await tx.unit.findFirst({
        where: { name: { equals: nextName, mode: 'insensitive' }, id: { not: id } },
        select: { id: true },
      });
      if (dupName) throw new AppError(`Unit "${nextName}" already exists.`, 409);
    }

    if (nextAbbr.toLowerCase() !== existing.abbreviation.toLowerCase()) {
      const dupAbbr = await tx.unit.findFirst({
        where: { abbreviation: { equals: nextAbbr, mode: 'insensitive' }, id: { not: id } },
        select: { id: true },
      });
      if (dupAbbr) throw new AppError(`Unit abbreviation "${nextAbbr}" already exists.`, 409);
    }

    let nextSlug = existing.slug;
    if (nextName !== existing.name) {
      nextSlug = toSlug(nextName);
      const dupSlug = await tx.unit.findFirst({
        where: { slug: nextSlug, id: { not: id } },
        select: { id: true },
      });
      if (dupSlug) nextSlug = `${nextSlug}-${randomUUID().slice(0, 4)}`;
    }

    return tx.unit.update({
      where: { id },
      data: {
        name: nextName,
        abbreviation: nextAbbr,
        slug: nextSlug,
        description:
          input.description !== undefined ? input.description?.trim() || null : existing.description,
        color:
          input.color !== undefined ? normalizeColor(input.color, existing.color) : existing.color,
        sortOrder:
          input.sortOrder !== undefined && Number.isFinite(input.sortOrder)
            ? Math.max(0, Math.round(input.sortOrder))
            : existing.sortOrder,
        active: input.active ?? existing.active,
      },
    });
  });

  // Renaming the abbreviation re-labels every product already using it, so the
  // free-text `unit` column products display stays in step with the directory.
  await withPrismaTransaction(async (tx) => {
    await tx.product.updateMany({
      where: { unitId: saved.id, unit: { not: saved.abbreviation } },
      data: { unit: saved.abbreviation },
    });
  });

  const all = await listUnits();
  return (
    all.find((u) => u.id === saved.id) ?? {
      id: saved.id,
      name: saved.name,
      abbreviation: saved.abbreviation,
      slug: saved.slug,
      description: saved.description,
      color: saved.color,
      active: saved.active,
      sortOrder: saved.sortOrder,
      productCount: 0,
      totalStockQty: 0,
      stockCostValueMinor: 0,
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    }
  );
}

export async function deleteUnit(id: string): Promise<{ deleted: true }> {
  return withPrismaTransaction(async (tx) => {
    const existing = await tx.unit.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!existing) throw new AppError('Unit not found.', 404);

    const assigned = await tx.product.count({ where: { unitId: id } });
    if (assigned > 0) {
      throw new AppError(
        `Cannot delete unit "${existing.name}" while ${assigned} product(s) are assigned to it. Reassign those products first.`,
        409,
      );
    }

    await tx.unit.delete({ where: { id } });
    return { deleted: true };
  });
}

/**
 * Resolves a unit by abbreviation for bulk product import, creating it when missing
 * so an imported spreadsheet can introduce units in the same pass. Returns the unit
 * id, or null when no abbreviation was supplied.
 */
export async function resolveUnitIdByAbbreviation(
  tx: PrismaTx,
  rawAbbreviation: string | null | undefined,
): Promise<{ unitId: string | null; created: boolean }> {
  const abbreviation = normalizeAbbreviation(rawAbbreviation ?? undefined);
  if (!abbreviation) return { unitId: null, created: false };

  const existing = await tx.unit.findFirst({
    where: { abbreviation: { equals: abbreviation, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) return { unitId: existing.id, created: false };

  let slug = toSlug(abbreviation);
  const dupSlug = await tx.unit.findUnique({ where: { slug }, select: { id: true } });
  if (dupSlug) slug = `${slug}-${randomUUID().slice(0, 4)}`;

  const createdUnit = await tx.unit.create({
    data: {
      id: newId('unit'),
      name: abbreviation,
      abbreviation,
      slug,
      description: null,
      color: DEFAULT_UNIT_COLOR,
      sortOrder: 0,
      active: true,
    },
  });
  return { unitId: createdUnit.id, created: true };
}
