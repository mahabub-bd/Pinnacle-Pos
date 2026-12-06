'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Banknote, Loader2 } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { loadSettings } from '@/lib/settings-store';
import { formatDateTime, formatTaka, parseTaka } from '@/lib/format';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import {
  ACCOUNT_IDS,
  type ChartAccount,
  type Purchase,
  type StoreSettings,
} from '@/lib/types';

/**
 * @react-pdf/renderer reaches for browser APIs at import time, so the PDF button
 * is loaded client-side only. `ssr: false` is valid here because this page is
 * itself a Client Component.
 */
const PurchasePdfButton = dynamic(() => import('@/components/purchase-pdf'), { ssr: false });

export default function PurchaseDetailPage() {
  const params = useParams<{ id: string }>();
  const purchaseId = params.id;

  const [purchase, setPurchase] = useState<Purchase | null>(null);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [paymentAccounts, setPaymentAccounts] = useState<ChartAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [payModalOpen, setPayModalOpen] = useState(false);
  const [payAmountText, setPayAmountText] = useState('');
  const [payAccId, setPayAccId] = useState<string>(ACCOUNT_IDS.BANK);
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const [purchaseResult, settingsResult, accs] = await Promise.all([
        posFetch<Purchase>(`purchases/${purchaseId}`),
        loadSettings().catch(() => null),
        posFetch<ChartAccount[]>('accounts').catch(() => [] as ChartAccount[]),
      ]);
      setPurchase(purchaseResult);
      setSettings(settingsResult);
      setPaymentAccounts(accs.filter((a) => a.active && a.type === 'ASSET' && a.isPaymentAccount));
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load this purchase.');
    } finally {
      setLoading(false);
    }
  }, [purchaseId]);

  useEffect(() => {
    void load();
  }, [load]);

  const itemsSubtotalMinor = useMemo(
    () => (purchase ? purchase.items.reduce((sum, item) => sum + item.lineTotalMinor, 0) : 0),
    [purchase],
  );
  const totalQty = useMemo(
    () => (purchase ? purchase.items.reduce((sum, item) => sum + item.quantity, 0) : 0),
    [purchase],
  );

  function openPayModal() {
    if (!purchase) return;
    setPayAmountText((purchase.dueMinor / 100).toFixed(2));
    setPayAccId(paymentAccounts[0]?.id ?? ACCOUNT_IDS.BANK);
    setPayRef('');
    setPayNote('');
    setPayModalOpen(true);
  }

  async function submitPaySupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!purchase) return;
    const amountMinor = parseTaka(payAmountText);
    if (!amountMinor || amountMinor <= 0) {
      showToast('Enter a valid amount.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch(`purchases/${purchase.id}/pay`, {
        method: 'POST',
        body: {
          amountMinor,
          paymentAccountId: payAccId,
          reference: payRef,
          note: payNote,
        },
      });
      setPayModalOpen(false);
      showToast('Supplier payment posted (2000 Accounts Payable debited).');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="panel flex items-center justify-center gap-2 p-10 text-xs text-fg-3">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading purchase details…
      </div>
    );
  }

  if (error || !purchase) {
    return (
      <div>
        <Link href="/purchases" className="btn mb-4 py-1 text-[11px]">
          <ArrowLeft className="h-3 w-3" />
          Back to Purchases
        </Link>
        <div className="panel flex items-center gap-2 p-6 text-xs text-danger">
          <AlertCircle className="h-4 w-4" />
          {error || 'Purchase order not found.'}
        </div>
      </div>
    );
  }

  const payments = purchase.payments ?? [];
  const accountLabel = purchase.paymentAccountName
    ? `${purchase.paymentAccountCode ? `${purchase.paymentAccountCode} — ` : ''}${purchase.paymentAccountName}`
    : purchase.paymentAccountId || '—';

  return (
    <div>
      <Link href="/purchases" className="btn mb-4 py-1 text-[11px]">
        <ArrowLeft className="h-3 w-3" />
        Back to Purchases
      </Link>

      <PageHeader
        eyebrow="Purchases &amp; Suppliers (AP)"
        title={`Purchase ${purchase.referenceNo}`}
        subtitle={`${formatDateTime(purchase.purchasedAt)} · ${purchase.supplierName || 'Direct Supplier'}`}
        actions={
          <>
            {purchase.dueMinor > 0 ? (
              <button type="button" onClick={openPayModal} className="btn">
                <Banknote className="h-3.5 w-3.5" />
                Pay AP
              </button>
            ) : null}
            <PurchasePdfButton purchase={purchase} settings={settings} className="btn-primary" />
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Purchase Total</div>
          <div className="mono-num text-xl font-semibold">{formatTaka(purchase.totalMinor)}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Paid</div>
          <div className="mono-num text-xl font-semibold text-ok">{formatTaka(purchase.paidMinor)}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Payable (AP)</div>
          <div
            className={`mono-num text-xl font-semibold ${purchase.dueMinor > 0 ? 'text-warn' : ''}`}
          >
            {formatTaka(purchase.dueMinor)}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Items / Units</div>
          <div className="mono-num text-xl font-semibold">
            {purchase.items.length} / {totalQty}
          </div>
        </div>
      </div>

      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        <div className="panel lg:col-span-2">
          <div className="panel-head">
            <h2 className="panel-title">Purchase Information</h2>
            <StatusBadge status={purchase.status} />
          </div>
          <div className="panel-body grid gap-3 sm:grid-cols-2">
            <div>
              <div className="label">Supplier</div>
              <div className="text-xs font-medium text-fg">
                {purchase.supplierName || 'Direct Supplier'}
              </div>
              {purchase.supplierContactName ? (
                <div className="mt-0.5 text-[11px] text-fg-3">
                  Contact: {purchase.supplierContactName}
                </div>
              ) : null}
              {purchase.supplierPhone || purchase.supplierEmail ? (
                <div className="text-[11px] text-fg-3">
                  {[purchase.supplierPhone, purchase.supplierEmail].filter(Boolean).join(' · ')}
                </div>
              ) : null}
              {purchase.supplierAddress ? (
                <div className="text-[11px] text-fg-3">{purchase.supplierAddress}</div>
              ) : null}
            </div>
            <div>
              <div className="label">Purchased At</div>
              <div className="text-xs text-fg">{formatDateTime(purchase.purchasedAt)}</div>
            </div>
            <div>
              <div className="label">Purchase ID</div>
              <div className="mono-num text-xs text-fg-2">{purchase.id}</div>
            </div>
            <div>
              <div className="label">Recorded At</div>
              <div className="text-xs text-fg-2">{formatDateTime(purchase.createdAt)}</div>
            </div>
            <div className="sm:col-span-2">
              <div className="label">Initial Payment Account</div>
              <div className="text-xs text-fg">{accountLabel}</div>
            </div>
            {purchase.notes ? (
              <div className="sm:col-span-2">
                <div className="label">Notes</div>
                <div className="text-xs text-fg-2">{purchase.notes}</div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Totals</h2>
          </div>
          <div className="panel-body space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-fg-3">Items Subtotal</span>
              <span className="mono-num">{formatTaka(itemsSubtotalMinor)}</span>
            </div>
            <div className="flex justify-between border-t border-line pt-2 text-sm font-semibold">
              <span>Total</span>
              <span className="mono-num">{formatTaka(purchase.totalMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fg-3">Paid</span>
              <span className="mono-num text-ok">{formatTaka(purchase.paidMinor)}</span>
            </div>
            {purchase.dueMinor > 0 ? (
              <div className="flex justify-between text-warn">
                <span>Payable Balance (AP)</span>
                <span className="mono-num font-semibold">{formatTaka(purchase.dueMinor)}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="panel mb-4">
        <div className="panel-head">
          <h2 className="panel-title">Item Details</h2>
          <span className="text-[11px] text-fg-3">{purchase.items.length} line(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-10">#</th>
                <th>Item</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Unit Cost</th>
                <th className="text-right">Line Total</th>
              </tr>
            </thead>
            <tbody>
              {purchase.items.map((item, index) => (
                <tr key={item.id}>
                  <td className="mono-num text-fg-3">{index + 1}</td>
                  <td>
                    <div className="font-medium">{item.productName}</div>
                    <div className="mono-num text-[11px] text-fg-3">{item.sku}</div>
                  </td>
                  <td className="mono-num text-right">{item.quantity}</td>
                  <td className="mono-num text-right">{formatTaka(item.unitCostMinor)}</td>
                  <td className="mono-num text-right font-semibold">
                    {formatTaka(item.lineTotalMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2 className="panel-title">Payments</h2>
          <span className="text-[11px] text-fg-3">{payments.length} payment(s)</span>
        </div>
        {payments.length === 0 ? (
          <div className="p-4 text-xs text-fg-3">
            No payment recorded — this purchase is outstanding on Accounts Payable (2000).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Account</th>
                  <th>Reference</th>
                  <th>Note</th>
                  <th className="text-right">Amount</th>
                  <th>Paid At</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>
                      <span className="badge">
                        {payment.isInitial ? 'Initial Payment' : 'AP Settlement'}
                      </span>
                    </td>
                    <td className="text-xs text-fg-2">
                      {payment.paymentAccountName
                        ? `${payment.paymentAccountCode ? `${payment.paymentAccountCode} — ` : ''}${payment.paymentAccountName}`
                        : payment.paymentAccountId || '—'}
                    </td>
                    <td className="mono-num text-xs text-fg-3">{payment.reference || '—'}</td>
                    <td className="text-xs text-fg-2">{payment.note || '—'}</td>
                    <td className="mono-num text-right font-semibold">
                      {formatTaka(payment.amountMinor)}
                    </td>
                    <td className="text-xs text-fg-2">{formatDateTime(payment.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pay Supplier AP Modal */}
      <Modal
        open={payModalOpen}
        onClose={() => setPayModalOpen(false)}
        title={`Pay Supplier Payable · ${purchase.referenceNo}`}
        subtitle="Debits 2000 Accounts Payable and credits the selected payment account."
      >
        <form onSubmit={submitPaySupplier} className="space-y-3.5">
          <div className="flex justify-between rounded-md border border-line bg-surface-2 px-3 py-2 text-xs">
            <span>Remaining Payable ({purchase.supplierName})</span>
            <strong className="mono-num text-warn">{formatTaka(purchase.dueMinor)}</strong>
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
          <div>
            <label className="label">Pay From Account</label>
            <select
              value={payAccId}
              onChange={(e) => setPayAccId(e.target.value)}
              className="input text-xs"
            >
              {paymentAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Reference</label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Bank transfer / cheque ref"
              className="input"
            />
          </div>
          <div>
            <label className="label">Note</label>
            <input
              type="text"
              value={payNote}
              onChange={(e) => setPayNote(e.target.value)}
              placeholder="Optional settlement note"
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setPayModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Posting…' : 'Confirm Supplier Payment'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
