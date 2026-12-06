'use client';

import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, Loader2 } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { loadSettings } from '@/lib/settings-store';
import { formatDateTime, formatTaka } from '@/lib/format';
import { PageHeader, StatusBadge } from '@/components/ui';
import { PAYMENT_METHOD_LABEL, type Sale, type StoreSettings } from '@/lib/types';

/**
 * @react-pdf/renderer reaches for browser APIs at import time, so the PDF button
 * is loaded client-side only. `ssr: false` is valid here because this page is
 * itself a Client Component.
 */
const SalePdfButton = dynamic(() => import('@/components/sale-pdf'), { ssr: false });

export default function SaleDetailPage() {
  const params = useParams<{ id: string }>();
  const saleId = params.id;

  const [sale, setSale] = useState<Sale | null>(null);
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [saleResult, settingsResult] = await Promise.all([
        posFetch<Sale>(`sales/${saleId}`),
        loadSettings().catch(() => null),
      ]);
      setSale(saleResult);
      setSettings(settingsResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load this sale.');
    } finally {
      setLoading(false);
    }
  }, [saleId]);

  useEffect(() => {
    void load();
  }, [load]);

  const itemsSubtotalMinor = useMemo(
    () => (sale ? sale.items.reduce((sum, item) => sum + item.lineTotalMinor, 0) : 0),
    [sale],
  );
  const totalQty = useMemo(
    () => (sale ? sale.items.reduce((sum, item) => sum + item.quantity, 0) : 0),
    [sale],
  );

  if (loading) {
    return (
      <div className="panel flex items-center justify-center gap-2 p-10 text-xs text-fg-3">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading sale details…
      </div>
    );
  }

  if (error || !sale) {
    return (
      <div>
        <Link href="/sales" className="btn mb-4 py-1 text-[11px]">
          <ArrowLeft className="h-3 w-3" />
          Back to Sales
        </Link>
        <div className="panel flex items-center gap-2 p-6 text-xs text-danger">
          <AlertCircle className="h-4 w-4" />
          {error || 'Sale receipt not found.'}
        </div>
      </div>
    );
  }

  return (
    <div>
      <Link href="/sales" className="btn mb-4 py-1 text-[11px]">
        <ArrowLeft className="h-3 w-3" />
        Back to Sales
      </Link>

      <PageHeader
        eyebrow="Sales &amp; Returns"
        title={`Receipt ${sale.receiptNo}`}
        subtitle={`${formatDateTime(sale.soldAt)} · ${sale.customerName || 'Walk-in customer'}`}
        actions={
          <SalePdfButton sale={sale} settings={settings} className="btn-primary" />
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Sale Total</div>
          <div className="mono-num text-xl font-semibold">{formatTaka(sale.totalMinor)}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Paid</div>
          <div className="mono-num text-xl font-semibold text-ok">{formatTaka(sale.paidMinor)}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Balance Due</div>
          <div
            className={`mono-num text-xl font-semibold ${sale.dueMinor > 0 ? 'text-danger' : ''}`}
          >
            {formatTaka(sale.dueMinor)}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Items / Units</div>
          <div className="mono-num text-xl font-semibold">
            {sale.items.length} / {totalQty}
          </div>
        </div>
      </div>

      <div className="mb-4 grid gap-3 lg:grid-cols-3">
        <div className="panel lg:col-span-2">
          <div className="panel-head">
            <h2 className="panel-title">Sale Information</h2>
            <StatusBadge status={sale.status} />
          </div>
          <div className="panel-body grid gap-3 sm:grid-cols-2">
            <div>
              <div className="label">Customer</div>
              <div className="text-xs text-fg">{sale.customerName || 'Walk-in customer'}</div>
            </div>
            <div>
              <div className="label">Sold At</div>
              <div className="text-xs text-fg">{formatDateTime(sale.soldAt)}</div>
            </div>
            <div>
              <div className="label">Sale ID</div>
              <div className="mono-num text-xs text-fg-2">{sale.id}</div>
            </div>
            <div>
              <div className="label">Shift</div>
              <div className="mono-num text-xs text-fg-2">{sale.shiftId ?? '—'}</div>
            </div>
            <div>
              <div className="label">Loyalty Points</div>
              <div className="text-xs text-fg">
                +{sale.pointsEarned} earned
                {sale.pointsRedeemed > 0 ? ` · ${sale.pointsRedeemed} redeemed` : ''}
              </div>
            </div>
            <div>
              <div className="label">Points Discount</div>
              <div className="mono-num text-xs text-fg">
                {formatTaka(sale.pointsDiscountMinor)}
              </div>
            </div>
            {sale.notes ? (
              <div className="sm:col-span-2">
                <div className="label">Notes</div>
                <div className="text-xs text-fg-2">{sale.notes}</div>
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
            {sale.discountMinor > 0 ? (
              <div className="flex justify-between">
                <span className="text-fg-3">Order Discount</span>
                <span className="mono-num">-{formatTaka(sale.discountMinor)}</span>
              </div>
            ) : null}
            {sale.pointsDiscountMinor > 0 ? (
              <div className="flex justify-between">
                <span className="text-fg-3">Points Redemption</span>
                <span className="mono-num">-{formatTaka(sale.pointsDiscountMinor)}</span>
              </div>
            ) : null}
            <div className="flex justify-between">
              <span className="text-fg-3">VAT ({sale.taxRate}%)</span>
              <span className="mono-num">{formatTaka(sale.taxMinor)}</span>
            </div>
            <div className="flex justify-between border-t border-line pt-2 text-sm font-semibold">
              <span>Total</span>
              <span className="mono-num">{formatTaka(sale.totalMinor)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-fg-3">Paid</span>
              <span className="mono-num">{formatTaka(sale.paidMinor)}</span>
            </div>
            {sale.dueMinor > 0 ? (
              <div className="flex justify-between text-danger">
                <span>Balance Due</span>
                <span className="mono-num">{formatTaka(sale.dueMinor)}</span>
              </div>
            ) : null}
            {sale.refundedMinor > 0 ? (
              <div className="flex justify-between">
                <span className="text-fg-3">Refunded</span>
                <span className="mono-num">-{formatTaka(sale.refundedMinor)}</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="panel mb-4">
        <div className="panel-head">
          <h2 className="panel-title">Item Details</h2>
          <span className="text-[11px] text-fg-3">{sale.items.length} line(s)</span>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th className="w-10">#</th>
                <th>Item</th>
                <th className="text-right">Qty</th>
                <th className="text-right">Unit Price</th>
                <th className="text-right">Discount</th>
                <th className="text-right">Line Total</th>
                <th className="text-right">Returned</th>
              </tr>
            </thead>
            <tbody>
              {sale.items.map((item, index) => (
                <tr key={item.id}>
                  <td className="mono-num text-fg-3">{index + 1}</td>
                  <td>
                    <div className="font-medium">{item.productName}</div>
                    <div className="mono-num text-[11px] text-fg-3">{item.sku}</div>
                  </td>
                  <td className="mono-num text-right">{item.quantity}</td>
                  <td className="mono-num text-right">{formatTaka(item.unitPriceMinor)}</td>
                  <td className="mono-num text-right">
                    {item.lineDiscountMinor > 0 ? `-${formatTaka(item.lineDiscountMinor)}` : '—'}
                  </td>
                  <td className="mono-num text-right font-semibold">
                    {formatTaka(item.lineTotalMinor)}
                  </td>
                  <td className="mono-num text-right">
                    {item.returnedQty > 0 ? (
                      <span className="badge badge-warn">{item.returnedQty}</span>
                    ) : (
                      '—'
                    )}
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
          <span className="text-[11px] text-fg-3">{sale.payments.length} payment(s)</span>
        </div>
        {sale.payments.length === 0 ? (
          <div className="p-4 text-xs text-fg-3">
            No payment recorded — this sale is outstanding.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Account</th>
                  <th>Reference</th>
                  <th className="text-right">Tendered</th>
                  <th className="text-right">Change</th>
                  <th className="text-right">Amount</th>
                  <th>Paid At</th>
                </tr>
              </thead>
              <tbody>
                {sale.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>
                      <span className="badge">
                        {PAYMENT_METHOD_LABEL[payment.method] ?? payment.method}
                      </span>
                    </td>
                    <td className="text-xs text-fg-2">{payment.paymentAccountName ?? '—'}</td>
                    <td className="mono-num text-xs text-fg-3">{payment.reference || '—'}</td>
                    <td className="mono-num text-right">{formatTaka(payment.tenderedMinor)}</td>
                    <td className="mono-num text-right">{formatTaka(payment.changeMinor)}</td>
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
    </div>
  );
}
