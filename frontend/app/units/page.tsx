'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Ruler, Search, Trash2, XCircle } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatTaka } from '@/lib/format';
import { useAuth } from '@/components/auth-provider';
import { BulkExportButton, BulkImportButton } from '@/components/bulk-import';
import { Modal, PageHeader, ToastBanner, useToast } from '@/components/ui';
import type { Unit } from '@/lib/types';

const COLOR_PRESETS = [
  '#0b6b3e',
  '#1d4ed8',
  '#b45309',
  '#7c3aed',
  '#be123c',
  '#0f766e',
  '#475569',
];

export default function UnitsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('products:manage');

  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Unit | null>(null);
  const [name, setName] = useState('');
  const [abbreviation, setAbbreviation] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#0b6b3e');
  const [sortOrder, setSortOrder] = useState('0');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Unit | null>(null);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      setUnits(await posFetch<Unit[]>('units'));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load units.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return units.filter((u) => {
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.abbreviation.toLowerCase().includes(q) ||
        u.slug.toLowerCase().includes(q) ||
        (u.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [units, search, statusFilter]);

  const summary = useMemo(() => {
    const activeCount = units.filter((u) => u.active).length;
    const measuredProducts = units.reduce((s, u) => s + u.productCount, 0);
    const stockValue = units.reduce((s, u) => s + u.stockCostValueMinor, 0);
    return { total: units.length, activeCount, measuredProducts, stockValue };
  }, [units]);

  function openNew() {
    setEditing(null);
    setName('');
    setAbbreviation('');
    setDescription('');
    setColor('#0b6b3e');
    setSortOrder('0');
    setActive(true);
    setModalOpen(true);
  }

  function openEdit(unit: Unit) {
    setEditing(unit);
    setName(unit.name);
    setAbbreviation(unit.abbreviation);
    setDescription(unit.description ?? '');
    setColor(unit.color);
    setSortOrder(String(unit.sortOrder));
    setActive(unit.active);
    setModalOpen(true);
  }

  async function saveUnit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Unit name is required.', 'error');
      return;
    }
    if (!abbreviation.trim()) {
      showToast('Unit abbreviation is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const body = {
        name: name.trim(),
        abbreviation: abbreviation.trim(),
        description: description.trim() || null,
        color,
        sortOrder: Number.parseInt(sortOrder, 10) || 0,
        active,
      };
      if (editing) {
        await posFetch(`units/${editing.id}`, { method: 'PATCH', body });
        showToast(`Unit "${body.name}" updated.`);
      } else {
        await posFetch('units', { method: 'POST', body });
        showToast(`Unit "${body.name}" created.`);
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save unit.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setSaving(true);
    try {
      await posFetch(`units/${deleting.id}`, { method: 'DELETE' });
      showToast(`Unit "${deleting.name}" deleted.`);
      setDeleting(null);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete unit.', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Product Catalog"
        title="Units of Measure"
        subtitle="The units products are sold and stocked in. Export the unit list to Excel, or import a workbook to add units in bulk."
        actions={
          <>
            <BulkExportButton
              endpoint="units/export"
              fallbackFilename="units.xlsx"
              label="Export"
              onMessage={showToast}
            />
            {canManage ? (
              <>
                <BulkImportButton
                  endpoint="units/import"
                  entityLabel="Unit"
                  onImported={load}
                  onMessage={showToast}
                />
                <button type="button" onClick={openNew} className="btn-primary">
                  <Plus className="h-3.5 w-3.5" />
                  New Unit
                </button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Total Units</div>
          <div className="mono-num text-xl font-semibold">{summary.total}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Active Units</div>
          <div className="mono-num text-xl font-semibold text-ok">{summary.activeCount}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Products Measured</div>
          <div className="mono-num text-xl font-semibold">{summary.measuredProducts}</div>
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
            placeholder="Search unit name, abbreviation, or description…"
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
                <th>Unit</th>
                <th>Abbreviation</th>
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
                  <td colSpan={canManage ? 8 : 7} className="py-6 text-center text-xs text-fg-3">
                    Loading units…
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 8 : 7} className="py-6 text-center text-xs text-fg-3">
                    {units.length === 0
                      ? 'No units yet. Create one, or import a workbook to add several at once.'
                      : 'No units match the current filters.'}
                  </td>
                </tr>
              ) : (
                filtered.map((unit) => (
                  <tr key={unit.id} className={!unit.active ? 'opacity-50' : ''}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line"
                          style={{ backgroundColor: unit.color }}
                        >
                          <Ruler className="h-4 w-4 text-white/90" />
                        </span>
                        <div>
                          <div className="font-medium">{unit.name}</div>
                          {unit.description ? (
                            <div className="max-w-md text-[11px] text-fg-3">{unit.description}</div>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="badge mono-num">{unit.abbreviation}</span>
                    </td>
                    <td className="mono-num text-xs text-fg-3">{unit.slug}</td>
                    <td className="mono-num text-right">{unit.productCount}</td>
                    <td className="mono-num text-right">{unit.totalStockQty}</td>
                    <td className="mono-num text-right">
                      {formatTaka(unit.stockCostValueMinor)}
                    </td>
                    <td>
                      <span className={`badge ${unit.active ? 'badge-ok' : 'badge-danger'}`}>
                        {unit.active ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {unit.active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    {canManage ? (
                      <td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            className="btn py-1 text-[11px]"
                            onClick={() => openEdit(unit)}
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn py-1 text-[11px] text-danger"
                            onClick={() => setDeleting(unit)}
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

      {/* Create / Edit Unit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'New Unit'}
        subtitle="Units of measure label how product quantities are sold and stocked. Products can be assigned a unit from the Products page."
      >
        <form onSubmit={saveUnit} className="space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Unit Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Pieces"
                className="input"
              />
            </div>
            <div>
              <label className="label">Abbreviation *</label>
              <input
                type="text"
                required
                value={abbreviation}
                onChange={(e) => setAbbreviation(e.target.value)}
                placeholder="e.g. pcs"
                className="input mono-num"
              />
              <p className="mt-1 text-[10px] text-fg-3">
                Shown against product quantities, e.g. “24 pcs”.
              </p>
            </div>
          </div>
          <div>
            <label className="label">Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this unit measures"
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
              id="unit-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            <label htmlFor="unit-active" className="text-xs text-fg-2">
              Active and selectable when assigning products
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving…' : editing ? 'Save Unit' : 'Create Unit'}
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
            ? `${deleting.name} still has ${deleting.productCount} product(s) assigned. Reassign them on the Products page before deleting this unit.`
            : 'Deleting this unit removes it from the directory. It is not assigned to any products.'}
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
            {saving ? 'Deleting…' : 'Delete Unit'}
          </button>
        </div>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
