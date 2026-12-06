import type {
  Prisma,
  Product as PrismaProduct,
  RegisterShift as PrismaRegisterShift,
} from '@prisma/client';
import { listAllChartAccounts, postJournalEntry, removeJournalSource } from './accounting';
import { AppError, newId } from './db';
import { getPrisma, withPrismaTransaction, type PrismaLike, type PrismaTx } from './prisma';
import {
  ACCOUNT_IDS,
  DEFAULT_PAYMENT_ACCOUNT_ID,
  type Customer,
  type Expense,
  type Paginated,
  type PaymentMethod,
  type Product,
  type ProductPage,
  type Purchase,
  type PurchaseItem,
  type PurchasePayment,
  type RegisterShift,
  type Sale,
  type SaleItem,
  type SalePayment,
  type SaleStatus,
  type StoreSettings,
  type Supplier,
} from './types';

async function nextSequence(
  tx: PrismaTx,
  kind: 'sale' | 'saleReturn' | 'purchase' | 'shift',
  prefix: string,
): Promise<string> {
  const year = new Date().getFullYear();
  const basePrefix = `${prefix}-${year}-`;

  let latestCode: string | null = null;
  if (kind === 'sale') {
    const row = await tx.sale.findFirst({
      where: { receiptNo: { startsWith: basePrefix } },
      orderBy: { receiptNo: 'desc' },
      select: { receiptNo: true },
    });
    latestCode = row?.receiptNo ?? null;
  } else if (kind === 'saleReturn') {
    const row = await tx.saleReturn.findFirst({
      where: { returnNo: { startsWith: basePrefix } },
      orderBy: { returnNo: 'desc' },
      select: { returnNo: true },
    });
    latestCode = row?.returnNo ?? null;
  } else if (kind === 'purchase') {
    const row = await tx.purchase.findFirst({
      where: { referenceNo: { startsWith: basePrefix } },
      orderBy: { referenceNo: 'desc' },
      select: { referenceNo: true },
    });
    latestCode = row?.referenceNo ?? null;
  } else {
    const row = await tx.registerShift.findFirst({
      where: { shiftNo: { startsWith: basePrefix } },
      orderBy: { shiftNo: 'desc' },
      select: { shiftNo: true },
    });
    latestCode = row?.shiftNo ?? null;
  }

  let seq = 1;
  if (latestCode) {
    const parts = latestCode.split('-');
    const last = Number.parseInt(parts[parts.length - 1] ?? '0', 10);
    if (Number.isFinite(last) && last > 0) seq = last + 1;
  }
  return `${basePrefix}${String(seq).padStart(4, '0')}`;
}

// ── Store Settings ──────────────────────────────────────────────────────────

export async function getStoreSettings(): Promise<StoreSettings> {
  const db = await getPrisma();
  const row = await db.storeSetting.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1 },
  });
  return {
    id: row.id,
    storeName: row.storeName,
    tagline: row.tagline,
    phone: row.phone,
    email: row.email,
    website: row.website ?? '',
    logoUrl: row.logoUrl ?? '',
    address: row.address,
    vatBin: row.vatBin,
    currencyCode: row.currencyCode || 'BDT',
    currencySymbol: row.currencySymbol || '৳',
    defaultTaxRate: row.defaultTaxRate,
    invoicePrefix: row.invoicePrefix || 'POS',
    returnPolicyDays: row.returnPolicyDays,
    lowStockAlertDefault: row.lowStockAlertDefault,
    requireOpenShift: row.requireOpenShift,
    allowNegativeStock: row.allowNegativeStock,
    fiscalYearStartMonth: row.fiscalYearStartMonth,
    loyaltyEnabled: row.loyaltyEnabled,
    loyaltyEarnSpendMinor: Number(row.loyaltyEarnSpendMinor),
    loyaltyPointValueMinor: Number(row.loyaltyPointValueMinor),
    loyaltyMinRedeemPoints: row.loyaltyMinRedeemPoints,
    receiptFooter: row.receiptFooter,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateStoreSettings(
  input: Partial<Omit<StoreSettings, 'id' | 'updatedAt'>>,
): Promise<StoreSettings> {
  const db = await getPrisma();
  const current = await getStoreSettings();

  const rawPrefix =
    input.invoicePrefix !== undefined
      ? input.invoicePrefix
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '')
      : current.invoicePrefix;
  if (rawPrefix.length < 2 || rawPrefix.length > 8) {
    throw new AppError('Invoice / Receipt prefix must be 2–8 alphanumeric characters (e.g. POS, INV).');
  }

  const storeName = input.storeName !== undefined ? input.storeName.trim() : current.storeName;
  if (!storeName) {
    throw new AppError('Business / Store name cannot be empty.');
  }

  const currencyCode =
    input.currencyCode !== undefined
      ? input.currencyCode.trim().toUpperCase().slice(0, 6) || current.currencyCode
      : current.currencyCode;
  const currencySymbol =
    input.currencySymbol !== undefined
      ? input.currencySymbol.trim().slice(0, 4) || current.currencySymbol
      : current.currencySymbol;

  const updated = await db.storeSetting.update({
    where: { id: 1 },
    data: {
      storeName,
      tagline: input.tagline !== undefined ? input.tagline.trim() : current.tagline,
      phone: input.phone !== undefined ? input.phone.trim() : current.phone,
      email: input.email !== undefined ? input.email.trim() : current.email,
      website: input.website !== undefined ? input.website.trim() : current.website,
      logoUrl: input.logoUrl !== undefined ? input.logoUrl.trim() : current.logoUrl,
      address: input.address !== undefined ? input.address.trim() : current.address,
      vatBin: input.vatBin !== undefined ? input.vatBin.trim() : current.vatBin,
      currencyCode,
      currencySymbol,
      defaultTaxRate:
        input.defaultTaxRate !== undefined
          ? Math.max(0, Math.min(100, Math.round(Number(input.defaultTaxRate) || 0)))
          : current.defaultTaxRate,
      invoicePrefix: rawPrefix,
      returnPolicyDays:
        input.returnPolicyDays !== undefined
          ? Math.max(0, Math.min(365, Math.round(Number(input.returnPolicyDays) || 0)))
          : current.returnPolicyDays,
      lowStockAlertDefault:
        input.lowStockAlertDefault !== undefined
          ? Math.max(0, Math.min(10000, Math.round(Number(input.lowStockAlertDefault) || 0)))
          : current.lowStockAlertDefault,
      requireOpenShift:
        input.requireOpenShift !== undefined
          ? Boolean(input.requireOpenShift)
          : current.requireOpenShift,
      allowNegativeStock:
        input.allowNegativeStock !== undefined
          ? Boolean(input.allowNegativeStock)
          : current.allowNegativeStock,
      fiscalYearStartMonth:
        input.fiscalYearStartMonth !== undefined
          ? Math.max(1, Math.min(12, Math.round(Number(input.fiscalYearStartMonth) || 1)))
          : current.fiscalYearStartMonth,
      loyaltyEnabled:
        input.loyaltyEnabled !== undefined
          ? Boolean(input.loyaltyEnabled)
          : current.loyaltyEnabled,
      loyaltyEarnSpendMinor: BigInt(
        input.loyaltyEarnSpendMinor !== undefined
          ? Math.max(100, Math.round(Number(input.loyaltyEarnSpendMinor) || 100))
          : current.loyaltyEarnSpendMinor,
      ),
      loyaltyPointValueMinor: BigInt(
        input.loyaltyPointValueMinor !== undefined
          ? Math.max(0, Math.round(Number(input.loyaltyPointValueMinor) || 0))
          : current.loyaltyPointValueMinor,
      ),
      loyaltyMinRedeemPoints:
        input.loyaltyMinRedeemPoints !== undefined
          ? Math.max(0, Math.round(Number(input.loyaltyMinRedeemPoints) || 0))
          : current.loyaltyMinRedeemPoints,
      receiptFooter:
        input.receiptFooter !== undefined ? input.receiptFooter.trim() : current.receiptFooter,
    },
  });

  return {
    id: updated.id,
    storeName: updated.storeName,
    tagline: updated.tagline,
    phone: updated.phone,
    email: updated.email,
    website: updated.website,
    logoUrl: updated.logoUrl,
    address: updated.address,
    vatBin: updated.vatBin,
    currencyCode: updated.currencyCode,
    currencySymbol: updated.currencySymbol,
    defaultTaxRate: updated.defaultTaxRate,
    invoicePrefix: updated.invoicePrefix,
    returnPolicyDays: updated.returnPolicyDays,
    lowStockAlertDefault: updated.lowStockAlertDefault,
    requireOpenShift: updated.requireOpenShift,
    allowNegativeStock: updated.allowNegativeStock,
    fiscalYearStartMonth: updated.fiscalYearStartMonth,
    loyaltyEnabled: updated.loyaltyEnabled,
    loyaltyEarnSpendMinor: Number(updated.loyaltyEarnSpendMinor),
    loyaltyPointValueMinor: Number(updated.loyaltyPointValueMinor),
    loyaltyMinRedeemPoints: updated.loyaltyMinRedeemPoints,
    receiptFooter: updated.receiptFooter,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

// ── Products & Inventory ────────────────────────────────────────────────────

/** Product row optionally carrying its brand and unit relations, as returned by `include`. */
type PrismaProductWithRelations = PrismaProduct & {
  brand?: { name: string } | null;
  unitRef?: { name: string } | null;
};

const PRODUCT_RELATION_INCLUDE = {
  brand: { select: { name: true } },
  unitRef: { select: { name: true } },
} as const;

function mapPrismaProduct(p: PrismaProductWithRelations): Product {
  return {
    id: p.id,
    sku: p.sku,
    barcode: p.barcode,
    name: p.name,
    brandId: p.brandId ?? null,
    brandName: p.brand?.name ?? null,
    category: p.category,
    subcategory: p.subcategory ?? null,
    imageUrl: p.imageUrl ?? null,
    unit: p.unit,
    unitId: p.unitId ?? null,
    unitName: p.unitRef?.name ?? null,
    costPriceMinor: Number(p.costPriceMinor),
    salePriceMinor: Number(p.salePriceMinor),
    taxRate: p.taxRate,
    stockQty: p.stockQty,
    lowStockThreshold: p.lowStockThreshold,
    active: p.active,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 200;

/** Normalises `page`/`limit` query values; `page` is clamped again after counting. */
export function resolvePaging(page?: number, limit?: number): { page: number; limit: number } {
  const requestedLimit =
    limit !== undefined && Number.isFinite(limit) && limit > 0
      ? Math.floor(limit)
      : DEFAULT_PAGE_SIZE;
  return {
    page: page !== undefined && Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
    limit: Math.min(MAX_PAGE_SIZE, requestedLimit),
  };
}

function pageMeta(total: number, requestedPage: number, limit: number) {
  const pageCount = Math.max(1, Math.ceil(total / limit));
  return { page: Math.min(requestedPage, pageCount), limit, pageCount };
}

interface ProductListQuery {
  search?: string;
  category?: string;
  subcategory?: string;
  activeOnly?: boolean;
  /** A brand ID, or `UNBRANDED` for products with no brand. */
  brandId?: string;
  /** A unit ID, or `UNASSIGNED` for products with no unit. */
  unitId?: string;
}

/** Shared by the legacy array listing, the paginated listing, and exports. */
function buildProductWhere(query?: ProductListQuery): Prisma.ProductWhereInput {
  const where: Prisma.ProductWhereInput = {};
  if (query?.activeOnly) where.active = true;
  if (query?.category && query.category !== 'ALL') {
    where.category = { equals: query.category, mode: 'insensitive' };
  }
  if (query?.subcategory && query.subcategory !== 'ALL') {
    where.subcategory = { equals: query.subcategory, mode: 'insensitive' };
  }
  if (query?.brandId !== undefined) {
    where.brandId = query.brandId === 'UNBRANDED' ? null : query.brandId;
  }
  if (query?.unitId !== undefined) {
    where.unitId = query.unitId === 'UNASSIGNED' ? null : query.unitId;
  }
  if (query?.search?.trim()) {
    const q = query.search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { sku: { contains: q, mode: 'insensitive' } },
      { barcode: { contains: q, mode: 'insensitive' } },
      { category: { contains: q, mode: 'insensitive' } },
      { subcategory: { contains: q, mode: 'insensitive' } },
      { unit: { contains: q, mode: 'insensitive' } },
      { brand: { is: { name: { contains: q, mode: 'insensitive' } } } },
      { unitRef: { is: { name: { contains: q, mode: 'insensitive' } } } },
    ];
  }
  return where;
}

export async function listProducts(query?: ProductListQuery): Promise<Product[]> {
  const db = await getPrisma();
  const rows = await db.product.findMany({
    where: buildProductWhere(query),
    orderBy: { name: 'asc' },
    include: PRODUCT_RELATION_INCLUDE,
  });
  return rows.map(mapPrismaProduct);
}

/** Server-side paginated product listing, used by the Products catalog page. */
export async function listProductsPage(
  query?: ProductListQuery & { page?: number; limit?: number },
): Promise<ProductPage> {
  const db = await getPrisma();
  const where = buildProductWhere(query);
  const { page: requestedPage, limit } = resolvePaging(query?.page, query?.limit);

  const [total, stats] = await Promise.all([
    db.product.count({ where }),
    // Column-only scan for the summary tiles; no relations are hydrated.
    db.product.findMany({
      where,
      select: { stockQty: true, costPriceMinor: true, lowStockThreshold: true, active: true },
    }),
  ]);
  const { page } = pageMeta(total, requestedPage, limit);

  const rows = await db.product.findMany({
    where,
    orderBy: { name: 'asc' },
    include: PRODUCT_RELATION_INCLUDE,
    skip: (page - 1) * limit,
    take: limit,
  });

  const summary = stats.reduce(
    (acc, p) => {
      acc.totalUnits += p.stockQty;
      acc.stockValueMinor += p.stockQty * Number(p.costPriceMinor);
      if (p.active && p.stockQty <= p.lowStockThreshold) acc.lowStock += 1;
      return acc;
    },
    { totalSkus: stats.length, totalUnits: 0, stockValueMinor: 0, lowStock: 0 },
  );

  return {
    items: rows.map(mapPrismaProduct),
    total,
    page,
    limit,
    pageCount: Math.max(1, Math.ceil(total / limit)),
    summary,
  };
}

export async function createProduct(input: {
  sku: string;
  barcode?: string | null;
  name: string;
  brandId?: string | null;
  category?: string;
  subcategory?: string | null;
  imageUrl?: string | null;
  unit?: string;
  unitId?: string | null;
  costPriceMinor: number;
  salePriceMinor: number;
  taxRate?: number;
  stockQty?: number;
  lowStockThreshold?: number;
  active?: boolean;
}): Promise<Product> {
  const sku = input.sku.trim().toUpperCase();
  const name = input.name.trim();
  const barcode = input.barcode?.trim() || null;
  const brandId = input.brandId?.trim() || null;
  const unitId = input.unitId?.trim() || null;
  if (!sku || !name) throw new AppError('SKU and product name are required.');
  if (!Number.isInteger(input.costPriceMinor) || input.costPriceMinor < 0) {
    throw new AppError('Cost price must be a non-negative integer in poisha.');
  }
  if (!Number.isInteger(input.salePriceMinor) || input.salePriceMinor < 0) {
    throw new AppError('Sale price must be a non-negative integer in poisha.');
  }
  const initialStock = Math.max(0, Math.round(input.stockQty ?? 0));

  return withPrismaTransaction(async (tx) => {
    const dupSku = await tx.product.findUnique({ where: { sku }, select: { id: true } });
    if (dupSku) throw new AppError(`SKU ${sku} already exists.`, 409);
    if (barcode) {
      const dupBc = await tx.product.findUnique({ where: { barcode }, select: { id: true } });
      if (dupBc) throw new AppError(`Barcode ${barcode} already exists.`, 409);
    }
    if (brandId) {
      const brand = await tx.brand.findUnique({ where: { id: brandId }, select: { id: true } });
      if (!brand) throw new AppError('Brand not found.', 404);
    }

    const id = newId('prod');
    // The unit directory is authoritative for the abbreviation a product displays,
    // so a linked unit overrides any free-text `unit` sent alongside it.
    let unit = input.unit?.trim() || 'pcs';
    if (unitId) {
      const unitRow = await tx.unit.findUnique({
        where: { id: unitId },
        select: { abbreviation: true },
      });
      if (!unitRow) throw new AppError('Unit not found.', 404);
      unit = unitRow.abbreviation;
    }
    const created = await tx.product.create({
      data: {
        id,
        sku,
        barcode,
        name,
        brandId,
        category: input.category?.trim() || 'General',
        subcategory: input.subcategory?.trim() || null,
        imageUrl: input.imageUrl?.trim() || null,
        unit,
        unitId,
        costPriceMinor: BigInt(input.costPriceMinor),
        salePriceMinor: BigInt(input.salePriceMinor),
        taxRate: Math.max(0, Math.min(100, Math.round(input.taxRate ?? 0))),
        stockQty: initialStock,
        lowStockThreshold: Math.max(0, Math.round(input.lowStockThreshold ?? 5)),
        active: input.active ?? true,
      },
      include: PRODUCT_RELATION_INCLUDE,
    });

    if (initialStock > 0 && input.costPriceMinor > 0) {
      const valueMinor = initialStock * input.costPriceMinor;
      await postJournalEntry(tx, {
        sourceType: 'OPENING_BALANCE',
        sourceId: `prod_init_${id}`,
        entryDate: created.createdAt.toISOString(),
        description: `Opening inventory — ${name} (${initialStock} ${unit})`,
        lines: [
          { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: valueMinor, creditMinor: 0 },
          { accountId: ACCOUNT_IDS.OWNER_EQUITY, debitMinor: 0, creditMinor: valueMinor },
        ],
      });
    }

    return mapPrismaProduct(created);
  });
}

export async function updateProduct(
  id: string,
  input: Partial<{
    sku: string;
    barcode: string | null;
    name: string;
    brandId: string | null;
    category: string;
    subcategory: string | null;
    imageUrl: string | null;
    unit: string;
    unitId: string | null;
    costPriceMinor: number;
    salePriceMinor: number;
    taxRate: number;
    lowStockThreshold: number;
    active: boolean;
  }>,
): Promise<Product> {
  return withPrismaTransaction(async (tx) => {
    const current = await tx.product.findUnique({ where: { id } });
    if (!current) throw new AppError('Product not found.', 404);

    const nextSku = input.sku !== undefined ? input.sku.trim().toUpperCase() : current.sku;
    const nextBarcode = input.barcode !== undefined ? input.barcode?.trim() || null : current.barcode;
    const nextName = input.name !== undefined ? input.name.trim() : current.name;
    const nextBrandId =
      input.brandId !== undefined ? input.brandId?.trim() || null : current.brandId;
    if (!nextSku || !nextName) throw new AppError('SKU and product name are required.');

    if (nextBrandId && nextBrandId !== current.brandId) {
      const brand = await tx.brand.findUnique({ where: { id: nextBrandId }, select: { id: true } });
      if (!brand) throw new AppError('Brand not found.', 404);
    }

    // As on create, a linked unit is authoritative for the displayed abbreviation.
    const nextUnitId =
      input.unitId !== undefined ? input.unitId?.trim() || null : current.unitId;
    let nextUnit = input.unit !== undefined ? input.unit.trim() || 'pcs' : current.unit;
    if (nextUnitId) {
      const unitRow = await tx.unit.findUnique({
        where: { id: nextUnitId },
        select: { abbreviation: true },
      });
      if (!unitRow) throw new AppError('Unit not found.', 404);
      nextUnit = unitRow.abbreviation;
    }

    if (nextSku !== current.sku) {
      const dup = await tx.product.findFirst({
        where: { sku: nextSku, id: { not: id } },
        select: { id: true },
      });
      if (dup) throw new AppError(`SKU ${nextSku} already exists.`, 409);
    }
    if (nextBarcode && nextBarcode !== current.barcode) {
      const dup = await tx.product.findFirst({
        where: { barcode: nextBarcode, id: { not: id } },
        select: { id: true },
      });
      if (dup) throw new AppError(`Barcode ${nextBarcode} already exists.`, 409);
    }

    const updated = await tx.product.update({
      where: { id },
      data: {
        sku: nextSku,
        barcode: nextBarcode,
        name: nextName,
        brandId: nextBrandId,
        category: input.category !== undefined ? input.category.trim() || 'General' : current.category,
        subcategory:
          input.subcategory !== undefined
            ? input.subcategory?.trim() || null
            : current.subcategory,
        imageUrl:
          input.imageUrl !== undefined
            ? input.imageUrl?.trim() || null
            : current.imageUrl,
        unit: nextUnit,
        unitId: nextUnitId,
        costPriceMinor:
          input.costPriceMinor !== undefined
            ? BigInt(input.costPriceMinor)
            : current.costPriceMinor,
        salePriceMinor:
          input.salePriceMinor !== undefined
            ? BigInt(input.salePriceMinor)
            : current.salePriceMinor,
        taxRate:
          input.taxRate !== undefined
            ? Math.max(0, Math.min(100, Math.round(input.taxRate)))
            : current.taxRate,
        lowStockThreshold:
          input.lowStockThreshold !== undefined
            ? Math.max(0, Math.round(input.lowStockThreshold))
            : current.lowStockThreshold,
        active: input.active ?? current.active,
      },
      include: PRODUCT_RELATION_INCLUDE,
    });

    return mapPrismaProduct(updated);
  });
}

export async function adjustProductStock(input: {
  productId: string;
  qtyDelta: number;
  reason: string;
}): Promise<Product> {
  if (!Number.isInteger(input.qtyDelta) || input.qtyDelta === 0) {
    throw new AppError('Quantity adjustment must be a non-zero integer.');
  }
  const reason = input.reason.trim() || 'Manual stock adjustment';

  return withPrismaTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM products WHERE id = ${input.productId} FOR UPDATE`;
    const product = await tx.product.findUnique({ where: { id: input.productId } });
    if (!product) throw new AppError('Product not found.', 404);

    const newStock = product.stockQty + input.qtyDelta;
    if (newStock < 0) {
      throw new AppError(`Cannot reduce stock below zero (current stock: ${product.stockQty}).`);
    }

    const nowDate = new Date();
    const adjId = newId('adj');
    const costPriceMinor = Number(product.costPriceMinor);
    const valueMinor = Math.abs(input.qtyDelta) * costPriceMinor;

    const updated = await tx.product.update({
      where: { id: product.id },
      data: { stockQty: newStock },
    });

    await tx.stockAdjustment.create({
      data: {
        id: adjId,
        productId: product.id,
        qtyDelta: input.qtyDelta,
        unitCostMinor: product.costPriceMinor,
        valueMinor: BigInt(valueMinor),
        reason,
        adjustedAt: nowDate,
      },
    });

    if (valueMinor > 0) {
      const lines =
        input.qtyDelta < 0
          ? [
              { accountId: ACCOUNT_IDS.STOCK_ADJUSTMENT, debitMinor: valueMinor, creditMinor: 0 },
              { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: 0, creditMinor: valueMinor },
            ]
          : [
              { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: valueMinor, creditMinor: 0 },
              { accountId: ACCOUNT_IDS.STOCK_ADJUSTMENT, debitMinor: 0, creditMinor: valueMinor },
            ];
      await postJournalEntry(tx, {
        sourceType: 'STOCK_ADJUSTMENT',
        sourceId: adjId,
        entryDate: nowDate.toISOString(),
        description: `Stock adjustment (${input.qtyDelta > 0 ? '+' : ''}${input.qtyDelta} ${product.unit}) — ${product.name}: ${reason}`,
        lines,
      });
    }

    return mapPrismaProduct(updated);
  });
}

// ── Register Shifts (Open / Close / Z-Report) ───────────────────────────────

async function hydrateShift(db: PrismaLike, row: PrismaRegisterShift): Promise<RegisterShift> {
  const shiftId = row.id;
  const openingFloatMinor = Number(row.openingFloatMinor);

  const [saleAgg, payGroups, cashRefundAgg, cashExpenseAgg] = await Promise.all([
    db.sale.aggregate({
      where: { shiftId },
      _count: { _all: true },
      _sum: { totalMinor: true, dueMinor: true },
    }),
    db.salePayment.groupBy({
      by: ['method'],
      where: { shiftId },
      _sum: { amountMinor: true },
    }),
    db.saleReturn.aggregate({
      where: { shiftId, refundMethod: 'CASH' },
      _sum: { totalRefundMinor: true },
    }),
    db.expense.aggregate({
      where: { shiftId, paymentAccountId: ACCOUNT_IDS.CASH },
      _sum: { amountMinor: true },
    }),
  ]);

  const payByMethod = new Map(
    payGroups.map((p) => [p.method as PaymentMethod, Number(p._sum.amountMinor ?? 0n)]),
  );
  const cashSalesMinor = payByMethod.get('CASH') ?? 0;
  const cardSalesMinor = payByMethod.get('CARD') ?? 0;
  const mobileSalesMinor = payByMethod.get('MOBILE_WALLET') ?? 0;
  const bankSalesMinor = payByMethod.get('BANK_TRANSFER') ?? 0;
  const qrSalesMinor = payByMethod.get('QR_PAYMENT') ?? 0;
  const otherSalesMinor = payByMethod.get('OTHER') ?? 0;

  const refundsCashMinor = Number(cashRefundAgg._sum.totalRefundMinor ?? 0n);
  const cashExpensesMinor = Number(cashExpenseAgg._sum.amountMinor ?? 0n);
  const computedExpectedCash =
    openingFloatMinor + cashSalesMinor - refundsCashMinor - cashExpensesMinor;

  const status = row.status as 'OPEN' | 'CLOSED';
  const expectedCashMinor =
    status === 'CLOSED' ? Number(row.expectedCashMinor) : computedExpectedCash;

  return {
    id: shiftId,
    shiftNo: row.shiftNo,
    cashierName: row.cashierName,
    status,
    openingFloatMinor,
    expectedCashMinor,
    countedCashMinor: row.countedCashMinor !== null ? Number(row.countedCashMinor) : null,
    varianceMinor: row.varianceMinor !== null ? Number(row.varianceMinor) : null,
    cashSalesMinor,
    cardSalesMinor,
    mobileSalesMinor,
    bankSalesMinor,
    qrSalesMinor,
    otherSalesMinor,
    creditSalesMinor: Number(saleAgg._sum.dueMinor ?? 0n),
    refundsCashMinor,
    saleCount: saleAgg._count._all,
    totalSalesMinor: Number(saleAgg._sum.totalMinor ?? 0n),
    notes: row.notes,
    openedAt: row.openedAt.toISOString(),
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
  };
}

export async function getActiveShift(): Promise<RegisterShift | null> {
  const db = await getPrisma();
  const row = await db.registerShift.findFirst({
    where: { status: 'OPEN' },
    orderBy: { openedAt: 'desc' },
  });
  return row ? hydrateShift(db, row) : null;
}

export async function listShifts(): Promise<RegisterShift[]> {
  const db = await getPrisma();
  const rows = await db.registerShift.findMany({
    orderBy: { openedAt: 'desc' },
    take: 50,
  });
  const out: RegisterShift[] = [];
  for (const r of rows) {
    out.push(await hydrateShift(db, r));
  }
  return out;
}

export async function openRegisterShift(input: {
  cashierName: string;
  openingFloatMinor: number;
  notes?: string;
}): Promise<RegisterShift> {
  const cashierName = input.cashierName.trim();
  if (!cashierName) throw new AppError('Cashier name is required.');
  if (!Number.isInteger(input.openingFloatMinor) || input.openingFloatMinor < 0) {
    throw new AppError('Opening cash float must be zero or greater.');
  }

  return withPrismaTransaction(async (tx) => {
    const existing = await tx.registerShift.findFirst({
      where: { status: 'OPEN' },
      select: { id: true },
    });
    if (existing) {
      throw new AppError('A register shift is already open. Close it before opening a new one.', 409);
    }

    const id = newId('shift');
    const shiftNo = await nextSequence(tx, 'shift', 'SHF');
    const created = await tx.registerShift.create({
      data: {
        id,
        shiftNo,
        cashierName,
        status: 'OPEN',
        openingFloatMinor: BigInt(input.openingFloatMinor),
        expectedCashMinor: BigInt(input.openingFloatMinor),
        notes: input.notes?.trim() || null,
      },
    });

    return hydrateShift(tx, created);
  });
}

export async function closeRegisterShift(
  shiftId: string,
  input: { countedCashMinor: number; notes?: string },
): Promise<RegisterShift> {
  if (!Number.isInteger(input.countedCashMinor) || input.countedCashMinor < 0) {
    throw new AppError('Counted cash amount must be zero or greater.');
  }

  return withPrismaTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM register_shifts WHERE id = ${shiftId} FOR UPDATE`;
    const row = await tx.registerShift.findUnique({ where: { id: shiftId } });
    if (!row) throw new AppError('Shift not found.', 404);
    if (row.status === 'CLOSED') throw new AppError('Shift is already closed.');

    const hydrated = await hydrateShift(tx, row);
    const expectedCash = hydrated.expectedCashMinor;
    const variance = input.countedCashMinor - expectedCash;
    const nowDate = new Date();

    const updated = await tx.registerShift.update({
      where: { id: shiftId },
      data: {
        status: 'CLOSED',
        expectedCashMinor: BigInt(expectedCash),
        countedCashMinor: BigInt(input.countedCashMinor),
        varianceMinor: BigInt(variance),
        notes: input.notes?.trim() || row.notes,
        closedAt: nowDate,
      },
    });

    if (variance !== 0) {
      const absVar = Math.abs(variance);
      const lines =
        variance < 0
          ? [
              { accountId: ACCOUNT_IDS.CASH_OVER_SHORT, debitMinor: absVar, creditMinor: 0 },
              { accountId: ACCOUNT_IDS.CASH, debitMinor: 0, creditMinor: absVar },
            ]
          : [
              { accountId: ACCOUNT_IDS.CASH, debitMinor: absVar, creditMinor: 0 },
              { accountId: ACCOUNT_IDS.CASH_OVER_SHORT, debitMinor: 0, creditMinor: absVar },
            ];
      await postJournalEntry(tx, {
        sourceType: 'SHIFT_VARIANCE',
        sourceId: shiftId,
        entryDate: nowDate.toISOString(),
        description: `Shift ${hydrated.shiftNo} cash drawer ${variance < 0 ? 'shortage' : 'overage'} (${hydrated.cashierName})`,
        lines,
      });
    }

    return hydrateShift(tx, updated);
  });
}

// ── Customers (AR) ──────────────────────────────────────────────────────────

export async function listCustomers(search?: string): Promise<Customer[]> {
  const db = await getPrisma();
  const where: Prisma.CustomerWhereInput = {};
  if (search?.trim()) {
    const q = search.trim();
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { phone: { contains: q, mode: 'insensitive' } },
      { email: { contains: q, mode: 'insensitive' } },
    ];
  }

  const rows = await db.customer.findMany({
    where,
    include: {
      sales: {
        select: { totalMinor: true, refundedMinor: true, paidMinor: true, dueMinor: true },
      },
    },
    orderBy: { name: 'asc' },
  });

  return rows.map((c) => {
    let totalSalesMinor = 0;
    let totalPaidMinor = 0;
    let dueMinor = 0;
    for (const s of c.sales) {
      totalSalesMinor += Number(s.totalMinor) - Number(s.refundedMinor);
      totalPaidMinor += Number(s.paidMinor);
      dueMinor += Number(s.dueMinor);
    }
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      email: c.email,
      address: c.address,
      notes: c.notes,
      active: c.active,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
      rewardPoints: c.rewardPoints,
      lifetimeEarnedPoints: c.lifetimeEarnedPoints,
      lifetimeRedeemedPoints: c.lifetimeRedeemedPoints,
      saleCount: c.sales.length,
      totalSalesMinor,
      totalPaidMinor,
      dueMinor,
    };
  });
}

export async function createCustomer(input: {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
}): Promise<Customer> {
  const name = input.name.trim();
  if (!name) throw new AppError('Customer name is required.');
  const db = await getPrisma();
  const created = await db.customer.create({
    data: {
      id: newId('cust'),
      name,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
      active: true,
    },
  });
  return {
    id: created.id,
    name: created.name,
    phone: created.phone,
    email: created.email,
    address: created.address,
    notes: created.notes,
    active: created.active,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
    rewardPoints: created.rewardPoints,
    lifetimeEarnedPoints: created.lifetimeEarnedPoints,
    lifetimeRedeemedPoints: created.lifetimeRedeemedPoints,
    totalSalesMinor: 0,
    totalPaidMinor: 0,
    dueMinor: 0,
    saleCount: 0,
  };
}

// ── POS Sales, Due Collection & Returns ─────────────────────────────────────

type PrismaSaleWithRelations = Prisma.SaleGetPayload<{
  include: {
    items: true;
    payments: {
      include: { paymentAccount: { select: { name: true } } };
    };
  };
}>;

const SALE_INCLUDE = {
  items: true,
  payments: {
    include: { paymentAccount: { select: { name: true } } },
    orderBy: { paidAt: 'asc' as const },
  },
} satisfies Prisma.SaleInclude;

function mapPrismaSale(row: PrismaSaleWithRelations): Sale {
  return {
    id: row.id,
    receiptNo: row.receiptNo,
    shiftId: row.shiftId,
    customerId: row.customerId,
    customerName: row.customerName,
    status: row.status as SaleStatus,
    subtotalMinor: Number(row.subtotalMinor),
    discountMinor: Number(row.discountMinor),
    taxRate: row.taxRate,
    taxMinor: Number(row.taxMinor),
    totalMinor: Number(row.totalMinor),
    paidMinor: Number(row.paidMinor),
    dueMinor: Number(row.dueMinor),
    refundedMinor: Number(row.refundedMinor),
    costMinor: Number(row.costMinor),
    revenueAccountId: row.revenueAccountId,
    discountAccountId: row.discountAccountId,
    pointsEarned: row.pointsEarned,
    pointsRedeemed: row.pointsRedeemed,
    pointsDiscountMinor: Number(row.pointsDiscountMinor),
    notes: row.notes,
    soldAt: row.soldAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    items: row.items.map(
      (i): SaleItem => ({
        id: i.id,
        saleId: i.saleId,
        productId: i.productId,
        productName: i.productName,
        sku: i.sku,
        quantity: i.quantity,
        returnedQty: i.returnedQty,
        unitPriceMinor: Number(i.unitPriceMinor),
        costPriceMinor: Number(i.costPriceMinor),
        lineDiscountMinor: Number(i.lineDiscountMinor),
        lineTotalMinor: Number(i.lineTotalMinor),
      }),
    ),
    payments: row.payments.map(
      (p): SalePayment => ({
        id: p.id,
        saleId: p.saleId,
        method: p.method as PaymentMethod,
        paymentAccountId: p.paymentAccountId,
        paymentAccountName: p.paymentAccount?.name,
        amountMinor: Number(p.amountMinor),
        tenderedMinor: Number(p.tenderedMinor),
        changeMinor: Number(p.changeMinor),
        reference: p.reference,
        paidAt: p.paidAt.toISOString(),
      }),
    ),
  };
}

export async function listSales(query?: {
  search?: string;
  status?: string;
  customerId?: string;
}): Promise<Sale[]> {
  const db = await getPrisma();
  const rows = await db.sale.findMany({
    include: SALE_INCLUDE,
    orderBy: [{ soldAt: 'desc' }, { createdAt: 'desc' }],
    take: 100,
  });

  let sales = rows.map(mapPrismaSale);
  if (query?.customerId) sales = sales.filter((s) => s.customerId === query.customerId);
  if (query?.status && query.status !== 'ALL') sales = sales.filter((s) => s.status === query.status);
  if (query?.search?.trim()) {
    const q = query.search.trim().toLowerCase();
    sales = sales.filter(
      (s) =>
        s.receiptNo.toLowerCase().includes(q) ||
        s.customerName.toLowerCase().includes(q) ||
        s.items.some((i) => i.productName.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q)),
    );
  }
  return sales;
}

interface SaleListQuery {
  search?: string;
  status?: string;
  customerId?: string;
}

function buildSaleWhere(query?: SaleListQuery): Prisma.SaleWhereInput {
  const where: Prisma.SaleWhereInput = {};
  if (query?.customerId) where.customerId = query.customerId;
  if (query?.status && query.status !== 'ALL') where.status = query.status;
  if (query?.search?.trim()) {
    const q = query.search.trim();
    where.OR = [
      { receiptNo: { contains: q, mode: 'insensitive' } },
      { customerName: { contains: q, mode: 'insensitive' } },
      {
        items: {
          some: {
            OR: [
              { productName: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
      },
    ];
  }
  return where;
}

/**
 * Server-side paginated sales listing. Filters run in SQL, so `total` reflects
 * the full match set rather than just the current page.
 */
export async function listSalesPage(
  query?: SaleListQuery & { page?: number; limit?: number },
): Promise<Paginated<Sale>> {
  const db = await getPrisma();
  const where = buildSaleWhere(query);
  const { page: requestedPage, limit } = resolvePaging(query?.page, query?.limit);
  const total = await db.sale.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, pageCount);

  const rows = await db.sale.findMany({
    where,
    include: SALE_INCLUDE,
    orderBy: [{ soldAt: 'desc' }, { createdAt: 'desc' }],
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items: rows.map(mapPrismaSale), total, page, limit, pageCount };
}

export async function getSaleById(saleId: string): Promise<Sale> {
  const db = await getPrisma();
  const row = await db.sale.findUnique({
    where: { id: saleId },
    include: SALE_INCLUDE,
  });
  if (!row) throw new AppError('Sale receipt not found.', 404);
  return mapPrismaSale(row);
}

export async function createPosSale(input: {
  customerId?: string | null;
  orderDiscountMinor?: number;
  redeemPoints?: number;
  taxRate?: number;
  notes?: string;
  items: Array<{
    productId: string;
    quantity: number;
    unitPriceMinor?: number;
    lineDiscountMinor?: number;
  }>;
  payments: Array<{
    method: PaymentMethod;
    paymentAccountId?: string;
    amountMinor: number;
    tenderedMinor?: number;
    reference?: string;
  }>;
}): Promise<Sale> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError('Add at least one item to complete a sale.');
  }

  return withPrismaTransaction(async (tx) => {
    const storeConfig = (await tx.storeSetting.findUnique({
      where: { id: 1 },
      select: {
        invoicePrefix: true,
        requireOpenShift: true,
        allowNegativeStock: true,
        loyaltyEnabled: true,
        loyaltyEarnSpendMinor: true,
        loyaltyPointValueMinor: true,
        loyaltyMinRedeemPoints: true,
      },
    })) ?? {
      invoicePrefix: 'POS',
      requireOpenShift: false,
      allowNegativeStock: false,
      loyaltyEnabled: true,
      loyaltyEarnSpendMinor: 10000n,
      loyaltyPointValueMinor: 100n,
      loyaltyMinRedeemPoints: 10,
    };

    const activeShift = await tx.registerShift.findFirst({
      where: { status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
      select: { id: true },
    });
    const activeShiftId = activeShift?.id ?? null;
    if (storeConfig.requireOpenShift && !activeShiftId) {
      throw new AppError(
        'An open register shift is required by business settings. Open a shift in Register Shifts before checking out.',
        400,
      );
    }

    let customerId: string | null = null;
    let customerName = 'Walk-in Customer';
    let customerRewardPoints = 0;
    if (input.customerId) {
      await tx.$queryRaw`SELECT id FROM customers WHERE id = ${input.customerId} FOR UPDATE`;
      const cust = await tx.customer.findUnique({
        where: { id: input.customerId },
        select: { id: true, name: true, rewardPoints: true },
      });
      if (!cust) throw new AppError('Selected customer does not exist.', 404);
      customerId = cust.id;
      customerName = cust.name;
      customerRewardPoints = cust.rewardPoints;
    }

    const requestedRedeem = Math.max(0, Math.floor(Number(input.redeemPoints ?? 0) || 0));
    if (requestedRedeem > 0) {
      if (!customerId) {
        throw new AppError('Select a registered customer to redeem reward points.', 400);
      }
      if (!storeConfig.loyaltyEnabled) {
        throw new AppError('Reward points loyalty program is currently disabled in Business Settings.', 400);
      }
      if (requestedRedeem < storeConfig.loyaltyMinRedeemPoints) {
        throw new AppError(
          `Minimum redemption is ${storeConfig.loyaltyMinRedeemPoints} reward points.`,
          400,
        );
      }
      if (requestedRedeem > customerRewardPoints) {
        throw new AppError(
          `Customer only has ${customerRewardPoints} reward points available.`,
          400,
        );
      }
    }

    const requestedByProduct = new Map<string, number>();
    for (const raw of input.items) {
      if (!Number.isInteger(raw.quantity) || raw.quantity <= 0) {
        throw new AppError('Item quantity must be a positive integer.');
      }
      requestedByProduct.set(raw.productId, (requestedByProduct.get(raw.productId) ?? 0) + raw.quantity);
    }

    let grossSubtotal = 0;
    let lineDiscountSum = 0;
    let totalCostMinor = 0;
    const preparedItems: Array<{
      productId: string;
      productName: string;
      sku: string;
      quantity: number;
      unitPriceMinor: number;
      costPriceMinor: number;
      lineDiscountMinor: number;
      lineTotalMinor: number;
    }> = [];

    for (const raw of input.items) {
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${raw.productId} FOR UPDATE`;
      const prodRow = await tx.product.findUnique({ where: { id: raw.productId } });
      if (!prodRow) throw new AppError('One of the products in the cart no longer exists.', 404);
      const prod = mapPrismaProduct(prodRow);
      const totalReq = requestedByProduct.get(prod.id) ?? raw.quantity;
      if (!storeConfig.allowNegativeStock && prod.stockQty < totalReq) {
        throw new AppError(
          `Insufficient stock for ${prod.name} (available: ${prod.stockQty}, requested: ${totalReq}).`,
        );
      }

      const unitPrice = raw.unitPriceMinor !== undefined ? raw.unitPriceMinor : prod.salePriceMinor;
      if (!Number.isInteger(unitPrice) || unitPrice < 0) {
        throw new AppError('Unit price must be a non-negative integer.');
      }
      const lineGross = unitPrice * raw.quantity;
      const lineDisc = Math.min(Math.max(0, Math.round(raw.lineDiscountMinor ?? 0)), lineGross);
      const lineTotal = lineGross - lineDisc;

      grossSubtotal += lineGross;
      lineDiscountSum += lineDisc;
      totalCostMinor += prod.costPriceMinor * raw.quantity;

      preparedItems.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: raw.quantity,
        unitPriceMinor: unitPrice,
        costPriceMinor: prod.costPriceMinor,
        lineDiscountMinor: lineDisc,
        lineTotalMinor: lineTotal,
      });
    }

    const orderDisc = Math.min(
      Math.max(0, Math.round(input.orderDiscountMinor ?? 0)),
      Math.max(0, grossSubtotal - lineDiscountSum),
    );
    const maxDiscountableForPoints = Math.max(0, grossSubtotal - lineDiscountSum - orderDisc);
    const pointValueMinor = Number(storeConfig.loyaltyPointValueMinor);
    const maxUsablePoints =
      pointValueMinor > 0 ? Math.floor(maxDiscountableForPoints / pointValueMinor) : 0;
    const pointsRedeemed = requestedRedeem > 0 ? Math.min(requestedRedeem, maxUsablePoints) : 0;
    const pointsDiscountMinor = pointsRedeemed * pointValueMinor;

    const totalDiscount = lineDiscountSum + orderDisc + pointsDiscountMinor;
    const taxable = Math.max(0, grossSubtotal - totalDiscount);
    const taxRate = Math.max(0, Math.min(100, Math.round(input.taxRate ?? 0)));
    const taxMinor = Math.round((taxable * taxRate) / 100);
    const totalMinor = taxable + taxMinor;

    const earnSpendMinor = Number(storeConfig.loyaltyEarnSpendMinor);
    const pointsEarned =
      customerId && storeConfig.loyaltyEnabled && earnSpendMinor > 0
        ? Math.floor(totalMinor / earnSpendMinor)
        : 0;

    const validPayments = (input.payments ?? []).filter((p) => p.amountMinor > 0);
    const paidMinor = validPayments.reduce((s, p) => s + p.amountMinor, 0);
    if (paidMinor > totalMinor) {
      throw new AppError('Applied payment total cannot exceed the receipt total.');
    }
    const dueMinor = totalMinor - paidMinor;
    if (dueMinor > 0 && !customerId) {
      throw new AppError('Select a customer account to record a credit / due sale.');
    }

    const status: SaleStatus =
      dueMinor === 0 ? 'PAID' : paidMinor > 0 ? 'PARTIALLY_PAID' : 'DUE';

    const saleId = newId('sale');
    const receiptNo = await nextSequence(tx, 'sale', storeConfig.invoicePrefix || 'POS');
    const nowDate = new Date();

    const paymentJournalDebits = new Map<string, number>();
    const paymentCreateInputs = validPayments.map((p) => {
      const accountId =
        p.paymentAccountId || DEFAULT_PAYMENT_ACCOUNT_ID[p.method] || ACCOUNT_IDS.CASH;
      const tendered =
        p.tenderedMinor && p.tenderedMinor >= p.amountMinor ? p.tenderedMinor : p.amountMinor;
      const change = p.method === 'CASH' ? Math.max(0, tendered - p.amountMinor) : 0;
      paymentJournalDebits.set(accountId, (paymentJournalDebits.get(accountId) ?? 0) + p.amountMinor);
      return {
        id: newId('sp'),
        shiftId: activeShiftId,
        method: p.method,
        paymentAccountId: accountId,
        amountMinor: BigInt(p.amountMinor),
        tenderedMinor: BigInt(tendered),
        changeMinor: BigInt(change),
        reference: p.reference?.trim() || null,
        isDueCollection: false,
        paidAt: nowDate,
      };
    });

    const createdSale = await tx.sale.create({
      data: {
        id: saleId,
        receiptNo,
        shiftId: activeShiftId,
        customerId,
        customerName,
        status,
        subtotalMinor: BigInt(grossSubtotal),
        discountMinor: BigInt(totalDiscount),
        taxRate,
        taxMinor: BigInt(taxMinor),
        totalMinor: BigInt(totalMinor),
        paidMinor: BigInt(paidMinor),
        dueMinor: BigInt(dueMinor),
        refundedMinor: 0n,
        costMinor: BigInt(totalCostMinor),
        revenueAccountId: ACCOUNT_IDS.SALES_REVENUE,
        discountAccountId: ACCOUNT_IDS.SALES_DISCOUNTS,
        pointsEarned,
        pointsRedeemed,
        pointsDiscountMinor: BigInt(pointsDiscountMinor),
        notes: input.notes?.trim() || null,
        soldAt: nowDate,
        createdAt: nowDate,
        items: {
          create: preparedItems.map((item) => ({
            id: newId('si'),
            productId: item.productId,
            productName: item.productName,
            sku: item.sku,
            quantity: item.quantity,
            returnedQty: 0,
            unitPriceMinor: BigInt(item.unitPriceMinor),
            costPriceMinor: BigInt(item.costPriceMinor),
            lineDiscountMinor: BigInt(item.lineDiscountMinor),
            lineTotalMinor: BigInt(item.lineTotalMinor),
          })),
        },
        payments: {
          create: paymentCreateInputs,
        },
      },
      include: SALE_INCLUDE,
    });

    for (const item of preparedItems) {
      await tx.product.update({
        where: { id: item.productId },
        data: { stockQty: { decrement: item.quantity } },
      });
    }

    if (customerId && (pointsRedeemed > 0 || pointsEarned > 0)) {
      const balAfterRedeem = customerRewardPoints - pointsRedeemed;
      const balAfterEarn = balAfterRedeem + pointsEarned;

      await tx.customer.update({
        where: { id: customerId },
        data: {
          rewardPoints: balAfterEarn,
          ...(pointsRedeemed > 0
            ? { lifetimeRedeemedPoints: { increment: pointsRedeemed } }
            : {}),
          ...(pointsEarned > 0 ? { lifetimeEarnedPoints: { increment: pointsEarned } } : {}),
        },
      });

      if (pointsRedeemed > 0) {
        await tx.rewardPointTransaction.create({
          data: {
            id: newId('rpt'),
            customerId,
            saleId,
            type: 'REDEEM',
            pointsDelta: -pointsRedeemed,
            balanceAfter: balAfterRedeem,
            valueMinor: BigInt(pointsDiscountMinor),
            note: `Redeemed ${pointsRedeemed} pts on ${receiptNo}`,
            createdAt: nowDate,
          },
        });
      }

      if (pointsEarned > 0) {
        await tx.rewardPointTransaction.create({
          data: {
            id: newId('rpt'),
            customerId,
            saleId,
            type: 'EARN',
            pointsDelta: pointsEarned,
            balanceAfter: balAfterEarn,
            valueMinor: BigInt(totalMinor),
            note: `Earned ${pointsEarned} pts from ${receiptNo}`,
            createdAt: nowDate,
          },
        });
      }
    }

    const journalLines: Array<{ accountId: string; debitMinor: number; creditMinor: number }> = [];
    for (const [accountId, amt] of paymentJournalDebits.entries()) {
      journalLines.push({ accountId, debitMinor: amt, creditMinor: 0 });
    }
    if (dueMinor > 0) {
      journalLines.push({
        accountId: ACCOUNT_IDS.ACCOUNTS_RECEIVABLE,
        debitMinor: dueMinor,
        creditMinor: 0,
      });
    }
    if (totalDiscount > 0) {
      journalLines.push({
        accountId: ACCOUNT_IDS.SALES_DISCOUNTS,
        debitMinor: totalDiscount,
        creditMinor: 0,
      });
    }
    if (grossSubtotal > 0) {
      journalLines.push({
        accountId: ACCOUNT_IDS.SALES_REVENUE,
        debitMinor: 0,
        creditMinor: grossSubtotal,
      });
    }
    if (taxMinor > 0) {
      journalLines.push({
        accountId: ACCOUNT_IDS.VAT_PAYABLE,
        debitMinor: 0,
        creditMinor: taxMinor,
      });
    }
    if (totalCostMinor > 0) {
      journalLines.push({
        accountId: ACCOUNT_IDS.COGS,
        debitMinor: totalCostMinor,
        creditMinor: 0,
      });
      journalLines.push({
        accountId: ACCOUNT_IDS.INVENTORY,
        debitMinor: 0,
        creditMinor: totalCostMinor,
      });
    }

    await postJournalEntry(tx, {
      sourceType: 'SALE',
      sourceId: saleId,
      entryDate: nowDate.toISOString(),
      description: `POS Sale ${receiptNo} (${customerName})`,
      lines: journalLines,
    });

    return mapPrismaSale(createdSale);
  });
}

export async function collectSaleDuePayment(
  saleId: string,
  input: {
    amountMinor: number;
    method: PaymentMethod;
    paymentAccountId?: string;
    reference?: string;
  },
): Promise<Sale> {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new AppError('Payment amount must be greater than zero.');
  }

  return withPrismaTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM sales WHERE id = ${saleId} FOR UPDATE`;
    const saleRow = await tx.sale.findUnique({
      where: { id: saleId },
      include: SALE_INCLUDE,
    });
    if (!saleRow) throw new AppError('Sale not found.', 404);
    const sale = mapPrismaSale(saleRow);

    if (sale.dueMinor <= 0) throw new AppError('This sale has no remaining due balance.');
    if (input.amountMinor > sale.dueMinor) {
      throw new AppError('Payment amount exceeds the remaining due balance.');
    }

    const activeShift = await tx.registerShift.findFirst({
      where: { status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
      select: { id: true },
    });

    const paymentId = newId('sp');
    const accountId =
      input.paymentAccountId || DEFAULT_PAYMENT_ACCOUNT_ID[input.method] || ACCOUNT_IDS.CASH;
    const nowDate = new Date();

    await tx.salePayment.create({
      data: {
        id: paymentId,
        saleId: sale.id,
        shiftId: activeShift?.id ?? null,
        method: input.method,
        paymentAccountId: accountId,
        amountMinor: BigInt(input.amountMinor),
        tenderedMinor: BigInt(input.amountMinor),
        changeMinor: 0n,
        reference: input.reference?.trim() || null,
        isDueCollection: true,
        paidAt: nowDate,
      },
    });

    const newPaid = sale.paidMinor + input.amountMinor;
    const newDue = sale.dueMinor - input.amountMinor;
    const newStatus: SaleStatus =
      sale.refundedMinor > 0 ? sale.status : newDue === 0 ? 'PAID' : 'PARTIALLY_PAID';

    const updated = await tx.sale.update({
      where: { id: sale.id },
      data: {
        paidMinor: BigInt(newPaid),
        dueMinor: BigInt(newDue),
        status: newStatus,
      },
      include: SALE_INCLUDE,
    });

    await postJournalEntry(tx, {
      sourceType: 'CUSTOMER_PAYMENT',
      sourceId: paymentId,
      entryDate: nowDate.toISOString(),
      description: `Due payment for ${sale.receiptNo} (${sale.customerName})`,
      lines: [
        { accountId, debitMinor: input.amountMinor, creditMinor: 0 },
        { accountId: ACCOUNT_IDS.ACCOUNTS_RECEIVABLE, debitMinor: 0, creditMinor: input.amountMinor },
      ],
    });

    return mapPrismaSale(updated);
  });
}

export async function createSaleReturn(
  saleId: string,
  input: {
    items: Array<{ saleItemId: string; quantity: number }>;
    refundMethod: PaymentMethod | 'AR_CREDIT';
    refundAccountId?: string;
    reason?: string;
  },
): Promise<Sale> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError('Select at least one item to return.');
  }

  return withPrismaTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM sales WHERE id = ${saleId} FOR UPDATE`;
    const saleRow = await tx.sale.findUnique({
      where: { id: saleId },
      include: SALE_INCLUDE,
    });
    if (!saleRow) throw new AppError('Sale not found.', 404);
    const sale = mapPrismaSale(saleRow);

    const activeShift = await tx.registerShift.findFirst({
      where: { status: 'OPEN' },
      orderBy: { openedAt: 'desc' },
      select: { id: true },
    });

    const saleNetAfterLineDisc = sale.items.reduce((s, i) => s + i.lineTotalMinor, 0);
    const totalLineDiscounts = sale.items.reduce((s, i) => s + i.lineDiscountMinor, 0);
    const orderDiscount = Math.max(0, sale.discountMinor - totalLineDiscounts);

    let returnMerchandiseMinor = 0;
    let returnCostMinor = 0;
    const itemUpdates: Array<{ saleItemId: string; productId: string; qty: number }> = [];

    for (const reqItem of input.items) {
      if (!Number.isInteger(reqItem.quantity) || reqItem.quantity <= 0) {
        throw new AppError('Return quantity must be a positive integer.');
      }
      const line = sale.items.find((i) => i.id === reqItem.saleItemId);
      if (!line) throw new AppError('Returned line item does not belong to this sale.');
      const remaining = line.quantity - line.returnedQty;
      if (reqItem.quantity > remaining) {
        throw new AppError(
          `Cannot return ${reqItem.quantity} of ${line.productName} (max returnable: ${remaining}).`,
        );
      }

      const itemGross = line.unitPriceMinor * reqItem.quantity;
      const itemLineDisc = Math.round((line.lineDiscountMinor * reqItem.quantity) / line.quantity);
      const itemNet = Math.max(0, itemGross - itemLineDisc);
      const propOrderDisc =
        saleNetAfterLineDisc > 0 ? Math.round((orderDiscount * itemNet) / saleNetAfterLineDisc) : 0;
      returnMerchandiseMinor += Math.max(0, itemNet - propOrderDisc);
      returnCostMinor += line.costPriceMinor * reqItem.quantity;
      itemUpdates.push({ saleItemId: line.id, productId: line.productId, qty: reqItem.quantity });
    }

    let returnTaxMinor = Math.round((returnMerchandiseMinor * sale.taxRate) / 100);
    let totalRefundMinor = returnMerchandiseMinor + returnTaxMinor;

    const maxRefundable = Math.max(0, sale.totalMinor - sale.refundedMinor);
    if (totalRefundMinor > maxRefundable) {
      const diff = totalRefundMinor - maxRefundable;
      if (returnTaxMinor >= diff) {
        returnTaxMinor -= diff;
      } else {
        const rem = diff - returnTaxMinor;
        returnTaxMinor = 0;
        returnMerchandiseMinor = Math.max(0, returnMerchandiseMinor - rem);
      }
      totalRefundMinor = returnMerchandiseMinor + returnTaxMinor;
    }

    let refundAccountId: string;
    if (input.refundMethod === 'AR_CREDIT') {
      if (totalRefundMinor > sale.dueMinor) {
        throw new AppError(
          'Return value exceeds the unpaid due balance. Choose a cash/bank refund method instead.',
        );
      }
      refundAccountId = ACCOUNT_IDS.ACCOUNTS_RECEIVABLE;
    } else {
      refundAccountId =
        input.refundAccountId || DEFAULT_PAYMENT_ACCOUNT_ID[input.refundMethod] || ACCOUNT_IDS.CASH;
    }

    const nowDate = new Date();
    const returnId = newId('ret');
    const returnNo = await nextSequence(tx, 'saleReturn', 'RET');

    await tx.saleReturn.create({
      data: {
        id: returnId,
        returnNo,
        saleId: sale.id,
        shiftId: activeShift?.id ?? null,
        refundMethod: input.refundMethod,
        refundAccountId,
        subtotalMinor: BigInt(returnMerchandiseMinor),
        taxMinor: BigInt(returnTaxMinor),
        totalRefundMinor: BigInt(totalRefundMinor),
        costRestoredMinor: BigInt(returnCostMinor),
        reason: input.reason?.trim() || 'Customer return',
        returnedAt: nowDate,
      },
    });

    for (const u of itemUpdates) {
      await tx.saleItem.update({
        where: { id: u.saleItemId },
        data: { returnedQty: { increment: u.qty } },
      });
      await tx.product.update({
        where: { id: u.productId },
        data: { stockQty: { increment: u.qty } },
      });
    }

    const newRefunded = sale.refundedMinor + totalRefundMinor;
    const newDue =
      input.refundMethod === 'AR_CREDIT'
        ? Math.max(0, sale.dueMinor - totalRefundMinor)
        : sale.dueMinor;
    const allReturned = sale.items.every((i) => {
      const delta = itemUpdates.find((u) => u.saleItemId === i.id)?.qty ?? 0;
      return i.returnedQty + delta >= i.quantity;
    });
    const newStatus: SaleStatus = allReturned ? 'REFUNDED' : 'PARTIALLY_REFUNDED';

    const updated = await tx.sale.update({
      where: { id: sale.id },
      data: {
        refundedMinor: BigInt(newRefunded),
        dueMinor: BigInt(newDue),
        status: newStatus,
      },
      include: SALE_INCLUDE,
    });

    const lines: Array<{ accountId: string; debitMinor: number; creditMinor: number }> = [];
    if (returnMerchandiseMinor > 0) {
      lines.push({
        accountId: ACCOUNT_IDS.SALES_RETURNS,
        debitMinor: returnMerchandiseMinor,
        creditMinor: 0,
      });
    }
    if (returnTaxMinor > 0) {
      lines.push({ accountId: ACCOUNT_IDS.VAT_PAYABLE, debitMinor: returnTaxMinor, creditMinor: 0 });
    }
    if (totalRefundMinor > 0) {
      lines.push({ accountId: refundAccountId, debitMinor: 0, creditMinor: totalRefundMinor });
    }
    if (returnCostMinor > 0) {
      lines.push({ accountId: ACCOUNT_IDS.INVENTORY, debitMinor: returnCostMinor, creditMinor: 0 });
      lines.push({ accountId: ACCOUNT_IDS.COGS, debitMinor: 0, creditMinor: returnCostMinor });
    }

    await postJournalEntry(tx, {
      sourceType: 'SALE_RETURN',
      sourceId: returnId,
      entryDate: nowDate.toISOString(),
      description: `Sale Return ${returnNo} for ${sale.receiptNo} (${sale.customerName})`,
      lines,
    });

    if (sale.customerId && sale.pointsEarned > 0 && sale.totalMinor > 0 && totalRefundMinor > 0) {
      await tx.$queryRaw`SELECT id FROM customers WHERE id = ${sale.customerId} FOR UPDATE`;
      const cust = await tx.customer.findUnique({
        where: { id: sale.customerId },
        select: { id: true, rewardPoints: true },
      });
      if (cust && cust.rewardPoints > 0) {
        const rawReverse = Math.round((sale.pointsEarned * totalRefundMinor) / sale.totalMinor);
        const pointsToReverse = Math.min(cust.rewardPoints, rawReverse);
        if (pointsToReverse > 0) {
          const nextBalance = cust.rewardPoints - pointsToReverse;
          await tx.customer.update({
            where: { id: cust.id },
            data: { rewardPoints: nextBalance },
          });
          await tx.rewardPointTransaction.create({
            data: {
              id: newId('rpt'),
              customerId: cust.id,
              saleId: sale.id,
              type: 'RETURN_REVERSAL',
              pointsDelta: -pointsToReverse,
              balanceAfter: nextBalance,
              valueMinor: BigInt(totalRefundMinor),
              note: `Points reversed for ${returnNo} (${sale.receiptNo})`,
              createdAt: nowDate,
            },
          });
        }
      }
    }

    return mapPrismaSale(updated);
  });
}

// ── Suppliers & Inventory Purchases (Stock-In) ──────────────────────────────

export async function listSuppliers(): Promise<Supplier[]> {
  const db = await getPrisma();
  const rows = await db.supplier.findMany({
    include: {
      purchases: {
        select: { totalMinor: true, paidMinor: true, dueMinor: true },
      },
    },
    orderBy: { name: 'asc' },
  });

  return rows.map((s) => {
    let totalPurchasesMinor = 0;
    let totalPaidMinor = 0;
    let payableMinor = 0;
    for (const p of s.purchases) {
      totalPurchasesMinor += Number(p.totalMinor);
      totalPaidMinor += Number(p.paidMinor);
      payableMinor += Number(p.dueMinor);
    }
    return {
      id: s.id,
      name: s.name,
      contactName: s.contactName,
      phone: s.phone,
      email: s.email,
      address: s.address,
      notes: s.notes,
      active: s.active,
      createdAt: s.createdAt.toISOString(),
      updatedAt: s.updatedAt.toISOString(),
      purchaseCount: s.purchases.length,
      totalPurchasesMinor,
      totalPaidMinor,
      payableMinor,
    };
  });
}

export async function createSupplier(input: {
  name: string;
  contactName?: string;
  phone?: string;
  email?: string;
  address?: string;
  notes?: string;
}): Promise<Supplier> {
  const name = input.name.trim();
  if (!name) throw new AppError('Supplier name is required.');
  const db = await getPrisma();
  const created = await db.supplier.create({
    data: {
      id: newId('sup'),
      name,
      contactName: input.contactName?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
      active: true,
    },
  });
  return {
    id: created.id,
    name: created.name,
    contactName: created.contactName,
    phone: created.phone,
    email: created.email,
    address: created.address,
    notes: created.notes,
    active: created.active,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
    totalPurchasesMinor: 0,
    totalPaidMinor: 0,
    payableMinor: 0,
    purchaseCount: 0,
  };
}

type PrismaPurchaseWithItems = Prisma.PurchaseGetPayload<{ include: { items: true } }>;

function mapPrismaPurchase(row: PrismaPurchaseWithItems): Purchase {
  return {
    id: row.id,
    referenceNo: row.referenceNo,
    supplierId: row.supplierId,
    supplierName: row.supplierName,
    status: row.status as 'PAID' | 'PARTIALLY_PAID' | 'DUE',
    totalMinor: Number(row.totalMinor),
    paidMinor: Number(row.paidMinor),
    dueMinor: Number(row.dueMinor),
    paymentAccountId: row.paymentAccountId,
    notes: row.notes,
    purchasedAt: row.purchasedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    items: row.items.map(
      (i): PurchaseItem => ({
        id: i.id,
        purchaseId: i.purchaseId,
        productId: i.productId,
        productName: i.productName,
        sku: i.sku,
        quantity: i.quantity,
        unitCostMinor: Number(i.unitCostMinor),
        lineTotalMinor: Number(i.lineTotalMinor),
      }),
    ),
  };
}

const PURCHASE_DETAIL_INCLUDE = {
  items: true,
  paymentAccount: { select: { code: true, name: true } },
  supplier: {
    select: {
      id: true,
      name: true,
      contactName: true,
      phone: true,
      email: true,
      address: true,
    },
  },
  supplierPayments: {
    include: {
      paymentAccount: { select: { code: true, name: true } },
    },
    orderBy: { paidAt: 'asc' },
  },
} satisfies Prisma.PurchaseInclude;

type PrismaPurchaseDetail = Prisma.PurchaseGetPayload<{ include: typeof PURCHASE_DETAIL_INCLUDE }>;

function mapPrismaPurchaseDetail(row: PrismaPurchaseDetail): Purchase {
  const base = mapPrismaPurchase(row);
  const subsequentPaidMinor = row.supplierPayments.reduce(
    (sum, p) => sum + Number(p.amountMinor),
    0,
  );
  const initialPaidMinor = Math.max(0, Number(row.paidMinor) - subsequentPaidMinor);
  const payments: PurchasePayment[] = [];

  if (initialPaidMinor > 0) {
    payments.push({
      id: `init_${row.id}`,
      purchaseId: row.id,
      paymentAccountId: row.paymentAccountId,
      paymentAccountCode: row.paymentAccount?.code ?? null,
      paymentAccountName: row.paymentAccount?.name ?? null,
      amountMinor: initialPaidMinor,
      reference: row.referenceNo,
      note: 'Initial payment at purchase',
      paidAt: row.purchasedAt.toISOString(),
      isInitial: true,
    });
  }

  for (const sp of row.supplierPayments) {
    payments.push({
      id: sp.id,
      purchaseId: row.id,
      paymentAccountId: sp.paymentAccountId,
      paymentAccountCode: sp.paymentAccount?.code ?? null,
      paymentAccountName: sp.paymentAccount?.name ?? null,
      amountMinor: Number(sp.amountMinor),
      reference: sp.reference,
      note: sp.note,
      paidAt: sp.paidAt.toISOString(),
      isInitial: false,
    });
  }

  return {
    ...base,
    paymentAccountCode: row.paymentAccount?.code ?? null,
    paymentAccountName: row.paymentAccount?.name ?? null,
    supplierContactName: row.supplier?.contactName ?? null,
    supplierPhone: row.supplier?.phone ?? null,
    supplierEmail: row.supplier?.email ?? null,
    supplierAddress: row.supplier?.address ?? null,
    payments,
  };
}

export async function listPurchases(): Promise<Purchase[]> {
  const db = await getPrisma();
  const rows = await db.purchase.findMany({
    include: { items: true },
    orderBy: [{ purchasedAt: 'desc' }, { createdAt: 'desc' }],
    take: 100,
  });
  return rows.map(mapPrismaPurchase);
}

export async function getPurchaseById(purchaseId: string): Promise<Purchase> {
  const db = await getPrisma();
  const row = await db.purchase.findUnique({
    where: { id: purchaseId },
    include: PURCHASE_DETAIL_INCLUDE,
  });
  if (!row) {
    throw new AppError('Purchase order not found.', 404);
  }
  return mapPrismaPurchaseDetail(row);
}

export async function createPurchase(input: {
  supplierId?: string | null;
  paidMinor: number;
  paymentAccountId?: string;
  notes?: string;
  purchasedAt?: string;
  items: Array<{ productId: string; quantity: number; unitCostMinor: number }>;
}): Promise<Purchase> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new AppError('Add at least one item to record a purchase.');
  }
  if (!Number.isInteger(input.paidMinor) || input.paidMinor < 0) {
    throw new AppError('Paid amount must be zero or greater.');
  }

  return withPrismaTransaction(async (tx) => {
    let supplierId: string | null = null;
    let supplierName = 'Direct Supplier';
    if (input.supplierId) {
      const sup = await tx.supplier.findUnique({
        where: { id: input.supplierId },
        select: { id: true, name: true },
      });
      if (!sup) throw new AppError('Supplier not found.', 404);
      supplierId = sup.id;
      supplierName = sup.name;
    }

    let totalMinor = 0;
    const prepared: Array<{
      productId: string;
      productName: string;
      sku: string;
      quantity: number;
      unitCostMinor: number;
      lineTotalMinor: number;
      oldStock: number;
      oldCost: number;
    }> = [];

    for (const raw of input.items) {
      if (!Number.isInteger(raw.quantity) || raw.quantity <= 0) {
        throw new AppError('Purchase quantity must be a positive integer.');
      }
      if (!Number.isInteger(raw.unitCostMinor) || raw.unitCostMinor < 0) {
        throw new AppError('Unit cost must be a non-negative integer.');
      }
      await tx.$queryRaw`SELECT id FROM products WHERE id = ${raw.productId} FOR UPDATE`;
      const prodRow = await tx.product.findUnique({ where: { id: raw.productId } });
      if (!prodRow) throw new AppError('Product not found.', 404);
      const prod = mapPrismaProduct(prodRow);
      const lineTotal = raw.quantity * raw.unitCostMinor;
      totalMinor += lineTotal;
      prepared.push({
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        quantity: raw.quantity,
        unitCostMinor: raw.unitCostMinor,
        lineTotalMinor: lineTotal,
        oldStock: prod.stockQty,
        oldCost: prod.costPriceMinor,
      });
    }

    if (input.paidMinor > totalMinor) {
      throw new AppError('Paid amount cannot exceed purchase total.');
    }
    const dueMinor = totalMinor - input.paidMinor;
    const paymentAccountId = input.paidMinor > 0 ? input.paymentAccountId || ACCOUNT_IDS.BANK : null;
    const status = dueMinor === 0 ? 'PAID' : input.paidMinor > 0 ? 'PARTIALLY_PAID' : 'DUE';

    const purchaseId = newId('po');
    const referenceNo = await nextSequence(tx, 'purchase', 'PO');
    const nowDate = new Date();
    const purchasedAtDate = input.purchasedAt ? new Date(input.purchasedAt) : nowDate;

    const created = await tx.purchase.create({
      data: {
        id: purchaseId,
        referenceNo,
        supplierId,
        supplierName,
        status,
        totalMinor: BigInt(totalMinor),
        paidMinor: BigInt(input.paidMinor),
        dueMinor: BigInt(dueMinor),
        paymentAccountId,
        notes: input.notes?.trim() || null,
        purchasedAt: purchasedAtDate,
        createdAt: nowDate,
        items: {
          create: prepared.map((item) => ({
            id: newId('pi'),
            productId: item.productId,
            productName: item.productName,
            sku: item.sku,
            quantity: item.quantity,
            unitCostMinor: BigInt(item.unitCostMinor),
            lineTotalMinor: BigInt(item.lineTotalMinor),
          })),
        },
      },
      include: { items: true },
    });

    for (const item of prepared) {
      const nextStock = item.oldStock + item.quantity;
      const weightedCost =
        item.oldStock > 0
          ? Math.round(
              (item.oldStock * item.oldCost + item.quantity * item.unitCostMinor) / nextStock,
            )
          : item.unitCostMinor;
      await tx.product.update({
        where: { id: item.productId },
        data: {
          stockQty: nextStock,
          costPriceMinor: BigInt(weightedCost),
        },
      });
    }

    if (totalMinor > 0) {
      const lines: Array<{ accountId: string; debitMinor: number; creditMinor: number }> = [
        { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: totalMinor, creditMinor: 0 },
      ];
      if (input.paidMinor > 0 && paymentAccountId) {
        lines.push({ accountId: paymentAccountId, debitMinor: 0, creditMinor: input.paidMinor });
      }
      if (dueMinor > 0) {
        lines.push({
          accountId: ACCOUNT_IDS.ACCOUNTS_PAYABLE,
          debitMinor: 0,
          creditMinor: dueMinor,
        });
      }
      await postJournalEntry(tx, {
        sourceType: 'PURCHASE',
        sourceId: purchaseId,
        entryDate: purchasedAtDate.toISOString(),
        description: `Inventory Purchase ${referenceNo} (${supplierName})`,
        lines,
      });
    }

    return mapPrismaPurchase(created);
  });
}

export async function payPurchaseDue(
  purchaseId: string,
  input: { amountMinor: number; paymentAccountId: string; reference?: string; note?: string },
): Promise<Purchase> {
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new AppError('Payment amount must be greater than zero.');
  }

  return withPrismaTransaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM purchases WHERE id = ${purchaseId} FOR UPDATE`;
    const row = await tx.purchase.findUnique({
      where: { id: purchaseId },
      include: { items: true },
    });
    if (!row) throw new AppError('Purchase not found.', 404);
    const purchase = mapPrismaPurchase(row);
    if (purchase.dueMinor <= 0) throw new AppError('This purchase is already fully paid.');
    if (input.amountMinor > purchase.dueMinor) {
      throw new AppError('Payment amount exceeds remaining supplier payable.');
    }

    const spId = newId('suppay');
    const nowDate = new Date();
    await tx.supplierPayment.create({
      data: {
        id: spId,
        supplierId: purchase.supplierId,
        purchaseId: purchase.id,
        paymentAccountId: input.paymentAccountId,
        amountMinor: BigInt(input.amountMinor),
        reference: input.reference?.trim() || null,
        note: input.note?.trim() || null,
        paidAt: nowDate,
      },
    });

    const newPaid = purchase.paidMinor + input.amountMinor;
    const newDue = purchase.dueMinor - input.amountMinor;
    const newStatus = newDue === 0 ? 'PAID' : 'PARTIALLY_PAID';

    const updated = await tx.purchase.update({
      where: { id: purchase.id },
      data: {
        paidMinor: BigInt(newPaid),
        dueMinor: BigInt(newDue),
        status: newStatus,
      },
      include: { items: true },
    });

    await postJournalEntry(tx, {
      sourceType: 'SUPPLIER_PAYMENT',
      sourceId: spId,
      entryDate: nowDate.toISOString(),
      description: `Supplier payment for ${purchase.referenceNo} (${purchase.supplierName})`,
      lines: [
        { accountId: ACCOUNT_IDS.ACCOUNTS_PAYABLE, debitMinor: input.amountMinor, creditMinor: 0 },
        { accountId: input.paymentAccountId, debitMinor: 0, creditMinor: input.amountMinor },
      ],
    });

    return mapPrismaPurchase(updated);
  });
}

// ── Expenses ────────────────────────────────────────────────────────────────

const EXPENSE_INCLUDE = {
  expenseAccount: { select: { code: true, name: true } },
  paymentAccount: { select: { code: true, name: true } },
} satisfies Prisma.ExpenseInclude;

type PrismaExpenseWithAccounts = Prisma.ExpenseGetPayload<{ include: typeof EXPENSE_INCLUDE }>;

function mapPrismaExpense(e: PrismaExpenseWithAccounts): Expense {
  return {
    id: e.id,
    category: e.category,
    description: e.description,
    vendorName: e.vendorName,
    amountMinor: Number(e.amountMinor),
    expenseAccountId: e.expenseAccountId,
    expenseAccountCode: e.expenseAccount.code,
    expenseAccountName: e.expenseAccount.name,
    paymentAccountId: e.paymentAccountId,
    paymentAccountCode: e.paymentAccount.code,
    paymentAccountName: e.paymentAccount.name,
    spentAt: e.spentAt.toISOString(),
    createdAt: e.createdAt.toISOString(),
  };
}

export async function listExpenses(): Promise<Expense[]> {
  const db = await getPrisma();
  const rows = await db.expense.findMany({
    include: EXPENSE_INCLUDE,
    orderBy: [{ spentAt: 'desc' }, { createdAt: 'desc' }],
    take: 100,
  });
  return rows.map(mapPrismaExpense);
}

export async function createExpense(input: {
  category?: string;
  description: string;
  vendorName?: string;
  amountMinor: number;
  expenseAccountId: string;
  paymentAccountId: string;
  spentAt?: string;
}): Promise<Expense> {
  const description = input.description.trim();
  if (!description) throw new AppError('Expense description is required.');
  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new AppError('Expense amount must be greater than zero.');
  }

  return withPrismaTransaction(async (tx) => {
    const expAcc = await tx.chartAccount.findUnique({
      where: { id: input.expenseAccountId },
      select: { id: true, active: true, type: true },
    });
    if (!expAcc || !expAcc.active || expAcc.type !== 'EXPENSE') {
      throw new AppError('Choose an active expense account.');
    }

    const payAcc = await tx.chartAccount.findUnique({
      where: { id: input.paymentAccountId },
      select: { id: true, active: true, type: true, isPaymentAccount: true },
    });
    if (!payAcc || !payAcc.active || payAcc.type !== 'ASSET' || !payAcc.isPaymentAccount) {
      throw new AppError('Choose an active cash or bank payment account.');
    }

    let activeShiftId: string | null = null;
    if (input.paymentAccountId === ACCOUNT_IDS.CASH) {
      const shift = await tx.registerShift.findFirst({
        where: { status: 'OPEN' },
        orderBy: { openedAt: 'desc' },
        select: { id: true },
      });
      activeShiftId = shift?.id ?? null;
    }

    const id = newId('exp');
    const nowDate = new Date();
    const spentAtDate = input.spentAt ? new Date(input.spentAt) : nowDate;

    const created = await tx.expense.create({
      data: {
        id,
        category: input.category?.trim() || 'OTHER',
        description,
        vendorName: input.vendorName?.trim() || null,
        amountMinor: BigInt(input.amountMinor),
        expenseAccountId: input.expenseAccountId,
        paymentAccountId: input.paymentAccountId,
        shiftId: activeShiftId,
        spentAt: spentAtDate,
        createdAt: nowDate,
      },
      include: EXPENSE_INCLUDE,
    });

    await postJournalEntry(tx, {
      sourceType: 'EXPENSE',
      sourceId: id,
      entryDate: spentAtDate.toISOString(),
      description,
      lines: [
        { accountId: input.expenseAccountId, debitMinor: input.amountMinor, creditMinor: 0 },
        { accountId: input.paymentAccountId, debitMinor: 0, creditMinor: input.amountMinor },
      ],
    });

    return mapPrismaExpense(created);
  });
}

export async function deleteExpense(id: string): Promise<void> {
  await withPrismaTransaction(async (tx) => {
    const existing = await tx.expense.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new AppError('Expense not found.', 404);
    await removeJournalSource(tx, 'EXPENSE', id);
    await tx.expense.delete({ where: { id } });
  });
}

// ── Dashboard Summary ───────────────────────────────────────────────────────

export async function getDashboardSummary() {
  const db = await getPrisma();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayStartMs = todayStart.getTime();

  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(yesterdayStart.getDate() - 1);
  const yesterdayStartMs = yesterdayStart.getTime();

  const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
  const monthStartMs = monthStart.getTime();

  const fourteenDaysStart = new Date(todayStart);
  fourteenDaysStart.setDate(fourteenDaysStart.getDate() - 13);

  const [
    accounts,
    allProducts,
    recentSalesAll,
    activeShift,
    allSales,
    expenseRowsInWindow,
    expenseCategoryGroups,
    todayExpenseAgg,
    mtdExpenseAgg,
    recentExpenseRows,
    customers,
    customerSalesGroups,
    paymentGroups,
  ] = await Promise.all([
    listAllChartAccounts(),
    listProducts(),
    listSales(),
    getActiveShift(),
    // Only the columns the aggregation below reads. Payments are no longer
    // included here; the payment mix is grouped in SQL instead.
    db.sale.findMany({
      orderBy: { soldAt: 'desc' },
      select: {
        soldAt: true,
        subtotalMinor: true,
        discountMinor: true,
        totalMinor: true,
        paidMinor: true,
        refundedMinor: true,
        costMinor: true,
        returns: { select: { subtotalMinor: true, costRestoredMinor: true } },
        items: {
          select: {
            productId: true,
            sku: true,
            productName: true,
            quantity: true,
            returnedQty: true,
            lineTotalMinor: true,
            costPriceMinor: true,
            product: { select: { category: true } },
          },
        },
      },
    }),
    // Only expenses that can land in one of the 14 day buckets.
    db.expense.findMany({
      where: { spentAt: { gte: fourteenDaysStart } },
      select: { spentAt: true, amountMinor: true },
    }),
    db.expense.groupBy({
      by: ['category'],
      _count: { _all: true },
      _sum: { amountMinor: true },
    }),
    db.expense.aggregate({
      where: { spentAt: { gte: todayStart } },
      _sum: { amountMinor: true },
    }),
    db.expense.aggregate({
      where: { spentAt: { gte: monthStart } },
      _sum: { amountMinor: true },
    }),
    db.expense.findMany({
      orderBy: { spentAt: 'desc' },
      take: 6,
      select: {
        id: true,
        category: true,
        description: true,
        vendorName: true,
        amountMinor: true,
        spentAt: true,
      },
    }),
    db.customer.findMany({
      select: { id: true, name: true, phone: true, rewardPoints: true },
    }),
    // Per-customer totals grouped in SQL instead of nesting every sale row
    // under every customer.
    db.sale.groupBy({
      by: ['customerId'],
      where: { customerId: { not: null } },
      _sum: { totalMinor: true, refundedMinor: true, dueMinor: true },
    }),
    db.salePayment.groupBy({
      by: ['method'],
      _count: { _all: true },
      _sum: { amountMinor: true },
    }),
  ]);

  const byId = new Map(accounts.map((a) => [a.id, a]));
  const activeProductsList = allProducts.filter((p) => p.active);
  const lowStockProducts = activeProductsList
    .filter((p) => p.stockQty <= p.lowStockThreshold)
    .sort((a, b) => a.stockQty - b.stockQty);
  const outOfStockCount = activeProductsList.filter((p) => p.stockQty <= 0).length;
  const totalUnitsOnHand = allProducts.reduce((s, p) => s + Math.max(0, p.stockQty), 0);

  const dayBuckets: Array<{
    startMs: number;
    endMs: number;
    day: string;
    label: string;
    salesMinor: number;
    profitMinor: number;
    expensesMinor: number;
    count: number;
  }> = [];

  for (let i = 13; i >= 0; i -= 1) {
    const start = new Date(todayStart);
    start.setDate(start.getDate() - i);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    dayBuckets.push({
      startMs: start.getTime(),
      endMs: end.getTime(),
      day: start.toISOString().slice(0, 10),
      label: start.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
      salesMinor: 0,
      profitMinor: 0,
      expensesMinor: 0,
      count: 0,
    });
  }

  let todaySalesCount = 0;
  let todaySalesMinor = 0;
  let todayCollectedMinor = 0;
  let todayProfitMinor = 0;
  let todayDiscountsMinor = 0;

  let yesterdaySalesCount = 0;
  let yesterdaySalesMinor = 0;

  let mtdSalesCount = 0;
  let mtdSalesMinor = 0;
  let mtdProfitMinor = 0;

  let totalSalesVolumeMinor = 0;

  const topProdMap = new Map<
    string,
    {
      productId: string;
      sku: string;
      name: string;
      category: string;
      qtySold: number;
      revenueMinor: number;
      profitMinor: number;
    }
  >();
  const catSalesMap = new Map<string, { category: string; unitsSold: number; revenueMinor: number }>();

  for (const s of allSales) {
    const soldMs = s.soldAt.getTime();
    const netSale = Number(s.totalMinor) - Number(s.refundedMinor);
    const paid = Number(s.paidMinor);
    const discount = Number(s.discountMinor);
    const returnedSub = s.returns.reduce((acc, r) => acc + Number(r.subtotalMinor), 0);
    const returnedCost = s.returns.reduce((acc, r) => acc + Number(r.costRestoredMinor), 0);
    const netExTax = Number(s.subtotalMinor) - discount - returnedSub;
    const netCost = Number(s.costMinor) - returnedCost;
    const profit = netExTax - netCost;

    totalSalesVolumeMinor += netSale;

    if (soldMs >= todayStartMs) {
      todaySalesCount += 1;
      todaySalesMinor += netSale;
      todayCollectedMinor += paid;
      todayProfitMinor += profit;
      todayDiscountsMinor += discount;
    } else if (soldMs >= yesterdayStartMs && soldMs < todayStartMs) {
      yesterdaySalesCount += 1;
      yesterdaySalesMinor += netSale;
    }

    if (soldMs >= monthStartMs) {
      mtdSalesCount += 1;
      mtdSalesMinor += netSale;
      mtdProfitMinor += profit;
    }

    for (const bucket of dayBuckets) {
      if (soldMs >= bucket.startMs && soldMs < bucket.endMs) {
        bucket.count += 1;
        bucket.salesMinor += netSale;
        bucket.profitMinor += profit;
        break;
      }
    }

    for (const item of s.items) {
      const netQty = Math.max(0, item.quantity - item.returnedQty);
      const ratio = item.quantity > 0 ? netQty / item.quantity : 0;
      const rev = Math.round(Number(item.lineTotalMinor) * ratio);
      const itemProfit = rev - netQty * Number(item.costPriceMinor);
      const catName = item.product?.category ?? 'General';

      const pCur = topProdMap.get(item.productId) ?? {
        productId: item.productId,
        sku: item.sku,
        name: item.productName,
        category: catName,
        qtySold: 0,
        revenueMinor: 0,
        profitMinor: 0,
      };
      pCur.qtySold += netQty;
      pCur.revenueMinor += rev;
      pCur.profitMinor += itemProfit;
      topProdMap.set(item.productId, pCur);

      const cCur = catSalesMap.get(catName) ?? { category: catName, unitsSold: 0, revenueMinor: 0 };
      cCur.unitsSold += netQty;
      cCur.revenueMinor += rev;
      catSalesMap.set(catName, cCur);
    }
  }

  // Today / month-to-date totals come straight from the database.
  const todayExpensesMinor = Number(todayExpenseAgg._sum.amountMinor ?? 0);
  const mtdExpensesMinor = Number(mtdExpenseAgg._sum.amountMinor ?? 0);

  // All-time expense breakdown by category. Categories are grouped raw in SQL
  // and then merged on their trimmed label, matching the previous per-row
  // `exp.category.trim() || 'General Operating'` bucketing.
  let totalExpensesSum = 0;
  const expCatMap = new Map<string, { category: string; count: number; amountMinor: number }>();
  for (const group of expenseCategoryGroups) {
    const amt = Number(group._sum.amountMinor ?? 0);
    totalExpensesSum += amt;
    const catLabel = group.category.trim() || 'General Operating';
    const cur = expCatMap.get(catLabel) ?? { category: catLabel, count: 0, amountMinor: 0 };
    cur.count += group._count._all;
    cur.amountMinor += amt;
    expCatMap.set(catLabel, cur);
  }

  // Only the 14-day chart still needs individual expense rows.
  for (const exp of expenseRowsInWindow) {
    const spentMs = exp.spentAt.getTime();
    const amt = Number(exp.amountMinor);
    for (const bucket of dayBuckets) {
      if (spentMs >= bucket.startMs && spentMs < bucket.endMs) {
        bucket.expensesMinor += amt;
        break;
      }
    }
  }

  const dailyTrend = dayBuckets.map(({ day, label, salesMinor, profitMinor, expensesMinor, count }) => ({
    day,
    label,
    salesMinor,
    profitMinor,
    expensesMinor,
    count,
  }));

  const paymentAccountsList = accounts
    .filter((a) => a.active && a.type === 'ASSET' && a.isPaymentAccount)
    .map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      balanceMinor: a.balanceMinor,
    }));

  const totalCashAndBankMinor = paymentAccountsList.reduce((s, a) => s + a.balanceMinor, 0);

  const netRevenueMinor = accounts
    .filter((a) => a.type === 'REVENUE')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const cogsMinor = byId.get(ACCOUNT_IDS.COGS)?.balanceMinor ?? 0;
  const operatingExpensesMinor = accounts
    .filter((a) => a.type === 'EXPENSE' && a.id !== ACCOUNT_IDS.COGS)
    .reduce((s, a) => s + a.balanceMinor, 0);
  const grossProfitMinor = netRevenueMinor - cogsMinor;
  const netProfitMinor = grossProfitMinor - operatingExpensesMinor;
  const grossMarginPct =
    netRevenueMinor > 0 ? Number(((grossProfitMinor / netRevenueMinor) * 100).toFixed(1)) : 0;

  const totalAssetsMinor = accounts
    .filter((a) => a.type === 'ASSET')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const totalLiabilitiesMinor = accounts
    .filter((a) => a.type === 'LIABILITY')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const baseEquityMinor = accounts
    .filter((a) => a.type === 'EQUITY')
    .reduce((s, a) => s + a.balanceMinor, 0);
  const totalEquityWithEarningsMinor = baseEquityMinor + netProfitMinor;

  const salesDeltaPct =
    yesterdaySalesMinor > 0
      ? Number((((todaySalesMinor - yesterdaySalesMinor) / yesterdaySalesMinor) * 100).toFixed(1))
      : null;

  const totalPaymentVol = paymentGroups.reduce(
    (s, p) => s + Number(p._sum.amountMinor ?? 0),
    0,
  );
  const paymentMix = paymentGroups
    .map((p) => ({
      method: p.method,
      transactions: p._count._all,
      amountMinor: Number(p._sum.amountMinor ?? 0),
    }))
    .map((p) => ({
      ...p,
      pct: totalPaymentVol > 0 ? Number(((p.amountMinor / totalPaymentVol) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  const totalCatRev = [...catSalesMap.values()].reduce((s, c) => s + c.revenueMinor, 0);
  const categorySales = [...catSalesMap.values()]
    .map((c) => ({
      ...c,
      pct: totalCatRev > 0 ? Number(((c.revenueMinor / totalCatRev) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.revenueMinor - a.revenueMinor)
    .slice(0, 6);

  const topProducts = [...topProdMap.values()]
    .sort((a, b) => b.revenueMinor - a.revenueMinor)
    .slice(0, 6);

  const expenseByCategory = [...expCatMap.values()]
    .map((e) => ({
      ...e,
      pct: totalExpensesSum > 0 ? Number(((e.amountMinor / totalExpensesSum) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor)
    .slice(0, 6);

  const recentExpenses = recentExpenseRows.map((e) => ({
    id: e.id,
    category: e.category,
    description: e.description,
    vendorName: e.vendorName,
    amountMinor: Number(e.amountMinor),
    spentAt: e.spentAt.toISOString(),
  }));

  // Per-customer spend comes from the SQL groupBy rather than a nested sales
  // list. A customer with no sales has no group and keeps the previous 0/0.
  const customerTotals = new Map<string, { spentMinor: number; dueMinor: number }>();
  for (const group of customerSalesGroups) {
    if (!group.customerId) continue;
    customerTotals.set(group.customerId, {
      spentMinor: Number(group._sum.totalMinor ?? 0) - Number(group._sum.refundedMinor ?? 0),
      dueMinor: Number(group._sum.dueMinor ?? 0),
    });
  }

  const topCustomers = customers
    .map((c) => {
      const totals = customerTotals.get(c.id) ?? { spentMinor: 0, dueMinor: 0 };
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        rewardPoints: c.rewardPoints,
        totalSpentMinor: totals.spentMinor,
        dueMinor: totals.dueMinor,
      };
    })
    .sort((a, b) => b.totalSpentMinor - a.totalSpentMinor)
    .slice(0, 6);

  const totalRewardPointsLiability = customers.reduce((s, c) => s + c.rewardPoints, 0);

  return {
    kpis: {
      todaySalesCount,
      todaySalesMinor,
      todayCollectedMinor,
      todayProfitMinor,
      todayDiscountsMinor,
      todayExpensesMinor,
      yesterdaySalesMinor,
      yesterdaySalesCount,
      salesDeltaPct,
      mtdSalesCount,
      mtdSalesMinor,
      mtdProfitMinor,
      mtdExpensesMinor,
      avgOrderValueMinor:
        allSales.length > 0 ? Math.round(totalSalesVolumeMinor / allSales.length) : 0,
      cashOnHandMinor: byId.get(ACCOUNT_IDS.CASH)?.balanceMinor ?? 0,
      totalLiquidCashMinor: totalCashAndBankMinor,
      inventoryValueMinor: byId.get(ACCOUNT_IDS.INVENTORY)?.balanceMinor ?? 0,
      receivablesMinor: byId.get(ACCOUNT_IDS.ACCOUNTS_RECEIVABLE)?.balanceMinor ?? 0,
      payablesMinor: byId.get(ACCOUNT_IDS.ACCOUNTS_PAYABLE)?.balanceMinor ?? 0,
      vatPayableMinor: byId.get(ACCOUNT_IDS.VAT_PAYABLE)?.balanceMinor ?? 0,
      netRevenueMinor,
      salesDiscountsMinor: Math.abs(byId.get(ACCOUNT_IDS.SALES_DISCOUNTS)?.balanceMinor ?? 0),
      cogsMinor,
      operatingExpensesMinor,
      grossProfitMinor,
      netProfitMinor,
      grossMarginPct,
      totalProducts: allProducts.length,
      activeProducts: activeProductsList.length,
      totalUnitsOnHand,
      lowStockCount: lowStockProducts.length,
      outOfStockCount,
      totalCustomers: customers.length,
      totalRewardPointsLiability,
    },
    booksHealth: {
      totalAssetsMinor,
      totalLiabilitiesMinor,
      totalEquityWithEarningsMinor,
      balanced: totalAssetsMinor === totalLiabilitiesMinor + totalEquityWithEarningsMinor,
    },
    paymentAccounts: paymentAccountsList,
    activeShift,
    lowStockProducts,
    dailyTrend,
    paymentMix,
    topProducts,
    categorySales,
    expenseBreakdown: {
      byCategory: expenseByCategory,
      recent: recentExpenses,
    },
    topCustomers,
    recentSales: recentSalesAll.slice(0, 8),
  };
}

export type DashboardSummary = Awaited<ReturnType<typeof getDashboardSummary>>;
