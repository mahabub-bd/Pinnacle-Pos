'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FolderKanban, Plus, Search, Trash2 } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDate, formatTaka, parseTaka, todayIsoDate } from '@/lib/format';
import { Modal, PageHeader, ToastBanner, useToast } from '@/components/ui';
import {
  ACCOUNT_IDS,
  type ChartAccount,
  type Expense,
  type ExpenseCategory,
} from '@/lib/types';

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
  const [expenseAccounts, setExpenseAccounts] = useState<ChartAccount[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<ChartAccount[]>([]);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState('General Operating');
  const [description, setDescription] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [amountText, setAmountText] = useState('');
  const [expenseAccountId, setExpenseAccountId] = useState<string>(ACCOUNT_IDS.RENT_OFFICE_EXPENSE);
  const [paymentAccountId, setPaymentAccountId] = useState<string>(ACCOUNT_IDS.CASH);
  const [spentAt, setSpentAt] = useState(todayIsoDate());
  const [submitting, setSubmitting] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const [expList, expCats, accs] = await Promise.all([
        posFetch<Expense[]>('expenses'),
        posFetch<ExpenseCategory[]>('expense-categories'),
        posFetch<ChartAccount[]>('accounts'),
      ]);
      setExpenses(expList);
      setExpenseCategories(expCats);
      setExpenseAccounts(accs.filter((a) => a.active && a.type === 'EXPENSE'));
      setPaymentAccounts(accs.filter((a) => a.active && a.type === 'ASSET' && a.isPaymentAccount));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load expenses.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const categoryColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of expenseCategories) {
      map.set(c.name.trim().toLowerCase(), c.color);
    }
    return map;
  }, [expenseCategories]);

  const filterCategoryNames = useMemo(() => {
    const names = new Set<string>(expenseCategories.map((c) => c.name));
    for (const e of expenses) {
      if (e.category.trim()) names.add(e.category.trim());
    }
    return [...names];
  }, [expenseCategories, expenses]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((e) => {
      if (
        categoryFilter !== 'ALL' &&
        e.category.trim().toLowerCase() !== categoryFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        e.description.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        (e.vendorName?.toLowerCase().includes(q) ?? false) ||
        (e.expenseAccountName?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [expenses, search, categoryFilter]);

  const totalMinor = filtered.reduce((s, e) => s + e.amountMinor, 0);

  function openNewModal() {
    const firstActive = expenseCategories.find((c) => c.active) ?? expenseCategories[0];
    if (firstActive) {
      setCategory(firstActive.name);
      if (firstActive.defaultAccountId) {
        setExpenseAccountId(firstActive.defaultAccountId);
      }
    } else {
      setCategory('General Operating');
      setExpenseAccountId(ACCOUNT_IDS.OTHER_EXPENSE);
    }
    setOpen(true);
  }

  function handleCategorySelect(nextName: string) {
    setCategory(nextName);
    const matched = expenseCategories.find((c) => c.name === nextName);
    if (matched?.defaultAccountId) {
      setExpenseAccountId(matched.defaultAccountId);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const amountMinor = parseTaka(amountText);
    if (!amountMinor || amountMinor <= 0) {
      showToast('Enter a valid expense amount.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch('expenses', {
        method: 'POST',
        body: {
          category,
          description,
          vendorName: vendorName || undefined,
          amountMinor,
          expenseAccountId,
          paymentAccountId,
          spentAt,
        },
      });
      setOpen(false);
      setDescription('');
      setVendorName('');
      setAmountText('');
      showToast('Expense recorded and posted to general ledger.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not record expense.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(exp: Expense) {
    try {
      await posFetch(`expenses/${exp.id}`, { method: 'DELETE' });
      showToast('Expense deleted and journal entry reversed.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete expense.', 'error');
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Operating Outflows"
        title="Expenses"
        subtitle="Record store operating costs grouped by expense category and mapped directly to Expense and Payment Chart of Accounts."
        actions={
          <>
            <Link href="/expense-categories" className="btn">
              <FolderKanban className="h-3.5 w-3.5" />
              Expense Categories
            </Link>
            <button type="button" onClick={openNewModal} className="btn-primary">
              <Plus className="h-3.5 w-3.5" />
              Record Expense
            </button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <div className="panel p-4">
          <div className="label">Showing Expenses</div>
          <div className="mono-num text-xl font-semibold">
            {filtered.length}
            {filtered.length !== expenses.length ? (
              <span className="ml-1.5 text-xs font-normal text-fg-3">
                of {expenses.length}
              </span>
            ) : null}
          </div>
        </div>
        <div className="panel p-4">
          <div className="label">Total Operating Expenses</div>
          <div className="mono-num text-xl font-semibold text-danger">
            {formatTaka(totalMinor)}
          </div>
        </div>
        <div className="panel p-4">
          <div className="label">Active Categories</div>
          <div className="mono-num text-xl font-semibold">
            {expenseCategories.filter((c) => c.active).length}
          </div>
        </div>
      </div>

      <div className="panel mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[220px] flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description, category, vendor, or account…"
            className="input pl-9 py-1.5 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="input w-auto py-1.5 text-xs"
        >
          <option value="ALL">All Categories</option>
          {filterCategoryNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Category</th>
                <th>Description</th>
                <th>Vendor</th>
                <th>Expense Account (Dr)</th>
                <th>Paid From (Cr)</th>
                <th className="text-right">Amount</th>
                <th className="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((exp) => {
                const dotColor =
                  categoryColorMap.get(exp.category.trim().toLowerCase()) ?? '#64748b';
                return (
                  <tr key={exp.id}>
                    <td className="text-xs text-fg-3">{formatDate(exp.spentAt)}</td>
                    <td>
                      <span className="badge inline-flex items-center gap-1.5">
                        <span
                          className="inline-block h-2 w-2 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        {exp.category}
                      </span>
                    </td>
                    <td className="font-medium">{exp.description}</td>
                    <td className="text-xs text-fg-2">{exp.vendorName || '—'}</td>
                    <td className="mono-num text-xs">
                      {exp.expenseAccountCode} — {exp.expenseAccountName}
                    </td>
                    <td className="mono-num text-xs">
                      {exp.paymentAccountCode} — {exp.paymentAccountName}
                    </td>
                    <td className="mono-num text-right font-semibold text-danger">
                      {formatTaka(exp.amountMinor)}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => void handleDelete(exp)}
                        className="rounded p-1.5 text-fg-3 hover:bg-danger-wash hover:text-danger"
                        title="Delete expense & reverse journal"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-fg-3">
                    No expenses match the current filter.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Record Operating Expense"
        subtitle="Select an expense category to auto-pick its default COA account, then choose the payment source."
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="label mb-0">Expense Category *</label>
              <Link
                href="/expense-categories"
                className="text-[10px] font-medium text-accent hover:underline"
              >
                Manage Categories
              </Link>
            </div>
            <select
              value={category}
              onChange={(e) => handleCategorySelect(e.target.value)}
              className="input"
            >
              {!expenseCategories.some((c) => c.name === category) && category ? (
                <option value={category}>{category}</option>
              ) : null}
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                  {c.defaultAccountCode ? ` (${c.defaultAccountCode})` : ''}
                  {!c.active ? ' (Inactive)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Description *</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Electricity bill or counter supplies"
              className="input"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Vendor / Payee</label>
              <input
                type="text"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="Optional vendor"
                className="input"
              />
            </div>
            <div>
              <label className="label">Date</label>
              <input
                type="date"
                required
                value={spentAt}
                onChange={(e) => setSpentAt(e.target.value)}
                className="input text-xs"
              />
            </div>
          </div>
          <div>
            <label className="label">Amount (৳ BDT) *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              className="input mono-num"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Expense COA Account (Debit)</label>
              <select
                value={expenseAccountId}
                onChange={(e) => setExpenseAccountId(e.target.value)}
                className="input text-xs"
              >
                {expenseAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Paid From Account (Credit)</label>
              <select
                value={paymentAccountId}
                onChange={(e) => setPaymentAccountId(e.target.value)}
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
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Posting…' : 'Post Expense'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
