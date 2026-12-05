'use client';

import { useAuth } from '@/components/auth-provider';
import { BulkExportButton, BulkImportButton } from '@/components/bulk-import';
import { Modal, PageHeader, Pagination, ToastBanner, useToast } from '@/components/ui';
import { posFetch, posUpload, resolveAssetUrl } from '@/lib/api-client';
import { formatTaka, parseTaka } from '@/lib/format';
import type { Brand, Product, ProductCategory, ProductPage, Unit } from '@/lib/types';
import {
  Award,
  Cloud,
  Loader2,
  Package,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Tags,
  Trash2,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';

const PAGE_SIZE = 25;

type ProductForm = {
  sku: string;
  barcode: string;
  name: string;
  brandId: string;
  category: string;
  subcategory: string;
  imageUrl: string;
  unit: string;
  unitId: string;
  costText: string;
  saleText: string;
  taxRate: string;
  stockQty: string;
  lowStockThreshold: string;
  active: boolean;
};

const EMPTY_FORM: ProductForm = {
  sku: '',
  barcode: '',
  name: '',
  brandId: '',
  category: 'Electronics',
  subcategory: '',
  imageUrl: '',
  unit: 'pcs',
  unitId: '',
  costText: '',
  saleText: '',
  taxRate: '5',
  stockQty: '0',
  lowStockThreshold: '5',
  active: true,
};

export default function ProductsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('products:manage');
  const [productPage, setProductPage] = useState<ProductPage | null>(null);
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [subcategoryFilter, setSubcategoryFilter] = useState('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY_FORM);

  const [adjusting, setAdjusting] = useState<Product | null>(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    storage: 's3' | 'local';
    bucket: string | null;
    region: string | null;
  } | null>(null);

  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (search.trim()) params.set('search', search.trim());
      if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
      if (subcategoryFilter !== 'ALL') params.set('subcategory', subcategoryFilter);
      if (brandFilter !== 'ALL') params.set('brandId', brandFilter);
      if (unitFilter !== 'ALL') params.set('unitId', unitFilter);

      const [pageData, cats, brandList, unitList] = await Promise.all([
        posFetch<ProductPage>(`products?${params.toString()}`),
        posFetch<ProductCategory[]>('categories'),
        posFetch<Brand[]>('brands'),
        posFetch<Unit[]>('units'),
      ]);
      setProductPage(pageData);
      setCategories(cats);
      setBrands(brandList);
      setUnits(unitList);
      if (canManage) {
        posFetch<{ storage: 's3' | 'local'; bucket: string | null; region: string | null }>(
          'uploads/product-image',
        )
          .then(setStorageInfo)
          .catch(() => {});
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load products.', 'error');
    }
  }, [
    page,
    search,
    categoryFilter,
    subcategoryFilter,
    brandFilter,
    unitFilter,
    canManage,
    showToast,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  const mainCategories = useMemo(
    () => categories.filter((c) => c.parentId === null),
    [categories],
  );

  const filterSubcategories = useMemo(() => {
    if (categoryFilter === 'ALL') return [];
    const parent = mainCategories.find((c) => c.name === categoryFilter);
    return categories.filter((c) =>
      parent ? c.parentId === parent.id : c.parentName === categoryFilter,
    );
  }, [categories, mainCategories, categoryFilter]);

  const formSubcategories = useMemo(() => {
    const parent = mainCategories.find((c) => c.name === form.category);
    return categories.filter((c) =>
      parent ? c.parentId === parent.id : c.parentName === form.category,
    );
  }, [categories, mainCategories, form.category]);

  // Filtering and paging happen on the server; this is just the current page.
  const products = productPage?.items ?? [];
  const summary = {
    totalSkus: productPage?.summary.totalSkus ?? 0,
    totalUnits: productPage?.summary.totalUnits ?? 0,
    totalValue: productPage?.summary.stockValueMinor ?? 0,
    lowStock: productPage?.summary.lowStock ?? 0,
  };
  const pageCount = productPage?.pageCount ?? 1;
  const totalRows = productPage?.total ?? 0;

  function openNew() {
    const firstActive =
      mainCategories.find((c) => c.active)?.name ?? mainCategories[0]?.name ?? 'General';
    setForm({ ...EMPTY_FORM, category: firstActive, subcategory: '', imageUrl: '' });
    setEditing('new');
  }

  function openEdit(p: Product) {
    setForm({
      sku: p.sku,
      barcode: p.barcode ?? '',
      name: p.name,
      brandId: p.brandId ?? '',
      category: p.category,
      subcategory: p.subcategory ?? '',
      imageUrl: p.imageUrl ?? '',
      unit: p.unit,
      unitId: p.unitId ?? '',
      costText: (p.costPriceMinor / 100).toFixed(2),
      saleText: (p.salePriceMinor / 100).toFixed(2),
      taxRate: String(p.taxRate),
      stockQty: String(p.stockQty),
      lowStockThreshold: String(p.lowStockThreshold),
      active: p.active,
    });
    setEditing(p);
  }

  async function handleImageFile(file: File) {
    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const json = await posUpload<{
        url?: string;
        storage?: 's3' | 'local';
        bucket?: string | null;
      }>('uploads/product-image', fd);
      if (!json.url) {
        throw new Error('Image upload failed.');
      }
      setForm((prev) => ({ ...prev, imageUrl: json.url! }));
      showToast(
        json.storage === 's3'
          ? `Uploaded to AWS S3 (${json.bucket ?? 'bucket'}).`
          : 'Uploaded to local fallback (/public/uploads/products). Configure AWS_S3_* in .env.local for S3.',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload image.', 'error');
    } finally {
      setUploadingImage(false);
    }
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();
    const costPriceMinor = parseTaka(form.costText);
    const salePriceMinor = parseTaka(form.saleText);
    if (costPriceMinor === null || salePriceMinor === null) {
      showToast('Enter valid cost and sale prices in BDT.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      if (editing === 'new') {
        await posFetch('products', {
          method: 'POST',
          body: {
            sku: form.sku,
            barcode: form.barcode || null,
            name: form.name,
            brandId: form.brandId || null,
            category: form.category,
            subcategory: form.subcategory || null,
            imageUrl: form.imageUrl.trim() || null,
            unit: form.unit,
            unitId: form.unitId || null,
            costPriceMinor,
            salePriceMinor,
            taxRate: Number(form.taxRate) || 0,
            stockQty: Number(form.stockQty) || 0,
            lowStockThreshold: Number(form.lowStockThreshold) || 5,
            active: form.active,
          },
        });
        showToast('Product created (opening stock posted to Inventory 1200 if > 0).');
      } else if (editing) {
        await posFetch(`products/${editing.id}`, {
          method: 'PATCH',
          body: {
            sku: form.sku,
            barcode: form.barcode || null,
            name: form.name,
            brandId: form.brandId || null,
            category: form.category,
            subcategory: form.subcategory || null,
            imageUrl: form.imageUrl.trim() || null,
            unit: form.unit,
            unitId: form.unitId || null,
            costPriceMinor,
            salePriceMinor,
            taxRate: Number(form.taxRate) || 0,
            lowStockThreshold: Number(form.lowStockThreshold) || 5,
            active: form.active,
          },
        });
        showToast('Product updated.');
      }
      setEditing(null);
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save product.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitAdjustment(e: React.FormEvent) {
    e.preventDefault();
    if (!adjusting) return;
    const qtyDelta = Number.parseInt(adjDelta, 10);
    if (!Number.isInteger(qtyDelta) || qtyDelta === 0) {
      showToast('Enter a non-zero integer adjustment (e.g. -2 or +5).', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch(`products/${adjusting.id}/adjust`, {
        method: 'POST',
        body: { qtyDelta, reason: adjReason || 'Inventory count adjustment' },
      });
      setAdjusting(null);
      setAdjDelta('');
      setAdjReason('');
      showToast('Stock adjusted and posted to 1200 Inventory ↔ 5120 Shrinkage/Adjustment.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stock adjustment failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Perpetual Inventory"
        title="Products & Stock"
        subtitle="Track SKUs, barcodes, weighted cost prices, margins, and stock levels tied directly to 1200 Merchandise Inventory and 5100 COGS."
        actions={
          <>
            <Link href="/categories" className="btn">
              <Tags className="h-3.5 w-3.5" />
              Categories
            </Link>
            <Link href="/brands" className="btn">
              <Award className="h-3.5 w-3.5" />
              Brands
            </Link>
            <BulkExportButton
              endpoint="products/export"
              fallbackFilename="products.xlsx"
              label="Export"
              onMessage={showToast}
            />
            {canManage ? (
              <>
                <BulkImportButton
                  endpoint="products/import"
                  entityLabel="Product"
                  onImported={load}
                  onMessage={showToast}
                />
                <button type="button" onClick={openNew} className="btn-primary">
                  <Plus className="h-3.5 w-3.5" />
                  New Product
                </button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="panel p-3.5">
          <div className="label">Total SKUs</div>
          <div className="mono-num text-xl font-semibold">{summary.totalSkus}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Units on Hand</div>
          <div className="mono-num text-xl font-semibold">{summary.totalUnits}</div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Inventory Cost Value</div>
          <div className="mono-num text-xl font-semibold text-ok">
            {formatTaka(summary.totalValue)}
          </div>
        </div>
        <div className="panel p-3.5">
          <div className="label">Low-Stock Items</div>
          <div className="mono-num text-xl font-semibold text-warn">{summary.lowStock}</div>
        </div>
      </div>

      <div className="panel mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-55 flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
            placeholder="Search SKU, barcode, name, or category…"
            className="input pl-9 py-1.5 text-xs"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setSubcategoryFilter('ALL');
            setPage(1);
          }}
          className="input w-auto py-1.5 text-xs"
        >
          <option value="ALL">All Categories</option>
          {mainCategories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name} ({c.productCount})
            </option>
          ))}
        </select>
        {categoryFilter !== 'ALL' && filterSubcategories.length > 0 ? (
          <select
            value={subcategoryFilter}
            onChange={(e) => {
            setSubcategoryFilter(e.target.value);
            setPage(1);
          }}
            className="input w-auto py-1.5 text-xs"
          >
            <option value="ALL">All Sub-Categories</option>
            {filterSubcategories.map((sc) => (
              <option key={sc.id} value={sc.name}>
                {sc.name} ({sc.productCount})
              </option>
            ))}
          </select>
        ) : null}
        <select
          value={brandFilter}
          onChange={(e) => {
            setBrandFilter(e.target.value);
            setPage(1);
          }}
          className="input w-auto py-1.5 text-xs"
        >
          <option value="ALL">All Brands</option>
          <option value="UNBRANDED">Unbranded</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.productCount})
            </option>
          ))}
        </select>
        <select
          value={unitFilter}
          onChange={(e) => {
            setUnitFilter(e.target.value);
            setPage(1);
          }}
          className="input w-auto py-1.5 text-xs"
        >
          <option value="ALL">All Units</option>
          <option value="UNASSIGNED">No Unit Assigned</option>
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.abbreviation}) ({u.productCount})
            </option>
          ))}
        </select>
      </div>

      <div className="panel">
        <div className="overflow-x-auto">
          <table className="data-table">
            <thead>
              <tr>
                <th>SKU / Barcode</th>
                <th>Product</th>
                <th>Category</th>
                <th>Brand</th>
                <th>Unit</th>
                <th className="text-right">Cost</th>
                <th className="text-right">Sale Price</th>
                <th className="text-right">Stock</th>
                <th className="text-right">Stock Value</th>
                {canManage ? <th className="text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {products.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 10 : 9} className="py-6 text-center text-xs text-fg-3">
                    No products match the current filters.
                  </td>
                </tr>
              ) : null}
              {products.map((p) => {
                const low = p.stockQty <= p.lowStockThreshold;
                return (
                  <tr key={p.id} className={!p.active ? 'opacity-50' : ''}>
                    <td className="mono-num text-xs">
                      <div className="font-semibold">{p.sku}</div>
                      {p.barcode ? <div className="text-[10px] text-fg-3">{p.barcode}</div> : null}
                    </td>
                    <td>
                      <div className="flex items-center gap-2.5">
                        {p.imageUrl ? (
                          <img
                            src={resolveAssetUrl(p.imageUrl)}
                            alt={p.name}
                            className="h-10 w-10 shrink-0 rounded-md border border-line object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-fg-3">
                            <Package className="h-4 w-4" />
                          </div>
                        )}
                        <div>
                          <div className="font-medium">{p.name}</div>
                          <div className="text-[11px] text-fg-3">
                            VAT {p.taxRate}% · Unit: {p.unit}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className="flex flex-col items-start gap-1">
                        <span className="badge">{p.category}</span>
                        {p.subcategory ? (
                          <span className="text-[11px] text-fg-3">↳ {p.subcategory}</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="text-xs">
                      {p.brandName ? (
                        <span className="badge">{p.brandName}</span>
                      ) : (
                        <span className="text-fg-3">—</span>
                      )}
                    </td>
                    <td className="text-xs">
                      {p.unitId ? (
                        <span className="badge" title={p.unitName ?? undefined}>
                          {p.unit}
                        </span>
                      ) : (
                        <span className="text-fg-3">{p.unit}</span>
                      )}
                    </td>
                    <td className="mono-num text-right text-fg-2">{formatTaka(p.costPriceMinor)}</td>
                    <td className="mono-num text-right font-semibold">{formatTaka(p.salePriceMinor)}</td>
                    <td className="mono-num text-right">
                      <span className={`badge ${p.stockQty === 0 ? 'badge-danger' : low ? 'badge-warn' : 'badge-ok'}`}>
                        {p.stockQty} {p.unit}
                      </span>
                    </td>
                    <td className="mono-num text-right">
                      {formatTaka(p.stockQty * p.costPriceMinor)}
                    </td>
                    {canManage ? (
                      <td className="text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            className="btn py-1 text-[11px]"
                            onClick={() => {
                              setAdjusting(p);
                              setAdjDelta('');
                              setAdjReason('');
                            }}
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            Adjust
                          </button>
                          <button
                            type="button"
                            className="btn py-1 text-[11px]"
                            onClick={() => openEdit(p)}
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Pagination
          page={productPage?.page ?? 1}
          pageCount={pageCount}
          total={totalRows}
          onPageChange={setPage}
          unit="products"
        />
      </div>

      {/* Add / Edit Product Modal */}
      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'New Product' : `Edit ${editing?.name ?? ''}`}
        maxWidth="max-w-xl"
      >
        <form onSubmit={saveProduct} className="space-y-3.5">
          {/* Product Image Upload (AWS S3) */}
          <div className="rounded-lg border border-line bg-surface-2/60 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="label mb-0">Product Photo (AWS S3)</span>
              {storageInfo ? (
                <span className={`badge text-[10px] ${storageInfo.storage === 's3' ? 'badge-ok' : ''}`}>
                  <Cloud className="h-3 w-3" />
                  {storageInfo.storage === 's3'
                    ? `S3 · ${storageInfo.bucket}`
                    : 'Local Fallback (set AWS_S3_* in .env.local)'}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface">
                {form.imageUrl ? (
                  <img
                    src={resolveAssetUrl(form.imageUrl)}
                    alt={form.name || 'Product'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Package className="h-7 w-7 text-fg-3" />
                )}
              </div>
              <div className="min-w-50 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="btn cursor-pointer py-1.5 text-xs">
                    {uploadingImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {uploadingImage
                      ? 'Uploading…'
                      : form.imageUrl
                        ? 'Replace Photo'
                        : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                      className="hidden"
                      disabled={uploadingImage}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleImageFile(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {form.imageUrl ? (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, imageUrl: '' })}
                      className="btn py-1.5 text-xs text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  ) : null}
                </div>
                <input
                  type="text"
                  value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                  placeholder="Or paste S3 / CDN image URL (https://...)"
                  className="input py-1 text-[11px] font-mono"
                />
              </div>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">SKU *</label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="ELC-1099"
                className="input mono-num"
              />
            </div>
            <div>
              <label className="label">Barcode</label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                placeholder="890100..."
                className="input mono-num"
              />
            </div>
          </div>
          <div>
            <label className="label">Product Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="label mb-0">Brand</label>
                <Link href="/brands" className="text-[10px] font-medium text-accent hover:underline">
                  Manage
                </Link>
              </div>
              <select
                value={form.brandId}
                onChange={(e) => setForm({ ...form, brandId: e.target.value })}
                className="input"
              >
                <option value="">Unbranded</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {!b.active ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="label mb-0">Category</label>
                <Link href="/categories" className="text-[10px] font-medium text-accent hover:underline">
                  Manage
                </Link>
              </div>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value, subcategory: '' })
                }
                className="input"
              >
                {!mainCategories.some((c) => c.name === form.category) && form.category ? (
                  <option value={form.category}>{form.category}</option>
                ) : null}
                {mainCategories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                    {!c.active ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Sub-Category</label>
              <select
                value={form.subcategory}
                onChange={(e) => setForm({ ...form, subcategory: e.target.value })}
                className="input"
              >
                <option value="">None / Unspecified</option>
                {form.subcategory &&
                !formSubcategories.some((sc) => sc.name === form.subcategory) ? (
                  <option value={form.subcategory}>{form.subcategory}</option>
                ) : null}
                {formSubcategories.map((sc) => (
                  <option key={sc.id} value={sc.name}>
                    {sc.name}
                    {!sc.active ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="label mb-0">Unit</label>
                <Link href="/units" className="text-[10px] font-medium text-accent hover:underline">
                  Manage
                </Link>
              </div>
              <select
                value={form.unitId}
                onChange={(e) => {
                  const unitId = e.target.value;
                  const picked = units.find((u) => u.id === unitId);
                  setForm({
                    ...form,
                    unitId,
                    // A linked unit decides the abbreviation the product displays.
                    unit: picked ? picked.abbreviation : form.unit,
                  });
                }}
                className="input"
              >
                <option value="">No unit assigned</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.abbreviation})
                    {!u.active ? ' (Inactive)' : ''}
                  </option>
                ))}
              </select>
              {form.unitId ? null : (
                <input
                  type="text"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                  placeholder="pcs"
                  className="input mono-num mt-2"
                />
              )}
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label">Default VAT (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                value={form.taxRate}
                onChange={(e) => setForm({ ...form, taxRate: e.target.value })}
                className="input mono-num"
              />
            </div>
            <div>
              <label className="label">Cost Price (৳ BDT) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.costText}
                onChange={(e) => setForm({ ...form, costText: e.target.value })}
                className="input mono-num"
              />
            </div>
            <div>
              <label className="label">Sale Price (৳ BDT) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={form.saleText}
                onChange={(e) => setForm({ ...form, saleText: e.target.value })}
                className="input mono-num"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {editing === 'new' ? (
              <div>
                <label className="label">Opening Stock Qty</label>
                <input
                  type="number"
                  min="0"
                  value={form.stockQty}
                  onChange={(e) => setForm({ ...form, stockQty: e.target.value })}
                  className="input mono-num"
                />
              </div>
            ) : null}
            <div>
              <label className="label">Low Stock Alert Threshold</label>
              <input
                type="number"
                min="0"
                value={form.lowStockThreshold}
                onChange={(e) => setForm({ ...form, lowStockThreshold: e.target.value })}
                className="input mono-num"
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="prod-active"
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
            <label htmlFor="prod-active" className="text-xs text-fg-2">
              Active and sellable on POS terminal
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setEditing(null)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Saving…' : 'Save Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={Boolean(adjusting)}
        onClose={() => setAdjusting(null)}
        title={`Adjust Stock · ${adjusting?.name ?? ''}`}
        subtitle="Posts a balanced double-entry journal between 1200 Merchandise Inventory and 5120 Inventory Shrinkage & Adjustment."
      >
        <form onSubmit={submitAdjustment} className="space-y-3.5">
          <div className="flex justify-between rounded-md border border-line bg-surface-2 px-3 py-2 text-xs">
            <span>Current Stock / Unit Cost</span>
            <strong className="mono-num">
              {adjusting?.stockQty} {adjusting?.unit} ·{' '}
              {adjusting ? formatTaka(adjusting.costPriceMinor) : '—'}
            </strong>
          </div>
          <div>
            <label className="label">Quantity Delta (e.g. -2 for damaged, +3 for found) *</label>
            <input
              type="number"
              required
              value={adjDelta}
              onChange={(e) => setAdjDelta(e.target.value)}
              placeholder="-2"
              className="input mono-num"
            />
          </div>
          <div>
            <label className="label">Reason *</label>
            <input
              type="text"
              required
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="e.g. Damaged packaging during storage"
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setAdjusting(null)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Posting…' : 'Apply Adjustment'}
            </button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
