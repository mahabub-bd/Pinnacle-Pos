'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Pencil, Plus, Search, Trash2, XCircle } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatTaka } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { BulkExportButton, BulkImportButton } from '@/components/bulk-import';
import { Modal, PageHeader, ToastBanner, useToast } from '@/components/ui';
import type { Brand } from '@/lib/types';

const COLOR_PRESETS = [
  '#0b6b3e',
  '#1d4ed8',
  '#b45309',
  '#7c3aed',
  '#be123c',
  '#0f766e',
  '#475569',
];

export default function BrandsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('products:manage');

  const [brands, setBrands] = useState<Brand[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Brand | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#0b6b3e');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Brand | null>(null);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      setBrands(await posFetch<Brand[]>('brands'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load brands.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return brands.filter((b) => {
      if (statusFilter === 'active' && !b.active) return false;
      if (statusFilter === 'inactive' && b.active) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        (b.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [brands, search, statusFilter]);

  const summary = useMemo(() => {
    const activeCount = brands.filter((b) => b.active).length;
    const brandedProducts = brands.reduce((s, b) => s + b.productCount, 0);
    const stockValue = brands.reduce((s, b) => s + b.stockCostValueMinor, 0);
    return { total: brands.length, activeCount, brandedProducts, stockValue };
  }, [brands]);

  function openNew() {
    setEditing(null);
    setName('');
    setDescription('');
    setColor('#0b6b3e');
    setSortOrder('0');
    setActive(true);
    setModalOpen(true);
  }

  function openEdit(brand: Brand) {
    setEditing(brand);
    setName(brand.name);
    setDescription(brand.description ?? '');
    setColor(brand.color);
    setSortOrder(String(brand.sortOrder));
    setActive(brand.active);
    setModalOpen(true);
  }

  async function saveBrand(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Brand name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        description: description.trim() || null,
        color,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        active,
      };
      if (editing) {
        await posFetch(`brands/${editing.id}`, { method: 'PATCH', body });
        showToast(`Brand "${body.name}" updated.`);
      } else {
        await posFetch('brands', { method: 'POST', body });
        showToast(`Brand "${body.name}" created.`);
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save brand.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setSaving(true);
    try {
      await posFetch(`brands/${deleting.id}`, { method: 'DELETE' });
      showToast(`Brand "${deleting.name}" deleted.`);
      setDeleting(null);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete brand.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Product Catalog"
        title="Brands"
        subtitle="Manufacturer and label directory for the catalog. Export the brand list to Excel, or import a workbook to add brands in bulk."
        actions={
          <>
            <BulkExportButton
              endpoint="brands/export"
              fallbackFilename="brands.xlsx"
              label="Export"
              onMessage={showToast}
            />
            {canManage ? (
              <>
                <BulkImportButton
                  endpoint="brands/import"
                  entityLabel="Brand"
                  onImported={load}
                  onMessage={showToast}
                />
                <button type="button" onClick={openNew} className="btn-primary">
                  <Plus className="h-3.5 w-3.5" />
                  New Brand
                </button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Total Brands</div>
          <div className="mono-num text-xl font-semibold">{summary.total}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Active Brands</div>
          <div className="mono-num text-xl font-semibold text-ok">{summary.activeCount}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Products Covered</div>
          <div className="mono-num text-xl font-semibold">{summary.brandedProducts}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Stock Cost Value</div>
          <div className="mono-num text-xl font-semibold text-ok">
            {formatTaka(summary.stockValue)}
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
            placeholder="Search brand name, slug, or description…"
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
                <th>Brand</th>
                <th>Slug</th>
                <th className="text-right">Products</th>
                <th className="text-right">Stock Units</th>
                <th className="text-right">Stock Value</th>
                <th>Status</th>
                {canManage ? <th className="text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="py-6 text-center text-xs text-fg-3">
                    Loading brands…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="py-6 text-center text-xs text-fg-3">
                    {brands.length === 0
                      ? 'No brands yet. Create one, or import a workbook to add several at once.'
                      : 'No brands match the current filters.'}
                  </td>
                </tr>
              ) : (
                filtered.map((brand) => (
                  <tr key={brand.id} className={!brand.active ? 'opacity-50' : ''}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line"
                          style={{ backgroundColor: brand.color }}
                        >
                          <Award className="h-4 w-4 text-white/90" />
                        </span>
                        <div>
                          <div className="font-medium">{brand.name}</div>
                          {brand.description ? (
                            <div className="max-w-md text-[11px] text-fg-3">{brand.description}</div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="mono-num text-xs text-fg-3">{brand.slug}</td>
                    <td className="mono-num text-right">{brand.productCount}</td>
                    <td className="mono-num text-right">{brand.totalStockQty}</td>
                    <td className="mono-num text-right">
                      {formatTaka(brand.stockCostValueMinor)}
                    </td>
                    <td>
                      <span className={`badge ${brand.active ? 'badge-ok' : 'badge-danger'}`}>
                        {brand.active ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {brand.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canManage ? (
                      <td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            className="btn py-1 text-[11px]"
                            onClick={() => openEdit(brand)}
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn py-1 text-[11px] text-danger"
                            onClick={() => setDeleting(brand)}
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Brand Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'New Brand'}
        subtitle="Brands group the catalog for reporting. Products can be assigned a brand from the Products page."
      >
        <form onSubmit={saveBrand} className="space-y-3.5">
          <div>
            <label className="label">Brand Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. TechZone"
              className="input"
            />
          </div>
          <div>
            <label className="label">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this brand covers"
              className="input"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Badge Color</label>
              <div className="flex flex-wrap items-center gap-2">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    aria-label={`Use color ${preset}`}
                    onClick={() => setColor(preset)}
                    className={`h-7 w-7 rounded-md border transition-transform ${
                      color.toLowerCase() === preset ? 'border-fg scale-110' : 'border-line'
                    }`}
                    style={{ backgroundColor: preset }}
                  />
                ))}
                <input
                  type="text"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  placeholder="#0b6b3e"
                  className="input mono-num w-24 py-1 text-xs"
                />
              </div>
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
          <div className="flex items-center gap-2">
            <input
              id="brand-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <label htmlFor="brand-active" className="text-xs text-fg-2">
              Active and selectable when assigning products
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving…' : editing ? 'Save Brand' : 'Create Brand'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={`Delete ${deleting?.name ?? ''}?`}
        subtitle="This cannot be undone."
      >
        <p className="text-xs text-fg-2">
          {deleting && deleting.productCount > 0
            ? `${deleting.name} still has ${deleting.productCount} product(s) assigned. Reassign them on the Products page before deleting this brand.`
            : 'Deleting this brand removes it from the directory. It is not assigned to any products.'}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn" onClick={() => setDeleting(null)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={saving || (deleting?.productCount ?? 0) > 0}
            onClick={confirmDelete}
          >
            {saving ? 'Deleting…' : 'Delete Brand'}
          </button>
        </div>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
