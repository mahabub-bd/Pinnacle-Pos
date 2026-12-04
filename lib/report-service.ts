import { getFinancialReports } from './accounting';
import { getPrisma } from './prisma';

function parseDateBound(raw: string | undefined, endOfDay: boolean): Date | undefined {
  const trimmed = raw?.trim();
  if (!trimmed) return undefined;
  const isoString = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : trimmed;
  const parsed = new Date(isoString);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export interface SalesReportRowByDay {
  date: string;
  orders: number;
  revenueMinor: number;
  taxMinor: number;
  costMinor: number;
  profitMinor: number;
}

export interface SalesReportRowByCategory {
  category: string;
  unitsSold: number;
  revenueMinor: number;
  costMinor: number;
  profitMinor: number;
}

export interface SalesReportRowByPayment {
  method: string;
  transactions: number;
  amountMinor: number;
}

export interface SalesReportTopProduct {
  productId: string;
  sku: string;
  name: string;
  category: string;
  subcategory: string | null;
  qtySold: number;
  revenueMinor: number;
  costMinor: number;
  profitMinor: number;
}

export interface ExpenseReportByCategory {
  category: string;
  count: number;
  amountMinor: number;
  pct: number;
}

export interface ExpenseReportByAccount {
  accountId: string;
  accountCode: string;
  accountName: string;
  count: number;
  amountMinor: number;
}

export interface ExpenseReportItem {
  id: string;
  category: string;
  description: string;
  vendorName: string | null;
  amountMinor: number;
  expenseAccountName: string;
  paymentAccountName: string;
  spentAt: string;
}

export interface TaxReportByRate {
  taxRate: number;
  orders: number;
  taxableBaseMinor: number;
  taxMinor: number;
}

export interface InventoryReportByCategory {
  category: string;
  skuCount: number;
  totalUnits: number;
  costValuationMinor: number;
  retailValuationMinor: number;
}

export async function getComprehensiveReport(params?: { from?: string; to?: string }) {
  const fromDate = parseDateBound(params?.from, false);
  const toDate = parseDateBound(params?.to, true);

  const db = await getPrisma();

  const saleDateFilter =
    fromDate || toDate
      ? {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        }
      : undefined;

  const [financial, sales, saleReturns, expenses, products] = await Promise.all([
    getFinancialReports(),
    db.sale.findMany({
      where: saleDateFilter ? { soldAt: saleDateFilter } : undefined,
      include: {
        items: {
          include: {
            product: { select: { category: true, subcategory: true } },
          },
        },
        payments: {
          select: { method: true, amountMinor: true },
        },
      },
      orderBy: { soldAt: 'asc' },
    }),
    db.saleReturn.findMany({
      where: saleDateFilter ? { returnedAt: saleDateFilter } : undefined,
      select: {
        totalRefundMinor: true,
        subtotalMinor: true,
        taxMinor: true,
        costRestoredMinor: true,
      },
    }),
    db.expense.findMany({
      where: saleDateFilter ? { spentAt: saleDateFilter } : undefined,
      include: {
        expenseAccount: { select: { code: true, name: true } },
        paymentAccount: { select: { code: true, name: true } },
      },
      orderBy: { spentAt: 'desc' },
    }),
    db.product.findMany({
      select: {
        id: true,
        sku: true,
        name: true,
        category: true,
        subcategory: true,
        active: true,
        stockQty: true,
        lowStockThreshold: true,
        costPriceMinor: true,
        salePriceMinor: true,
      },
    }),
  ]);

  // ── 1. Sales Report ────────────────────────────────────────────────────────
  let grossTotalMinor = 0;
  let grossSubtotalMinor = 0;
  let discountsMinor = 0;
  let taxCollectedMinor = 0;
  let grossCostMinor = 0;
  let collectedMinor = 0;
  let dueMinor = 0;

  const dayMap = new Map<string, SalesReportRowByDay>();
  const catMap = new Map<string, SalesReportRowByCategory>();
  const payMap = new Map<string, SalesReportRowByPayment>();
  const prodMap = new Map<string, SalesReportTopProduct>();
  const taxRateMap = new Map<number, TaxReportByRate>();

  let taxableSalesMinor = 0;

  for (const s of sales) {
    const subtotal = Number(s.subtotalMinor);
    const discount = Number(s.discountMinor);
    const tax = Number(s.taxMinor);
    const total = Number(s.totalMinor);
    const cost = Number(s.costMinor);
    const netSaleExTax = subtotal - discount;

    grossTotalMinor += total;
    grossSubtotalMinor += subtotal;
    discountsMinor += discount;
    taxCollectedMinor += tax;
    grossCostMinor += cost;
    collectedMinor += Number(s.paidMinor);
    dueMinor += Number(s.dueMinor);

    if (tax > 0) {
      taxableSalesMinor += netSaleExTax;
    }

    const rateCur = taxRateMap.get(s.taxRate) ?? {
      taxRate: s.taxRate,
      orders: 0,
      taxableBaseMinor: 0,
      taxMinor: 0,
    };
    rateCur.orders += 1;
    rateCur.taxableBaseMinor += netSaleExTax;
    rateCur.taxMinor += tax;
    taxRateMap.set(s.taxRate, rateCur);

    const dateKey = s.soldAt.toISOString().slice(0, 10);
    const dayCur = dayMap.get(dateKey) ?? {
      date: dateKey,
      orders: 0,
      revenueMinor: 0,
      taxMinor: 0,
      costMinor: 0,
      profitMinor: 0,
    };
    dayCur.orders += 1;
    dayCur.revenueMinor += netSaleExTax;
    dayCur.taxMinor += tax;
    dayCur.costMinor += cost;
    dayCur.profitMinor += netSaleExTax - cost;
    dayMap.set(dateKey, dayCur);

    for (const p of s.payments) {
      const payCur = payMap.get(p.method) ?? {
        method: p.method,
        transactions: 0,
        amountMinor: 0,
      };
      payCur.transactions += 1;
      payCur.amountMinor += Number(p.amountMinor);
      payMap.set(p.method, payCur);
    }

    for (const item of s.items) {
      const netQty = Math.max(0, item.quantity - item.returnedQty);
      const ratio = item.quantity > 0 ? netQty / item.quantity : 0;
      const rev = Math.round(Number(item.lineTotalMinor) * ratio);
      const itemCost = netQty * Number(item.costPriceMinor);
      const profit = rev - itemCost;
      const catName = item.product?.category ?? 'General';

      const catCur = catMap.get(catName) ?? {
        category: catName,
        unitsSold: 0,
        revenueMinor: 0,
        costMinor: 0,
        profitMinor: 0,
      };
      catCur.unitsSold += netQty;
      catCur.revenueMinor += rev;
      catCur.costMinor += itemCost;
      catCur.profitMinor += profit;
      catMap.set(catName, catCur);

      const prodCur = prodMap.get(item.productId) ?? {
        productId: item.productId,
        sku: item.sku,
        name: item.productName,
        category: catName,
        subcategory: item.product?.subcategory ?? null,
        qtySold: 0,
        revenueMinor: 0,
        costMinor: 0,
        profitMinor: 0,
      };
      prodCur.qtySold += netQty;
      prodCur.revenueMinor += rev;
      prodCur.costMinor += itemCost;
      prodCur.profitMinor += profit;
      prodMap.set(item.productId, prodCur);
    }
  }

  let returnsTotalMinor = 0;
  let returnsSubtotalMinor = 0;
  let taxRefundedMinor = 0;
  let costRestoredMinor = 0;

  for (const r of saleReturns) {
    returnsTotalMinor += Number(r.totalRefundMinor);
    returnsSubtotalMinor += Number(r.subtotalMinor);
    taxRefundedMinor += Number(r.taxMinor);
    costRestoredMinor += Number(r.costRestoredMinor);
  }

  const netRevenueMinor = grossSubtotalMinor - discountsMinor - returnsSubtotalMinor;
  const netSalesWithTaxMinor = grossTotalMinor - returnsTotalMinor;
  const cogsMinor = grossCostMinor - costRestoredMinor;
  const grossProfitMinor = netRevenueMinor - cogsMinor;
  const grossMarginPct =
    netRevenueMinor > 0 ? Number(((grossProfitMinor / netRevenueMinor) * 100).toFixed(1)) : 0;
  const avgTicketMinor = sales.length > 0 ? Math.round(grossTotalMinor / sales.length) : 0;

  // ── 2. Expense Report ──────────────────────────────────────────────────────
  let totalExpensesMinor = 0;
  const expCatMap = new Map<string, { category: string; count: number; amountMinor: number }>();
  const expAccMap = new Map<string, ExpenseReportByAccount>();
  const recentExpenses: ExpenseReportItem[] = [];

  for (const e of expenses) {
    const amt = Number(e.amountMinor);
    totalExpensesMinor += amt;

    const catLabel = e.category.trim() || 'General Operating';
    const catCur = expCatMap.get(catLabel) ?? {
      category: catLabel,
      count: 0,
      amountMinor: 0,
    };
    catCur.count += 1;
    catCur.amountMinor += amt;
    expCatMap.set(catLabel, catCur);

    const accCur = expAccMap.get(e.expenseAccountId) ?? {
      accountId: e.expenseAccountId,
      accountCode: e.expenseAccount.code,
      accountName: e.expenseAccount.name,
      count: 0,
      amountMinor: 0,
    };
    accCur.count += 1;
    accCur.amountMinor += amt;
    expAccMap.set(e.expenseAccountId, accCur);

    if (recentExpenses.length < 50) {
      recentExpenses.push({
        id: e.id,
        category: catLabel,
        description: e.description,
        vendorName: e.vendorName,
        amountMinor: amt,
        expenseAccountName: `${e.expenseAccount.code} · ${e.expenseAccount.name}`,
        paymentAccountName: `${e.paymentAccount.code} · ${e.paymentAccount.name}`,
        spentAt: e.spentAt.toISOString(),
      });
    }
  }

  const expenseByCategory: ExpenseReportByCategory[] = [...expCatMap.values()]
    .map((row) => ({
      ...row,
      pct:
        totalExpensesMinor > 0
          ? Number(((row.amountMinor / totalExpensesMinor) * 100).toFixed(1))
          : 0,
    }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  // ── 3. Inventory Snapshot ──────────────────────────────────────────────────
  let activeSkus = 0;
  let totalUnits = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  let costValuationMinor = 0;
  let retailValuationMinor = 0;
  const invCatMap = new Map<string, InventoryReportByCategory>();

  for (const p of products) {
    if (p.active) activeSkus += 1;
    const qty = Math.max(0, p.stockQty);
    const costVal = qty * Number(p.costPriceMinor);
    const retailVal = qty * Number(p.salePriceMinor);

    totalUnits += qty;
    if (p.active && p.stockQty <= 0) outOfStockCount += 1;
    if (p.active && p.stockQty > 0 && p.stockQty <= p.lowStockThreshold) lowStockCount += 1;
    costValuationMinor += costVal;
    retailValuationMinor += retailVal;

    const invCur = invCatMap.get(p.category) ?? {
      category: p.category,
      skuCount: 0,
      totalUnits: 0,
      costValuationMinor: 0,
      retailValuationMinor: 0,
    };
    invCur.skuCount += 1;
    invCur.totalUnits += qty;
    invCur.costValuationMinor += costVal;
    invCur.retailValuationMinor += retailVal;
    invCatMap.set(p.category, invCur);
  }

  return {
    range: {
      from: fromDate ? fromDate.toISOString().slice(0, 10) : null,
      to: toDate ? toDate.toISOString().slice(0, 10) : null,
    },
    ...financial,
    salesReport: {
      summary: {
        totalOrders: sales.length,
        grossSubtotalMinor,
        grossTotalMinor,
        discountsMinor,
        taxMinor: taxCollectedMinor,
        refundsMinor: returnsTotalMinor,
        netRevenueMinor,
        netSalesWithTaxMinor,
        cogsMinor,
        grossProfitMinor,
        grossMarginPct,
        avgTicketMinor,
        collectedMinor,
        dueMinor,
      },
      byDay: [...dayMap.values()].sort((a, b) => a.date.localeCompare(b.date)),
      byCategory: [...catMap.values()].sort((a, b) => b.revenueMinor - a.revenueMinor),
      byPaymentMethod: [...payMap.values()].sort((a, b) => b.amountMinor - a.amountMinor),
      topProducts: [...prodMap.values()]
        .sort((a, b) => b.revenueMinor - a.revenueMinor)
        .slice(0, 15),
    },
    expenseReport: {
      summary: {
        expenseCount: expenses.length,
        totalExpensesMinor,
        avgExpenseMinor:
          expenses.length > 0 ? Math.round(totalExpensesMinor / expenses.length) : 0,
      },
      byCategory: expenseByCategory,
      byAccount: [...expAccMap.values()].sort((a, b) => b.amountMinor - a.amountMinor),
      recentExpenses,
    },
    taxReport: {
      taxableSalesMinor,
      taxCollectedMinor,
      taxRefundedMinor,
      netTaxLiabilityMinor: taxCollectedMinor - taxRefundedMinor,
      byRate: [...taxRateMap.values()].sort((a, b) => a.taxRate - b.taxRate),
    },
    inventorySummary: {
      totalSkus: products.length,
      activeSkus,
      totalUnits,
      lowStockCount,
      outOfStockCount,
      costValuationMinor,
      retailValuationMinor,
      potentialMarginMinor: retailValuationMinor - costValuationMinor,
      byCategory: [...invCatMap.values()].sort(
        (a, b) => b.costValuationMinor - a.costValuationMinor,
      ),
    },
  };
}

export type ComprehensiveReport = Awaited<ReturnType<typeof getComprehensiveReport>>;
