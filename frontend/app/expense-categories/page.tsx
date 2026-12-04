'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FolderKanban,
  Plus,
  Search,
  Pencil,
  Trash2,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatTaka } from '@/lib/format';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import type { ChartAccount, ExpenseCategory } from '@/lib/types';

const COLOR_PRESETS = [
  '#dc2626',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#0891b2',
  '#d97706',
  '#0b6b3e',
  '#475569',
];

export default function ExpenseCategoriesPage() {
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [expenseAccounts, setExpenseAccounts] = useState<ChartAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [defaultAccountId, setDefaultAccountId] = useState('');
  const [color, setColor] = useState('#dc2626');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const [cats, accs] = await Promise.all([
        posFetch<ExpenseCategory[]>('expense-categories'),
        posFetch<ChartAccount[]>('accounts'),
      ]);
      setCategories(cats);
      const expAccs = accs.filter((a) => a.active && a.type === 'EXPENSE');
      setExpenseAccounts(expAccs);
      setDefaultAccountId((prev) => prev || expAccs[0]?.id || '');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load expense categories.',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return categories.filter((c) => {
      if (statusFilter === 'active' && !c.active) return false;
      if (statusFilter === 'inactive' && c.active) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.defaultAccountName?.toLowerCase().includes(q) ?? false) ||
        (c.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [categories, search, statusFilter]);

  const summary = useMemo(() => {
    const activeCount = categories.filter((c) => c.active).length;
    const totalExpenses = categories.reduce((s, c) => s + c.expenseCount, 0);
    const totalSpendMinor = categories.reduce((s, c) => s + c.totalAmountMinor, 0);
    return {
      total: categories.length,
      activeCount,
      totalExpenses,
      totalSpendMinor,
    };
  }, [categories]);

  function openNew() {
    setEditing(null);
    setName('');
    setDescription('');
    setDefaultAccountId(expenseAccounts[0]?.id ?? '');
    setColor('#dc2626');
    setSortOrder(String(categories.length + 1));
    setActive(true);
    setModalOpen(true);
  }

  function openEdit(cat: ExpenseCategory) {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description ?? '');
    setDefaultAccountId(cat.defaultAccountId ?? expenseAccounts[0]?.id ?? '');
    setColor(cat.color || '#dc2626');
    setSortOrder(String(cat.sortOrder));
    setActive(cat.active);
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || undefined,
        defaultAccountId: defaultAccountId || null,
        color,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        active,
      };
      if (editing) {
        await posFetch(`expense-categories/${editing.id}`, {
          method: 'PATCH',
          body: {
            ...payload,
            description: description.trim() || null,
          },
        });
        showToast(`Expense category "${name.trim()}" updated.`);
      } else {
        await posFetch('expense-categories', {
          method: 'POST',
          body: payload,
        });
        showToast(`Expense category "${name.trim()}" created.`);
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not save expense category.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(cat: ExpenseCategory) {
    try {
      await posFetch(`expense-categories/${cat.id}`, {
        method: 'PATCH',
        body: { active: !cat.active },
      });
      showToast(`"${cat.name}" marked ${cat.active ? 'inactive' : 'active'}.`);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  }

  async function handleDelete(cat: ExpenseCategory) {
    if (!confirm(`Delete expense category "${cat.name}"?`)) return;
    try {
      await posFetch(`expense-categories/${cat.id}`, { method: 'DELETE' });
      showToast(`Expense category "${cat.name}" deleted.`);
      void load();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not delete expense category.',
        'error',
      );
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Operating Outflows"
        title="Expense Categories"
        subtitle="Classify store expenses and map each category to a default Expense Chart of Accounts ledger code for faster, consistent posting."
        actions={
          <button type="button" onClick={openNew} className="btn-primary">
            <Plus className="h-3.5 w-3.5" />
            New Expense Category
          </button>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Expense Categories</div>
          <div className="mono-num text-xl font-semibold">{summary.total}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Active Categories</div>
          <div className="mono-num text-xl font-semibold text-ok">{summary.activeCount}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Categorized Entries</div>
          <div className="mono-num text-xl font-semibold">{summary.totalExpenses}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Total Categorized Spend</div>
          <div className="mono-num text-xl font-semibold text-danger">
            {formatTaka(summary.totalSpendMinor)}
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
            placeholder="Search category, description, or COA account…"
            className="input pl-9 py-1.5 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
          className="input w-auto py-1.5 text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
      </div>

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Default COA Account (Dr)</th>
                <th>Description</th>
                <th className="text-right">Sort</th>
                <th className="text-right">Entries</th>
                <th className="text-right">Total Spend</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-fg-3">
                    Loading expense categories…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-xs text-fg-3">
                    No expense categories match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((cat) => (
                  <tr key={cat.id} className={!cat.active ? 'opacity-55' : ''}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span
                          className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                          style={{ backgroundColor: cat.color }}
                        />
                        <div>
                          <div className="font-semibold text-fg">{cat.name}</div>
                          <div className="font-mono text-[10px] text-fg-3">/{cat.slug}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      {cat.defaultAccountCode ? (
                        <span className="badge mono-num text-[11px]">
                          {cat.defaultAccountCode} · {cat.defaultAccountName}
                        </span>
                      ) : (
                        <span className="text-xs text-fg-3">Unmapped</span>
                      )}
                    </td>
                    <td className="max-w-xs text-xs text-fg-2">
                      {cat.description || <span className="text-fg-3">—</span>}
                    </td>
                    <td className="mono-num text-right text-xs text-fg-3">{cat.sortOrder}</td>
                    <td className="mono-num text-right font-semibold">{cat.expenseCount}</td>
                    <td className="mono-num text-right font-medium text-danger">
                      {formatTaka(cat.totalAmountMinor)}
                    </td>
                    <td>
                      <StatusBadge status={cat.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(cat)}
                          className="btn py-1 px-2 text-xs"
                          title="Edit expense category"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleActive(cat)}
                          className="btn py-1 px-2 text-xs"
                          title={cat.active ? 'Deactivate' : 'Activate'}
                        >
                          {cat.active ? (
                            <XCircle className="h-3.5 w-3.5 text-fg-3" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-ok" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(cat)}
                          disabled={cat.expenseCount > 0}
                          className="btn py-1 px-2 text-xs text-danger disabled:opacity-35"
                          title={
                            cat.expenseCount > 0
                              ? 'Cannot delete while expenses are assigned'
                              : 'Delete expense category'
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing ? `Edit Expense Category · ${editing.name}` : 'New Expense Category'
        }
        subtitle="Renaming updates all historical expenses assigned to this category automatically."
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="label">Category Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Store Rent & Office"
                className="input"
              />
            </div>
            <div>
              <label className="label">Sort Order</label>
              <input
                type="number"
                min="0"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="input mono-num"
              />
            </div>
          </div>

          <div>
            <label className="label">Default Expense COA Account (Debit)</label>
            <select
              value={defaultAccountId}
              onChange={(e) => setDefaultAccountId(e.target.value)}
              className="input text-xs"
            >
              <option value="">No default mapping (select manually)</option>
              {expenseAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.code} — {acc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional guidance on what expenses belong in this category"
              className="input"
            />
          </div>

          <div>
            <label className="label">Accent Color</label>
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setColor(preset)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    color.toLowerCase() === preset.toLowerCase()
                      ? 'scale-110 border-fg ring-2 ring-accent/30'
                      : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: preset }}
                  aria-label={`Color ${preset}`}
                />
              ))}
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="input ml-auto w-28 py-1 font-mono text-xs"
                placeholder="#dc2626"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="expcat-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <label htmlFor="expcat-active" className="text-xs text-fg-2">
              <FolderKanban className="mr-1 inline h-3.5 w-3.5 text-fg-3" />
              Active and selectable when recording expenses
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
