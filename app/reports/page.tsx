'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Printer,
  Calendar,
  RefreshCw,
} from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDate, formatDateTime, formatTaka, todayIsoDate } from '@/lib/format';
import { PageHeader, StatusBadge } from '@/components/ui';
import type { ComprehensiveReport } from '@/lib/report-service';
import { PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/types';

type ReportTab = 'sales' | 'expenses' | 'tax_inv' | 'pnl' | 'bs' | 'tb' | 'journals';

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function escapeCsv(val: string | number | null | undefined): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>) {
  const lines = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ReportsPage() {
  const [data, setData] = useState<ComprehensiveReport | null>(null);
  const [tab, setTab] = useState<ReportTab>('sales');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReports = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (from) qs.set('from', from);
      if (to) qs.set('to', to);
      const query = qs.toString();
      const res = await posFetch<ComprehensiveReport>(query ? `reports?${query}` : 'reports');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReports('', '');
  }, [loadReports]);

  function applyPreset(preset: 'all' | 'today' | '7d' | '30d' | 'month' | 'year') {
    const today = todayIsoDate();
    let f = '';
    let t = '';
    if (preset === 'today') {
      f = today;
      t = today;
    } else if (preset === '7d') {
      f = daysAgoIso(6);
      t = today;
    } else if (preset === '30d') {
      f = daysAgoIso(29);
      t = today;
    } else if (preset === 'month') {
      f = `${today.slice(0, 7)}-01`;
      t = today;
    } else if (preset === 'year') {
      f = `${today.slice(0, 4)}-01-01`;
      t = today;
    }
    setFromDate(f);
    setToDate(t);
    void loadReports(f, t);
  }

  function handleExportCsv() {
    if (!data) return;
    const suffix = `${fromDate || 'all'}_${toDate || 'today'}`;
    if (tab === 'sales') {
      downloadCsv(
        `sales-report-${suffix}.csv`,
        ['SKU', 'Product', 'Category', 'Sub-Category', 'Units Sold', 'Revenue (BDT)', 'COGS (BDT)', 'Profit (BDT)'],
        data.salesReport.topProducts.map((p) => [
          p.sku,
          p.name,
          p.category,
          p.subcategory ?? '',
          p.qtySold,
          (p.revenueMinor / 100).toFixed(2),
          (p.costMinor / 100).toFixed(2),
          (p.profitMinor / 100).toFixed(2),
        ]),
      );
    } else if (tab === 'expenses') {
      downloadCsv(
        `expense-report-${suffix}.csv`,
        ['Date', 'Category', 'Description', 'Vendor', 'Expense Account', 'Payment Account', 'Amount (BDT)'],
        data.expenseReport.recentExpenses.map((e) => [
          e.spentAt.slice(0, 10),
          e.category,
          e.description,
          e.vendorName ?? '',
          e.expenseAccountName,
          e.paymentAccountName,
          (e.amountMinor / 100).toFixed(2),
        ]),
      );
    } else if (tab === 'tax_inv') {
      downloadCsv(
        `inventory-valuation-${suffix}.csv`,
        ['Category', 'SKU Count', 'Units on Hand', 'Cost Valuation (BDT)', 'Retail Valuation (BDT)'],
        data.inventorySummary.byCategory.map((c) => [
          c.category,
          c.skuCount,
          c.totalUnits,
          (c.costValuationMinor / 100).toFixed(2),
          (c.retailValuationMinor / 100).toFixed(2),
        ]),
      );
    } else if (tab === 'tb') {
      downloadCsv(
        `trial-balance-${suffix}.csv`,
        ['Code', 'Account', 'Type', 'Ending Debit (BDT)', 'Ending Credit (BDT)'],
        data.trialBalance.lines.map((l) => [
          l.code,
          l.name,
          l.type,
          (l.endingDebitMinor / 100).toFixed(2),
          (l.endingCreditMinor / 100).toFixed(2),
        ]),
      );
    } else if (tab === 'pnl') {
      const rows: Array<Array<string | number>> = [
        ...data.profitAndLoss.revenueAccounts.map((a) => ['Revenue', a.code, a.name, (a.balanceMinor / 100).toFixed(2)]),
        ['Subtotal', '', 'Net Revenue', (data.profitAndLoss.netRevenueMinor / 100).toFixed(2)],
        ...data.profitAndLoss.cogsAccounts.map((a) => ['COGS', a.code, a.name, (a.balanceMinor / 100).toFixed(2)]),
        ['Subtotal', '', 'Gross Profit', (data.profitAndLoss.grossProfitMinor / 100).toFixed(2)],
        ...data.profitAndLoss.operatingExpenseAccounts.map((a) => ['Operating Expense', a.code, a.name, (a.balanceMinor / 100).toFixed(2)]),
        ['Total', '', 'Net Profit / (Loss)', (data.profitAndLoss.netProfitMinor / 100).toFixed(2)],
      ];
      downloadCsv(`profit-and-loss-${suffix}.csv`, ['Section', 'Code', 'Account / Line', 'Amount (BDT)'], rows);
    } else if (tab === 'bs') {
      const rows: Array<Array<string | number>> = [
        ...data.balanceSheet.assetAccounts.map((a) => ['Asset', a.code, a.name, (a.balanceMinor / 100).toFixed(2)]),
        ...data.balanceSheet.liabilityAccounts.map((a) => ['Liability', a.code, a.name, (a.balanceMinor / 100).toFixed(2)]),
        ...data.balanceSheet.equityAccounts.map((a) => ['Equity', a.code, a.name, (a.balanceMinor / 100).toFixed(2)]),
        ['Equity', '', 'Current Period Net Earnings', (data.balanceSheet.currentEarningsMinor / 100).toFixed(2)],
      ];
      downloadCsv(`balance-sheet-${suffix}.csv`, ['Group', 'Code', 'Account', 'Balance (BDT)'], rows);
    } else {
      downloadCsv(
        `journal-log-${suffix}.csv`,
        ['Entry Date', 'Source Type', 'Description', 'Account Code', 'Account Name', 'Debit (BDT)', 'Credit (BDT)'],
        data.recentJournals.flatMap((je) =>
          je.lines.map((l) => [
            je.entryDate,
            je.sourceType,
            je.description,
            l.accountCode,
            l.accountName,
            l.debitMinor > 0 ? (l.debitMinor / 100).toFixed(2) : '0.00',
            l.creditMinor > 0 ? (l.creditMinor / 100).toFixed(2) : '0.00',
          ]),
        ),
      );
    }
  }

  const periodSupported = tab === 'sales' || tab === 'expenses' || tab === 'tax_inv';

  return (
    <div>
      <PageHeader
        eyebrow="Operational & Financial Intelligence"
        title="Reports & Analytics"
        subtitle="Period-filtered Sales, Operating Expenses, Tax & Stock Valuation alongside real-time Trial Balance, Income Statement, Balance Sheet, and General Journal."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {data ? (
              <span
                className={`badge ${
                  data.trialBalance.balanced && data.balanceSheet.balanced
                    ? 'badge-ok'
                    : 'badge-danger'
                }`}
              >
                {data.trialBalance.balanced && data.balanceSheet.balanced ? (
                  <>
                    <CheckCircle2 className="h-3 w-3" /> Books Balanced (Dr = Cr)
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3 w-3" /> Imbalance Detected
                  </>
                )}
              </span>
            ) : null}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data}
              className="btn"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="btn print:hidden"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        }
      />

      {error ? (
        <div className="mb-4 rounded-md border border-danger/30 bg-danger-wash p-4 text-xs text-danger">
          {error}
        </div>
      ) : null}

      {/* Date Range Controls */}
      <div className="panel mb-4 flex flex-wrap items-center justify-between gap-3 p-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar className="mr-1 h-3.5 w-3.5 text-fg-3" />
          {[
            { id: 'all', label: 'All Time' },
            { id: 'today', label: 'Today' },
            { id: '7d', label: 'Last 7d' },
            { id: '30d', label: 'Last 30d' },
            { id: 'month', label: 'This Month' },
            { id: 'year', label: 'YTD' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => applyPreset(p.id as Parameters<typeof applyPreset>[0])}
              className="btn py-1 px-2.5 text-xs"
            >
              {p.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadReports(fromDate, toDate);
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="input w-auto py-1 text-xs"
            aria-label="From date"
          />
          <span className="text-xs text-fg-3">to</span>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="input w-auto py-1 text-xs"
            aria-label="To date"
          />
          <button type="submit" disabled={loading} className="btn-primary py-1 px-3 text-xs">
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Apply
          </button>
        </form>
      </div>

      {/* Report Tabs */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'sales', label: 'Sales Report' },
            { id: 'expenses', label: 'Expense Report' },
            { id: 'tax_inv', label: 'Tax & Inventory' },
            { id: 'pnl', label: 'Profit & Loss' },
            { id: 'bs', label: 'Balance Sheet' },
            { id: 'tb', label: 'Trial Balance' },
            { id: 'journals', label: 'General Journal' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as ReportTab)}
              className={tab === t.id ? 'btn-primary py-1.5 text-xs' : 'btn py-1.5 text-xs'}
            >
              {t.label}
            </button>
          ))}
        </div>
        {data ? (
          <div className="text-[11px] text-fg-3">
            {periodSupported
              ? data.range.from || data.range.to
                ? `Showing ${data.range.from ?? 'beginning'} → ${data.range.to ?? 'now'}`
                : 'Showing all-time transactional data'
              : 'Showing full cumulative general ledger balances'}
          </div>
        ) : null}
      </div>

      {/* 1. Sales Report */}
      {data && tab === 'sales' ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-3.5">
              <div className="label">Net Sales Revenue (ex. VAT)</div>
              <div className="mono-num text-xl font-semibold">
                {formatTaka(data.salesReport.summary.netRevenueMinor)}
              </div>
              <div className="text-[11px] text-fg-3">
                Discounts: {formatTaka(data.salesReport.summary.discountsMinor)} · Refunds:{' '}
                {formatTaka(data.salesReport.summary.refundsMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Gross Profit &amp; Margin</div>
              <div className="mono-num text-xl font-semibold text-ok">
                {formatTaka(data.salesReport.summary.grossProfitMinor)}
              </div>
              <div className="text-[11px] text-fg-3">
                Margin {data.salesReport.summary.grossMarginPct}% · COGS{' '}
                {formatTaka(data.salesReport.summary.cogsMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Orders &amp; Avg Ticket</div>
              <div className="mono-num text-xl font-semibold">
                {data.salesReport.summary.totalOrders} orders
              </div>
              <div className="text-[11px] text-fg-3">
                Avg Ticket: {formatTaka(data.salesReport.summary.avgTicketMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Collected vs Customer Due</div>
              <div className="mono-num text-xl font-semibold text-accent">
                {formatTaka(data.salesReport.summary.collectedMinor)}
              </div>
              <div className="text-[11px] text-fg-3">
                Outstanding Due: {formatTaka(data.salesReport.summary.dueMinor)}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Sales by Category</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th className="text-right">Units</th>
                      <th className="text-right">Revenue</th>
                      <th className="text-right">Gross Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.salesReport.byCategory.map((c) => (
                      <tr key={c.category}>
                        <td className="font-medium">{c.category}</td>
                        <td className="mono-num text-right">{c.unitsSold}</td>
                        <td className="mono-num text-right">{formatTaka(c.revenueMinor)}</td>
                        <td className="mono-num text-right font-semibold text-ok">
                          {formatTaka(c.profitMinor)}
                        </td>
                      </tr>
                    ))}
                    {data.salesReport.byCategory.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-xs text-fg-3">
                          No sales in this date range.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Tender &amp; Payment Mix</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Payment Method</th>
                      <th className="text-right">Transactions</th>
                      <th className="text-right">Amount Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.salesReport.byPaymentMethod.map((pm) => (
                      <tr key={pm.method}>
                        <td className="font-medium">
                          {PAYMENT_METHOD_LABEL[pm.method as PaymentMethod] ?? pm.method}
                        </td>
                        <td className="mono-num text-right">{pm.transactions}</td>
                        <td className="mono-num text-right font-semibold">
                          {formatTaka(pm.amountMinor)}
                        </td>
                      </tr>
                    ))}
                    {data.salesReport.byPaymentMethod.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="py-6 text-center text-xs text-fg-3">
                          No payments recorded in this date range.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Top Selling Products</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th>Category</th>
                    <th className="text-right">Net Units</th>
                    <th className="text-right">Revenue</th>
                    <th className="text-right">COGS</th>
                    <th className="text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.salesReport.topProducts.map((p) => (
                    <tr key={p.productId}>
                      <td className="mono-num text-xs text-fg-3">{p.sku}</td>
                      <td className="font-medium">{p.name}</td>
                      <td className="text-xs text-fg-2">
                        {p.category}
                        {p.subcategory ? ` · ${p.subcategory}` : ''}
                      </td>
                      <td className="mono-num text-right font-semibold">{p.qtySold}</td>
                      <td className="mono-num text-right">{formatTaka(p.revenueMinor)}</td>
                      <td className="mono-num text-right text-fg-2">{formatTaka(p.costMinor)}</td>
                      <td className="mono-num text-right font-semibold text-ok">
                        {formatTaka(p.profitMinor)}
                      </td>
                    </tr>
                  ))}
                  {data.salesReport.topProducts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-xs text-fg-3">
                        No product sales found in this range.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Daily Sales Trend</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th className="text-right">Orders</th>
                    <th className="text-right">Net Revenue</th>
                    <th className="text-right">VAT</th>
                    <th className="text-right">COGS</th>
                    <th className="text-right">Gross Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.salesReport.byDay.map((d) => (
                    <tr key={d.date}>
                      <td className="mono-num text-xs font-medium">{d.date}</td>
                      <td className="mono-num text-right">{d.orders}</td>
                      <td className="mono-num text-right">{formatTaka(d.revenueMinor)}</td>
                      <td className="mono-num text-right text-fg-2">{formatTaka(d.taxMinor)}</td>
                      <td className="mono-num text-right text-fg-2">{formatTaka(d.costMinor)}</td>
                      <td className="mono-num text-right font-semibold text-ok">
                        {formatTaka(d.profitMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* 2. Expense Report */}
      {data && tab === 'expenses' ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="panel p-3.5">
              <div className="label">Total Operating Expenses</div>
              <div className="mono-num text-xl font-semibold text-danger">
                {formatTaka(data.expenseReport.summary.totalExpensesMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Expense Entries</div>
              <div className="mono-num text-xl font-semibold">
                {data.expenseReport.summary.expenseCount}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Average Expense Voucher</div>
              <div className="mono-num text-xl font-semibold">
                {formatTaka(data.expenseReport.summary.avgExpenseMinor)}
              </div>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Spend by Expense Category</h2>
                <Link href="/expense-categories" className="text-xs font-medium text-accent hover:underline">
                  Manage Categories
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th className="text-right">Entries</th>
                      <th className="text-right">Share</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.expenseReport.byCategory.map((c) => (
                      <tr key={c.category}>
                        <td className="font-medium">{c.category}</td>
                        <td className="mono-num text-right">{c.count}</td>
                        <td className="mono-num text-right text-xs text-fg-3">{c.pct}%</td>
                        <td className="mono-num text-right font-semibold text-danger">
                          {formatTaka(c.amountMinor)}
                        </td>
                      </tr>
                    ))}
                    {data.expenseReport.byCategory.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-xs text-fg-3">
                          No expenses recorded in this range.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h2 className="panel-title">Spend by Expense COA Account</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>COA Account</th>
                      <th className="text-right">Entries</th>
                      <th className="text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.expenseReport.byAccount.map((a) => (
                      <tr key={a.accountId}>
                        <td>
                          <Link href={`/accounts/${a.accountId}`} className="hover:text-accent hover:underline">
                            <span className="mono-num mr-2 text-xs text-fg-3">{a.accountCode}</span>
                            {a.accountName}
                          </Link>
                        </td>
                        <td className="mono-num text-right">{a.count}</td>
                        <td className="mono-num text-right font-semibold text-danger">
                          {formatTaka(a.amountMinor)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Expense Ledger Detail (Latest 50)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th>Vendor</th>
                    <th>Expense COA</th>
                    <th>Paid From</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {data.expenseReport.recentExpenses.map((e) => (
                    <tr key={e.id}>
                      <td className="text-xs text-fg-3">{formatDate(e.spentAt)}</td>
                      <td>
                        <span className="badge">{e.category}</span>
                      </td>
                      <td className="font-medium">{e.description}</td>
                      <td className="text-xs text-fg-2">{e.vendorName || '—'}</td>
                      <td className="mono-num text-xs">{e.expenseAccountName}</td>
                      <td className="mono-num text-xs">{e.paymentAccountName}</td>
                      <td className="mono-num text-right font-semibold text-danger">
                        {formatTaka(e.amountMinor)}
                      </td>
                    </tr>
                  ))}
                  {data.expenseReport.recentExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-xs text-fg-3">
                        No expense vouchers in this date range.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* 3. Tax & Inventory Report */}
      {data && tab === 'tax_inv' ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-3.5">
              <div className="label">Taxable Sales Base</div>
              <div className="mono-num text-xl font-semibold">
                {formatTaka(data.taxReport.taxableSalesMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">VAT Collected</div>
              <div className="mono-num text-xl font-semibold">
                {formatTaka(data.taxReport.taxCollectedMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">VAT Refunded on Returns</div>
              <div className="mono-num text-xl font-semibold text-warn">
                {formatTaka(data.taxReport.taxRefundedMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Net Period VAT Liability</div>
              <div className="mono-num text-xl font-semibold text-accent">
                {formatTaka(data.taxReport.netTaxLiabilityMinor)}
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">VAT Breakdown by Tax Rate</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>VAT Rate</th>
                    <th className="text-right">Sales Orders</th>
                    <th className="text-right">Net Taxable Base</th>
                    <th className="text-right">VAT Charged</th>
                  </tr>
                </thead>
                <tbody>
                  {data.taxReport.byRate.map((r) => (
                    <tr key={r.taxRate}>
                      <td className="mono-num font-semibold">{r.taxRate}%</td>
                      <td className="mono-num text-right">{r.orders}</td>
                      <td className="mono-num text-right">{formatTaka(r.taxableBaseMinor)}</td>
                      <td className="mono-num text-right font-semibold">
                        {formatTaka(r.taxMinor)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="panel p-3.5">
              <div className="label">Inventory SKUs &amp; Units</div>
              <div className="mono-num text-xl font-semibold">
                {data.inventorySummary.totalUnits} units
              </div>
              <div className="text-[11px] text-fg-3">
                {data.inventorySummary.activeSkus} active SKUs ({data.inventorySummary.totalSkus} total)
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Stock Cost Valuation</div>
              <div className="mono-num text-xl font-semibold text-ok">
                {formatTaka(data.inventorySummary.costValuationMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Retail Stock Value</div>
              <div className="mono-num text-xl font-semibold">
                {formatTaka(data.inventorySummary.retailValuationMinor)}
              </div>
              <div className="text-[11px] text-fg-3">
                Potential Margin: {formatTaka(data.inventorySummary.potentialMarginMinor)}
              </div>
            </div>
            <div className="panel p-3.5">
              <div className="label">Replenishment Alerts</div>
              <div className="mono-num text-xl font-semibold text-warn">
                {data.inventorySummary.lowStockCount} low · {data.inventorySummary.outOfStockCount} out
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Inventory Valuation by Category (Live Snapshot)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="text-right">SKUs</th>
                    <th className="text-right">Units on Hand</th>
                    <th className="text-right">Cost Value</th>
                    <th className="text-right">Retail Value</th>
                  </tr>
                </thead>
                <tbody>
                  {data.inventorySummary.byCategory.map((c) => (
                    <tr key={c.category}>
                      <td className="font-medium">{c.category}</td>
                      <td className="mono-num text-right">{c.skuCount}</td>
                      <td className="mono-num text-right">{c.totalUnits}</td>
                      <td className="mono-num text-right font-semibold text-ok">
                        {formatTaka(c.costValuationMinor)}
                      </td>
                      <td className="mono-num text-right">{formatTaka(c.retailValuationMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* 4. Trial Balance */}
      {data && tab === 'tb' ? (
        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Trial Balance</h2>
            <span className={`badge ${data.trialBalance.balanced ? 'badge-ok' : 'badge-danger'}`}>
              {data.trialBalance.balanced ? 'Balanced' : 'Unbalanced'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Account</th>
                  <th>Type</th>
                  <th className="text-right">Ending Debit</th>
                  <th className="text-right">Ending Credit</th>
                </tr>
              </thead>
              <tbody>
                {data.trialBalance.lines.map((line) => (
                  <tr key={line.accountId}>
                    <td className="mono-num font-semibold">{line.code}</td>
                    <td>
                      <Link href={`/accounts/${line.accountId}`} className="hover:text-accent hover:underline">
                        {line.name}
                      </Link>
                    </td>
                    <td>
                      <StatusBadge status={line.type} />
                    </td>
                    <td className="mono-num text-right">
                      {line.endingDebitMinor > 0 ? formatTaka(line.endingDebitMinor) : '—'}
                    </td>
                    <td className="mono-num text-right">
                      {line.endingCreditMinor > 0 ? formatTaka(line.endingCreditMinor) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-line-strong bg-surface-2 font-semibold">
                  <td colSpan={3} className="px-3.5 py-3 text-xs uppercase tracking-wider">
                    Totals
                  </td>
                  <td className="mono-num px-3.5 py-3 text-right">
                    {formatTaka(data.trialBalance.totalDebitMinor)}
                  </td>
                  <td className="mono-num px-3.5 py-3 text-right">
                    {formatTaka(data.trialBalance.totalCreditMinor)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : null}

      {/* 5. Profit & Loss */}
      {data && tab === 'pnl' ? (
        <div className="panel max-w-3xl">
          <div className="panel-head">
            <h2 className="panel-title">Profit &amp; Loss Statement (Income Statement)</h2>
          </div>
          <div className="panel-body space-y-5 text-sm">
            <div>
              <div className="label mb-2">Revenue (Net of Sales Discounts &amp; Returns)</div>
              <div className="space-y-1.5">
                {data.profitAndLoss.revenueAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between border-b border-line/60 pb-1">
                    <Link href={`/accounts/${a.id}`} className="hover:text-accent hover:underline">
                      <span className="mono-num mr-2 text-xs text-fg-3">{a.code}</span>
                      {a.name}
                    </Link>
                    <span className="mono-num">{formatTaka(a.balanceMinor)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-1 font-semibold">
                  <span>Net Revenue</span>
                  <span className="mono-num">{formatTaka(data.profitAndLoss.netRevenueMinor)}</span>
                </div>
              </div>
            </div>

            <div>
              <div className="label mb-2">Cost of Goods Sold (COGS)</div>
              <div className="space-y-1.5">
                {data.profitAndLoss.cogsAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between border-b border-line/60 pb-1">
                    <Link href={`/accounts/${a.id}`} className="hover:text-accent hover:underline">
                      <span className="mono-num mr-2 text-xs text-fg-3">{a.code}</span>
                      {a.name}
                    </Link>
                    <span className="mono-num">{formatTaka(a.balanceMinor)}</span>
                  </div>
                ))}
                <div className="flex justify-between rounded-md bg-surface-2 px-3 py-2 font-semibold">
                  <span>Gross Profit</span>
                  <span className="mono-num text-ok">
                    {formatTaka(data.profitAndLoss.grossProfitMinor)}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <div className="label mb-2">Operating Expenses</div>
              <div className="space-y-1.5">
                {data.profitAndLoss.operatingExpenseAccounts.map((a) => (
                  <div key={a.id} className="flex justify-between border-b border-line/60 pb-1">
                    <Link href={`/accounts/${a.id}`} className="hover:text-accent hover:underline">
                      <span className="mono-num mr-2 text-xs text-fg-3">{a.code}</span>
                      {a.name}
                    </Link>
                    <span className="mono-num">{formatTaka(a.balanceMinor)}</span>
                  </div>
                ))}
                <div className="flex justify-between pt-1 font-semibold">
                  <span>Total Operating Expenses</span>
                  <span className="mono-num text-danger">
                    {formatTaka(data.profitAndLoss.operatingExpensesMinor)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-accent/30 bg-accent-wash px-4 py-3 text-base font-bold">
              <span>Net Profit / (Loss)</span>
              <span
                className={`mono-num ${
                  data.profitAndLoss.netProfitMinor >= 0 ? 'text-ok' : 'text-danger'
                }`}
              >
                {formatTaka(data.profitAndLoss.netProfitMinor)}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* 6. Balance Sheet */}
      {data && tab === 'bs' ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Assets</h2>
              <span className="mono-num text-sm font-bold text-ok">
                {formatTaka(data.balanceSheet.totalAssetsMinor)}
              </span>
            </div>
            <div className="panel-body space-y-2 text-sm">
              {data.balanceSheet.assetAccounts.map((a) => (
                <div key={a.id} className="flex justify-between border-b border-line/60 pb-1.5">
                  <Link href={`/accounts/${a.id}`} className="hover:text-accent hover:underline">
                    <span className="mono-num mr-2 text-xs text-fg-3">{a.code}</span>
                    {a.name}
                  </Link>
                  <span className="mono-num font-medium">{formatTaka(a.balanceMinor)}</span>
                </div>
              ))}
              <div className="flex justify-between pt-2 text-base font-bold">
                <span>Total Assets</span>
                <span className="mono-num">{formatTaka(data.balanceSheet.totalAssetsMinor)}</span>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-head">
              <h2 className="panel-title">Liabilities &amp; Equity</h2>
              <span className={`badge ${data.balanceSheet.balanced ? 'badge-ok' : 'badge-danger'}`}>
                {data.balanceSheet.balanced ? 'A = L + E Balanced' : 'Imbalanced'}
              </span>
            </div>
            <div className="panel-body space-y-4 text-sm">
              <div>
                <div className="label mb-2">Liabilities</div>
                <div className="space-y-1.5">
                  {data.balanceSheet.liabilityAccounts.map((a) => (
                    <div key={a.id} className="flex justify-between border-b border-line/60 pb-1">
                      <Link href={`/accounts/${a.id}`} className="hover:text-accent hover:underline">
                        <span className="mono-num mr-2 text-xs text-fg-3">{a.code}</span>
                        {a.name}
                      </Link>
                      <span className="mono-num">{formatTaka(a.balanceMinor)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-1 font-semibold">
                    <span>Total Liabilities</span>
                    <span className="mono-num">{formatTaka(data.balanceSheet.totalLiabilitiesMinor)}</span>
                  </div>
                </div>
              </div>

              <div>
                <div className="label mb-2">Owner Equity</div>
                <div className="space-y-1.5">
                  {data.balanceSheet.equityAccounts.map((a) => (
                    <div key={a.id} className="flex justify-between border-b border-line/60 pb-1">
                      <Link href={`/accounts/${a.id}`} className="hover:text-accent hover:underline">
                        <span className="mono-num mr-2 text-xs text-fg-3">{a.code}</span>
                        {a.name}
                      </Link>
                      <span className="mono-num">{formatTaka(a.balanceMinor)}</span>
                    </div>
                  ))}
                  <div className="flex justify-between border-b border-line/60 pb-1">
                    <span>Current Period Net Earnings</span>
                    <span className="mono-num">{formatTaka(data.balanceSheet.currentEarningsMinor)}</span>
                  </div>
                  <div className="flex justify-between pt-1 font-semibold">
                    <span>Total Equity</span>
                    <span className="mono-num">
                      {formatTaka(data.balanceSheet.totalEquityWithEarningsMinor)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-between border-t border-line-strong pt-2 text-base font-bold">
                <span>Total Liabilities + Equity</span>
                <span className="mono-num">
                  {formatTaka(
                    data.balanceSheet.totalLiabilitiesMinor +
                      data.balanceSheet.totalEquityWithEarningsMinor,
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* 7. General Journal Audit Log */}
      {data && tab === 'journals' ? (
        <div className="space-y-3">
          {data.recentJournals.map((je) => (
            <div key={je.id} className="panel overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2 px-4 py-2.5 text-xs">
                <div className="flex items-center gap-2">
                  <span className="badge">{je.sourceType.replace(/_/g, ' ')}</span>
                  <span className="font-semibold text-fg">{je.description}</span>
                </div>
                <span className="text-fg-3">{formatDateTime(je.entryDate)}</span>
              </div>
              <table className="data-table">
                <tbody>
                  {je.lines.map((l) => (
                    <tr key={l.id}>
                      <td className="mono-num w-24 text-xs text-fg-3">{l.accountCode}</td>
                      <td className="text-xs">
                        <Link href={`/accounts/${l.accountId}`} className="hover:text-accent hover:underline">
                          {l.accountName}
                        </Link>
                      </td>
                      <td className="mono-num w-36 text-right text-xs">
                        {l.debitMinor > 0 ? formatTaka(l.debitMinor) : ''}
                      </td>
                      <td className="mono-num w-36 text-right text-xs">
                        {l.creditMinor > 0 ? formatTaka(l.creditMinor) : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
