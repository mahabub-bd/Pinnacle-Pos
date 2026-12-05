import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { AppError, newId } from './db';
import { getPrisma, withPrismaTransaction, type PrismaTx } from './prisma';
import type { Brand } from './types';

function toSlug(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `brand-${randomUUID().slice(0, 6)}`;
}

function normalizeColor(color: string | undefined, fallback = '#0b6b3e'): string {
  const trimmed = color?.trim() ?? '';
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

const DEFAULT_BRAND_COLOR = '#0b6b3e';

/**
 * Aggregates product counts and stock valuation per brand so the Brands page can
 * show how much of the catalog (and inventory value) each brand carries.
 */
async function brandStats(db: PrismaTx | Awaited<ReturnType<typeof getPrisma>>) {
  const grouped = await db.product.groupBy({
    by: ['brandId'],
    _count: { _all: true },
    _sum: { stockQty: true },
  });

  const stats = new Map<string, { productCount: number; totalStockQty: number }>();
  for (const row of grouped) {
    if (!row.brandId) continue;
    stats.set(row.brandId, {
      productCount: row._count._all,
      totalStockQty: row._sum.stockQty ?? 0,
    });
  }

  // Stock cost value needs a per-row multiply, which groupBy cannot express.
  const priced = await db.product.findMany({
    where: { brandId: { not: null } },
    select: { brandId: true, stockQty: true, costPriceMinor: true },
  });
  const valueByBrand = new Map<string, number>();
  for (const p of priced) {
    if (!p.brandId) continue;
    const value = Math.max(0, p.stockQty) * Number(p.costPriceMinor);
    valueByBrand.set(p.brandId, (valueByBrand.get(p.brandId) ?? 0) + value);
  }

  return { stats, valueByBrand };
}

export async function listBrands(filters?: {
  search?: string;
  activeOnly?: boolean;
}): Promise<Brand[]> {
  const db = await getPrisma();
  const where: Prisma.BrandWhereInput = {};
  if (filters?.activeOnly) where.active = true;
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { slug: { contains: q, mode: 'insensitive' } },
    ];
  }

  const [brands, { stats, valueByBrand }] = await Promise.all([
    db.brand.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    brandStats(db),
  ]);

  return brands.map((b) => {
    const stat = stats.get(b.id);
    return {
      id: b.id,
      name: b.name,
      slug: b.slug,
      description: b.description,
      color: b.color,
      active: b.active,
      sortOrder: b.sortOrder,
      productCount: stat?.productCount ?? 0,
      totalStockQty: stat?.totalStockQty ?? 0,
      stockCostValueMinor: valueByBrand.get(b.id) ?? 0,
      createdAt: b.createdAt.toISOString(),
      updatedAt: b.updatedAt.toISOString(),
    };
  });
}

export async function createBrand(input: {
  name: string;
  description?: string | null;
  color?: string;
  sortOrder?: number;
  active?: boolean;
}): Promise<Brand> {
  const name = input.name?.trim() ?? '';
  if (!name) throw new AppError('Brand name is required.');

  const created = await withPrismaTransaction(async (tx) => {
    const dupName = await tx.brand.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (dupName) throw new AppError(`Brand "${name}" already exists.`, 409);

    let slug = toSlug(name);
    const dupSlug = await tx.brand.findUnique({ where: { slug }, select: { id: true } });
    if (dupSlug) slug = `${slug}-${randomUUID().slice(0, 4)}`;

    return tx.brand.create({
      data: {
        id: newId('brand'),
        name,
        slug,
        description: input.description?.trim() || null,
        color: normalizeColor(input.color, DEFAULT_BRAND_COLOR),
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

export async function updateBrand(
  id: string,
  input: {
    name?: string;
    description?: string | null;
    color?: string;
    sortOrder?: number;
    active?: boolean;
  },
): Promise<Brand> {
  const saved = await withPrismaTransaction(async (tx) => {
    const existing = await tx.brand.findUnique({ where: { id } });
    if (!existing) throw new AppError('Brand not found.', 404);

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new AppError('Brand name cannot be empty.');

    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dupName = await tx.brand.findFirst({
        where: { name: { equals: nextName, mode: 'insensitive' }, id: { not: id } },
        select: { id: true },
      });
      if (dupName) throw new AppError(`Brand "${nextName}" already exists.`, 409);
    }

    let nextSlug = existing.slug;
    if (nextName !== existing.name) {
      nextSlug = toSlug(nextName);
      const dupSlug = await tx.brand.findFirst({
        where: { slug: nextSlug, id: { not: id } },
        select: { id: true },
      });
      if (dupSlug) nextSlug = `${nextSlug}-${randomUUID().slice(0, 4)}`;
    }

    return tx.brand.update({
      where: { id },
      data: {
        name: nextName,
        slug: nextSlug,
        description:
          input.description !== undefined ? input.description?.trim() || null : existing.description,
        color:
          input.color !== undefined ? normalizeColor(input.color, existing.color) : existing.color,
        sortOrder:
          input.sortOrder !== undefined && Number.isFinite(input.sortOrder)
            ? Math.max(0, Math.round(Number(input.sortOrder)))
            : existing.sortOrder,
        active: input.active ?? existing.active,
      },
    });
  });

  const all = await listBrands();
  return (
    all.find((b) => b.id === saved.id) ?? {
      id: saved.id,
      name: saved.name,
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

export async function deleteBrand(id: string): Promise<{ deleted: true }> {
  return withPrismaTransaction(async (tx) => {
    const existing = await tx.brand.findUnique({ where: { id }, select: { id: true, name: true } });
    if (!existing) throw new AppError('Brand not found.', 404);

    const assigned = await tx.product.count({ where: { brandId: id } });
    if (assigned > 0) {
      throw new AppError(
        `Cannot delete brand "${existing.name}" while ${assigned} product(s) are assigned to it. Reassign those products first.`,
        409,
      );
    }

    await tx.brand.delete({ where: { id } });
    return { deleted: true };
  });
}

/**
 * Resolves a brand by name for bulk product import, creating it when missing so
 * an imported spreadsheet can introduce brands in the same pass. Returns the
 * brand id, or null when no name was supplied.
 */
export async function resolveBrandIdByName(
  tx: PrismaTx,
  rawName: string | null | undefined,
): Promise<{ brandId: string | null; created: boolean }> {
  const name = rawName?.trim();
  if (!name) return { brandId: null, created: false };

  const existing = await tx.brand.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    select: { id: true },
  });
  if (existing) return { brandId: existing.id, created: false };

  let slug = toSlug(name);
  const dupSlug = await tx.brand.findUnique({ where: { slug }, select: { id: true } });
  if (dupSlug) slug = `${slug}-${randomUUID().slice(0, 4)}`;

  const createdBrand = await tx.brand.create({
    data: {
      id: newId('brand'),
      name,
      slug,
      description: null,
      color: DEFAULT_BRAND_COLOR,
      sortOrder: 0,
      active: true,
    },
  });
  return { brandId: createdBrand.id, created: true };
}
