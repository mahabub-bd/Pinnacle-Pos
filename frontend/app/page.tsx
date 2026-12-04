'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShoppingCart,
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Receipt,
  BookOpen,
  TrendingUp,
  TrendingDown,
  Wallet,
  Package,
  Users,
  Gift,
  CreditCard,
  RefreshCw,
  CheckCircle2,
  Plus,
  BarChart3,
  Truck,
  Layers,
} from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDate, formatDateTime, formatTaka } from '@/lib/format';
import { PageHeader, ReceiptModal, StatusBadge } from '@/components/ui';
import {
  PAYMENT_METHOD_LABEL,
  type DashboardSummary,
  type PaymentMethod,
  type Sale,
  type StoreSettings,
} from '@/lib/types';

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [trendMode, setTrendMode] = useState<'revenue' | 'orders'>('revenue');
  const [mixTab, setMixTab] = useState<'sales' | 'expenses'>('sales');
  const [feedTab, setFeedTab] = useState<'customers' | 'expenses'>('customers');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [dash, st] = await Promise.all([
        posFetch<DashboardSummary>('dashboard'),
        posFetch<StoreSettings>('settings'),
      ]);
      setData(dash);
      setSettings(st);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const trendStats = useMemo(() => {
    const rows = data?.dailyTrend ?? [];
    const maxSales = Math.max(
      ...rows.map((d) => Math.max(d.salesMinor, d.profitMinor, d.expensesMinor)),
      1,
    );
    const maxCount = Math.max(...rows.map((d) => d.count), 1);
    const total14dSales = rows.reduce((s, d) => s + d.salesMinor, 0);
    const total14dProfit = rows.reduce((s, d) => s + d.profitMinor, 0);
    const total14dExpenses = rows.reduce((s, d) => s + d.expensesMinor, 0);
    const total14dOrders = rows.reduce((s, d) => s + d.count, 0);
    return {
      maxSales,
      maxCount,
      total14dSales,
      total14dProfit,
      total14dExpenses,
      total14dOrders,
    };
  }, [data]);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Executive Command Center"
        title={settings?.storeName || 'Pinnacle POS'}
        subtitle="Real-time counter telemetry, profitability, cash liquidity, and perpetual inventory synchronized with your double-entry ledger."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data ? (
              <span
                className={`badge ${
                  data.booksHealth.balanced ? 'badge-ok' : 'badge-danger'
                }`}
              >
                {data.booksHealth.balanced ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" /> Books Balanced
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3" /> Imbalance
                  </>
                )}
              </span>
            ) : null}
            <Link
              href="/shifts"
              className={`badge ${data?.activeShift ? 'badge-ok' : 'badge-warn'}`}
            >
              <Clock className="h-3 w-3" />
              {data?.activeShift ? `Shift ${data.activeShift.shiftNo}` : 'No Open Shift'}
            </Link>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className="btn"
              title="Refresh dashboard"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link href="/expenses" className="btn">
              <Plus className="h-3.5 w-3.5" />
              Expense
            </Link>
            <Link href="/purchases" className="btn">
              <Truck className="h-3.5 w-3.5" />
              Purchase
            </Link>
            <Link href="/reports" className="btn">
              <BarChart3 className="h-3.5 w-3.5" />
              Reports
            </Link>
            <Link href="/pos" className="btn-primary">
              <ShoppingCart className="h-3.5 w-3.5" />
              Open POS
            </Link>
          </div>
        }
      />

      {error ? (
        <div className="rounded-md border border-danger/30 bg-danger-wash px-4 py-3 text-xs text-danger">
          {error}
        </div>
      ) : null}

      {/* Primary 4 Executive KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em] text-fg-3">
              Today&apos;s Net Sales
            </span>
            {data && data.kpis.salesDeltaPct !== null ? (
              <span
                className={`badge ${
                  data.kpis.salesDeltaPct >= 0 ? 'badge-ok' : 'badge-warn'
                }`}
              >
                {data.kpis.salesDeltaPct >= 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {data.kpis.salesDeltaPct >= 0 ? '+' : ''}
                {data.kpis.salesDeltaPct}% vs yest.
              </span>
            ) : (
              <span className="font-mono text-[10px] text-fg-3">
                Yest: {data ? formatTaka(data.kpis.yesterdaySalesMinor) : '—'}
              </span>
            )}
          </div>
          <div className="mono-num mt-1.5 text-2xl font-bold text-fg">
            {data ? formatTaka(data.kpis.todaySalesMinor) : '—'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-fg-3">
            <span>
              {data ? `${data.kpis.todaySalesCount} orders` : 'Loading…'} · Collected{' '}
              {data ? formatTaka(data.kpis.todayCollectedMinor) : '—'}
            </span>
            {data && data.kpis.todayDiscountsMinor > 0 ? (
              <span className="mono-num text-warn">
                Disc: {formatTaka(data.kpis.todayDiscountsMinor)}
              </span>
            ) : null}
          </div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em] text-fg-3">
              Month-to-Date Sales
            </span>
            <span className="font-mono text-[10px] text-fg-3">
              Avg: {data ? formatTaka(data.kpis.avgOrderValueMinor) : '—'}
            </span>
          </div>
          <div className="mono-num mt-1.5 text-2xl font-bold text-accent">
            {data ? formatTaka(data.kpis.mtdSalesMinor) : '—'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-fg-3">
            <span>{data ? `${data.kpis.mtdSalesCount} orders this month` : 'Loading…'}</span>
            <span className="mono-num text-ok">
              GP: {data ? formatTaka(data.kpis.mtdProfitMinor) : '—'}
            </span>
          </div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em] text-fg-3">
              Net Profit (Ledger P&amp;L)
            </span>
            <span className="badge">
              {data ? `${data.kpis.grossMarginPct}% GM` : '—'}
            </span>
          </div>
          <div
            className={`mono-num mt-1.5 text-2xl font-bold ${
              (data?.kpis.netProfitMinor ?? 0) >= 0 ? 'text-ok' : 'text-danger'
            }`}
          >
            {data ? formatTaka(data.kpis.netProfitMinor) : '—'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-fg-3">
            <span>
              GP: {data ? formatTaka(data.kpis.grossProfitMinor) : '—'}
            </span>
            <span className="text-danger">
              OpEx: {data ? formatTaka(data.kpis.operatingExpensesMinor) : '—'}
            </span>
          </div>
        </div>

        <div className="panel p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.11em] text-fg-3">
              Liquid Cash &amp; Bank
            </span>
            <Link href="/accounts" className="text-[11px] font-medium text-accent hover:underline">
              1000–1040
            </Link>
          </div>
          <div className="mono-num mt-1.5 text-2xl font-bold text-ok">
            {data ? formatTaka(data.kpis.totalLiquidCashMinor) : '—'}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-fg-3">
            <span>Cash Drawer (1000): {data ? formatTaka(data.kpis.cashOnHandMinor) : '—'}</span>
            <span>{data ? `${data.paymentAccounts.length} accts` : ''}</span>
          </div>
        </div>
      </div>

      {/* Secondary 5 Balance Sheet & Store Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Link href="/inventory" className="panel group p-3.5 transition-colors hover:border-accent">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-wider">Inventory (1200)</span>
            <Package className="h-3.5 w-3.5 group-hover:text-accent" />
          </div>
          <div className="mono-num mt-1 text-lg font-semibold text-fg">
            {data ? formatTaka(data.kpis.inventoryValueMinor) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">
            {data ? `${data.kpis.totalUnitsOnHand} units · ${data.kpis.activeProducts} SKUs` : '—'}
          </div>
        </Link>

        <Link href="/sales" className="panel group p-3.5 transition-colors hover:border-accent">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-wider">Receivables (1100)</span>
            <ArrowUpRight className="h-3.5 w-3.5 group-hover:text-accent" />
          </div>
          <div className="mono-num mt-1 text-lg font-semibold text-warn">
            {data ? formatTaka(data.kpis.receivablesMinor) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">Customer credit due</div>
        </Link>

        <Link href="/purchases" className="panel group p-3.5 transition-colors hover:border-accent">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-wider">Payables (2000)</span>
            <Truck className="h-3.5 w-3.5 group-hover:text-accent" />
          </div>
          <div className="mono-num mt-1 text-lg font-semibold text-fg">
            {data ? formatTaka(data.kpis.payablesMinor) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">Supplier AP balance</div>
        </Link>

        <Link href="/reports" className="panel group p-3.5 transition-colors hover:border-accent">
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-wider">VAT &amp; Discounts</span>
            <BookOpen className="h-3.5 w-3.5 group-hover:text-accent" />
          </div>
          <div className="mono-num mt-1 text-lg font-semibold text-fg">
            {data ? formatTaka(data.kpis.vatPayableMinor) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">
            Discounts (4090): {data ? formatTaka(data.kpis.salesDiscountsMinor) : '—'}
          </div>
        </Link>

        <Link
          href="/customers"
          className="panel group col-span-2 p-3.5 transition-colors hover:border-accent sm:col-span-1"
        >
          <div className="flex items-center justify-between text-fg-3">
            <span className="font-mono text-[10px] uppercase tracking-wider">Loyalty &amp; CRM</span>
            <Gift className="h-3.5 w-3.5 group-hover:text-accent" />
          </div>
          <div className="mono-num mt-1 text-lg font-semibold text-accent">
            {data ? `${data.kpis.totalRewardPointsLiability.toLocaleString()} pts` : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-fg-3">
            {data ? `${data.kpis.totalCustomers} active customers` : '—'}
          </div>
        </Link>
      </div>

      {/* Main Analytics Row: 14-Day Chart + Payment Liquidity & Mix */}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="panel xl:col-span-8">
          <div className="panel-head flex-wrap gap-2">
            <div>
              <h2 className="panel-title">14-Day Sales &amp; Gross Profit Performance</h2>
              <p className="text-[11px] text-fg-3">
                Last 14 days · {trendStats.total14dOrders} orders
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded border border-line bg-surface-2 p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setTrendMode('revenue')}
                  className={`rounded px-2 py-0.5 font-medium ${
                    trendMode === 'revenue'
                      ? 'bg-accent text-accent-contrast'
                      : 'text-fg-3 hover:text-fg'
                  }`}
                >
                  Sales &amp; Profit
                </button>
                <button
                  type="button"
                  onClick={() => setTrendMode('orders')}
                  className={`rounded px-2 py-0.5 font-medium ${
                    trendMode === 'orders'
                      ? 'bg-accent text-accent-contrast'
                      : 'text-fg-3 hover:text-fg'
                  }`}
                >
                  Orders
                </button>
              </div>
              <Link
                href="/reports"
                className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.1em] text-accent hover:underline"
              >
                Full Report <ArrowUpRight className="h-3 w-3" />
              </Link>
            </div>
          </div>
          <div className="panel-body">
            {trendMode === 'revenue' ? (
              <>
                <div className="mb-3 grid grid-cols-3 gap-2">
                  <div className="rounded border border-line p-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-3">Net Sales</div>
                    <div className="mono-num mt-0.5 text-base font-semibold text-fg">
                      {formatTaka(trendStats.total14dSales)}
                    </div>
                  </div>
                  <div className="rounded border border-line p-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-3">Gross Profit</div>
                    <div className="mono-num mt-0.5 text-base font-semibold text-fg">
                      {formatTaka(trendStats.total14dProfit)}
                    </div>
                  </div>
                  <div className="rounded border border-line p-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-fg-3">Expenses</div>
                    <div className="mono-num mt-0.5 text-base font-semibold text-fg">
                      {formatTaka(trendStats.total14dExpenses)}
                    </div>
                  </div>
                </div>
                <div className="mb-2 flex items-center gap-4 text-[11px] text-fg-3">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent" />
                    Net Sales
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm bg-accent-bright" />
                    Gross Profit
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-block h-2.5 w-2.5 rounded-sm bg-danger" />
                    Expenses
                  </span>
                </div>
              </>
            ) : null}
            <div className="flex h-48 items-end gap-1.5 pt-2">
              {(data?.dailyTrend ?? []).map((day) => {
                if (trendMode === 'orders') {
                  const pct = day.count > 0 ? Math.max(8, Math.round((day.count / trendStats.maxCount) * 100)) : 5;
                  return (
                    <div key={day.day} className="group flex flex-1 flex-col items-center gap-1.5">
                      <div className="relative flex h-36 w-full items-end justify-center">
                        <div
                          className={`w-full max-w-8 rounded-t transition-all ${
                            day.count > 0 ? 'bg-accent/85 group-hover:bg-accent' : 'bg-surface-3'
                          }`}
                          style={{ height: `${pct}%` }}
                          title={`${day.label}: ${day.count} orders · ${formatTaka(day.salesMinor)}`}
                        />
                      </div>
                      <span className="font-mono text-[9px] text-fg-3">
                        {day.label.split(' ')[0]}
                      </span>
                    </div>
                  );
                }

                const pctOf = (v: number, min: number) =>
                  v > 0 ? Math.max(min, Math.round((v / trendStats.maxSales) * 100)) : 3;
                const salesPct = pctOf(day.salesMinor, 6);
                const profitPct = pctOf(day.profitMinor, 5);
                const expPct = pctOf(day.expensesMinor, 5);

                return (
                  <div key={day.day} className="group flex flex-1 flex-col items-center gap-1.5">
                    <div
                      className="relative flex h-36 w-full items-end justify-center gap-0.5"
                      title={`${day.label}: Sales ${formatTaka(day.salesMinor)} · GP ${formatTaka(
                        day.profitMinor,
                      )} · Exp ${formatTaka(day.expensesMinor)} (${day.count} orders)`}
                    >
                      <div
                        className={`w-1/3 max-w-3 rounded-t transition-all ${
                          day.salesMinor > 0 ? 'bg-accent group-hover:opacity-80' : 'bg-surface-3'
                        }`}
                        style={{ height: `${salesPct}%` }}
                      />
                      <div
                        className={`w-1/3 max-w-3 rounded-t transition-all ${
                          day.profitMinor > 0 ? 'bg-accent-bright group-hover:opacity-80' : 'bg-surface-3'
                        }`}
                        style={{ height: `${profitPct}%` }}
                      />
                      <div
                        className={`w-1/3 max-w-3 rounded-t transition-all ${
                          day.expensesMinor > 0 ? 'bg-danger group-hover:opacity-80' : 'bg-surface-3'
                        }`}
                        style={{ height: `${expPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[9px] text-fg-3">
                      {day.label.split(' ')[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 4 Cols: Liquidity Breakdown & Payment Method Mix */}
        <div className="space-y-4 xl:col-span-4">
          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-ok" />
                <h2 className="panel-title">Cash &amp; Payment Accounts</h2>
              </div>
              <Link href="/accounts" className="text-xs font-medium text-accent hover:underline">
                Ledger
              </Link>
            </div>
            <div className="panel-body space-y-2 text-xs">
              {(data?.paymentAccounts ?? []).map((acc) => (
                <Link
                  key={acc.id}
                  href={`/accounts/${acc.id}`}
                  className="flex items-center justify-between rounded-md border border-line/70 bg-surface-2/50 px-3 py-2 transition-colors hover:border-accent"
                >
                  <div className="min-w-0 truncate">
                    <span className="mono-num mr-2 text-[10px] text-fg-3">{acc.code}</span>
                    <span className="font-medium text-fg">{acc.name}</span>
                  </div>
                  <span className="mono-num shrink-0 font-semibold text-fg">
                    {formatTaka(acc.balanceMinor)}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-accent" />
                <h2 className="panel-title">Payment Method Mix</h2>
              </div>
            </div>
            <div className="panel-body space-y-2.5 text-xs">
              {!data?.paymentMix.length ? (
                <p className="text-fg-3">No completed payments yet.</p>
              ) : (
                data.paymentMix.map((pm) => (
                  <div key={pm.method} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-fg">
                        {PAYMENT_METHOD_LABEL[pm.method as PaymentMethod] ?? pm.method}
                      </span>
                      <span className="mono-num text-fg-2">
                        {formatTaka(pm.amountMinor)}{' '}
                        <span className="text-[10px] text-fg-3">({pm.pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${Math.min(100, Math.max(3, pm.pct))}%` }}
                      />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Merchandising & Store Ops Row */}
      <div className="grid gap-5 lg:grid-cols-3">
        {/* Top Selling Products */}
        <div className="panel">
          <div className="panel-head">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-accent" />
              <h2 className="panel-title">Top Selling Products</h2>
            </div>
            <Link href="/products" className="text-xs font-medium text-accent hover:underline">
              Catalog
            </Link>
          </div>
          <div className="panel-body">
            {!data?.topProducts.length ? (
              <p className="text-xs text-fg-3">No product sales recorded yet.</p>
            ) : (
              <div className="space-y-2">
                {data.topProducts.map((p, idx) => (
                  <div
                    key={p.productId}
                    className="flex items-center justify-between gap-2 rounded-md border border-line/70 bg-surface-2/40 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="mono-num text-[10px] font-semibold text-fg-3">
                          #{idx + 1}
                        </span>
                        <span className="truncate font-medium text-fg">{p.name}</span>
                      </div>
                      <div className="text-[10px] text-fg-3">
                        {p.category} · {p.qtySold} sold
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="mono-num font-semibold text-fg">
                        {formatTaka(p.revenueMinor)}
                      </div>
                      <div className="mono-num text-[10px] text-ok">
                        GP {formatTaka(p.profitMinor)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Category Sales & Expense Mix Switcher */}
        <div className="panel">
          <div className="panel-head flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-accent" />
              <h2 className="panel-title">Category Breakdown</h2>
            </div>
            <div className="inline-flex rounded border border-line bg-surface-2 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setMixTab('sales')}
                className={`rounded px-2 py-0.5 font-medium ${
                  mixTab === 'sales' ? 'bg-accent text-accent-contrast' : 'text-fg-3 hover:text-fg'
                }`}
              >
                Sales
              </button>
              <button
                type="button"
                onClick={() => setMixTab('expenses')}
                className={`rounded px-2 py-0.5 font-medium ${
                  mixTab === 'expenses'
                    ? 'bg-accent text-accent-contrast'
                    : 'text-fg-3 hover:text-fg'
                }`}
              >
                Expenses
              </button>
            </div>
          </div>
          <div className="panel-body space-y-3 text-xs">
            {mixTab === 'sales' ? (
              !data?.categorySales.length ? (
                <p className="text-fg-3">No category sales yet.</p>
              ) : (
                <>
                  {data.categorySales.map((cat) => (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-fg">
                          {cat.category}{' '}
                          <span className="text-[10px] text-fg-3">({cat.unitsSold} units)</span>
                        </span>
                        <span className="mono-num font-semibold">
                          {formatTaka(cat.revenueMinor)}{' '}
                          <span className="text-[10px] text-fg-3">({cat.pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                        <div
                          className="h-full rounded-full bg-ok"
                          style={{ width: `${Math.min(100, Math.max(4, cat.pct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="pt-1 text-right">
                    <Link href="/categories" className="text-[11px] font-medium text-accent hover:underline">
                      Manage Product Categories →
                    </Link>
                  </div>
                </>
              )
            ) : !data?.expenseBreakdown.byCategory.length ? (
              <p className="text-fg-3">No operating expenses recorded yet.</p>
            ) : (
              <>
                {data.expenseBreakdown.byCategory.map((cat) => (
                  <div key={cat.category} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-fg">
                        {cat.category}{' '}
                        <span className="text-[10px] text-fg-3">({cat.count}x)</span>
                      </span>
                      <span className="mono-num font-semibold text-danger">
                        {formatTaka(cat.amountMinor)}{' '}
                        <span className="text-[10px] text-fg-3">({cat.pct}%)</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full bg-danger/80"
                        style={{ width: `${Math.min(100, Math.max(4, cat.pct))}%` }}
                      />
                    </div>
                  </div>
                ))}
                <div className="pt-1 text-right">
                  <Link
                    href="/expense-categories"
                    className="text-[11px] font-medium text-accent hover:underline"
                  >
                    Manage Expense Categories →
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Active Register Shift & Stock Replenishment Alerts */}
        <div className="space-y-4">
          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-accent" />
                <h2 className="panel-title">Active Register Shift</h2>
              </div>
              <Link href="/shifts" className="text-xs font-medium text-accent hover:underline">
                Manage
              </Link>
            </div>
            <div className="panel-body">
              {data?.activeShift ? (
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-fg-3">Shift</span>
                    <span className="mono-num font-semibold">{data.activeShift.shiftNo}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-fg-3">Cashier</span>
                    <span className="font-medium">{data.activeShift.cashierName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-fg-3">Expected Drawer Cash</span>
                    <span className="mono-num font-semibold text-ok">
                      {formatTaka(data.activeShift.expectedCashMinor)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-fg-3">Shift Sales</span>
                    <span className="mono-num">
                      {data.activeShift.saleCount} · {formatTaka(data.activeShift.totalSalesMinor)}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-fg-3">
                  No register shift is open.{' '}
                  <Link href="/shifts" className="font-medium text-accent underline">
                    Open a shift
                  </Link>{' '}
                  to reconcile drawer cash.
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warn" />
                <h2 className="panel-title">
                  Stock Alerts ({data?.kpis.lowStockCount ?? 0})
                </h2>
              </div>
              <Link href="/inventory" className="text-xs font-medium text-accent hover:underline">
                Restock
              </Link>
            </div>
            <div className="panel-body">
              {!data?.lowStockProducts.length ? (
                <p className="text-xs text-fg-3">
                  All active products are healthy above threshold.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {data.lowStockProducts.slice(0, 4).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-line bg-surface-2 px-3 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-fg">{p.name}</div>
                        <div className="font-mono text-[10px] text-fg-3">
                          {p.sku} · Min {p.lowStockThreshold}
                        </div>
                      </div>
                      <span
                        className={`badge shrink-0 ${
                          p.stockQty <= 0 ? 'badge-danger' : 'badge-warn'
                        }`}
                      >
                        {p.stockQty} {p.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Receipts + Customers / Expenses Feed */}
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="panel xl:col-span-8">
          <div className="panel-head">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-accent" />
              <h2 className="panel-title">Recent POS Receipts</h2>
            </div>
            <Link href="/sales" className="text-xs font-medium text-accent hover:underline">
              View all sales
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th className="text-right">Discount</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Due</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {(data?.recentSales ?? []).map((sale) => (
                  <tr key={sale.id}>
                    <td className="mono-num font-medium">{sale.receiptNo}</td>
                    <td className="text-xs text-fg-3">{formatDateTime(sale.soldAt)}</td>
                    <td>{sale.customerName}</td>
                    <td>
                      <StatusBadge status={sale.status} />
                    </td>
                    <td className="mono-num text-right text-xs text-warn">
                      {sale.discountMinor > 0 ? `-${formatTaka(sale.discountMinor)}` : '—'}
                    </td>
                    <td className="mono-num text-right font-medium">{formatTaka(sale.totalMinor)}</td>
                    <td className="mono-num text-right text-ok">{formatTaka(sale.paidMinor)}</td>
                    <td className="mono-num text-right text-danger">
                      {sale.dueMinor > 0 ? formatTaka(sale.dueMinor) : '—'}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        className="btn py-1 text-[11px]"
                        onClick={() => setReceiptSale(sale)}
                      >
                        Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel xl:col-span-4">
          <div className="panel-head flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-accent" />
              <h2 className="panel-title">
                {feedTab === 'customers' ? 'Top Customers' : 'Recent Expenses'}
              </h2>
            </div>
            <div className="inline-flex rounded border border-line bg-surface-2 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setFeedTab('customers')}
                className={`rounded px-2 py-0.5 font-medium ${
                  feedTab === 'customers'
                    ? 'bg-accent text-accent-contrast'
                    : 'text-fg-3 hover:text-fg'
                }`}
              >
                Customers
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('expenses')}
                className={`rounded px-2 py-0.5 font-medium ${
                  feedTab === 'expenses'
                    ? 'bg-accent text-accent-contrast'
                    : 'text-fg-3 hover:text-fg'
                }`}
              >
                Expenses
              </button>
            </div>
          </div>

          <div className="panel-body space-y-2 text-xs">
            {feedTab === 'customers' ? (
              !data?.topCustomers.length ? (
                <p className="text-fg-3">No customers found.</p>
              ) : (
                <>
                  {data.topCustomers.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between gap-2 rounded-md border border-line/70 bg-surface-2/40 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium text-fg">{c.name}</div>
                        <div className="text-[10px] text-fg-3">
                          {c.rewardPoints > 0 ? `${c.rewardPoints} pts` : '0 pts'}
                          {c.dueMinor > 0 ? ` · Due ${formatTaka(c.dueMinor)}` : ''}
                        </div>
                      </div>
                      <span className="mono-num shrink-0 font-semibold text-ok">
                        {formatTaka(c.totalSpentMinor)}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1 text-right">
                    <Link href="/customers" className="text-[11px] font-medium text-accent hover:underline">
                      All Customers &amp; Loyalty →
                    </Link>
                  </div>
                </>
              )
            ) : !data?.expenseBreakdown.recent.length ? (
              <p className="text-fg-3">No operating expenses recorded yet.</p>
            ) : (
              <>
                {data.expenseBreakdown.recent.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-line/70 bg-surface-2/40 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-fg">{exp.description}</div>
                      <div className="text-[10px] text-fg-3">
                        {exp.category} · {formatDate(exp.spentAt)}
                      </div>
                    </div>
                    <span className="mono-num shrink-0 font-semibold text-danger">
                      -{formatTaka(exp.amountMinor)}
                    </span>
                  </div>
                ))}
                <div className="pt-1 text-right">
                  <Link href="/expenses" className="text-[11px] font-medium text-accent hover:underline">
                    View All Expenses →
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <ReceiptModal
        sale={receiptSale}
        settings={settings}
        onClose={() => setReceiptSale(null)}
      />
    </div>
  );
}
