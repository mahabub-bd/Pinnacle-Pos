'use client';

import { useAuth } from '@/components/auth-provider';
import { Modal, PageHeader, Pagination, ReceiptModal, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import { posFetch } from '@/lib/api-client';
import { loadSettings } from '@/lib/settings-store';
import { formatDateTime, formatTaka, parseTaka } from '@/lib/format';
import {
  DEFAULT_PAYMENT_ACCOUNT_ID,
  PAYMENT_METHOD_LABEL,
  type ChartAccount,
  type Paginated,
  type PaymentMethod,
  type Sale,
  type StoreSettings,
} from '@/lib/types';
import { Banknote, ListOrdered, Printer, RotateCcw, Search } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

export default function SalesPage() {
  const { hasPermission } = useAuth();
  const canReturnOrCollect = hasPermission('sales:return');
  const [salesPage, setSalesPage] = useState<Paginated<Sale> | null>(null);
  const [page, setPage] = useState(1);
  const sales = salesPage?.items ?? [];
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [paymentAccounts, setPaymentAccounts] = useState<ChartAccount[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [paySale, setPaySale] = useState<Sale | null>(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payAccountId, setPayAccountId] = useState(DEFAULT_PAYMENT_ACCOUNT_ID.CASH);
  const [payRef, setPayRef] = useState('');

  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [refundMethod, setRefundMethod] = useState<PaymentMethod | 'AR_CREDIT'>('CASH');
  const [refundAccountId, setRefundAccountId] = useState(DEFAULT_PAYMENT_ACCOUNT_ID.CASH);
  const [returnReason, setReturnReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), limit: '25' });
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      const [saleList, st, accs] = await Promise.all([
        posFetch<Paginated<Sale>>(`sales?${params.toString()}`),
        loadSettings(),
        posFetch<ChartAccount[]>('accounts'),
      ]);
      setSalesPage(saleList);
      setSettings(st);
      setPaymentAccounts(accs.filter((a) => a.active && a.type === 'ASSET' && a.isPaymentAccount));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load sales.', 'error');
    }
  }, [page, search, statusFilter, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openDueModal(sale: Sale) {
    setPaySale(sale);
    setPayAmountText((sale.dueMinor / 100).toFixed(2));
    setPayMethod('CASH');
    setPayAccountId(DEFAULT_PAYMENT_ACCOUNT_ID.CASH);
    setPayRef('');
  }

  async function submitDuePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!paySale) return;
    const amountMinor = parseTaka(payAmountText);
    if (!amountMinor || amountMinor <= 0) {
      showToast('Enter a valid payment amount.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch(`sales/${paySale.id}/pay`, {
        method: 'POST',
        body: { amountMinor, method: payMethod, paymentAccountId: payAccountId, reference: payRef },
      });
      setPaySale(null);
      showToast('Due payment collected and posted to Accounts Receivable (1100).');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not record payment.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function openReturnModal(sale: Sale) {
    setReturnSale(sale);
    const initial: Record<string, number> = {};
    for (const item of sale.items) {
      initial[item.id] = 0;
    }
    setReturnQtys(initial);
    setRefundMethod(sale.dueMinor > 0 ? 'AR_CREDIT' : 'CASH');
    setRefundAccountId(DEFAULT_PAYMENT_ACCOUNT_ID.CASH);
    setReturnReason('');
  }

  async function submitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!returnSale) return;
    const items = Object.entries(returnQtys)
      .filter(([, qty]) => qty > 0)
      .map(([saleItemId, quantity]) => ({ saleItemId, quantity }));
    if (items.length === 0) {
      showToast('Select at least one item quantity to return.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch(`sales/${returnSale.id}/return`, {
        method: 'POST',
        body: {
          items,
          refundMethod,
          refundAccountId: refundMethod === 'AR_CREDIT' ? undefined : refundAccountId,
          reason: returnReason,
        },
      });
      setReturnSale(null);
      showToast('Return processed — inventory restocked & COGS/Sales Returns posted!');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not process return.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="POS Receipts & Credit Recovery"
        title="Sales & Returns"
        subtitle="Inspect receipts, collect customer due balances (AR 1100), and process returns with automatic stock restocking and contra-revenue reversals."
      />

      <div className="panel mb-4 p-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-55">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search receipt #, customer, or product…"
              className="input pl-9 py-1.5 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'PAID', 'PARTIALLY_PAID', 'DUE', 'PARTIALLY_REFUNDED', 'REFUNDED'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setStatusFilter(st);
                  setPage(1);
                }}
                className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.06em] ${
                  statusFilter === st
                    ? 'bg-accent text-accent-contrast'
                    : 'border border-line bg-surface-2 text-fg-2 hover:text-fg'
                }`}
              >
                {st.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Receipt #</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Status</th>
                <th className="text-right">Total</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Due</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {sales.map((sale) => {
                const canReturn = sale.items.some((i) => i.quantity - i.returnedQty > 0);
                return (
                  <tr key={sale.id}>
                    <td className="mono-num font-semibold">
                      <Link href={`/sales/${sale.id}`} className="hover:text-accent hover:underline">
                        {sale.receiptNo}
                      </Link>
                    </td>
                    <td className="text-xs text-fg-3">{formatDateTime(sale.soldAt)}</td>
                    <td>{sale.customerName}</td>
                    <td className="text-xs text-fg-2">
                      {sale.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                    </td>
                    <td>
                      <StatusBadge status={sale.status} />
                    </td>
                    <td className="mono-num text-right font-medium">
                      {formatTaka(sale.totalMinor)}
                      {sale.refundedMinor > 0 ? (
                        <div className="text-[10px] text-danger">
                          Ret -{formatTaka(sale.refundedMinor)}
                        </div>
                      ) : null}
                    </td>
                    <td className="mono-num text-right text-ok">{formatTaka(sale.paidMinor)}</td>
                    <td className="mono-num text-right text-danger">
                      {sale.dueMinor > 0 ? formatTaka(sale.dueMinor) : '—'}
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Link
                          href={`/sales/${sale.id}`}
                          className="btn p-1.5"
                          title="Details"
                          aria-label={`View details for receipt ${sale.receiptNo}`}
                        >
                          <ListOrdered className="h-3.5 w-3.5" />
                        </Link>
                        <button
                          type="button"
                          className="btn p-1.5"
                          title="Receipt"
                          aria-label={`Print receipt ${sale.receiptNo}`}
                          onClick={() => setReceiptSale(sale)}
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                        {canReturnOrCollect && sale.dueMinor > 0 ? (
                          <button
                            type="button"
                            className="btn-primary p-1.5"
                            title="Collect Due"
                            aria-label={`Collect due for receipt ${sale.receiptNo}`}
                            onClick={() => openDueModal(sale)}
                          >
                            <Banknote className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                        {canReturnOrCollect && canReturn ? (
                          <button
                            type="button"
                            className="btn p-1.5"
                            title="Return"
                            aria-label={`Process return for receipt ${sale.receiptNo}`}
                            onClick={() => openReturnModal(sale)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-fg-3">
                    No matching sales found.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <Pagination
          page={salesPage?.page ?? 1}
          pageCount={salesPage?.pageCount ?? 1}
          total={salesPage?.total ?? 0}
          onPageChange={setPage}
          unit="sales"
        />
      </div>

      {/* Collect Due Modal */}
      <Modal
        open={Boolean(paySale)}
        onClose={() => setPaySale(null)}
        title={`Collect Due · ${paySale?.receiptNo ?? ''}`}
        subtitle="Debits selected payment account and credits 1100 Accounts Receivable."
      >
        <form onSubmit={submitDuePayment} className="space-y-3.5">
          <div className="flex justify-between rounded-md border border-line bg-surface-2 px-3 py-2 text-xs">
            <span>Remaining Due ({paySale?.customerName})</span>
            <strong className="mono-num text-danger">
              {paySale ? formatTaka(paySale.dueMinor) : '—'}
            </strong>
          </div>
          <div>
            <label className="label">Payment Amount (৳ BDT) *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={payAmountText}
              onChange={(e) => setPayAmountText(e.target.value)}
              className="input mono-num"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Method</label>
              <select
                value={payMethod}
                onChange={(e) => {
                  const m = e.target.value as PaymentMethod;
                  setPayMethod(m);
                  setPayAccountId(DEFAULT_PAYMENT_ACCOUNT_ID[m]);
                }}
                className="input text-xs"
              >
                {(Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_METHOD_LABEL[m]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Deposit COA Account</label>
              <select
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="input text-xs"
              >
                {paymentAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Reference</label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Optional payment reference"
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setPaySale(null)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Posting…' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Return / Refund Modal */}
      <Modal
        open={Boolean(returnSale)}
        onClose={() => setReturnSale(null)}
        title={`Process Return · ${returnSale?.receiptNo ?? ''}`}
        subtitle="Restocks returned items, reverses COGS (5100 → 1200), and debits Sales Returns (4080) & VAT Payable (2200)."
        maxWidth="max-w-xl"
      >
        <form onSubmit={submitReturn} className="space-y-4">
          <div className="space-y-2">
            {(returnSale?.items ?? []).map((item) => {
              const maxRet = item.quantity - item.returnedQty;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-fg">{item.productName}</div>
                    <div className="mono-num text-[11px] text-fg-3">
                      Sold: {item.quantity} · Already Returned: {item.returnedQty} · Unit:{' '}
                      {formatTaka(item.unitPriceMinor)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-fg-3">Return Qty:</span>
                    <input
                      type="number"
                      min={0}
                      max={maxRet}
                      disabled={maxRet <= 0}
                      value={returnQtys[item.id] ?? 0}
                      onChange={(e) =>
                        setReturnQtys((prev) => ({
                          ...prev,
                          [item.id]: Math.max(0, Math.min(maxRet, Number(e.target.value) || 0)),
                        }))
                      }
                      className="input w-20 py-1 text-center mono-num"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Refund Settlement</label>
              <select
                value={refundMethod}
                onChange={(e) => {
                  const val = e.target.value as PaymentMethod | 'AR_CREDIT';
                  setRefundMethod(val);
                  if (val !== 'AR_CREDIT') {
                    setRefundAccountId(DEFAULT_PAYMENT_ACCOUNT_ID[val]);
                  }
                }}
                className="input text-xs"
              >
                {returnSale && returnSale.dueMinor > 0 ? (
                  <option value="AR_CREDIT">Reduce Customer Due (AR 1100)</option>
                ) : null}
                {(Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((m) => (
                  <option key={m} value={m}>
                    Refund via {PAYMENT_METHOD_LABEL[m]}
                  </option>
                ))}
              </select>
            </div>
            {refundMethod !== 'AR_CREDIT' ? (
              <div>
                <label className="label">Refund From Account</label>
                <select
                  value={refundAccountId}
                  onChange={(e) => setRefundAccountId(e.target.value)}
                  className="input text-xs"
                >
                  {paymentAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <div>
            <label className="label">Return Reason</label>
            <input
              type="text"
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="e.g. Defective unit / wrong item"
              className="input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setReturnSale(null)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-danger">
              {submitting ? 'Processing…' : 'Confirm Return & Post Reversal'}
            </button>
          </div>
        </form>
      </Modal>

      <ReceiptModal sale={receiptSale} settings={settings} onClose={() => setReceiptSale(null)} />
      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
