import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { AppError, newId } from './db';
import { getPrisma, withPrismaTransaction } from './prisma';
import type { ExpenseCategory } from './types';

function toSlug(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || `expense-cat-${randomUUID().slice(0, 6)}`;
}

export async function listExpenseCategories(filters?: {
  search?: string;
  activeOnly?: boolean;
}): Promise<ExpenseCategory[]> {
  const db = await getPrisma();
  const where: Prisma.ExpenseCategoryWhereInput = {};
  if (filters?.activeOnly) where.active = true;
  if (filters?.search?.trim()) {
    const q = filters.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { description: { contains: q, mode: 'insensitive' } },
      { defaultAccount: { name: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const [categories, expenses] = await Promise.all([
    db.expenseCategory.findMany({
      where,
      include: {
        defaultAccount: { select: { id: true, code: true, name: true } },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    db.expense.findMany({
      select: { category: true, amountMinor: true },
    }),
  ]);

  const statsMap = new Map<string, { expenseCount: number; totalAmountMinor: number }>();
  for (const exp of expenses) {
    const key = exp.category.trim().toLowerCase();
    const cur = statsMap.get(key) ?? { expenseCount: 0, totalAmountMinor: 0 };
    cur.expenseCount += 1;
    cur.totalAmountMinor += Number(exp.amountMinor);
    statsMap.set(key, cur);
  }

  return categories.map((cat) => {
    const stat = statsMap.get(cat.name.trim().toLowerCase());
    return {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      defaultAccountId: cat.defaultAccountId,
      defaultAccountCode: cat.defaultAccount?.code ?? null,
      defaultAccountName: cat.defaultAccount?.name ?? null,
      color: cat.color,
      active: cat.active,
      sortOrder: cat.sortOrder,
      expenseCount: stat?.expenseCount ?? 0,
      totalAmountMinor: stat?.totalAmountMinor ?? 0,
      createdAt: cat.createdAt.toISOString(),
      updatedAt: cat.updatedAt.toISOString(),
    };
  });
}

export async function createExpenseCategory(input: {
  name: string;
  description?: string;
  defaultAccountId?: string | null;
  color?: string;
  sortOrder?: number;
  active?: boolean;
}): Promise<ExpenseCategory> {
  const name = input.name.trim();
  if (!name) throw new AppError('Expense category name is required.');
  const description = input.description?.trim() || null;
  const defaultAccountId = input.defaultAccountId?.trim() || null;
  const color = /^#[0-9a-fA-F]{6}$/.test(input.color?.trim() ?? '')
    ? input.color!.trim()
    : '#dc2626';
  const sortOrder = Number.isFinite(input.sortOrder)
    ? Math.max(0, Math.round(Number(input.sortOrder)))
    : 0;
  const active = input.active ?? true;

  return withPrismaTransaction(async (tx) => {
    const dupName = await tx.expenseCategory.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (dupName) {
      throw new AppError(`Expense category "${name}" already exists.`, 409);
    }

    let accountMeta: { id: string; code: string; name: string } | null = null;
    if (defaultAccountId) {
      const acc = await tx.chartAccount.findUnique({
        where: { id: defaultAccountId },
        select: { id: true, code: true, name: true, type: true },
      });
      if (!acc || acc.type !== 'EXPENSE') {
        throw new AppError('Default account must be a valid Expense COA account.', 400);
      }
      accountMeta = { id: acc.id, code: acc.code, name: acc.name };
    }

    let slug = toSlug(name);
    const dupSlug = await tx.expenseCategory.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (dupSlug) {
      slug = `${slug}-${randomUUID().slice(0, 4)}`;
    }

    const created = await tx.expenseCategory.create({
      data: {
        id: newId('expcat'),
        name,
        slug,
        description,
        defaultAccountId,
        color,
        sortOrder,
        active,
      },
    });

    return {
      id: created.id,
      name: created.name,
      slug: created.slug,
      description: created.description,
      defaultAccountId: created.defaultAccountId,
      defaultAccountCode: accountMeta?.code ?? null,
      defaultAccountName: accountMeta?.name ?? null,
      color: created.color,
      active: created.active,
      sortOrder: created.sortOrder,
      expenseCount: 0,
      totalAmountMinor: 0,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  });
}

export async function updateExpenseCategory(
  id: string,
  input: {
    name?: string;
    description?: string | null;
    defaultAccountId?: string | null;
    color?: string;
    sortOrder?: number;
    active?: boolean;
  },
): Promise<ExpenseCategory> {
  const updated = await withPrismaTransaction(async (tx) => {
    const existing = await tx.expenseCategory.findUnique({ where: { id } });
    if (!existing) throw new AppError('Expense category not found.', 404);

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) throw new AppError('Expense category name cannot be empty.');

    if (nextName.toLowerCase() !== existing.name.toLowerCase()) {
      const dupName = await tx.expenseCategory.findFirst({
        where: { name: { equals: nextName, mode: 'insensitive' }, id: { not: id } },
        select: { id: true },
      });
      if (dupName) {
        throw new AppError(`Expense category "${nextName}" already exists.`, 409);
      }
    }

    const nextDefaultAccountId =
      input.defaultAccountId !== undefined
        ? input.defaultAccountId?.trim() || null
        : existing.defaultAccountId;

    if (nextDefaultAccountId) {
      const acc = await tx.chartAccount.findUnique({
        where: { id: nextDefaultAccountId },
        select: { id: true, type: true },
      });
      if (!acc || acc.type !== 'EXPENSE') {
        throw new AppError('Default account must be a valid Expense COA account.', 400);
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
    if (nextName !== existing.name) {
      nextSlug = toSlug(nextName);
      const dupSlug = await tx.expenseCategory.findFirst({
        where: { slug: nextSlug, id: { not: id } },
        select: { id: true },
      });
      if (dupSlug) {
        nextSlug = `${nextSlug}-${randomUUID().slice(0, 4)}`;
      }
    }

    const saved = await tx.expenseCategory.update({
      where: { id },
      data: {
        name: nextName,
        slug: nextSlug,
        description: nextDescription,
        defaultAccountId: nextDefaultAccountId,
        color: nextColor,
        sortOrder: nextSortOrder,
        active: nextActive,
      },
    });

    if (nextName !== existing.name) {
      await tx.expense.updateMany({
        where: { category: { equals: existing.name, mode: 'insensitive' } },
        data: { category: nextName },
      });
    }

    return saved;
  });

  const all = await listExpenseCategories();
  return (
    all.find((c) => c.id === updated.id) ?? {
      id: updated.id,
      name: updated.name,
      slug: updated.slug,
      description: updated.description,
      defaultAccountId: updated.defaultAccountId,
      defaultAccountCode: null,
      defaultAccountName: null,
      color: updated.color,
      active: updated.active,
      sortOrder: updated.sortOrder,
      expenseCount: 0,
      totalAmountMinor: 0,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    }
  );
}

export async function deleteExpenseCategory(id: string): Promise<{ deleted: true }> {
  return withPrismaTransaction(async (tx) => {
    const existing = await tx.expenseCategory.findUnique({ where: { id } });
    if (!existing) throw new AppError('Expense category not found.', 404);

    const assignedCount = await tx.expense.count({
      where: { category: { equals: existing.name, mode: 'insensitive' } },
    });
    if (assignedCount > 0) {
      throw new AppError(
        `Cannot delete expense category "${existing.name}" while ${assignedCount} expense(s) are assigned to it.`,
        409,
      );
    }

    await tx.expenseCategory.delete({ where: { id } });
    return { deleted: true };
  });
}
