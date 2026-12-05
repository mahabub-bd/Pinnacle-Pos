'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertCircle, ChevronLeft, ChevronRight, Printer, X } from 'lucide-react';
import { resolveAssetUrl } from '@/lib/api-client';
import { formatDateTime, formatTaka } from '@/lib/format';
import { PAYMENT_METHOD_LABEL, type Sale, type StoreSettings } from '@/lib/types';

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
      <div>
        {eyebrow ? (
          <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.14em] text-accent">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-fg">{title}</h1>
        {subtitle ? <p className="mt-0.5 text-xs text-fg-3">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-lg border border-line bg-surface shadow-xl`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-fg">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-fg-3">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-fg-3 transition-colors hover:bg-surface-2 hover:text-fg"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export type ToastState = { message: string; tone: 'ok' | 'error' } | null;

export function useToast() {
  const [toast, setToast] = useState<ToastState>(null);
  const show = useCallback((message: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ message, tone });
  }, []);
  const clear = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  return { toast, show, clear };
}

export function ToastBanner({ toast, onClose }: { toast: ToastState; onClose: () => void }) {
  if (!toast) return null;
  const isError = toast.tone === 'error';
  return (
    <div className="fixed bottom-5 right-5 z-50 flex max-w-md items-center gap-2.5 rounded-lg border border-line bg-surface px-4 py-3 shadow-lg">
      {isError ? (
        <AlertCircle className="h-4 w-4 shrink-0 text-danger" />
      ) : (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" />
      )}
      <span className="text-xs font-medium text-fg">{toast.message}</span>
      <button type="button" onClick={onClose} className="ml-2 text-fg-3 hover:text-fg">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    PAID: 'badge-ok',
    OPEN: 'badge-ok',
    ACTIVE: 'badge-ok',
    CLOSED: 'badge',
    INACTIVE: 'badge-danger',
    PARTIALLY_PAID: 'badge-warn',
    PARTIALLY_REFUNDED: 'badge-warn',
    DUE: 'badge-danger',
    REFUNDED: 'badge-danger',
    ASSET: 'badge-ok',
    REVENUE: 'badge-ok',
    LIABILITY: 'badge-warn',
    EXPENSE: 'badge-danger',
    EQUITY: 'badge',
    ADMIN: 'badge-ok',
    MANAGER: 'badge-warn',
    CASHIER: 'badge',
    ACCOUNTANT: 'badge',
    IN_STOCK: 'badge-ok',
    LOW_STOCK: 'badge-warn',
    OUT_OF_STOCK: 'badge-danger',
    PURCHASE: 'badge-ok',
    SALE: 'badge',
    ADJUSTMENT: 'badge-warn',
    EARN: 'badge-ok',
    REDEEM: 'badge-warn',
    RETURN_REVERSAL: 'badge-danger',
    SUCCESS: 'badge-ok',
    FAILURE: 'badge-danger',
  };
  return <span className={`badge ${map[status] ?? ''}`}>{status.replace(/_/g, ' ')}</span>;
}

/**
 * Shared server-side pagination footer. Renders nothing when everything fits on
 * one page, so callers can mount it unconditionally.
 */
export function Pagination({
  page,
  pageCount,
  total,
  onPageChange,
  unit = 'rows',
}: {
  page: number;
  pageCount: number;
  total: number;
  onPageChange: (page: number) => void;
  unit?: string;
}) {
  if (pageCount <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-xs text-fg-3">
      <span>
        Page {page} of {pageCount} ({total} {unit})
      </span>
      <div className="flex gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="btn py-1"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>
        <button
          type="button"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
          className="btn py-1"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ReceiptModal({
  sale,
  settings,
  onClose,
}: {
  sale: Sale | null;
  settings: StoreSettings | null;
  onClose: () => void;
}) {
  if (!sale) return null;

  return (
    <Modal open={Boolean(sale)} title={`Receipt ${sale.receiptNo}`} onClose={onClose} maxWidth="max-w-md">
      <div className="thermal-receipt-print rounded-md border border-dashed border-line-strong bg-white p-5 font-mono text-xs text-neutral-900">
        <div className="border-b border-dashed border-neutral-400 pb-3 text-center">
          {settings?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolveAssetUrl(settings.logoUrl)}
              alt=""
              // A missing logo must not leave a broken-image icon on a printed receipt.
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="mx-auto mb-2 h-12 w-auto max-w-[70%] object-contain"
            />
          ) : null}
          <div className="text-sm font-bold uppercase tracking-wide">
            {settings?.storeName || 'Pinnacle POS Mart'}
          </div>
          <div className="mt-0.5 text-[11px] text-neutral-600">{settings?.address}</div>
          <div className="text-[11px] text-neutral-600">
            {settings?.phone} {settings?.vatBin ? `· ${settings.vatBin}` : ''}
          </div>
          {settings?.website ? (
            <div className="text-[10px] text-neutral-500">{settings.website}</div>
          ) : null}
        </div>

        <div className="my-2.5 flex justify-between text-[11px]">
          <div>
            <div>Receipt: {sale.receiptNo}</div>
            <div>Customer: {sale.customerName}</div>
          </div>
          <div className="text-right">
            <div>{formatDateTime(sale.soldAt)}</div>
            <div>Status: {sale.status.replace(/_/g, ' ')}</div>
          </div>
        </div>

        <div className="border-y border-dashed border-neutral-400 py-2">
          <div className="mb-1 flex justify-between font-bold text-[10px] uppercase">
            <span>Item</span>
            <span>Amount</span>
          </div>
          {sale.items.map((item) => (
            <div key={item.id} className="mb-1.5">
              <div className="flex justify-between gap-2">
                <span className="truncate font-medium">{item.productName}</span>
                <span className="shrink-0">{formatTaka(item.lineTotalMinor)}</span>
              </div>
              <div className="flex justify-between text-[10px] text-neutral-600">
                <span>
                  {item.quantity} × {formatTaka(item.unitPriceMinor)}
                  {item.returnedQty > 0 ? ` (Returned: ${item.returnedQty})` : ''}
                </span>
                {item.lineDiscountMinor > 0 ? (
                  <span>Disc -{formatTaka(item.lineDiscountMinor)}</span>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1 border-b border-dashed border-neutral-400 py-2.5 text-[11px]">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span>{formatTaka(sale.subtotalMinor)}</span>
          </div>
          {sale.discountMinor > 0 ? (
            <div className="flex justify-between">
              <span>Discount</span>
              <span>-{formatTaka(sale.discountMinor)}</span>
            </div>
          ) : null}
          {sale.taxMinor > 0 ? (
            <div className="flex justify-between">
              <span>VAT ({sale.taxRate}%)</span>
              <span>{formatTaka(sale.taxMinor)}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-1 text-sm font-bold">
            <span>TOTAL</span>
            <span>{formatTaka(sale.totalMinor)}</span>
          </div>
        </div>

        <div className="space-y-1 border-b border-dashed border-neutral-400 py-2.5 text-[11px]">
          {sale.payments.map((p) => (
            <div key={p.id}>
              <div className="flex justify-between">
                <span>{PAYMENT_METHOD_LABEL[p.method]}</span>
                <span>{formatTaka(p.amountMinor)}</span>
              </div>
              {p.method === 'CASH' && p.changeMinor > 0 ? (
                <div className="flex justify-between text-[10px] text-neutral-600">
                  <span>Tendered {formatTaka(p.tenderedMinor)}</span>
                  <span>Change {formatTaka(p.changeMinor)}</span>
                </div>
              ) : null}
            </div>
          ))}
          {sale.dueMinor > 0 ? (
            <div className="flex justify-between font-bold text-red-700">
              <span>Balance Due (AR)</span>
              <span>{formatTaka(sale.dueMinor)}</span>
            </div>
          ) : null}
          {sale.refundedMinor > 0 ? (
            <div className="flex justify-between font-bold text-amber-700">
              <span>Refunded</span>
              <span>-{formatTaka(sale.refundedMinor)}</span>
            </div>
          ) : null}
        </div>

        {sale.pointsRedeemed > 0 || sale.pointsEarned > 0 ? (
          <div className="space-y-1 border-b border-dashed border-neutral-400 py-2 text-[10px]">
            {sale.pointsRedeemed > 0 ? (
              <div className="flex justify-between text-neutral-700">
                <span>Points Redeemed (-{sale.pointsRedeemed} pts)</span>
                <span>-{formatTaka(sale.pointsDiscountMinor)}</span>
              </div>
            ) : null}
            {sale.pointsEarned > 0 ? (
              <div className="flex justify-between font-semibold text-emerald-700">
                <span>Reward Points Earned</span>
                <span>+{sale.pointsEarned} pts</span>
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="pt-3 text-center text-[10px] text-neutral-600">
          {settings?.receiptFooter || 'Thank you for shopping with us!'}
        </div>
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>
          Close
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() => window.print()}
        >
          <Printer className="h-3.5 w-3.5" />
          Print Thermal Receipt
        </button>
      </div>
    </Modal>
  );
}
