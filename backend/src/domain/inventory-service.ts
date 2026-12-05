import { postJournalEntry } from './accounting';
import { AppError, newId, toIso } from './db';
import { listProducts, resolvePaging } from './pos-service';
import { getPrisma, withPrismaTransaction } from './prisma';
import {
  ACCOUNT_IDS,
  type CategoryInventoryStat,
  type InventoryOverview,
  type Paginated,
  type Product,
  type StockMovement,
  type StockMovementType,
  type Stocktake,
  type StocktakeItem,
} from './types';

interface StockListQuery {
  search?: string;
  category?: string;
  /** 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' */
  stock?: string;
  page?: number;
  limit?: number;
}

function stockStatusOf(p: Product): 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' {
  if (p.stockQty <= 0) return 'OUT_OF_STOCK';
  if (p.stockQty <= p.lowStockThreshold) return 'LOW_STOCK';
  return 'IN_STOCK';
}

export async function getInventoryOverview(query?: StockListQuery): Promise<InventoryOverview> {
  const db = await getPrisma();
  const [products, glAgg] = await Promise.all([
    listProducts(),
    db.journalLine.aggregate({
      where: { accountId: ACCOUNT_IDS.INVENTORY },
      _sum: { debitMinor: true, creditMinor: true },
    }),
  ]);

  const ledgerInventoryBalanceMinor =
    Number(glAgg._sum.debitMinor ?? 0n) - Number(glAgg._sum.creditMinor ?? 0n);

  let activeSkus = 0;
  let totalUnits = 0;
  let costValueMinor = 0;
  let retailValueMinor = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;

  const catMap = new Map<string, CategoryInventoryStat>();

  for (const p of products) {
    const itemCostValue = Math.max(0, p.stockQty) * p.costPriceMinor;
    const itemRetailValue = Math.max(0, p.stockQty) * p.salePriceMinor;
    const isOut = p.active && p.stockQty <= 0;
    const isLow = p.active && p.stockQty > 0 && p.stockQty <= p.lowStockThreshold;

    if (p.active) activeSkus += 1;
    totalUnits += p.stockQty;
    costValueMinor += itemCostValue;
    retailValueMinor += itemRetailValue;
    if (isOut) outOfStockCount += 1;
    if (isLow) lowStockCount += 1;

    const existing = catMap.get(p.category) ?? {
      category: p.category,
      skuCount: 0,
      totalUnits: 0,
      costValueMinor: 0,
      retailValueMinor: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
    };
    existing.skuCount += 1;
    existing.totalUnits += p.stockQty;
    existing.costValueMinor += itemCostValue;
    existing.retailValueMinor += itemRetailValue;
    if (isLow) existing.lowStockCount += 1;
    if (isOut) existing.outOfStockCount += 1;
    catMap.set(p.category, existing);
  }

  const potentialMarginMinor = retailValueMinor - costValueMinor;
  const potentialMarginPct =
    retailValueMinor > 0 ? Math.round((potentialMarginMinor / retailValueMinor) * 1000) / 10 : 0;

  const categories = Array.from(catMap.values()).sort(
    (a, b) => b.costValueMinor - a.costValueMinor,
  );

  const reorderQueue = products
    .filter((p) => p.active && p.stockQty <= p.lowStockThreshold)
    .map((p) => {
      const targetStock = Math.max(p.lowStockThreshold * 3, 10);
      const suggestedReorderQty = Math.max(1, targetStock - Math.max(0, p.stockQty));
      return {
        ...p,
        suggestedReorderQty,
        estimatedRestockCostMinor: suggestedReorderQty * p.costPriceMinor,
      };
    })
    .sort((a, b) => {
      if (a.stockQty <= 0 && b.stockQty > 0) return -1;
      if (b.stockQty <= 0 && a.stockQty > 0) return 1;
      return a.stockQty - b.stockQty;
    });

  // The Stock tab is paged server-side. `products` is still returned in full
  // because the adjustment and stocktake pickers need the whole catalog.
  const stockFiltered = products.filter((p) => {
    if (query?.category && query.category !== 'ALL' && p.category !== query.category) return false;
    if (query?.stock && query.stock !== 'ALL' && stockStatusOf(p) !== query.stock) return false;
    if (query?.search?.trim()) {
      const q = query.search.trim().toLowerCase();
      const matches =
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      if (!matches) return false;
    }
    return true;
  });

  const { page: requestedPage, limit } = resolvePaging(query?.page, query?.limit);
  const total = stockFiltered.length;
  const pageCount = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(requestedPage, pageCount);
  const stockPage: Paginated<Product> = {
    items: stockFiltered.slice((page - 1) * limit, page * limit),
    total,
    page,
    limit,
    pageCount,
  };

  return {
    summary: {
      totalSkus: products.length,
      activeSkus,
      totalUnits,
      costValueMinor,
      retailValueMinor,
      potentialMarginMinor,
      potentialMarginPct,
      lowStockCount,
      outOfStockCount,
      ledgerInventoryBalanceMinor,
    },
    categories,
    products,
    stockPage,
    reorderQueue,
  };
}

export async function listStockMovements(filters?: {
  productId?: string;
  type?: StockMovementType | 'ALL';
  limit?: number;
}): Promise<StockMovement[]> {
  const db = await getPrisma();
  const limit = Math.max(1, Math.min(300, Math.round(filters?.limit ?? 150)));
  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (filters?.productId && filters.productId !== 'ALL') {
    params.push(filters.productId);
    whereClauses.push(`m.product_id = $${params.length}`);
  }
  if (filters?.type && filters.type !== 'ALL') {
    params.push(filters.type);
    whereClauses.push(`m.type = $${params.length}`);
  }

  params.push(limit);
  const limitIdx = params.length;
  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const rows = await db.$queryRawUnsafe<
    Array<{
      id: string;
      type: StockMovementType;
      reference_no: string;
      product_id: string;
      sku: string;
      product_name: string;
      qty_delta: number | bigint;
      unit_cost_minor: number | bigint | string;
      value_minor: number | bigint | string;
      note: string;
      occurred_at: unknown;
    }>
  >(
    `SELECT * FROM (
      SELECT
        'mov_pur_' || pi.id AS id,
        'PURCHASE'::TEXT AS type,
        pu.reference_no AS reference_no,
        pi.product_id AS product_id,
        pi.sku AS sku,
        pi.product_name AS product_name,
        pi.quantity::INTEGER AS qty_delta,
        pi.unit_cost_minor::BIGINT AS unit_cost_minor,
        pi.line_total_minor::BIGINT AS value_minor,
        ('Purchase from ' || pu.supplier_name)::TEXT AS note,
        pu.purchased_at AS occurred_at
      FROM purchase_items pi
      JOIN purchases pu ON pu.id = pi.purchase_id

      UNION ALL

      SELECT
        'mov_sale_' || si.id AS id,
        'SALE'::TEXT AS type,
        s.receipt_no AS reference_no,
        si.product_id AS product_id,
        si.sku AS sku,
        si.product_name AS product_name,
        (-si.quantity)::INTEGER AS qty_delta,
        si.cost_price_minor::BIGINT AS unit_cost_minor,
        (si.quantity * si.cost_price_minor)::BIGINT AS value_minor,
        ('POS Sale · ' || s.customer_name)::TEXT AS note,
        s.sold_at AS occurred_at
      FROM sale_items si
      JOIN sales s ON s.id = si.sale_id

      UNION ALL

      SELECT
        'mov_adj_' || sa.id AS id,
        'ADJUSTMENT'::TEXT AS type,
        UPPER(SUBSTRING(sa.id FROM 1 FOR 12)) AS reference_no,
        sa.product_id AS product_id,
        p.sku AS sku,
        p.name AS product_name,
        sa.qty_delta::INTEGER AS qty_delta,
        sa.unit_cost_minor::BIGINT AS unit_cost_minor,
        sa.value_minor::BIGINT AS value_minor,
        sa.reason AS note,
        sa.adjusted_at AS occurred_at
      FROM stock_adjustments sa
      JOIN products p ON p.id = sa.product_id
    ) m
    ${whereSql}
    ORDER BY m.occurred_at DESC
    LIMIT $${limitIdx}`,
    ...params,
  );

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    referenceNo: r.reference_no,
    productId: r.product_id,
    sku: r.sku,
    productName: r.product_name,
    qtyDelta: Number(r.qty_delta),
    unitCostMinor: Number(r.unit_cost_minor),
    valueMinor: Number(r.value_minor),
    note: r.note,
    occurredAt: toIso(r.occurred_at),
  }));
}

export async function listStocktakes(): Promise<Stocktake[]> {
  const db = await getPrisma();
  const stocktakes = await db.stocktake.findMany({
    include: {
      items: {
        orderBy: { sku: 'asc' },
      },
    },
    orderBy: { completedAt: 'desc' },
    take: 30,
  });

  return stocktakes.map((st) => ({
    id: st.id,
    stocktakeNo: st.stocktakeNo,
    categoryScope: st.categoryScope,
    conductedBy: st.conductedBy,
    itemsCounted: st.itemsCounted,
    varianceItems: st.varianceItems,
    netQtyVariance: st.netQtyVariance,
    netValueVarianceMinor: Number(st.netValueVarianceMinor),
    notes: st.notes,
    completedAt: st.completedAt.toISOString(),
    items: st.items.map((it) => ({
      id: it.id,
      stocktakeId: it.stocktakeId,
      productId: it.productId,
      sku: it.sku,
      productName: it.productName,
      expectedQty: it.expectedQty,
      countedQty: it.countedQty,
      varianceQty: it.varianceQty,
      unitCostMinor: Number(it.unitCostMinor),
      varianceValueMinor: Number(it.varianceValueMinor),
    })),
  }));
}

export async function createStocktake(input: {
  categoryScope?: string;
  conductedBy: string;
  notes?: string;
  counts: Array<{ productId: string; countedQty: number }>;
}): Promise<Stocktake> {
  if (!Array.isArray(input.counts) || input.counts.length === 0) {
    throw new AppError('Provide at least one product count to post a stocktake.');
  }

  return withPrismaTransaction(async (tx) => {
    const year = new Date().getFullYear();
    const prefix = `STK-${year}-`;
    const latest = await tx.stocktake.findFirst({
      where: { stocktakeNo: { startsWith: prefix } },
      orderBy: { stocktakeNo: 'desc' },
      select: { stocktakeNo: true },
    });
    let seq = 1;
    if (latest?.stocktakeNo) {
      const parts = latest.stocktakeNo.split('-');
      const last = Number.parseInt(parts[parts.length - 1] ?? '0', 10);
      if (Number.isFinite(last) && last > 0) seq = last + 1;
    }
    const stocktakeNo = `${prefix}${String(seq).padStart(4, '0')}`;

    const stocktakeId = newId('stk');
    const nowDate = new Date();
    const now = nowDate.toISOString();
    const categoryScope = input.categoryScope?.trim() || 'ALL';
    const conductedBy = input.conductedBy.trim() || 'Staff';
    const notes = input.notes?.trim() || null;

    const preparedItems: StocktakeItem[] = [];
    let varianceItems = 0;
    let netQtyVariance = 0;
    let netValueVarianceMinor = 0;

    for (const entry of input.counts) {
      if (!Number.isInteger(entry.countedQty) || entry.countedQty < 0) {
        throw new AppError('Counted quantity must be a non-negative integer.');
      }

      await tx.$queryRaw`SELECT id FROM products WHERE id = ${entry.productId} FOR UPDATE`;
      const prod = await tx.product.findUnique({
        where: { id: entry.productId },
        select: { id: true, sku: true, name: true, stockQty: true, costPriceMinor: true },
      });
      if (!prod) {
        throw new AppError(`Product not found (${entry.productId}).`, 404);
      }

      const expectedQty = prod.stockQty;
      const unitCostMinor = Number(prod.costPriceMinor);
      const varianceQty = entry.countedQty - expectedQty;
      const varianceValueMinor = varianceQty * unitCostMinor;

      if (varianceQty !== 0) {
        varianceItems += 1;
        netQtyVariance += varianceQty;
        netValueVarianceMinor += varianceValueMinor;

        await tx.product.update({
          where: { id: prod.id },
          data: { stockQty: entry.countedQty },
        });

        await tx.stockAdjustment.create({
          data: {
            id: newId('adj'),
            productId: prod.id,
            qtyDelta: varianceQty,
            unitCostMinor: BigInt(unitCostMinor),
            valueMinor: BigInt(Math.abs(varianceValueMinor)),
            reason: `Stocktake ${stocktakeNo}${notes ? ` — ${notes}` : ''}`,
            adjustedAt: nowDate,
          },
        });
      }

      preparedItems.push({
        id: newId('stki'),
        stocktakeId,
        productId: prod.id,
        sku: prod.sku,
        productName: prod.name,
        expectedQty,
        countedQty: entry.countedQty,
        varianceQty,
        unitCostMinor,
        varianceValueMinor,
      });
    }

    await tx.stocktake.create({
      data: {
        id: stocktakeId,
        stocktakeNo,
        categoryScope,
        conductedBy,
        itemsCounted: preparedItems.length,
        varianceItems,
        netQtyVariance,
        netValueVarianceMinor: BigInt(netValueVarianceMinor),
        notes,
        completedAt: nowDate,
        createdAt: nowDate,
        items: {
          create: preparedItems.map((item) => ({
            id: item.id,
            productId: item.productId,
            sku: item.sku,
            productName: item.productName,
            expectedQty: item.expectedQty,
            countedQty: item.countedQty,
            varianceQty: item.varianceQty,
            unitCostMinor: BigInt(item.unitCostMinor),
            varianceValueMinor: BigInt(item.varianceValueMinor),
          })),
        },
      },
    });

    if (netValueVarianceMinor !== 0) {
      const absVal = Math.abs(netValueVarianceMinor);
      await postJournalEntry(tx, {
        sourceType: 'STOCK_ADJUSTMENT',
        sourceId: stocktakeId,
        entryDate: now,
        description: `Physical Stocktake ${stocktakeNo} (${varianceItems} variance item${varianceItems === 1 ? '' : 's'})`,
        lines:
          netValueVarianceMinor > 0
            ? [
                { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: absVal, creditMinor: 0 },
                { accountId: ACCOUNT_IDS.STOCK_ADJUSTMENT, debitMinor: 0, creditMinor: absVal },
              ]
            : [
                { accountId: ACCOUNT_IDS.STOCK_ADJUSTMENT, debitMinor: absVal, creditMinor: 0 },
                { accountId: ACCOUNT_IDS.INVENTORY, debitMinor: 0, creditMinor: absVal },
              ],
      });
    }

    return {
      id: stocktakeId,
      stocktakeNo,
      categoryScope,
      conductedBy,
      itemsCounted: preparedItems.length,
      varianceItems,
      netQtyVariance,
      netValueVarianceMinor,
      notes,
      completedAt: now,
      items: preparedItems,
    };
  });
}
