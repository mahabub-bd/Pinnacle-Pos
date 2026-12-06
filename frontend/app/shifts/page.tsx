'use client';

import { useCallback, useEffect, useState } from 'react';
import { Clock, Play, Square, CheckCircle2, AlertTriangle } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDateTime, formatTaka, parseTaka } from '@/lib/format';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import { useAuth } from '@/components/auth-provider';
import type { RegisterShift } from '@/lib/types';

export default function ShiftsPage() {
  const { user } = useAuth();
  const [activeShift, setActiveShift] = useState<RegisterShift | null>(null);
  const [shifts, setShifts] = useState<RegisterShift[]>([]);
  const [openModal, setOpenModal] = useState(false);
  const [closeModal, setCloseModal] = useState(false);
  const [zReportShift, setZReportShift] = useState<RegisterShift | null>(null);

  const [cashierName, setCashierName] = useState(user?.fullName || 'Farhana Rahman');
  const [openingFloatText, setOpeningFloatText] = useState('10000');
  const [openNotes, setOpenNotes] = useState('');

  const [countedCashText, setCountedCashText] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const data = await posFetch<{ activeShift: RegisterShift | null; shifts: RegisterShift[] }>('shifts');
      setActiveShift(data.activeShift);
      setShifts(data.shifts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load register shifts.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (user?.fullName) {
      setCashierName(user.fullName);
    }
  }, [user?.fullName]);

  async function handleOpenShift(e: React.FormEvent) {
    e.preventDefault();
    const openingFloatMinor = parseTaka(openingFloatText) ?? 0;
    setSubmitting(true);
    try {
      await posFetch('shifts', {
        method: 'POST',
        body: { cashierName, openingFloatMinor, notes: openNotes },
      });
      setOpenModal(false);
      setOpenNotes('');
      showToast('Register shift opened.');
      window.dispatchEvent(new Event('pinnacle-shift-updated'));
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not open shift.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function startCloseShift() {
    if (!activeShift) return;
    setCountedCashText((activeShift.expectedCashMinor / 100).toFixed(2));
    setCloseNotes('');
    setCloseModal(true);
  }

  async function handleCloseShift(e: React.FormEvent) {
    e.preventDefault();
    if (!activeShift) return;
    const countedCashMinor = parseTaka(countedCashText);
    if (countedCashMinor === null) {
      showToast('Enter a valid physical cash count.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const closed = await posFetch<RegisterShift>(`shifts/${activeShift.id}/close`, {
        method: 'POST',
        body: { countedCashMinor, notes: closeNotes },
      });
      setCloseModal(false);
      setZReportShift(closed);
      showToast(
        closed.varianceMinor === 0
          ? `Shift ${closed.shiftNo} closed with zero variance.`
          : `Shift ${closed.shiftNo} closed; variance posted to 5130 Cash Over / Short.`,
      );
      window.dispatchEvent(new Event('pinnacle-shift-updated'));
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not close shift.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const countedMinorPreview = parseTaka(countedCashText);
  const variancePreview =
    activeShift && countedMinorPreview !== null
      ? countedMinorPreview - activeShift.expectedCashMinor
      : null;

  return (
    <div>
      <PageHeader
        eyebrow="Cash Drawer & Z-Report"
        title="Register Shifts"
        subtitle="Track opening float, tender breakdown, and physical cash count. Cash variances automatically post to 5130 Cash Over / Short."
        actions={
          activeShift ? (
            <button type="button" onClick={startCloseShift} className="btn-danger">
              <Square className="h-3.5 w-3.5" />
              Close Shift ({activeShift.shiftNo})
            </button>
          ) : (
            <button type="button" onClick={() => setOpenModal(true)} className="btn-primary">
              <Play className="h-3.5 w-3.5" />
              Open Register Shift
            </button>
          )
        }
      />

      {activeShift ? (
        <div className="panel mb-5">
          <div className="panel-head">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-ok" />
              <h2 className="panel-title">
                Active Shift {activeShift.shiftNo} — {activeShift.cashierName}
              </h2>
              <StatusBadge status="OPEN" />
            </div>
            <span className="text-xs text-fg-3">Opened {formatDateTime(activeShift.openedAt)}</span>
          </div>
          <div className="panel-body grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border border-line bg-surface-2 p-3">
              <div className="label">Opening Float</div>
              <div className="mono-num text-lg font-semibold">{formatTaka(activeShift.openingFloatMinor)}</div>
            </div>
            <div className="rounded-md border border-line bg-surface-2 p-3">
              <div className="label">Cash Collected</div>
              <div className="mono-num text-lg font-semibold text-ok">
                +{formatTaka(activeShift.cashSalesMinor)}
              </div>
              {activeShift.refundsCashMinor > 0 ? (
                <div className="mono-num text-[11px] text-danger">
                  Cash Refunds: -{formatTaka(activeShift.refundsCashMinor)}
                </div>
              ) : null}
            </div>
            <div className="rounded-md border border-line bg-surface-2 p-3">
              <div className="label">Card / Mobile / Bank</div>
              <div className="mono-num text-lg font-semibold">
                {formatTaka(
                  activeShift.cardSalesMinor +
                    activeShift.mobileSalesMinor +
                    activeShift.bankSalesMinor +
                    activeShift.qrSalesMinor +
                    activeShift.otherSalesMinor,
                )}
              </div>
              <div className="text-[11px] text-fg-3">
                Card {formatTaka(activeShift.cardSalesMinor)} · Wallet {formatTaka(activeShift.mobileSalesMinor)}
              </div>
            </div>
            <div className="rounded-md border border-ok/30 bg-ok-wash p-3">
              <div className="label text-ok">Expected Cash in Drawer</div>
              <div className="mono-num text-xl font-bold text-ok">
                {formatTaka(activeShift.expectedCashMinor)}
              </div>
              <div className="text-[11px] text-fg-2">
                {activeShift.saleCount} receipt(s) · Credit {formatTaka(activeShift.creditSalesMinor)}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="panel mb-5 p-6 text-center">
          <p className="text-sm font-medium text-fg">No register shift is currently open.</p>
          <p className="mt-1 text-xs text-fg-3">
            Open a shift with your starting cash float before taking counter payments.
          </p>
          <button type="button" onClick={() => setOpenModal(true)} className="btn-primary mt-4">
            <Play className="h-3.5 w-3.5" />
            Open Register Shift
          </button>
        </div>
      )}

      {/* Shift History */}
      <div className="panel">
        <div className="panel-head">
          <h2 className="panel-title">Shift History &amp; Z-Reports</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Shift</th>
                <th>Cashier</th>
                <th>Status</th>
                <th>Opened / Closed</th>
                <th className="text-right">Sales</th>
                <th className="text-right">Expected Cash</th>
                <th className="text-right">Counted Cash</th>
                <th className="text-right">Variance</th>
                <th className="text-right">Report</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((s) => (
                <tr key={s.id}>
                  <td className="mono-num font-medium">{s.shiftNo}</td>
                  <td>{s.cashierName}</td>
                  <td>
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="text-xs text-fg-3">
                    <div>{formatDateTime(s.openedAt)}</div>
                    {s.closedAt ? <div>Closed {formatDateTime(s.closedAt)}</div> : null}
                  </td>
                  <td className="mono-num text-right">
                    {formatTaka(s.totalSalesMinor)}
                    <div className="text-[10px] text-fg-3">{s.saleCount} receipts</div>
                  </td>
                  <td className="mono-num text-right">{formatTaka(s.expectedCashMinor)}</td>
                  <td className="mono-num text-right">
                    {s.countedCashMinor !== null ? formatTaka(s.countedCashMinor) : '—'}
                  </td>
                  <td className="mono-num text-right">
                    {s.varianceMinor === null ? (
                      '—'
                    ) : s.varianceMinor === 0 ? (
                      <span className="text-ok">৳0.00</span>
                    ) : (
                      <span className={s.varianceMinor < 0 ? 'text-danger' : 'text-warn'}>
                        {s.varianceMinor > 0 ? '+' : ''}
                        {formatTaka(s.varianceMinor)}
                      </span>
                    )}
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      className="btn py-1 text-[11px]"
                      onClick={() => setZReportShift(s)}
                    >
                      Z-Report
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Open Shift Modal */}
      <Modal open={openModal} onClose={() => setOpenModal(false)} title="Open Register Shift">
        <form onSubmit={handleOpenShift} className="space-y-3.5">
          <div>
            <label className="label">Cashier Name *</label>
            <input
              type="text"
              required
              value={cashierName}
              onChange={(e) => setCashierName(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="label">Opening Cash Float (৳ BDT)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={openingFloatText}
              onChange={(e) => setOpeningFloatText(e.target.value)}
              className="input mono-num"
            />
          </div>
          <div>
            <label className="label">Notes</label>
            <input
              type="text"
              value={openNotes}
              onChange={(e) => setOpenNotes(e.target.value)}
              placeholder="e.g. Morning counter drawer"
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setOpenModal(false)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Opening…' : 'Open Shift'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Close Shift Modal */}
      <Modal
        open={closeModal}
        onClose={() => setCloseModal(false)}
        title={`Close Shift ${activeShift?.shiftNo ?? ''}`}
        subtitle="Count the physical cash in the drawer. Any difference posts automatically to account 5130 Cash Over / Short."
      >
        <form onSubmit={handleCloseShift} className="space-y-3.5">
          <div className="rounded-md border border-line bg-surface-2 p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-fg-3">Expected Cash in Drawer</span>
              <strong className="mono-num">{activeShift ? formatTaka(activeShift.expectedCashMinor) : '—'}</strong>
            </div>
          </div>

          <div>
            <label className="label">Physical Counted Cash (৳ BDT) *</label>
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={countedCashText}
              onChange={(e) => setCountedCashText(e.target.value)}
              className="input mono-num"
            />
          </div>

          {variancePreview !== null ? (
            <div
              className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                variancePreview === 0
                  ? 'border-ok/30 bg-ok-wash text-ok'
                  : 'border-warn/30 bg-warn-wash text-warn'
              }`}
            >
              {variancePreview === 0 ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>
                {variancePreview === 0
                  ? 'Drawer matches expected cash exactly.'
                  : `Variance: ${variancePreview > 0 ? '+' : ''}${formatTaka(variancePreview)} (will post journal entry to 5130 Cash Over / Short)`}
              </span>
            </div>
          ) : null}

          <div>
            <label className="label">Closing Notes</label>
            <input
              type="text"
              value={closeNotes}
              onChange={(e) => setCloseNotes(e.target.value)}
              placeholder="Optional handover remarks"
              className="input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setCloseModal(false)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-danger">
              {submitting ? 'Closing…' : 'Confirm Close & Generate Z-Report'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Z-Report Modal */}
      <Modal
        open={Boolean(zReportShift)}
        onClose={() => setZReportShift(null)}
        title={`Z-Report · ${zReportShift?.shiftNo ?? ''}`}
        maxWidth="max-w-md"
      >
        {zReportShift ? (
          <div className="thermal-receipt-print space-y-2.5 font-mono text-xs">
            <div className="border-b border-dashed border-line-strong pb-2 text-center">
              <div className="font-bold uppercase">Shift Z-Report</div>
              <div>{zReportShift.shiftNo} · {zReportShift.cashierName}</div>
              <div className="text-[10px] text-fg-3">
                {formatDateTime(zReportShift.openedAt)} → {zReportShift.closedAt ? formatDateTime(zReportShift.closedAt) : 'Active'}
              </div>
            </div>
            <div className="space-y-1 border-b border-dashed border-line-strong pb-2">
              <div className="flex justify-between"><span>Receipts Issued</span><span>{zReportShift.saleCount}</span></div>
              <div className="flex justify-between"><span>Gross Sales</span><span>{formatTaka(zReportShift.totalSalesMinor)}</span></div>
              <div className="flex justify-between"><span>Cash Tendered</span><span>{formatTaka(zReportShift.cashSalesMinor)}</span></div>
              <div className="flex justify-between"><span>Card Tendered</span><span>{formatTaka(zReportShift.cardSalesMinor)}</span></div>
              <div className="flex justify-between"><span>Mobile Wallet</span><span>{formatTaka(zReportShift.mobileSalesMinor)}</span></div>
              <div className="flex justify-between"><span>Bank Transfer</span><span>{formatTaka(zReportShift.bankSalesMinor)}</span></div>
              <div className="flex justify-between"><span>QR Payment</span><span>{formatTaka(zReportShift.qrSalesMinor)}</span></div>
              <div className="flex justify-between"><span>Credit / Due (AR)</span><span>{formatTaka(zReportShift.creditSalesMinor)}</span></div>
              <div className="flex justify-between"><span>Cash Refunds</span><span>-{formatTaka(zReportShift.refundsCashMinor)}</span></div>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between"><span>Opening Float</span><span>{formatTaka(zReportShift.openingFloatMinor)}</span></div>
              <div className="flex justify-between font-bold"><span>Expected Cash</span><span>{formatTaka(zReportShift.expectedCashMinor)}</span></div>
              {zReportShift.countedCashMinor !== null ? (
                <>
                  <div className="flex justify-between"><span>Counted Cash</span><span>{formatTaka(zReportShift.countedCashMinor)}</span></div>
                  <div className="flex justify-between font-bold">
                    <span>Over / Short</span>
                    <span>{formatTaka(zReportShift.varianceMinor ?? 0)}</span>
                  </div>
                </>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" className="btn" onClick={() => setZReportShift(null)}>
                Close
              </button>
              <button type="button" className="btn-primary" onClick={() => window.print()}>
                Print Z-Report
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
