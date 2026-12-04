import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { AppError, newId } from './db';
import { getPrisma, withPrismaTransaction } from './prisma';
import type { ProductCategory } from './types';

function toSlug(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `category-${randomUUID().slice(0, 6)}`;
}

export async function listCategories(filters?: {
  search?: string;
  activeOnly?: boolean;
  parentId?: string;
}): Promise<ProductCategory[]> {
  const db = await getPrisma();
  const where: Prisma.ProductCategoryWhereInput = {};
  if (filters?.activeOnly) where.active = true;
  if (filters?.parentId === 'ROOT') {
    where.parentId = null;
  } else if (filters?.parentId && filters.parentId !== 'ALL') {
    where.parentId = filters.parentId;
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { parent: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const [categories, products] = await Promise.all([
    db.productCategory.findMany({
      where,
      include: {
        parent: { select: { id: true, name: true } },
        _count: { select: { children: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.product.findMany({
      select: { category: true, subcategory: true, stockQty: true, costPriceMinor: true },
    }),
  ]);

  const rootStats = new Map<
    string,
    { productCount: number; totalStockQty: number; stockCostValueMinor: number }
  >();
  const subStats = new Map<
    string,
    { productCount: number; totalStockQty: number; stockCostValueMinor: number }
  >();

  for (const p of products) {
    const catKey = p.category.trim().toLowerCase();
    const costVal = Math.max(0, p.stockQty) * Number(p.costPriceMinor);

    const curRoot = rootStats.get(catKey) ?? {
      productCount: 0,
      totalStockQty: 0,
      stockCostValueMinor: 0,
    };
    curRoot.productCount += 1;
    curRoot.totalStockQty += p.stockQty;
    curRoot.stockCostValueMinor += costVal;
    rootStats.set(catKey, curRoot);

    const sub = p.subcategory?.trim().toLowerCase();
    if (sub) {
      const subKey = `${catKey}::${sub}`;
      const curSub = subStats.get(subKey) ?? {
        productCount: 0,
        totalStockQty: 0,
        stockCostValueMinor: 0,
      };
      curSub.productCount += 1;
      curSub.totalStockQty += p.stockQty;
      curSub.stockCostValueMinor += costVal;
      subStats.set(subKey, curSub);
    }
  }

  return categories.map((cat) => {
    const isSub = cat.parentId !== null;
    const parentName = cat.parent?.name ?? null;
    const stat = isSub
      ? subStats.get(`${(parentName ?? '').trim().toLowerCase()}::${cat.name.trim().toLowerCase()}`)
      : rootStats.get(cat.name.trim().toLowerCase());

    return {
      id: cat.id,
      parentId: cat.parentId,
      parentName,
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      color: cat.color,
      active: cat.active,
      sortOrder: cat.sortOrder,
      subcategoryCount: cat._count.children,
      productCount: stat?.productCount ?? 0,
      totalStockQty: stat?.totalStockQty ?? 0,
      stockCostValueMinor: stat?.stockCostValueMinor ?? 0,
      createdAt: cat.createdAt.toISOString(),
      updatedAt: cat.updatedAt.toISOString(),
    };
  });
}

export async function createCategory(input: {
  parentId?: string | null;
  name: string;
  description?: string;
  color?: string;
  sortOrder?: number;
  active?: boolean;
}): Promise<ProductCategory> {
  const name = input.name.trim();
  if (!name) throw new AppError('Category name is required.');
  const parentId = input.parentId?.trim() || null;
  const description = input.description?.trim() || null;
  const sortOrder = Number.isFinite(input.sortOrder)
    ? Math.max(0, Math.round(Number(input.sortOrder)))
    : 0;
  const active = input.active ?? true;

  return withPrismaTransaction(async (tx) => {
    let parentRow: { id: string; parentId: string | null; name: string; slug: string; color: string } | null = null;
    if (parentId) {
      parentRow = await tx.productCategory.findUnique({
        where: { id: parentId },
        select: { id: true, parentId: true, name: true, slug: true, color: true },
      });
      if (!parentRow) throw new AppError('Parent category not found.', 404);
      if (parentRow.parentId !== null) {
        throw new AppError(
          'Nested sub-categories deeper than 2 levels are not supported. Select a main category as parent.',
          400,
        );
      }
    }

    const dupName = await tx.productCategory.findFirst({
      where: {
        parentId,
        name: { equals: name, mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (dupName) {
      throw new AppError(
        parentRow
          ? `Sub-category "${name}" already exists under "${parentRow.name}".`
          : `Category "${name}" already exists.`,
        409,
      );
    }

    const defaultColor = parentRow?.color ?? '#0b6b3e';
    const color = /^#[0-9a-fA-F]{6}$/.test(input.color?.trim() ?? '')
      ? input.color!.trim()
      : defaultColor;

    let slug = parentRow ? `${parentRow.slug}-${toSlug(name)}` : toSlug(name);
    const dupSlug = await tx.productCategory.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (dupSlug) {
      slug = `${slug}-${randomUUID().slice(0, 4)}`;
    }

    const created = await tx.productCategory.create({
      data: {
        id: newId(parentRow ? 'cat_sub' : 'cat'),
        parentId,
        name,
        slug,
        description,
        color,
        sortOrder,
        active,
      },
    });

    return {
      id: created.id,
      parentId: created.parentId,
      parentName: parentRow?.name ?? null,
      name: created.name,
      slug: created.slug,
      description: created.description,
      color: created.color,
      active: created.active,
      sortOrder: created.sortOrder,
      subcategoryCount: 0,
      productCount: 0,
      totalStockQty: 0,
      stockCostValueMinor: 0,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  });
}

export async function updateCategory(
  id: string,
  input: {
    parentId?: string | null;
    name?: string;
    description?: string | null;
    color?: string;
    sortOrder?: number;
    active?: boolean;
  },
): Promise<ProductCategory> {
  const updatedCat = await withPrismaTransaction(async (tx) => {
    const existing = await tx.productCategory.findUnique({
      where: { id },
      include: {
        parent: { select: { id: true, name: true, slug: true } },
        _count: { select: { children: true } },
      },
    });
    if (!existing) throw new AppError('Category not found.', 404);

    const nextParentId =
      input.parentId !== undefined ? input.parentId?.trim() || null : existing.parentId;
    if (nextParentId === id) {
      throw new AppError('A category cannot be its own parent.', 400);
    }
    if (nextParentId !== null && existing._count.children > 0) {
      throw new AppError(
        'Cannot convert a main category with existing sub-categories into a sub-category.',
        400,
      );
    }

    let nextParent: { id: string; parentId: string | null; name: string; slug: string } | null = null;
    if (nextParentId) {
      nextParent = await tx.productCategory.findUnique({
        where: { id: nextParentId },
        select: { id: true, parentId: true, name: true, slug: true },
      });
      if (!nextParent) throw new AppError('Parent category not found.', 404);
      if (nextParent.parentId !== null) {
        throw new AppError(
          'Nested sub-categories deeper than 2 levels are not supported. Select a main category as parent.',
          400,
        );
      }
    }

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new AppError('Category name cannot be empty.');

    const parentChanged = nextParentId !== existing.parentId;
    if (nextName.toLowerCase() !== existing.name.toLowerCase() || parentChanged) {
      const dupName = await tx.productCategory.findFirst({
        where: {
          parentId: nextParentId,
          name: { equals: nextName, mode: 'insensitive' },
          id: { not: id },
        },
        select: { id: true },
      });
      if (dupName) {
        throw new AppError(
          nextParent
            ? `Sub-category "${nextName}" already exists under "${nextParent.name}".`
            : `Category "${nextName}" already exists.`,
          409,
        );
      }
    }

    const nextDescription =
      input.description !== undefined
        ? input.description?.trim() || null
        : existing.description;
    const nextColor =
      input.color !== undefined && /^#[0-9a-fA-F]{6}$/.test(input.color.trim())
        ? input.color.trim()
        : existing.color;
    const nextSortOrder =
      input.sortOrder !== undefined && Number.isFinite(input.sortOrder)
        ? Math.max(0, Math.round(Number(input.sortOrder)))
        : existing.sortOrder;
    const nextActive = input.active !== undefined ? input.active : existing.active;

    let nextSlug = existing.slug;
    if (nextName !== existing.name || parentChanged) {
      nextSlug = nextParent ? `${nextParent.slug}-${toSlug(nextName)}` : toSlug(nextName);
      const dupSlug = await tx.productCategory.findFirst({
        where: { slug: nextSlug, id: { not: id } },
        select: { id: true },
      });
      if (dupSlug) {
        nextSlug = `${nextSlug}-${randomUUID().slice(0, 4)}`;
      }
    }

    const saved = await tx.productCategory.update({
      where: { id },
      data: {
        parentId: nextParentId,
        name: nextName,
        slug: nextSlug,
        description: nextDescription,
        color: nextColor,
        sortOrder: nextSortOrder,
        active: nextActive,
      },
    });

    // Cascade category/subcategory renames and moves to assigned products
    if (existing.parentId === null && nextParentId === null) {
      if (nextName !== existing.name) {
        await tx.product.updateMany({
          where: { category: existing.name },
          data: { category: nextName },
        });
      }
    } else if (existing.parentId !== null && nextParentId !== null) {
      if (parentChanged || nextName !== existing.name) {
        await tx.product.updateMany({
          where: {
            category: existing.parent?.name ?? '',
            subcategory: existing.name,
          },
          data: {
            category: nextParent!.name,
            subcategory: nextName,
          },
        });
      }
    } else if (existing.parentId !== null && nextParentId === null) {
      // Sub-category promoted to root
      await tx.product.updateMany({
        where: {
          category: existing.parent?.name ?? '',
          subcategory: existing.name,
        },
        data: {
          category: nextName,
          subcategory: null,
        },
      });
    } else if (existing.parentId === null && nextParentId !== null) {
      // Root moved under a parent
      await tx.product.updateMany({
        where: { category: existing.name },
        data: {
          category: nextParent!.name,
          subcategory: nextName,
        },
      });
    }

    return saved;
  });

  const all = await listCategories();
  return (
    all.find((c) => c.id === updatedCat.id) ?? {
      id: updatedCat.id,
      parentId: updatedCat.parentId,
      parentName: null,
      name: updatedCat.name,
      slug: updatedCat.slug,
      description: updatedCat.description,
      color: updatedCat.color,
      active: updatedCat.active,
      sortOrder: updatedCat.sortOrder,
      subcategoryCount: 0,
      productCount: 0,
      totalStockQty: 0,
      stockCostValueMinor: 0,
      createdAt: updatedCat.createdAt.toISOString(),
      updatedAt: updatedCat.updatedAt.toISOString(),
    }
  );
}

export async function deleteCategory(id: string): Promise<{ deleted: true }> {
  return withPrismaTransaction(async (tx) => {
    const existing = await tx.productCategory.findUnique({
      where: { id },
      include: {
        parent: { select: { name: true } },
        _count: { select: { children: true } },
      },
    });
    if (!existing) throw new AppError('Category not found.', 404);

    if (existing._count.children > 0) {
      throw new AppError(
        `Cannot delete category "${existing.name}" while it has ${existing._count.children} sub-category(ies). Delete or move them first.`,
        409,
      );
    }

    const assignedCount =
      existing.parentId === null
        ? await tx.product.count({
            where: { category: { equals: existing.name, mode: 'insensitive' } },
          })
        : await tx.product.count({
            where: {
              category: { equals: existing.parent?.name ?? '', mode: 'insensitive' },
              subcategory: { equals: existing.name, mode: 'insensitive' },
            },
          });

    if (assignedCount > 0) {
      throw new AppError(
        `Cannot delete category "${existing.name}" while ${assignedCount} product(s) are assigned to it. Reassign those products first.`,
        409,
      );
    }

    await tx.productCategory.delete({ where: { id } });
    return { deleted: true };
  });
}
