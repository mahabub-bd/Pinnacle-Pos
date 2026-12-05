'use client';

import { useAuth } from '@/components/auth-provider';
import { Modal, PageHeader, Pagination, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import { posFetch } from '@/lib/api-client';
import { formatDateTime, formatTaka } from '@/lib/format';
import type {
  InventoryOverview,
  Product,
  StockMovement,
  StockMovementType,
  Stocktake,
} from '@/lib/types';
import {
  AlertTriangle,
  ArrowUpDown,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  History,
  Search,
  SlidersHorizontal,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

type TabKey = 'stock' | 'movements' | 'stocktakes' | 'reorder';
type StockFilter = 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';

const ADJUSTMENT_REASONS = [
  'Damaged / Expired goods',
  'Theft / Unexplained shrinkage',
  'Physical count overstock found',
  'Internal use / Store display sample',
  'Supplier bonus / Free units',
  'Manual inventory correction',
];

function getStockStatus(p: Product): 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK' {
  if (p.stockQty <= 0) return 'OUT_OF_STOCK';
  if (p.stockQty <= p.lowStockThreshold) return 'LOW_STOCK';
  return 'IN_STOCK';
}

export default function InventoryPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('products:manage');
  const canPurchase = hasPermission('purchases:manage');

  const [tab, setTab] = useState<TabKey>('stock');
  const [overview, setOverview] = useState<InventoryOverview | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [stocktakes, setStocktakes] = useState<Stocktake[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);

  // Stock Tab Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [stockFilter, setStockFilter] = useState<StockFilter>('ALL');

  // Movement Tab Filters
  const [movTypeFilter, setMovTypeFilter] = useState<StockMovementType | 'ALL'>('ALL');
  const [movProductFilter, setMovProductFilter] = useState('ALL');

  // Quick Stock Adjustment Modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjProductId, setAdjProductId] = useState('');
  const [adjDirection, setAdjDirection] = useState<'in' | 'out'>('out');
  const [adjQtyText, setAdjQtyText] = useState('1');
  const [adjReason, setAdjReason] = useState(ADJUSTMENT_REASONS[0]);
  const [savingAdj, setSavingAdj] = useState(false);

  // Physical Stocktake Modal
  const [stkOpen, setStkOpen] = useState(false);
  const [stkScope, setStkScope] = useState('ALL');
  const [stkNotes, setStkNotes] = useState('');
  const [stkCounts, setStkCounts] = useState<Record<string, string>>({});
  const [savingStk, setSavingStk] = useState(false);

  // View Completed Stocktake Detail Modal
  const [viewingStk, setViewingStk] = useState<Stocktake | null>(null);

  const { toast, show: showToast, clear } = useToast();

  // Overview carries the summary plus the server-paginated Stock tab slice.
  const loadOverview = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
      if (stockFilter !== 'ALL') params.set('stock', stockFilter);
      setOverview(await posFetch<InventoryOverview>(`inventory?${params.toString()}`));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load inventory data.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, stockFilter, showToast]);

  // Movement ledger and stocktakes do not depend on Stock tab paging.
  const loadLedgers = useCallback(async () => {
    try {
      const [movs, stks] = await Promise.all([
        posFetch<StockMovement[]>('inventory/movements?limit=200'),
        posFetch<Stocktake[]>('inventory/stocktakes'),
      ]);
      setMovements(movs);
      setStocktakes(stks);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load inventory data.', 'error');
    }
  }, [showToast]);

  const loadAll = useCallback(async () => {
    await Promise.all([loadOverview(), loadLedgers()]);
  }, [loadOverview, loadLedgers]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    void loadLedgers();
  }, [loadLedgers]);

  const products = overview?.products ?? [];
  const categories = overview?.categories ?? [];
  const reorderQueue = overview?.reorderQueue ?? [];

  // The Stock tab is filtered and paged on the server; `products` above stays
  // the full catalog because the adjustment and stocktake pickers need it.
  const stockPage = overview?.stockPage;
  const stockItems = stockPage?.items ?? [];

  const filteredMovements = useMemo(() => {
    return movements.filter((m) => {
      if (movTypeFilter !== 'ALL' && m.type !== movTypeFilter) return false;
      if (movProductFilter !== 'ALL' && m.productId !== movProductFilter) return false;
      return true;
    });
  }, [movements, movTypeFilter, movProductFilter]);

  // --- Quick Adjustment Helpers ---
  function openAdjustModal(product?: Product) {
    const target = product ?? products[0];
    setAdjProductId(target?.id ?? '');
    setAdjDirection('out');
    setAdjQtyText('1');
    setAdjReason(ADJUSTMENT_REASONS[0]);
    setAdjOpen(true);
  }

  const adjProduct = products.find((p) => p.id === adjProductId) ?? null;
  const adjAbsQty = Math.max(0, Math.round(Number(adjQtyText) || 0));
  const adjSignedDelta = adjDirection === 'in' ? adjAbsQty : -adjAbsQty;
  const adjValuePreview = adjProduct ? adjAbsQty * adjProduct.costPriceMinor : 0;

  async function handlePostAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjProduct || adjAbsQty <= 0) {
      showToast('Select a product and enter a quantity greater than zero.', 'error');
      return;
    }
    setSavingAdj(true);
    try {
      await posFetch(`products/${adjProduct.id}/adjust`, {
        method: 'POST',
        body: { qtyDelta: adjSignedDelta, reason: adjReason },
      });
      setAdjOpen(false);
      showToast(
        `Adjusted ${adjProduct.sku} (${adjSignedDelta > 0 ? '+' : ''}${adjSignedDelta} ${adjProduct.unit}) and posted to 1200 Inventory ↔ 5120 Adjustment.`,
      );
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stock adjustment failed.', 'error');
    } finally {
      setSavingAdj(false);
    }
  }

  // --- Physical Stocktake Helpers ---
  const stocktakeProducts = useMemo(() => {
    return products.filter(
      (p) => p.active && (stkScope === 'ALL' || p.category === stkScope),
    );
  }, [products, stkScope]);

  function openStocktakeModal(scope = 'ALL') {
    setStkScope(scope);
    setStkNotes('');
    const initial: Record<string, string> = {};
    for (const p of products) {
      if (p.active) initial[p.id] = String(p.stockQty);
    }
    setStkCounts(initial);
    setStkOpen(true);
  }

  const stkPreview = useMemo(() => {
    let varianceItems = 0;
    let netQty = 0;
    let netValue = 0;
    for (const p of stocktakeProducts) {
      const raw = stkCounts[p.id];
      const counted = raw === '' || raw === undefined ? p.stockQty : Math.max(0, Math.round(Number(raw) || 0));
      const diff = counted - p.stockQty;
      if (diff !== 0) {
        varianceItems += 1;
        netQty += diff;
        netValue += diff * p.costPriceMinor;
      }
    }
    return { varianceItems, netQty, netValue };
  }, [stocktakeProducts, stkCounts]);

  async function handlePostStocktake(e: React.FormEvent) {
    e.preventDefault();
    if (stocktakeProducts.length === 0) return;
    setSavingStk(true);
    try {
      const counts = stocktakeProducts.map((p) => {
        const raw = stkCounts[p.id];
        const countedQty =
          raw === '' || raw === undefined ? p.stockQty : Math.max(0, Math.round(Number(raw) || 0));
        return { productId: p.id, countedQty };
      });
      const created = await posFetch<Stocktake>('inventory/stocktakes', {
        method: 'POST',
        body: {
          categoryScope: stkScope,
          notes: stkNotes,
          counts,
        },
      });
      setStkOpen(false);
      setViewingStk(created);
      showToast(
        created.varianceItems === 0
          ? `Stocktake ${created.stocktakeNo} posted with zero variance.`
          : `Stocktake ${created.stocktakeNo} posted (${created.varianceItems} variance item(s) reconciled with GL).`,
      );
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to post stocktake.', 'error');
    } finally {
      setSavingStk(false);
    }
  }

  function viewProductMovements(productId: string) {
    setMovProductFilter(productId);
    setMovTypeFilter('ALL');
    setTab('movements');
  }

  const summary = overview?.summary;
  const totalReorderSpend = reorderQueue.reduce((s, r) => s + r.estimatedRestockCostMinor, 0);

  return (
    <div>
      <PageHeader
        eyebrow="Perpetual Inventory · GL Account 1200"
        title="Inventory Management"
        subtitle="Real-time stock valuation, movement ledger (purchases, sales, adjustments), physical stocktakes, and reorder alerts."
        actions={
          canManage ? (
            <>
              <button type="button" onClick={() => openStocktakeModal('ALL')} className="btn">
                <ClipboardCheck className="h-3.5 w-3.5" />
                New Stocktake
              </button>
              <button type="button" onClick={() => openAdjustModal()} className="btn-primary">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Stock Adjustment
              </button>
            </>
          ) : null
        }
      />

      {/* Top KPI Summary Cards */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="panel p-3.5">
          <div className="label">Inventory Cost Valuation</div>
          <div className="mono-num text-xl font-semibold text-ok">
            {summary ? formatTaka(summary.costValueMinor) : '—'}
          </div>
          <div className="mt-0.5 font-mono text-[10px] text-fg-3">
            GL 1200: {summary ? formatTaka(summary.ledgerInventoryBalanceMinor) : '—'}
          </div>
        </div>

        <div className="panel p-3.5">
          <div className="label">Potential Retail Value</div>
          <div className="mono-num text-xl font-semibold text-fg">
            {summary ? formatTaka(summary.retailValueMinor) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">
            Est. Margin:{' '}
            <strong className="mono-num text-accent">
              {summary ? `${summary.potentialMarginPct}%` : '—'}
            </strong>
          </div>
        </div>

        <div className="panel p-3.5">
          <div className="label">Units on Hand</div>
          <div className="mono-num text-xl font-semibold text-fg">
            {summary ? summary.totalUnits.toLocaleString('en-IN') : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">
            Across {summary?.activeSkus ?? 0} active SKUs
          </div>
        </div>

        <div className="panel p-3.5">
          <div className="label">Low Stock Alerts</div>
          <div className="mono-num text-xl font-semibold text-warn">
            {summary?.lowStockCount ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">At or below reorder point</div>
        </div>

        <div className="panel p-3.5">
          <div className="label">Out of Stock</div>
          <div className="mono-num text-xl font-semibold text-danger">
            {summary?.outOfStockCount ?? 0}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">Requires immediate restock</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-line pb-2.5">
        <button
          type="button"
          onClick={() => setTab('stock')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${tab === 'stock'
              ? 'bg-accent text-accent-contrast'
              : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
            }`}
        >
          <Boxes className="h-3.5 w-3.5" />
          Stock &amp; Valuation ({products.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('movements')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${tab === 'movements'
              ? 'bg-accent text-accent-contrast'
              : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
            }`}
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          Stock Movements ({movements.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('stocktakes')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${tab === 'stocktakes'
              ? 'bg-accent text-accent-contrast'
              : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
            }`}
        >
          <ClipboardCheck className="h-3.5 w-3.5" />
          Physical Stocktakes ({stocktakes.length})
        </button>

        <button
          type="button"
          onClick={() => setTab('reorder')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${tab === 'reorder'
              ? 'bg-accent text-accent-contrast'
              : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
            }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Reorder Alerts ({reorderQueue.length})
        </button>
      </div>

      {/* TAB 1: Stock Levels & Valuation */}
      {tab === 'stock' ? (
        <div className="space-y-4">
          {/* Category Breakdown Cards */}
          {categories.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {categories.map((cat) => {
                const selected = categoryFilter === cat.category;
                const sharePct =
                  summary && summary.costValueMinor > 0
                    ? Math.round((cat.costValueMinor / summary.costValueMinor) * 100)
                    : 0;
                return (
                  <button
                    key={cat.category}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(selected ? 'ALL' : cat.category);
                      setPage(1);
                    }}
                    className={`panel p-3.5 text-left transition-colors ${selected ? 'border-accent ring-1 ring-accent/30' : 'hover:border-line-strong'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-fg">{cat.category}</span>
                      <span className="font-mono text-[10px] text-fg-3">{sharePct}%</span>
                    </div>
                    <div className="mono-num mt-1.5 text-base font-semibold text-fg">
                      {formatTaka(cat.costValueMinor)}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-fg-3">
                      <span>
                        {cat.skuCount} SKUs · {cat.totalUnits} units
                      </span>
                      {cat.lowStockCount + cat.outOfStockCount > 0 ? (
                        <span className="text-warn">
                          {cat.lowStockCount + cat.outOfStockCount} alert(s)
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Filter Bar */}
          <div className="panel flex flex-wrap items-center gap-3 p-3">
            <div className="relative min-w-55 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search SKU, barcode, product name, or category…"
                className="input py-1.5 pl-9 text-xs"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="input w-auto py-1.5 text-xs"
            >
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c.category} value={c.category}>
                  {c.category} ({c.skuCount})
                </option>
              ))}
            </select>

            <div className="flex flex-wrap rounded-md border border-line bg-surface-2 p-0.5 text-xs">
              {(
                [
                  ['ALL', 'All'],
                  ['IN_STOCK', 'In Stock'],
                  ['LOW_STOCK', 'Low Stock'],
                  ['OUT_OF_STOCK', 'Out of Stock'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setStockFilter(key);
                    setPage(1);
                  }}
                  className={`rounded px-2.5 py-1 transition-colors ${stockFilter === key
                      ? 'bg-surface font-medium text-fg shadow-xs'
                      : 'text-fg-3 hover:text-fg'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Stock Valuation Table */}
          <div className="panel">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>SKU / Barcode</th>
                    <th>Product</th>
                    <th>Category</th>
                    <th className="text-right">On Hand</th>
                    <th className="text-right">Reorder At</th>
                    <th>Status</th>
                    <th className="text-right">Unit Cost</th>
                    <th className="text-right">Cost Value</th>
                    <th className="text-right">Retail Value</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-xs text-fg-3">
                        Loading inventory valuation…
                      </td>
                    </tr>
                  ) : stockItems.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-xs text-fg-3">
                        No products match the current filter.
                      </td>
                    </tr>
                  ) : (
                    stockItems.map((p) => {
                      const status = getStockStatus(p);
                      const costVal = Math.max(0, p.stockQty) * p.costPriceMinor;
                      const retailVal = Math.max(0, p.stockQty) * p.salePriceMinor;
                      return (
                        <tr key={p.id} className={!p.active ? 'opacity-50' : ''}>
                          <td className="mono-num text-xs">
                            <div className="font-semibold">{p.sku}</div>
                            {p.barcode ? (
                              <div className="text-[10px] text-fg-3">{p.barcode}</div>
                            ) : null}
                          </td>
                          <td>
                            <div className="font-medium text-fg">{p.name}</div>
                            <div className="text-[11px] text-fg-3">Unit: {p.unit}</div>
                          </td>
                          <td>
                            <span className="badge">{p.category}</span>
                          </td>
                          <td className="mono-num text-right font-semibold">
                            {p.stockQty} {p.unit}
                          </td>
                          <td className="mono-num text-right text-fg-3">{p.lowStockThreshold}</td>
                          <td>
                            <StatusBadge status={status} />
                          </td>
                          <td className="mono-num text-right text-fg-2">
                            {formatTaka(p.costPriceMinor)}
                          </td>
                          <td className="mono-num text-right font-medium text-ok">
                            {formatTaka(costVal)}
                          </td>
                          <td className="mono-num text-right text-fg-2">
                            {formatTaka(retailVal)}
                          </td>
                          <td className="text-right">
                            <div className="inline-flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => viewProductMovements(p.id)}
                                className="btn px-2 py-1 text-[11px]"
                                title="View stock movements for this product"
                              >
                                <History className="h-3 w-3" />
                                History
                              </button>
                              {canManage ? (
                                <button
                                  type="button"
                                  onClick={() => openAdjustModal(p)}
                                  className="btn px-2 py-1 text-[11px]"
                                  title="Adjust stock"
                                >
                                  <SlidersHorizontal className="h-3 w-3" />
                                  Adjust
                                </button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={stockPage?.page ?? 1}
              pageCount={stockPage?.pageCount ?? 1}
              total={stockPage?.total ?? 0}
              onPageChange={setPage}
              unit="products"
            />
          </div>
        </div>
      ) : null}

      {/* TAB 2: Stock Movement Ledger */}
      {tab === 'movements' ? (
        <div className="space-y-4">
          <div className="panel flex flex-wrap items-center gap-3 p-3">
            <select
              value={movProductFilter}
              onChange={(e) => setMovProductFilter(e.target.value)}
              className="input w-auto min-w-55 py-1.5 text-xs"
            >
              <option value="ALL">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name}
                </option>
              ))}
            </select>

            <div className="flex flex-wrap rounded-md border border-line bg-surface-2 p-0.5 text-xs">
              {(
                [
                  ['ALL', 'All Types'],
                  ['PURCHASE', 'Purchases (In)'],
                  ['SALE', 'POS Sales (Out)'],
                  ['ADJUSTMENT', 'Adjustments / Stocktakes'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMovTypeFilter(key)}
                  className={`rounded px-2.5 py-1 transition-colors ${movTypeFilter === key
                      ? 'bg-surface font-medium text-fg shadow-xs'
                      : 'text-fg-3 hover:text-fg'
                    }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date &amp; Time</th>
                    <th>Type</th>
                    <th>Reference</th>
                    <th>Product</th>
                    <th className="text-right">Qty Delta</th>
                    <th className="text-right">Unit Cost</th>
                    <th className="text-right">Cost Impact</th>
                    <th>Notes / Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-xs text-fg-3">
                        No stock movements match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map((m) => (
                      <tr key={m.id}>
                        <td className="whitespace-nowrap text-xs text-fg-3">
                          {formatDateTime(m.occurredAt)}
                        </td>
                        <td>
                          <StatusBadge status={m.type} />
                        </td>
                        <td className="mono-num text-xs font-medium">{m.referenceNo}</td>
                        <td>
                          <div className="font-medium text-fg">{m.productName}</div>
                          <div className="font-mono text-[10px] text-fg-3">{m.sku}</div>
                        </td>
                        <td className="mono-num text-right font-semibold">
                          <span className={m.qtyDelta > 0 ? 'text-ok' : 'text-danger'}>
                            {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                          </span>
                        </td>
                        <td className="mono-num text-right text-fg-2">
                          {formatTaka(m.unitCostMinor)}
                        </td>
                        <td className="mono-num text-right font-medium">
                          {formatTaka(m.valueMinor)}
                        </td>
                        <td className="text-xs text-fg-2">{m.note}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* TAB 3: Physical Stocktakes */}
      {tab === 'stocktakes' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Physical Stocktake &amp; Cycle Count Audit</h2>
              <p className="mt-0.5 text-xs text-fg-3">
                Reconcile physical shelf counts against system stock. Variances auto-post to 5120
                Inventory Shrinkage &amp; Adjustment.
              </p>
            </div>
            {canManage ? (
              <button
                type="button"
                onClick={() => openStocktakeModal('ALL')}
                className="btn-primary"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Start Stocktake
              </button>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Stocktake #</th>
                  <th>Completed</th>
                  <th>Scope</th>
                  <th>Conducted By</th>
                  <th className="text-right">Items Counted</th>
                  <th className="text-right">Variance Items</th>
                  <th className="text-right">Net Qty Diff</th>
                  <th className="text-right">Net Value Impact</th>
                  <th className="text-right">Report</th>
                </tr>
              </thead>
              <tbody>
                {stocktakes.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-xs text-fg-3">
                      No physical stocktakes recorded yet. Start a stocktake to audit shelf counts.
                    </td>
                  </tr>
                ) : (
                  stocktakes.map((st) => (
                    <tr key={st.id}>
                      <td className="mono-num font-semibold">{st.stocktakeNo}</td>
                      <td className="text-xs text-fg-3">{formatDateTime(st.completedAt)}</td>
                      <td>
                        <span className="badge">{st.categoryScope}</span>
                      </td>
                      <td>{st.conductedBy}</td>
                      <td className="mono-num text-right">{st.itemsCounted}</td>
                      <td className="mono-num text-right">
                        {st.varianceItems > 0 ? (
                          <span className="badge badge-warn">{st.varianceItems}</span>
                        ) : (
                          <span className="badge badge-ok">0</span>
                        )}
                      </td>
                      <td className="mono-num text-right font-medium">
                        <span
                          className={
                            st.netQtyVariance === 0
                              ? 'text-ok'
                              : st.netQtyVariance > 0
                                ? 'text-ok'
                                : 'text-danger'
                          }
                        >
                          {st.netQtyVariance > 0 ? `+${st.netQtyVariance}` : st.netQtyVariance}
                        </span>
                      </td>
                      <td className="mono-num text-right font-semibold">
                        <span
                          className={
                            st.netValueVarianceMinor === 0
                              ? 'text-ok'
                              : st.netValueVarianceMinor > 0
                                ? 'text-ok'
                                : 'text-danger'
                          }
                        >
                          {st.netValueVarianceMinor > 0 ? '+' : ''}
                          {formatTaka(st.netValueVarianceMinor)}
                        </span>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => setViewingStk(st)}
                          className="btn px-2 py-1 text-[11px]"
                        >
                          <Eye className="h-3 w-3" />
                          Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* TAB 4: Reorder Queue */}
      {tab === 'reorder' ? (
        <div className="panel">
          <div className="panel-head">
            <div>
              <h2 className="panel-title">Low Stock &amp; Reorder Queue</h2>
              <p className="mt-0.5 text-xs text-fg-3">
                Active SKUs at or below reorder threshold. Estimated restock budget:{' '}
                <strong className="mono-num text-fg">{formatTaka(totalReorderSpend)}</strong>
              </p>
            </div>
            {canPurchase ? (
              <Link href="/purchases" className="btn-primary">
                <Truck className="h-3.5 w-3.5" />
                Receive Purchase Stock
              </Link>
            ) : null}
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>SKU</th>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Status</th>
                  <th className="text-right">On Hand</th>
                  <th className="text-right">Threshold</th>
                  <th className="text-right">Suggested Order</th>
                  <th className="text-right">Est. Restock Cost</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {reorderQueue.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-xs text-ok">
                      <CheckCircle2 className="mx-auto mb-1.5 h-5 w-5" />
                      All active SKUs are stocked above their reorder threshold.
                    </td>
                  </tr>
                ) : (
                  reorderQueue.map((item) => (
                    <tr key={item.id}>
                      <td className="mono-num text-xs font-semibold">{item.sku}</td>
                      <td className="font-medium text-fg">{item.name}</td>
                      <td>
                        <span className="badge">{item.category}</span>
                      </td>
                      <td>
                        <StatusBadge status={getStockStatus(item)} />
                      </td>
                      <td className="mono-num text-right font-semibold text-danger">
                        {item.stockQty} {item.unit}
                      </td>
                      <td className="mono-num text-right text-fg-3">{item.lowStockThreshold}</td>
                      <td className="mono-num text-right font-semibold text-accent">
                        +{item.suggestedReorderQty} {item.unit}
                      </td>
                      <td className="mono-num text-right font-medium">
                        {formatTaka(item.estimatedRestockCostMinor)}
                      </td>
                      <td className="text-right">
                        <div className="inline-flex justify-end gap-1.5">
                          {canPurchase ? (
                            <Link href="/purchases" className="btn-primary px-2.5 py-1 text-[11px]">
                              Restock PO
                            </Link>
                          ) : null}
                          {canManage ? (
                            <button
                              type="button"
                              onClick={() => openAdjustModal(item)}
                              className="btn px-2 py-1 text-[11px]"
                            >
                              Adjust
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Quick Stock Adjustment Modal */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Post Stock Adjustment"
        subtitle="Update on-hand stock with automatic balanced journal posting between 1200 Merchandise Inventory and 5120 Shrinkage & Adjustment."
      >
        <form onSubmit={handlePostAdjustment} className="space-y-3.5">
          <div>
            <label className="label">Product *</label>
            <select
              required
              value={adjProductId}
              onChange={(e) => setAdjProductId(e.target.value)}
              className="input"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} (On hand: {p.stockQty} {p.unit})
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Adjustment Type</label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setAdjDirection('out')}
                  className={`rounded-md border px-2.5 py-2 text-xs font-medium ${adjDirection === 'out'
                      ? 'border-danger/40 bg-danger-wash text-danger'
                      : 'border-line bg-surface-2 text-fg-2'
                    }`}
                >
                  − Stock Out
                </button>
                <button
                  type="button"
                  onClick={() => setAdjDirection('in')}
                  className={`rounded-md border px-2.5 py-2 text-xs font-medium ${adjDirection === 'in'
                      ? 'border-ok/40 bg-ok-wash text-ok'
                      : 'border-line bg-surface-2 text-fg-2'
                    }`}
                >
                  + Stock In
                </button>
              </div>
            </div>

            <div>
              <label className="label">Quantity ({adjProduct?.unit || 'units'}) *</label>
              <input
                type="number"
                min={1}
                step={1}
                required
                value={adjQtyText}
                onChange={(e) => setAdjQtyText(e.target.value)}
                className="input mono-num"
              />
            </div>
          </div>

          <div>
            <label className="label">Reason *</label>
            <select
              value={ADJUSTMENT_REASONS.includes(adjReason) ? adjReason : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') setAdjReason(e.target.value);
              }}
              className="input mb-2"
            >
              {ADJUSTMENT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value="__custom__">Custom reason…</option>
            </select>
            <input
              type="text"
              required
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="Enter adjustment reason"
              className="input text-xs"
            />
          </div>

          {adjProduct && adjAbsQty > 0 ? (
            <div className="rounded-md border border-line bg-surface-2 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-fg-3">New Stock Level</span>
                <strong className="mono-num">
                  {adjProduct.stockQty} → {adjProduct.stockQty + adjSignedDelta} {adjProduct.unit}
                </strong>
              </div>
              <div className="mt-1 flex justify-between">
                <span className="text-fg-3">GL Journal Preview</span>
                <span className="mono-num text-[11px]">
                  {adjSignedDelta < 0
                    ? `Dr 5120 / Cr 1200 · ${formatTaka(adjValuePreview)}`
                    : `Dr 1200 / Cr 5120 · ${formatTaka(adjValuePreview)}`}
                </span>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setAdjOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={savingAdj} className="btn-primary">
              {savingAdj ? 'Posting…' : 'Post Stock Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Physical Stocktake Modal */}
      <Modal
        open={stkOpen}
        onClose={() => setStkOpen(false)}
        title="Physical Stocktake / Cycle Count"
        subtitle="Enter physical shelf counts. Variances update stock quantities and post a balanced journal entry to 5120 ↔ 1200."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handlePostStocktake} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Category Scope</label>
              <select
                value={stkScope}
                onChange={(e) => setStkScope(e.target.value)}
                className="input"
              >
                <option value="ALL">All Active Products</option>
                {categories.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category} ({c.skuCount})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Audit Notes</label>
              <input
                type="text"
                value={stkNotes}
                onChange={(e) => setStkNotes(e.target.value)}
                placeholder="e.g. Monthly shelf cycle count"
                className="input"
              />
            </div>
          </div>

          <div className="max-h-[45vh] overflow-y-auto rounded-md border border-line">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th className="text-right">System Qty</th>
                  <th className="w-28 text-right">Counted Qty</th>
                  <th className="text-right">Variance</th>
                  <th className="text-right">Value Diff</th>
                </tr>
              </thead>
              <tbody>
                {stocktakeProducts.map((p) => {
                  const raw = stkCounts[p.id] ?? String(p.stockQty);
                  const counted =
                    raw === '' ? p.stockQty : Math.max(0, Math.round(Number(raw) || 0));
                  const diff = counted - p.stockQty;
                  const valDiff = diff * p.costPriceMinor;
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="text-xs font-medium text-fg">{p.name}</div>
                        <div className="font-mono text-[10px] text-fg-3">{p.sku}</div>
                      </td>
                      <td className="mono-num text-right text-xs text-fg-2">
                        {p.stockQty} {p.unit}
                      </td>
                      <td className="text-right">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={raw}
                          onChange={(e) =>
                            setStkCounts((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="input mono-num py-1 text-right text-xs"
                        />
                      </td>
                      <td className="mono-num text-right text-xs font-semibold">
                        <span
                          className={
                            diff === 0 ? 'text-fg-3' : diff > 0 ? 'text-ok' : 'text-danger'
                          }
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      </td>
                      <td className="mono-num text-right text-xs">
                        <span
                          className={
                            valDiff === 0 ? 'text-fg-3' : valDiff > 0 ? 'text-ok' : 'text-danger'
                          }
                        >
                          {valDiff > 0 ? '+' : ''}
                          {formatTaka(valDiff)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-2 px-3.5 py-2.5 text-xs">
            <span>
              Counting <strong className="mono-num">{stocktakeProducts.length}</strong> SKU(s) ·{' '}
              <strong className="mono-num text-warn">{stkPreview.varianceItems}</strong> variance
              item(s)
            </span>
            <span className="mono-num font-semibold">
              Net Impact:{' '}
              <span
                className={
                  stkPreview.netValue === 0
                    ? 'text-ok'
                    : stkPreview.netValue > 0
                      ? 'text-ok'
                      : 'text-danger'
                }
              >
                {stkPreview.netValue > 0 ? '+' : ''}
                {formatTaka(stkPreview.netValue)}
              </span>
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setStkOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={savingStk} className="btn-primary">
              {savingStk ? 'Posting Stocktake…' : 'Confirm & Post Stocktake'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Completed Stocktake Report Modal */}
      <Modal
        open={Boolean(viewingStk)}
        onClose={() => setViewingStk(null)}
        title={`Stocktake Report · ${viewingStk?.stocktakeNo ?? ''}`}
        subtitle={
          viewingStk
            ? `Conducted by ${viewingStk.conductedBy} on ${formatDateTime(viewingStk.completedAt)}`
            : undefined
        }
        maxWidth="max-w-2xl"
      >
        {viewingStk ? (
          <div className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-md border border-line bg-surface-2 p-2.5">
                <div className="label">Items Counted</div>
                <div className="mono-num text-base font-semibold">{viewingStk.itemsCounted}</div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-2.5">
                <div className="label">Variance Items</div>
                <div className="mono-num text-base font-semibold text-warn">
                  {viewingStk.varianceItems}
                </div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-2.5">
                <div className="label">Net Value Impact</div>
                <div
                  className={`mono-num text-base font-semibold ${viewingStk.netValueVarianceMinor < 0 ? 'text-danger' : 'text-ok'
                    }`}
                >
                  {viewingStk.netValueVarianceMinor > 0 ? '+' : ''}
                  {formatTaka(viewingStk.netValueVarianceMinor)}
                </div>
              </div>
            </div>

            <div className="max-h-[45vh] overflow-y-auto rounded-md border border-line">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>SKU / Product</th>
                    <th className="text-right">Expected</th>
                    <th className="text-right">Counted</th>
                    <th className="text-right">Variance</th>
                    <th className="text-right">Value Impact</th>
                  </tr>
                </thead>
                <tbody>
                  {viewingStk.items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="text-xs font-medium text-fg">{item.productName}</div>
                        <div className="font-mono text-[10px] text-fg-3">{item.sku}</div>
                      </td>
                      <td className="mono-num text-right text-xs">{item.expectedQty}</td>
                      <td className="mono-num text-right text-xs font-semibold">
                        {item.countedQty}
                      </td>
                      <td className="mono-num text-right text-xs font-semibold">
                        <span
                          className={
                            item.varianceQty === 0
                              ? 'text-fg-3'
                              : item.varianceQty > 0
                                ? 'text-ok'
                                : 'text-danger'
                          }
                        >
                          {item.varianceQty > 0 ? `+${item.varianceQty}` : item.varianceQty}
                        </span>
                      </td>
                      <td className="mono-num text-right text-xs">
                        {item.varianceValueMinor > 0 ? '+' : ''}
                        {formatTaka(item.varianceValueMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button type="button" className="btn" onClick={() => setViewingStk(null)}>
                Close
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
