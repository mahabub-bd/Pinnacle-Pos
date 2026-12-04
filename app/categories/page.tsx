'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Tags,
  Plus,
  Search,
  Pencil,
  Trash2,
  CheckCircle2,
  XCircle,
  CornerDownRight,
  FolderTree,
} from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatTaka } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import type { ProductCategory } from '@/lib/types';

const COLOR_PRESETS = [
  '#0b6b3e',
  '#1d4ed8',
  '#b45309',
  '#7c3aed',
  '#be123c',
  '#0f766e',
  '#475569',
];

export default function CategoriesPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('products:manage');

  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<'all' | 'main' | 'sub'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProductCategory | null>(null);
  const [parentId, setParentId] = useState<string>('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#0b6b3e');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      setCategories(await posFetch<ProductCategory[]>('categories'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load categories.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const mainCategories = useMemo(
    () => categories.filter((c) => c.parentId === null),
    [categories],
  );
  const subCategories = useMemo(
    () => categories.filter((c) => c.parentId !== null),
    [categories],
  );

  const matchesFilter = useCallback(
    (c: ProductCategory) => {
      if (statusFilter === 'active' && !c.active) return false;
      if (statusFilter === 'inactive' && c.active) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.parentName?.toLowerCase().includes(q) ?? false) ||
        (c.description?.toLowerCase().includes(q) ?? false)
      );
    },
    [search, statusFilter],
  );

  const hierarchicalRows = useMemo(() => {
    if (levelFilter === 'sub') {
      return subCategories.filter(matchesFilter);
    }

    const childrenByParent = new Map<string, ProductCategory[]>();
    for (const sc of subCategories) {
      if (!sc.parentId) continue;
      const arr = childrenByParent.get(sc.parentId) ?? [];
      arr.push(sc);
      childrenByParent.set(sc.parentId, arr);
    }

    const rows: ProductCategory[] = [];
    for (const main of mainCategories) {
      const children = (childrenByParent.get(main.id) ?? []).filter(matchesFilter);
      const mainMatches = matchesFilter(main);
      if (levelFilter === 'main') {
        if (mainMatches) rows.push(main);
      } else {
        if (mainMatches || children.length > 0) {
          rows.push(main);
          rows.push(...children);
        }
      }
    }
    return rows;
  }, [levelFilter, mainCategories, subCategories, matchesFilter]);

  const summary = useMemo(() => {
    const activeMain = mainCategories.filter((c) => c.active).length;
    const activeSub = subCategories.filter((c) => c.active).length;
    const totalProducts = mainCategories.reduce((s, c) => s + c.productCount, 0);
    const totalValue = mainCategories.reduce((s, c) => s + c.stockCostValueMinor, 0);
    return {
      mainCount: mainCategories.length,
      activeMain,
      subCount: subCategories.length,
      activeSub,
      totalProducts,
      totalValue,
    };
  }, [mainCategories, subCategories]);

  function openNew(presetParentId: string | null = null) {
    const parentObj = presetParentId
      ? mainCategories.find((m) => m.id === presetParentId)
      : null;
    setEditing(null);
    setParentId(presetParentId ?? '');
    setName('');
    setDescription('');
    setColor(parentObj?.color ?? '#0b6b3e');
    const siblingCount = presetParentId
      ? subCategories.filter((s) => s.parentId === presetParentId).length
      : mainCategories.length;
    setSortOrder(String(siblingCount + 1));
    setActive(true);
    setModalOpen(true);
  }

  function openEdit(cat: ProductCategory) {
    setEditing(cat);
    setParentId(cat.parentId ?? '');
    setName(cat.name);
    setDescription(cat.description ?? '');
    setColor(cat.color || '#0b6b3e');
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
        parentId: parentId || null,
        name: name.trim(),
        description: description.trim() || undefined,
        color,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        active,
      };
      if (editing) {
        await posFetch(`categories/${editing.id}`, {
          method: 'PATCH',
          body: {
            ...payload,
            description: description.trim() || null,
          },
        });
        showToast(
          `${parentId ? 'Sub-category' : 'Category'} "${name.trim()}" updated.`,
        );
      } else {
        await posFetch('categories', {
          method: 'POST',
          body: payload,
        });
        showToast(
          `${parentId ? 'Sub-category' : 'Category'} "${name.trim()}" created.`,
        );
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save category.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(cat: ProductCategory) {
    try {
      await posFetch(`categories/${cat.id}`, {
        method: 'PATCH',
        body: { active: !cat.active },
      });
      showToast(`"${cat.name}" marked ${cat.active ? 'inactive' : 'active'}.`);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  }

  async function handleDelete(cat: ProductCategory) {
    if (!confirm(`Delete ${cat.parentId ? 'sub-category' : 'category'} "${cat.name}"?`)) return;
    try {
      await posFetch(`categories/${cat.id}`, { method: 'DELETE' });
      showToast(`"${cat.name}" deleted.`);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete category.', 'error');
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Catalog Taxonomy"
        title="Product Categories & Sub-Categories"
        subtitle="Organize your catalog into a 2-level hierarchy (Main Categories → Sub-Categories) with POS filters and stock valuation rollups."
        actions={
          canManage ? (
            <>
              <button
                type="button"
                onClick={() => openNew(mainCategories[0]?.id ?? null)}
                className="btn"
                disabled={mainCategories.length === 0}
              >
                <FolderTree className="h-3.5 w-3.5" />
                New Sub-Category
              </button>
              <button type="button" onClick={() => openNew(null)} className="btn-primary">
                <Plus className="h-3.5 w-3.5" />
                New Category
              </button>
            </>
          ) : null
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Main Categories</div>
          <div className="mono-num text-xl font-semibold">{summary.mainCount}</div>
          <div className="text-[11px] text-fg-3">{summary.activeMain} active</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Sub-Categories</div>
          <div className="mono-num text-xl font-semibold text-accent">{summary.subCount}</div>
          <div className="text-[11px] text-fg-3">{summary.activeSub} active</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Assigned SKUs</div>
          <div className="mono-num text-xl font-semibold">{summary.totalProducts}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Total Stock Cost Value</div>
          <div className="mono-num text-xl font-semibold text-ok">
            {formatTaka(summary.totalValue)}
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
            placeholder="Search main or sub-categories…"
            className="input pl-9 py-1.5 text-xs"
          />
        </div>
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value as 'all' | 'main' | 'sub')}
          className="input w-auto py-1.5 text-xs"
        >
          <option value="all">All Levels (Tree)</option>
          <option value="main">Main Categories Only</option>
          <option value="sub">Sub-Categories Only</option>
        </select>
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
                <th>Category / Sub-Category</th>
                <th>Level</th>
                <th>Description</th>
                <th className="text-right">Sort</th>
                <th className="text-right">Products</th>
                <th className="text-right">Units</th>
                <th className="text-right">Stock Cost Value</th>
                <th>Status</th>
                {canManage ? <th className="text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canManage ? 9 : 8} className="py-10 text-center text-xs text-fg-3">
                    Loading categories…
                  </td>
                </tr>
              ) : hierarchicalRows.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 9 : 8} className="py-10 text-center text-xs text-fg-3">
                    No categories match your filter.
                  </td>
                </tr>
              ) : (
                hierarchicalRows.map((cat) => {
                  const isSub = cat.parentId !== null;
                  return (
                    <tr
                      key={cat.id}
                      className={`${!cat.active ? 'opacity-55' : ''} ${
                        isSub && levelFilter === 'all' ? 'bg-surface-2/40' : ''
                      }`}
                    >
                      <td>
                        <div className={`flex items-center gap-2.5 ${isSub && levelFilter === 'all' ? 'pl-6' : ''}`}>
                          {isSub && levelFilter === 'all' ? (
                            <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-fg-3" />
                          ) : null}
                          <span
                            className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                            style={{ backgroundColor: cat.color }}
                          />
                          <div>
                            <div className={`${isSub ? 'font-medium' : 'font-semibold'} text-fg`}>
                              {cat.name}
                            </div>
                            <div className="font-mono text-[10px] text-fg-3">
                              {isSub && cat.parentName && levelFilter === 'sub'
                                ? `${cat.parentName} → ${cat.name} · `
                                : ''}
                              /{cat.slug}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {isSub ? (
                          <span className="badge text-[10px]">
                            Sub · {cat.parentName}
                          </span>
                        ) : (
                          <span className="badge badge-ok text-[10px]">
                            Main ({cat.subcategoryCount} sub)
                          </span>
                        )}
                      </td>
                      <td className="max-w-xs text-xs text-fg-2">
                        {cat.description || <span className="text-fg-3">—</span>}
                      </td>
                      <td className="mono-num text-right text-xs text-fg-3">{cat.sortOrder}</td>
                      <td className="mono-num text-right font-semibold">{cat.productCount}</td>
                      <td className="mono-num text-right text-fg-2">{cat.totalStockQty}</td>
                      <td className="mono-num text-right font-medium text-ok">
                        {formatTaka(cat.stockCostValueMinor)}
                      </td>
                      <td>
                        <StatusBadge status={cat.active ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      {canManage ? (
                        <td className="text-right">
                          <div className="flex justify-end gap-1">
                            {!isSub ? (
                              <button
                                type="button"
                                onClick={() => openNew(cat.id)}
                                className="btn py-1 px-2 text-xs"
                                title={`Add sub-category under ${cat.name}`}
                              >
                                <Plus className="h-3 w-3" />
                                Sub
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => openEdit(cat)}
                              className="btn py-1 px-2 text-xs"
                              title="Edit"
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
                              disabled={cat.productCount > 0 || cat.subcategoryCount > 0}
                              className="btn py-1 px-2 text-xs text-danger disabled:opacity-35"
                              title={
                                cat.subcategoryCount > 0
                                  ? 'Delete or move sub-categories first'
                                  : cat.productCount > 0
                                    ? 'Reassign products before deleting'
                                    : 'Delete category'
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit ${editing.parentId ? 'Sub-Category' : 'Category'} · ${editing.name}`
            : parentId
              ? 'New Product Sub-Category'
              : 'New Product Category'
        }
        subtitle="Renaming or moving a category automatically updates all assigned products in inventory and POS."
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="label">Parent Category (Leave blank for Main Category)</label>
            <select
              value={parentId}
              disabled={Boolean(editing && editing.subcategoryCount > 0)}
              onChange={(e) => {
                const nextParent = e.target.value;
                setParentId(nextParent);
                const parentObj = mainCategories.find((m) => m.id === nextParent);
                if (parentObj && !editing) setColor(parentObj.color);
              }}
              className="input"
            >
              <option value="">None (Main Category)</option>
              {mainCategories
                .filter((m) => !editing || m.id !== editing.id)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
            {editing && editing.subcategoryCount > 0 ? (
              <p className="mt-1 text-[11px] text-fg-3">
                This category has {editing.subcategoryCount} sub-category(ies), so it must remain a Main Category.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="label">{parentId ? 'Sub-Category Name *' : 'Category Name *'}</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={parentId ? 'e.g. Chargers & Cables' : 'e.g. Beverages'}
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
            <label className="label">Description</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional summary of items in this category or sub-category"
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
                placeholder="#0b6b3e"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="cat-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <label htmlFor="cat-active" className="text-xs text-fg-2">
              <Tags className="mr-1 inline h-3.5 w-3.5 text-fg-3" />
              Active and shown in POS &amp; product forms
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
