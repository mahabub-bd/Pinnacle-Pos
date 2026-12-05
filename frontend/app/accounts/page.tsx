'use client';

import { useAuth } from '@/components/auth-provider';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import { posFetch } from '@/lib/api-client';
import { formatTaka, parseTaka, todayIsoDate } from '@/lib/format';
import type { AccountSummary, AccountType, ChartAccount } from '@/lib/types';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Landmark,
  Pencil,
  Plus,
  Search,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

type AccountsPageData = {
  items: ChartAccount[];
  total: number;
  page: number;
  limit: number;
  pageCount: number;
  summary: AccountSummary;
};

const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: 'ASSET', label: 'Asset' },
  { value: 'LIABILITY', label: 'Liability' },
  { value: 'EQUITY', label: 'Equity' },
  { value: 'REVENUE', label: 'Revenue' },
  { value: 'EXPENSE', label: 'Expense' },
];

type ManualLine = {
  id: string;
  accountId: string;
  debitText: string;
  creditText: string;
};

export default function ChartOfAccountsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('accounts:manage');
  const [data, setData] = useState<AccountsPageData | null>(null);
  const [allAccounts, setAllAccounts] = useState<ChartAccount[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [page, setPage] = useState(1);

  // Account Create / Edit
  const [editing, setEditing] = useState<ChartAccount | 'new' | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [accType, setAccType] = useState<AccountType>('EXPENSE');
  const [isPayment, setIsPayment] = useState(false);
  const [active, setActive] = useState(true);

  // Transfer Modal
  const [transferOpen, setTransferOpen] = useState(false);
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [transferAmountText, setTransferAmountText] = useState('');
  const [transferDate, setTransferDate] = useState(todayIsoDate());
  const [transferDesc, setTransferDesc] = useState('');

  // Opening Balance Modal
  const [openingOpen, setOpeningOpen] = useState(false);
  const [openAssetId, setOpenAssetId] = useState('');
  const [openEquityId, setOpenEquityId] = useState('');
  const [openAmountText, setOpenAmountText] = useState('');
  const [openDate, setOpenDate] = useState(todayIsoDate());
  const [openDesc, setOpenDesc] = useState('');

  // Manual Journal Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDate, setManualDate] = useState(todayIsoDate());
  const [manualDesc, setManualDesc] = useState('');
  const [manualLines, setManualLines] = useState<ManualLine[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page) });
      if (search.trim()) params.set('search', search.trim());
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      const [paged, all] = await Promise.all([
        posFetch<AccountsPageData>(`accounts?${params.toString()}`),
        posFetch<ChartAccount[]>('accounts'),
      ]);
      setData(paged);
      setAllAccounts(all);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load chart of accounts.', 'error');
    }
  }, [page, search, typeFilter, showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const paymentAccounts = allAccounts.filter(
    (a) => a.active && a.type === 'ASSET' && a.isPaymentAccount,
  );
  const equityAccounts = allAccounts.filter((a) => a.active && a.type === 'EQUITY');
  const activeAccounts = allAccounts.filter((a) => a.active);

  function openNewAccount() {
    setCode('');
    setName('');
    setAccType('EXPENSE');
    setIsPayment(false);
    setActive(true);
    setEditing('new');
  }

  function openEditAccount(acc: ChartAccount) {
    setCode(acc.code);
    setName(acc.name);
    setAccType(acc.type);
    setIsPayment(acc.isPaymentAccount);
    setActive(acc.active);
    setEditing(acc);
  }

  async function saveAccount(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (editing === 'new') {
        await posFetch('accounts', {
          method: 'POST',
          body: {
            code,
            name,
            type: accType,
            active,
            isPaymentAccount: accType === 'ASSET' ? isPayment : false,
          },
        });
        showToast(`Account ${code} — ${name} created.`);
      } else if (editing) {
        await posFetch(`accounts/${editing.id}`, {
          method: 'PATCH',
          body: {
            code,
            name,
            type: accType,
            active,
            isPaymentAccount: accType === 'ASSET' ? isPayment : false,
          },
        });
        showToast(`Account ${code} updated.`);
      }
      setEditing(null);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save account.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(acc: ChartAccount) {
    try {
      await posFetch(`accounts/${acc.id}`, {
        method: 'PATCH',
        body: { active: !acc.active },
      });
      showToast(`${acc.name} ${acc.active ? 'deactivated' : 'activated'}.`);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update account.', 'error');
    }
  }

  function openTransferModal() {
    setFromAccountId(paymentAccounts[0]?.id ?? '');
    setToAccountId(paymentAccounts[1]?.id ?? paymentAccounts[0]?.id ?? '');
    setTransferAmountText('');
    setTransferDate(todayIsoDate());
    setTransferDesc('Cash deposit to bank');
    setTransferOpen(true);
  }

  async function submitTransfer(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = parseTaka(transferAmountText);
    if (!amountMinor || amountMinor <= 0) {
      showToast('Enter a valid transfer amount.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch('accounts/transfers', {
        method: 'POST',
        body: {
          fromAccountId,
          toAccountId,
          amountMinor,
          entryDate: transferDate,
          description: transferDesc,
        },
      });
      setTransferOpen(false);
      showToast('Funds transfer posted to general ledger.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Transfer failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function openOpeningModal() {
    setOpenAssetId(paymentAccounts[0]?.id ?? '');
    setOpenEquityId(equityAccounts[0]?.id ?? '');
    setOpenAmountText('');
    setOpenDate(todayIsoDate());
    setOpenDesc('Owner capital injection');
    setOpeningOpen(true);
  }

  async function submitOpening(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = parseTaka(openAmountText);
    if (!amountMinor || amountMinor <= 0) {
      showToast('Enter a valid amount.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch('accounts/opening-balances', {
        method: 'POST',
        body: {
          assetAccountId: openAssetId,
          equityAccountId: openEquityId,
          amountMinor,
          entryDate: openDate,
          description: openDesc,
        },
      });
      setOpeningOpen(false);
      showToast('Opening balance entry posted.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Opening balance failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  function openManualModal() {
    setManualDate(todayIsoDate());
    setManualDesc('');
    setManualLines([
      { id: 'ml1', accountId: activeAccounts[0]?.id ?? '', debitText: '', creditText: '' },
      { id: 'ml2', accountId: activeAccounts[1]?.id ?? activeAccounts[0]?.id ?? '', debitText: '', creditText: '' },
    ]);
    setManualOpen(true);
  }

  const manualDebitSum = manualLines.reduce((s, l) => s + (parseTaka(l.debitText) ?? 0), 0);
  const manualCreditSum = manualLines.reduce((s, l) => s + (parseTaka(l.creditText) ?? 0), 0);
  const manualBalanced = manualDebitSum > 0 && manualDebitSum === manualCreditSum;

  async function submitManual(e: React.FormEvent) {
    e.preventDefault();
    if (!manualBalanced) {
      showToast('Debits and credits must match and exceed zero.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch('accounts/journals', {
        method: 'POST',
        body: {
          entryDate: manualDate,
          description: manualDesc,
          lines: manualLines.map((l) => ({
            accountId: l.accountId,
            debitMinor: parseTaka(l.debitText) ?? 0,
            creditMinor: parseTaka(l.creditText) ?? 0,
          })),
        },
      });
      setManualOpen(false);
      showToast('Manual journal entry posted.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post manual journal.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Double-Entry General Ledger"
        title="Chart of Accounts"
        subtitle="Same Pinnacle Mart COA engine: debit-normal Asset & Expense accounts, credit-normal Liability, Equity & Revenue accounts, integer poisha balances."
        actions={
          canManage ? (
            <>
              <button type="button" onClick={openTransferModal} className="btn">
                <ArrowLeftRight className="h-3.5 w-3.5" />
                Transfer Funds
              </button>
              <button type="button" onClick={openOpeningModal} className="btn">
                <Landmark className="h-3.5 w-3.5" />
                Opening Balance
              </button>
              <button type="button" onClick={openManualModal} className="btn">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Manual Journal
              </button>
              <button type="button" onClick={openNewAccount} className="btn-primary">
                <Plus className="h-3.5 w-3.5" />
                New Account
              </button>
            </>
          ) : null
        }
      />

      {/* 5 Account Type Summary Cards */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {ACCOUNT_TYPES.map((t) => {
          const stat = data?.summary.byType[t.value];
          const selected = typeFilter === t.value;
          return (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setTypeFilter(selected ? 'ALL' : t.value);
                setPage(1);
              }}
              className={`panel p-3.5 text-left transition-colors ${
                selected ? 'border-accent ring-1 ring-accent/30' : 'hover:border-line-strong'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="label mb-0">{t.label}</span>
                <span className="font-mono text-[10px] text-fg-3">{stat?.count ?? 0}</span>
              </div>
              <div className="mono-num mt-1.5 text-lg font-semibold text-fg">
                {stat ? formatTaka(stat.balanceMinor) : '—'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="panel mb-4 flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search account code, name, or type…"
            className="input pl-9 py-1.5 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setTypeFilter('ALL');
              setPage(1);
            }}
            className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase ${
              typeFilter === 'ALL'
                ? 'bg-accent text-accent-contrast'
                : 'border border-line bg-surface-2 text-fg-2'
            }`}
          >
            All ({data?.summary.total ?? 0})
          </button>
          {ACCOUNT_TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setTypeFilter(t.value);
                setPage(1);
              }}
              className={`rounded-full px-2.5 py-1 font-mono text-[10px] uppercase ${
                typeFilter === t.value
                  ? 'bg-accent text-accent-contrast'
                  : 'border border-line bg-surface-2 text-fg-2'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Accounts Table */}
      <div className="panel">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Account Name</th>
                <th>Type</th>
                <th>Flags</th>
                <th>Status</th>
                <th className="text-right">Balance</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(data?.items ?? []).map((acc) => (
                <tr key={acc.id} className={!acc.active ? 'opacity-55' : ''}>
                  <td className="mono-num font-semibold">{acc.code}</td>
                  <td>
                    <Link
                      href={`/accounts/${acc.id}`}
                      className="font-medium text-fg hover:text-accent hover:underline"
                    >
                      {acc.name}
                    </Link>
                  </td>
                  <td>
                    <StatusBadge status={acc.type} />
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-1">
                      {acc.isSystem ? <span className="badge">System</span> : null}
                      {acc.isPaymentAccount ? <span className="badge badge-ok">Payment</span> : null}
                    </div>
                  </td>
                  <td>
                    <span className={`badge ${acc.active ? 'badge-ok' : 'badge-danger'}`}>
                      {acc.active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="mono-num text-right font-semibold">
                    {formatTaka(acc.balanceMinor)}
                  </td>
                  <td className="text-right">
                    <div className="flex justify-end gap-1.5">
                      <Link href={`/accounts/${acc.id}`} className="btn py-1 text-[11px]">
                        Journal
                      </Link>
                      {canManage && !acc.isSystem ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditAccount(acc)}
                            className="btn py-1 text-[11px]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleActive(acc)}
                            className="btn py-1 text-[11px]"
                          >
                            {acc.active ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data && data.pageCount > 1 ? (
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-xs text-fg-3">
            <span>
              Page {data.page} of {data.pageCount} ({data.total} accounts)
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn py-1"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={data.page >= data.pageCount}
                onClick={() => setPage((p) => p + 1)}
                className="btn py-1"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Create / Edit Account Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New Chart Account' : `Edit Account ${editing?.code ?? ''}`}
      >
        <form onSubmit={saveAccount} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Account Code *</label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. 1050 or 5070"
                className="input mono-num"
              />
            </div>
            <div>
              <label className="label">Type *</label>
              <select
                value={accType}
                onChange={(e) => {
                  const next = e.target.value as AccountType;
                  setAccType(next);
                  if (next !== 'ASSET') setIsPayment(false);
                }}
                className="input"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label">Account Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Nagad Merchant Account"
              className="input"
            />
          </div>
          {accType === 'ASSET' ? (
            <div className="flex items-center gap-2">
              <input
                id="acc-payment"
                type="checkbox"
                checked={isPayment}
                onChange={(e) => setIsPayment(e.target.checked)}
              />
              <label htmlFor="acc-payment" className="text-xs text-fg-2">
                Use as a cash / bank payment account (available for sales, expenses &amp; transfers)
              </label>
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            <input
              id="acc-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <label htmlFor="acc-active" className="text-xs text-fg-2">
              Active account
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Saving…' : 'Save Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Transfer Funds Modal */}
      <Modal
        open={transferOpen}
        onClose={() => setTransferOpen(false)}
        title="Transfer Funds Between Payment Accounts"
        subtitle="Verifies available source balance, then debits destination and credits source."
      >
        <form onSubmit={submitTransfer} className="space-y-3.5">
          <div>
            <label className="label">From Account (Credit)</label>
            <select
              value={fromAccountId}
              onChange={(e) => setFromAccountId(e.target.value)}
              className="input text-xs"
            >
              {paymentAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name} (Avail: {formatTaka(a.balanceMinor)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">To Account (Debit)</label>
            <select
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
              className="input text-xs"
            >
              {paymentAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name} ({formatTaka(a.balanceMinor)})
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Amount (৳ BDT) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={transferAmountText}
                onChange={(e) => setTransferAmountText(e.target.value)}
                className="input mono-num"
              />
            </div>
            <div>
              <label className="label">Date</label>
              <input
                type="date"
                required
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                className="input text-xs"
              />
            </div>
          </div>
          <div>
            <label className="label">Description</label>
            <input
              type="text"
              value={transferDesc}
              onChange={(e) => setTransferDesc(e.target.value)}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setTransferOpen(false)}>Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">Post Transfer</button>
          </div>
        </form>
      </Modal>

      {/* Opening Balance Modal */}
      <Modal
        open={openingOpen}
        onClose={() => setOpeningOpen(false)}
        title="Record Opening Balance / Capital"
        subtitle="Debits an active payment asset account and credits an active equity account."
      >
        <form onSubmit={submitOpening} className="space-y-3.5">
          <div>
            <label className="label">Asset / Payment Account (Debit)</label>
            <select
              value={openAssetId}
              onChange={(e) => setOpenAssetId(e.target.value)}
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
            <label className="label">Equity Account (Credit)</label>
            <select
              value={openEquityId}
              onChange={(e) => setOpenEquityId(e.target.value)}
              className="input text-xs"
            >
              {equityAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Amount (৳ BDT) *</label>
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={openAmountText}
                onChange={(e) => setOpenAmountText(e.target.value)}
                className="input mono-num"
              />
            </div>
            <div>
              <label className="label">Date</label>
              <input
                type="date"
                required
                value={openDate}
                onChange={(e) => setOpenDate(e.target.value)}
                className="input text-xs"
              />
            </div>
          </div>
          <div>
            <label className="label">Description</label>
            <input
              type="text"
              value={openDesc}
              onChange={(e) => setOpenDesc(e.target.value)}
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setOpeningOpen(false)}>Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">Post Opening Balance</button>
          </div>
        </form>
      </Modal>

      {/* Manual Journal Modal */}
      <Modal
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        title="Post Manual Journal Entry"
        subtitle="Each line must contain either a debit or a credit, and total debits must equal total credits."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitManual} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Entry Date *</label>
              <input
                type="date"
                required
                value={manualDate}
                onChange={(e) => setManualDate(e.target.value)}
                className="input text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Description *</label>
              <input
                type="text"
                required
                value={manualDesc}
                onChange={(e) => setManualDesc(e.target.value)}
                placeholder="e.g. Monthly depreciation or owner drawing"
                className="input text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 px-1 font-mono text-[10px] uppercase text-fg-3">
              <span className="col-span-6">Account</span>
              <span className="col-span-3 text-right">Debit (৳)</span>
              <span className="col-span-3 text-right">Credit (৳)</span>
            </div>
            {manualLines.map((line) => (
              <div key={line.id} className="grid grid-cols-12 gap-2">
                <select
                  value={line.accountId}
                  onChange={(e) =>
                    setManualLines((prev) =>
                      prev.map((l) => (l.id === line.id ? { ...l, accountId: e.target.value } : l)),
                    )
                  }
                  className="input col-span-6 py-1.5 text-xs"
                >
                  {activeAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.name} ({a.type})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.debitText}
                  onChange={(e) =>
                    setManualLines((prev) =>
                      prev.map((l) =>
                        l.id === line.id
                          ? { ...l, debitText: e.target.value, creditText: e.target.value ? '' : l.creditText }
                          : l,
                      ),
                    )
                  }
                  placeholder="0.00"
                  className="input col-span-3 py-1.5 text-right text-xs mono-num"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.creditText}
                  onChange={(e) =>
                    setManualLines((prev) =>
                      prev.map((l) =>
                        l.id === line.id
                          ? { ...l, creditText: e.target.value, debitText: e.target.value ? '' : l.debitText }
                          : l,
                      ),
                    )
                  }
                  placeholder="0.00"
                  className="input col-span-3 py-1.5 text-right text-xs mono-num"
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setManualLines((prev) => [
                  ...prev,
                  {
                    id: `ml_${Date.now()}`,
                    accountId: activeAccounts[0]?.id ?? '',
                    debitText: '',
                    creditText: '',
                  },
                ])
              }
              className="btn py-1 text-[11px]"
            >
              <Plus className="h-3 w-3" /> Add Line
            </button>
          </div>

          <div
            className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 text-xs ${
              manualBalanced
                ? 'border-ok/30 bg-ok-wash text-ok'
                : 'border-warn/30 bg-warn-wash text-warn'
            }`}
          >
            <span>
              Debits: <strong className="mono-num">{formatTaka(manualDebitSum)}</strong> · Credits:{' '}
              <strong className="mono-num">{formatTaka(manualCreditSum)}</strong>
            </span>
            <span className="font-mono text-[10px] uppercase">
              {manualBalanced ? 'Balanced' : `Diff ${formatTaka(Math.abs(manualDebitSum - manualCreditSum))}`}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setManualOpen(false)}>Cancel</button>
            <button type="submit" disabled={submitting || !manualBalanced} className="btn-primary">
              Post Manual Journal
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
