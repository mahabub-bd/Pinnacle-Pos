'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { UserPlus, Search, Gift, Plus, Minus } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDateTime, formatTaka } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import type { Customer, RewardPointTransaction } from '@/lib/types';

type CustomerPointsDetail = {
  customer: {
    id: string;
    name: string;
    phone: string | null;
    rewardPoints: number;
    lifetimeEarnedPoints: number;
    lifetimeRedeemedPoints: number;
  };
  transactions: RewardPointTransaction[];
};

export default function CustomersPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('customers:manage');

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Reward Points Modal
  const [pointsDetail, setPointsDetail] = useState<CustomerPointsDetail | null>(null);
  const [pointsLoading, setPointsLoading] = useState(false);
  const [adjMode, setAdjMode] = useState<'add' | 'deduct'>('add');
  const [adjPointsText, setAdjPointsText] = useState('10');
  const [adjNote, setAdjNote] = useState('');
  const [savingAdj, setSavingAdj] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      setCustomers(await posFetch<Customer[]>(`customers${qs}`));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load customers.', 'error');
    }
  }, [search, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalDueMinor = customers.reduce((s, c) => s + c.dueMinor, 0);
  const totalRewardPoints = customers.reduce((s, c) => s + c.rewardPoints, 0);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      await posFetch('customers', {
        method: 'POST',
        body: { name, phone, email, address },
      });
      setOpen(false);
      setName('');
      setPhone('');
      setEmail('');
      setAddress('');
      showToast('Customer added.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add customer.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function openPointsModal(c: Customer) {
    setPointsLoading(true);
    setAdjMode('add');
    setAdjPointsText('10');
    setAdjNote('');
    try {
      const detail = await posFetch<CustomerPointsDetail>(`customers/${c.id}/points`);
      setPointsDetail(detail);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load reward points.', 'error');
    } finally {
      setPointsLoading(false);
    }
  }

  async function handleAdjustPoints(e: React.FormEvent) {
    e.preventDefault();
    if (!pointsDetail) return;
    const rawQty = Math.max(0, Math.round(Number(adjPointsText) || 0));
    if (rawQty <= 0) {
      showToast('Enter a valid positive number of points.', 'error');
      return;
    }
    const pointsDelta = adjMode === 'add' ? rawQty : -rawQty;
    setSavingAdj(true);
    try {
      const updated = await posFetch<CustomerPointsDetail>(
        `customers/${pointsDetail.customer.id}/points`,
        {
          method: 'POST',
          body: { pointsDelta, note: adjNote.trim() || 'Manual loyalty adjustment' },
        },
      );
      setPointsDetail(updated);
      setAdjNote('');
      showToast(
        `${pointsDelta > 0 ? 'Added' : 'Deducted'} ${rawQty} pts (${updated.customer.name}).`,
      );
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not adjust reward points.', 'error');
    } finally {
      setSavingAdj(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Customer Credit, AR & Loyalty"
        title="Customers (AR & Reward Points)"
        subtitle="Track customer purchase volume, unpaid credit balances (1100 Accounts Receivable), and loyalty reward points."
        actions={
          <button type="button" onClick={() => setOpen(true)} className="btn-primary">
            <UserPlus className="h-3.5 w-3.5" />
            New Customer
          </button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Registered Customers</div>
          <div className="mono-num text-xl font-semibold">{customers.length}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Customers With Due</div>
          <div className="mono-num text-xl font-semibold text-warn">
            {customers.filter((c) => c.dueMinor > 0).length}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Total Receivables (AR 1100)</div>
          <div className="mono-num text-xl font-semibold text-danger">
            {formatTaka(totalDueMinor)}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Total Reward Points</div>
          <div className="mono-num text-xl font-semibold text-accent">
            {totalRewardPoints.toLocaleString('en-IN')} pts
          </div>
        </div>
      </div>

      <div className="panel mb-4 p-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer name, phone, or email…"
            className="input pl-9 py-1.5 text-xs"
          />
        </div>
      </div>

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Customer</th>
                <th>Contact</th>
                <th>Receipts</th>
                <th className="text-right">Reward Points</th>
                <th className="text-right">Net Sales</th>
                <th className="text-right">Paid</th>
                <th className="text-right">Due Balance (AR)</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {customers.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="font-medium">{c.name}</div>
                    {c.address ? <div className="text-xs text-fg-3">{c.address}</div> : null}
                  </td>
                  <td className="text-xs text-fg-2">
                    <div>{c.phone || '—'}</div>
                    {c.email ? <div className="text-fg-3">{c.email}</div> : null}
                  </td>
                  <td className="mono-num">{c.saleCount}</td>
                  <td className="mono-num text-right">
                    <span className="badge badge-ok">{c.rewardPoints} pts</span>
                    {c.lifetimeEarnedPoints > 0 ? (
                      <div className="mt-0.5 text-[10px] text-fg-3">
                        +{c.lifetimeEarnedPoints} / −{c.lifetimeRedeemedPoints}
                      </div>
                    ) : null}
                  </td>
                  <td className="mono-num text-right">{formatTaka(c.totalSalesMinor)}</td>
                  <td className="mono-num text-right text-ok">{formatTaka(c.totalPaidMinor)}</td>
                  <td className="mono-num text-right font-semibold">
                    <span className={c.dueMinor > 0 ? 'text-danger' : 'text-fg-3'}>
                      {formatTaka(c.dueMinor)}
                    </span>
                  </td>
                  <td className="text-right">
                    <div className="inline-flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openPointsModal(c)}
                        disabled={pointsLoading}
                        className="btn py-1 text-[11px]"
                        title="View and adjust reward points"
                      >
                        <Gift className="h-3 w-3 text-accent" />
                        Points
                      </button>
                      <Link href="/sales" className="btn py-1 text-[11px]">
                        {c.dueMinor > 0 ? 'Collect Due' : 'View Sales'}
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Customer">
        <form onSubmit={handleCreate} className="space-y-3">
          <div>
            <label className="label">Full / Business Name *</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="input" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Phone</label>
              <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className="input" />
            </div>
            <div>
              <label className="label">Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
            </div>
          </div>
          <div>
            <label className="label">Address</label>
            <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="input" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">Save Customer</button>
          </div>
        </form>
      </Modal>

      {/* Reward Points Modal */}
      <Modal
        open={Boolean(pointsDetail)}
        onClose={() => setPointsDetail(null)}
        title={`Reward Points · ${pointsDetail?.customer.name ?? ''}`}
        subtitle={pointsDetail?.customer.phone ?? 'Customer loyalty balance and transaction ledger'}
        maxWidth="max-w-2xl"
      >
        {pointsDetail ? (
          <div className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-3">
              <div className="rounded-md border border-ok/30 bg-ok-wash p-3">
                <div className="label text-ok">Available Balance</div>
                <div className="mono-num text-xl font-bold text-ok">
                  {pointsDetail.customer.rewardPoints} pts
                </div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-3">
                <div className="label">Lifetime Earned</div>
                <div className="mono-num text-xl font-semibold">
                  +{pointsDetail.customer.lifetimeEarnedPoints} pts
                </div>
              </div>
              <div className="rounded-md border border-line bg-surface-2 p-3">
                <div className="label">Lifetime Redeemed</div>
                <div className="mono-num text-xl font-semibold text-warn">
                  −{pointsDetail.customer.lifetimeRedeemedPoints} pts
                </div>
              </div>
            </div>

            {canManage ? (
              <form
                onSubmit={handleAdjustPoints}
                className="rounded-md border border-line bg-surface-2/60 p-3.5 space-y-3"
              >
                <div className="text-xs font-semibold text-fg">Manual Point Adjustment</div>
                <div className="grid gap-2.5 sm:grid-cols-4">
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setAdjMode('add')}
                      className={`inline-flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-xs font-medium ${
                        adjMode === 'add'
                          ? 'border-ok/40 bg-ok-wash text-ok'
                          : 'border-line bg-surface text-fg-2'
                      }`}
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjMode('deduct')}
                      className={`inline-flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-xs font-medium ${
                        adjMode === 'deduct'
                          ? 'border-danger/40 bg-danger-wash text-danger'
                          : 'border-line bg-surface text-fg-2'
                      }`}
                    >
                      <Minus className="h-3 w-3" />
                      Deduct
                    </button>
                  </div>
                  <div>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      required
                      value={adjPointsText}
                      onChange={(e) => setAdjPointsText(e.target.value)}
                      placeholder="Points"
                      className="input mono-num py-1.5 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2 flex gap-2">
                    <input
                      type="text"
                      required
                      value={adjNote}
                      onChange={(e) => setAdjNote(e.target.value)}
                      placeholder="Reason (e.g. Loyalty bonus, Promo gift)…"
                      className="input py-1.5 text-xs"
                    />
                    <button type="submit" disabled={savingAdj} className="btn-primary shrink-0 py-1.5">
                      {savingAdj ? 'Saving…' : 'Apply'}
                    </button>
                  </div>
                </div>
              </form>
            ) : null}

            <div className="max-h-[38vh] overflow-y-auto rounded-md border border-line">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Note / Receipt</th>
                    <th className="text-right">Points</th>
                    <th className="text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {pointsDetail.transactions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-xs text-fg-3">
                        No reward point transactions yet for this customer.
                      </td>
                    </tr>
                  ) : (
                    pointsDetail.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="whitespace-nowrap text-[11px] text-fg-3">
                          {formatDateTime(tx.createdAt)}
                        </td>
                        <td>
                          <StatusBadge status={tx.type} />
                        </td>
                        <td className="text-xs text-fg-2">
                          <div>{tx.note}</div>
                          {tx.receiptNo ? (
                            <div className="font-mono text-[10px] text-fg-3">{tx.receiptNo}</div>
                          ) : null}
                        </td>
                        <td className="mono-num text-right text-xs font-semibold">
                          <span className={tx.pointsDelta >= 0 ? 'text-ok' : 'text-danger'}>
                            {tx.pointsDelta > 0 ? `+${tx.pointsDelta}` : tx.pointsDelta}
                          </span>
                        </td>
                        <td className="mono-num text-right text-xs font-medium">
                          {tx.balanceAfter} pts
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button type="button" className="btn" onClick={() => setPointsDetail(null)}>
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
