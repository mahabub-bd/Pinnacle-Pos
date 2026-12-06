'use client';

import { useAuth } from '@/components/auth-provider';
import { Modal, ReceiptModal, ToastBanner, useToast } from '@/components/ui';
import { posFetch, posUpload, resolveAssetUrl } from '@/lib/api-client';
import { loadSettings } from '@/lib/settings-store';
import { formatTaka, parseTaka } from '@/lib/format';
import {
  DEFAULT_PAYMENT_ACCOUNT_ID,
  PAYMENT_METHOD_LABEL,
  type ChartAccount,
  type Customer,
  type PaymentMethod,
  type Product,
  type ProductCategory,
  type Sale,
  type StoreSettings,
} from '@/lib/types';
import {
  Banknote,
  Building2,
  Camera,
  Check,
  Cloud,
  CreditCard,
  Gift,
  LayoutGrid,
  List,
  Loader2,
  Minus,
  Package,
  Plus,
  QrCode,
  Search,
  ShoppingCart,
  Smartphone,
  Trash2,
  Trash2 as TrashIcon,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type CartItem = {
  product: Product;
  quantity: number;
  unitPriceMinor: number;
  lineDiscountMinor: number;
};

type PaymentRow = {
  id: string;
  method: PaymentMethod;
  paymentAccountId: string;
  amountText: string;
  tenderedText: string;
  reference: string;
};

export default function PosTerminalPage() {
  const { hasPermission } = useAuth();
  const canEditCatalog = hasPermission('products:manage');

  const [products, setProducts] = useState<Product[]>([]);
  const [categoryList, setCategoryList] = useState<ProductCategory[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<ChartAccount[]>([]);
  const [settings, setSettings] = useState<StoreSettings | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [subcategory, setSubcategory] = useState('ALL');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [inStockOnly, setInStockOnly] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [discountMode, setDiscountMode] = useState<'FIXED' | 'PERCENT'>('FIXED');
  const [orderDiscountText, setOrderDiscountText] = useState('');
  const [redeemPointsText, setRedeemPointsText] = useState('');
  const [taxRate, setTaxRate] = useState(5);
  const [saleNotes, setSaleNotes] = useState('');

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);

  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');

  const [photoProduct, setPhotoProduct] = useState<Product | null>(null);
  const [photoUrlDraft, setPhotoUrlDraft] = useState('');
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoSaving, setPhotoSaving] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{
    storage: 's3' | 'local';
    bucket: string | null;
    region: string | null;
  } | null>(null);

  const searchRef = useRef<HTMLInputElement | null>(null);
  const prevGrandTotalRef = useRef<number>(0);
  const { toast, show: showToast, clear } = useToast();

  const loadData = useCallback(async () => {
    try {
      const [prods, cats, custs, accs, st] = await Promise.all([
        posFetch<Product[]>('products?activeOnly=true'),
        posFetch<ProductCategory[]>('categories?activeOnly=true'),
        posFetch<Customer[]>('customers'),
        posFetch<ChartAccount[]>('accounts'),
        loadSettings(),
      ]);
      setProducts(prods);
      setCategoryList(cats);
      setCustomers(custs);
      setPaymentAccounts(accs.filter((a) => a.active && a.type === 'ASSET' && a.isPaymentAccount));
      setSettings(st);
      setTaxRate(st.defaultTaxRate);
      if (canEditCatalog) {
        posFetch<{ storage: 's3' | 'local'; bucket: string | null; region: string | null }>(
          'uploads/product-image',
        )
          .then(setStorageInfo)
          .catch(() => {});
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load POS catalog.', 'error');
    }
  }, [canEditCatalog, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const categories = useMemo(() => {
    const ordered = categoryList.filter((c) => c.parentId === null).map((c) => c.name);
    const seen = new Set(ordered);
    for (const p of products) {
      if (!seen.has(p.category)) {
        seen.add(p.category);
        ordered.push(p.category);
      }
    }
    return ['ALL', ...ordered];
  }, [categoryList, products]);

  const subcategories = useMemo(() => {
    if (category === 'ALL') return [];
    const parent = categoryList.find((c) => c.parentId === null && c.name === category);
    const ordered = categoryList
      .filter((c) => (parent ? c.parentId === parent.id : c.parentName === category))
      .map((c) => c.name);
    const seen = new Set(ordered);
    for (const p of products) {
      if (p.category === category && p.subcategory && !seen.has(p.subcategory)) {
        seen.add(p.subcategory);
        ordered.push(p.subcategory);
      }
    }
    return ordered.length > 0 ? ['ALL', ...ordered] : [];
  }, [categoryList, products, category]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === customerId) ?? null,
    [customers, customerId],
  );

  const categoryColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categoryList) {
      if (c.parentId === null) {
        map.set(c.name, c.color);
      }
    }
    return map;
  }, [categoryList]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (inStockOnly && p.stockQty <= 0) return false;
      if (category !== 'ALL' && p.category !== category) return false;
      if (subcategory !== 'ALL' && (p.subcategory ?? '') !== subcategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.subcategory && p.subcategory.toLowerCase().includes(q))
      );
    });
  }, [products, category, subcategory, search, inStockOnly]);

  const addToCart = useCallback(
    (product: Product) => {
      if (product.stockQty <= 0) {
        showToast(`${product.name} is out of stock.`, 'error');
        return;
      }
      setCart((prev) => {
        const idx = prev.findIndex((i) => i.product.id === product.id);
        if (idx >= 0) {
          const existing = prev[idx];
          if (existing.quantity + 1 > product.stockQty) {
            showToast(`Only ${product.stockQty} ${product.unit} available in stock.`, 'error');
            return prev;
          }
          const copy = [...prev];
          copy[idx] = { ...existing, quantity: existing.quantity + 1 };
          return copy;
        }
        return [
          ...prev,
          {
            product,
            quantity: 1,
            unitPriceMinor: product.salePriceMinor,
            lineDiscountMinor: 0,
          },
        ];
      });
    },
    [showToast],
  );

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exact = products.find(
      (p) =>
        p.sku.toLowerCase() === q || (p.barcode && p.barcode.toLowerCase() === q),
    );
    if (exact) {
      e.preventDefault();
      addToCart(exact);
      setSearch('');
    } else if (filteredProducts.length === 1) {
      e.preventDefault();
      addToCart(filteredProducts[0]);
      setSearch('');
    }
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          if (nextQty > item.product.stockQty) {
            showToast(`Max available stock is ${item.product.stockQty}.`, 'error');
            return item;
          }
          return { ...item, quantity: nextQty };
        })
        .filter((x): x is CartItem => x !== null),
    );
  }

  function removeItem(productId: string) {
    setCart((prev) => prev.filter((i) => i.product.id !== productId));
  }

  // Cart Totals
  const totals = useMemo(() => {
    const grossSubtotal = cart.reduce((s, i) => s + i.quantity * i.unitPriceMinor, 0);
    const lineDiscounts = cart.reduce((s, i) => s + i.lineDiscountMinor, 0);
    const netBeforeOrderDisc = Math.max(0, grossSubtotal - lineDiscounts);
    let orderDiscount = 0;
    if (discountMode === 'PERCENT') {
      const rawPct = Math.max(0, Math.min(100, Number(orderDiscountText) || 0));
      orderDiscount = Math.min(Math.round((netBeforeOrderDisc * rawPct) / 100), netBeforeOrderDisc);
    } else {
      const parsedOrderDisc = parseTaka(orderDiscountText) ?? 0;
      orderDiscount = Math.min(parsedOrderDisc, netBeforeOrderDisc);
    }

    const loyaltyOn = Boolean(settings?.loyaltyEnabled && selectedCustomer);
    const pointValMinor = settings?.loyaltyPointValueMinor ?? 100;
    const minRedeem = settings?.loyaltyMinRedeemPoints ?? 0;
    const rawRedeem = Math.max(0, Math.floor(Number(redeemPointsText) || 0));
    const maxDiscountableForPoints = Math.max(0, grossSubtotal - lineDiscounts - orderDiscount);
    const maxPtsByTotal =
      pointValMinor > 0 ? Math.floor(maxDiscountableForPoints / pointValMinor) : 0;
    const maxRedeemablePoints = loyaltyOn
      ? Math.min(selectedCustomer!.rewardPoints, maxPtsByTotal)
      : 0;
    const redeemPoints =
      loyaltyOn && rawRedeem > 0 && rawRedeem >= minRedeem
        ? Math.min(rawRedeem, maxRedeemablePoints)
        : 0;
    const pointsDiscountMinor = redeemPoints * pointValMinor;

    const totalDiscount = lineDiscounts + orderDiscount + pointsDiscountMinor;
    const taxable = Math.max(0, grossSubtotal - totalDiscount);
    const taxMinor = Math.round((taxable * taxRate) / 100);
    const grandTotal = taxable + taxMinor;

    const earnSpendMinor = settings?.loyaltyEarnSpendMinor ?? 10000;
    const estimatedEarnPoints =
      loyaltyOn && earnSpendMinor > 0 ? Math.floor(grandTotal / earnSpendMinor) : 0;

    return {
      grossSubtotal,
      lineDiscounts,
      orderDiscount,
      redeemPoints,
      pointsDiscountMinor,
      maxRedeemablePoints,
      estimatedEarnPoints,
      totalDiscount,
      taxable,
      taxMinor,
      grandTotal,
    };
  }, [cart, discountMode, orderDiscountText, redeemPointsText, taxRate, settings, selectedCustomer]);

  useEffect(() => {
    if (!checkoutOpen) {
      prevGrandTotalRef.current = totals.grandTotal;
      return;
    }
    if (totals.grandTotal === prevGrandTotalRef.current) return;
    const prevTotal = prevGrandTotalRef.current;
    prevGrandTotalRef.current = totals.grandTotal;
    const nextStr = (totals.grandTotal / 100).toFixed(2);
    setPayments((prev) => {
      if (prev.length !== 1) return prev;
      const row = prev[0];
      const curAmt = parseTaka(row.amountText) ?? 0;
      if (curAmt === prevTotal || curAmt > totals.grandTotal) {
        const curTender = parseTaka(row.tenderedText) ?? 0;
        const syncTender =
          row.tenderedText === row.amountText ||
          (curAmt === prevTotal && curTender < totals.grandTotal);
        return [
          {
            ...row,
            amountText: nextStr,
            tenderedText: syncTender ? nextStr : row.tenderedText,
          },
        ];
      }
      return prev;
    });
  }, [checkoutOpen, totals.grandTotal]);

  function openCheckout(defaultMethod: PaymentMethod = 'CASH') {
    if (cart.length === 0) {
      showToast('Add at least one item to the cart first.', 'error');
      return;
    }
    const defaultAccId = DEFAULT_PAYMENT_ACCOUNT_ID[defaultMethod];
    const takaStr = (totals.grandTotal / 100).toFixed(2);
    prevGrandTotalRef.current = totals.grandTotal;
    setPayments([
      {
        id: 'pay_1',
        method: defaultMethod,
        paymentAccountId: defaultAccId,
        amountText: takaStr,
        tenderedText: takaStr,
        reference: '',
      },
    ]);
    setCheckoutOpen(true);
  }

  function resetTenderToTotal() {
    const nextStr = (totals.grandTotal / 100).toFixed(2);
    setPayments((prev) => {
      const first = prev[0];
      return [
        {
          id: first?.id ?? 'pay_1',
          method: first?.method ?? 'CASH',
          paymentAccountId: first?.paymentAccountId ?? DEFAULT_PAYMENT_ACCOUNT_ID.CASH,
          amountText: nextStr,
          tenderedText: nextStr,
          reference: first?.reference ?? '',
        },
      ];
    });
  }

  function addSplitPayment() {
    const appliedSoFar = payments.reduce((s, p) => s + (parseTaka(p.amountText) ?? 0), 0);
    const remaining = Math.max(0, totals.grandTotal - appliedSoFar);
    const nextMethod: PaymentMethod = payments.some((p) => p.method === 'CASH')
      ? 'MOBILE_WALLET'
      : 'CASH';
    const remStr = (remaining / 100).toFixed(2);
    setPayments((prev) => [
      ...prev,
      {
        id: `pay_${Date.now()}`,
        method: nextMethod,
        paymentAccountId: DEFAULT_PAYMENT_ACCOUNT_ID[nextMethod],
        amountText: remStr,
        tenderedText: remStr,
        reference: '',
      },
    ]);
  }

  const paymentSummary = useMemo(() => {
    let appliedMinor = 0;
    let totalChangeMinor = 0;
    for (const p of payments) {
      const amt = parseTaka(p.amountText) ?? 0;
      const tend = parseTaka(p.tenderedText) ?? amt;
      appliedMinor += amt;
      if (p.method === 'CASH' && tend > amt) {
        totalChangeMinor += tend - amt;
      }
    }
    const dueMinor = Math.max(0, totals.grandTotal - appliedMinor);
    const overApplied = appliedMinor > totals.grandTotal;
    return { appliedMinor, dueMinor, totalChangeMinor, overApplied };
  }, [payments, totals.grandTotal]);

  async function submitCheckout(asFullCredit = false) {
    if (asFullCredit && !customerId) {
      showToast('Select a customer account before posting a credit / due sale.', 'error');
      return;
    }
    if (!asFullCredit && paymentSummary.overApplied) {
      showToast('Applied payment exceeds receipt total. Put extra cash in Tendered instead.', 'error');
      return;
    }
    if (!asFullCredit && paymentSummary.dueMinor > 0 && !customerId) {
      showToast('Partial payment leaves a due balance — select a customer first.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const rawRedeemInput = Math.max(0, Math.floor(Number(redeemPointsText) || 0));
      if (
        rawRedeemInput > 0 &&
        settings?.loyaltyEnabled &&
        selectedCustomer &&
        rawRedeemInput < settings.loyaltyMinRedeemPoints
      ) {
        showToast(
          `Minimum reward redemption is ${settings.loyaltyMinRedeemPoints} points.`,
          'error',
        );
        return;
      }

      const sale = await posFetch<Sale>('sales', {
        method: 'POST',
        body: {
          customerId: customerId || null,
          orderDiscountMinor: totals.orderDiscount,
          redeemPoints: totals.redeemPoints,
          taxRate,
          notes: saleNotes.trim() || undefined,
          items: cart.map((i) => ({
            productId: i.product.id,
            quantity: i.quantity,
            unitPriceMinor: i.unitPriceMinor,
            lineDiscountMinor: i.lineDiscountMinor,
          })),
          payments: asFullCredit
            ? []
            : payments
                .map((p) => {
                  const amountMinor = parseTaka(p.amountText) ?? 0;
                  const tenderedMinor = parseTaka(p.tenderedText) ?? amountMinor;
                  return {
                    method: p.method,
                    paymentAccountId: p.paymentAccountId,
                    amountMinor,
                    tenderedMinor: p.method === 'CASH' ? Math.max(tenderedMinor, amountMinor) : amountMinor,
                    reference: p.reference.trim() || undefined,
                  };
                })
                .filter((p) => p.amountMinor > 0),
        },
      });
      setCheckoutOpen(false);
      setCompletedSale(sale);
      setCart([]);
      setDiscountMode('FIXED');
      setOrderDiscountText('');
      setRedeemPointsText('');
      setSaleNotes('');
      setCustomerId('');
      showToast(`Sale ${sale.receiptNo} posted to ledger!`);
      void loadData();
      searchRef.current?.focus();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function quickAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!newCustName.trim()) return;
    try {
      const created = await posFetch<Customer>('customers', {
        method: 'POST',
        body: { name: newCustName.trim(), phone: newCustPhone.trim() || undefined },
      });
      setCustomers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setCustomerId(created.id);
      setNewCustName('');
      setNewCustPhone('');
      setNewCustOpen(false);
      showToast(`Customer ${created.name} added.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create customer.', 'error');
    }
  }

  function openPhotoModal(product: Product) {
    setPhotoProduct(product);
    setPhotoUrlDraft(product.imageUrl ?? '');
  }

  async function handlePhotoUpload(file: File) {
    setPhotoUploading(true);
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
      setPhotoUrlDraft(json.url);
      showToast(
        json.storage === 's3'
          ? `Uploaded to AWS S3 (${json.bucket ?? 'bucket'}). Click Save Photo to apply.`
          : 'Uploaded to local fallback. Click Save Photo to apply.',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload photo.', 'error');
    } finally {
      setPhotoUploading(false);
    }
  }

  async function saveProductPhoto(e: React.FormEvent) {
    e.preventDefault();
    if (!photoProduct) return;
    setPhotoSaving(true);
    try {
      const nextUrl = photoUrlDraft.trim() || null;
      const updated = await posFetch<Product>(`products/${photoProduct.id}`, {
        method: 'PATCH',
        body: { imageUrl: nextUrl },
      });
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      setCart((prev) =>
        prev.map((item) =>
          item.product.id === updated.id ? { ...item, product: updated } : item,
        ),
      );
      setPhotoProduct(null);
      showToast(`Updated photo for ${updated.name}.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save product photo.', 'error');
    } finally {
      setPhotoSaving(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* Left: Catalog Browser */}
      <div className="flex flex-col gap-3 lg:col-span-7 xl:col-span-8">
        <div className="panel overflow-hidden">
          {/* Terminal Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-2/60 px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-fg-3">
                POS Terminal
              </span>
              <span className="badge text-[10px]">
                {filteredProducts.length} / {products.length} items
              </span>
              <span className="hidden rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] text-fg-3 sm:inline-block">
                Press / to scan
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  inStockOnly
                    ? 'border-ok/40 bg-ok-wash text-ok'
                    : 'border-line bg-surface text-fg-2 hover:text-fg'
                }`}
              >
                In Stock Only
              </button>
              <div className="inline-flex rounded-md border border-line bg-surface p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`rounded px-2 py-1 text-xs ${
                    viewMode === 'grid' ? 'bg-accent text-accent-contrast' : 'text-fg-3 hover:text-fg'
                  }`}
                  title="Visual Grid View"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`rounded px-2 py-1 text-xs ${
                    viewMode === 'list' ? 'bg-accent text-accent-contrast' : 'text-fg-3 hover:text-fg'
                  }`}
                  title="Compact List View"
                >
                  <List className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div className="p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Scan barcode, type SKU, sub-category, or product name… (Enter to add)"
                className="input pl-9 pr-9"
                autoFocus
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    searchRef.current?.focus();
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-fg-3 hover:bg-surface-2 hover:text-fg"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {categories.map((cat) => {
                const dotColor = cat === 'ALL' ? null : categoryColorMap.get(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setCategory(cat);
                      setSubcategory('ALL');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      category === cat
                        ? 'bg-accent text-accent-contrast shadow-sm'
                        : 'border border-line bg-surface-2 text-fg-2 hover:border-line-strong hover:text-fg'
                    }`}
                  >
                    {dotColor ? (
                      <span
                        className={`inline-block h-2 w-2 rounded-full ${
                          category === cat ? 'bg-white/90' : ''
                        }`}
                        style={category === cat ? undefined : { backgroundColor: dotColor }}
                      />
                    ) : null}
                    {cat === 'ALL' ? 'All Categories' : cat}
                  </button>
                );
              })}
            </div>

            {subcategories.length > 0 ? (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-line/70 pt-2.5">
                <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-fg-3">
                  Sub:
                </span>
                {subcategories.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSubcategory(sub)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      subcategory === sub
                        ? 'bg-fg text-bg'
                        : 'border border-line bg-surface-2 text-fg-3 hover:text-fg'
                    }`}
                  >
                    {sub === 'ALL' ? 'All' : sub}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        {/* Product Grid or List */}
        {filteredProducts.length === 0 ? (
          <div className="panel flex flex-col items-center justify-center py-16 text-center">
            <Package className="mb-2 h-8 w-8 text-fg-3 opacity-50" />
            <div className="text-sm font-medium text-fg">No matching products found</div>
            <p className="mt-1 text-xs text-fg-3">
              Try clearing your search or switching category filters.
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {filteredProducts.map((product) => {
              const inCart = cart.find((c) => c.product.id === product.id)?.quantity ?? 0;
              const outOfStock = product.stockQty <= 0;
              const lowStock = !outOfStock && product.stockQty <= product.lowStockThreshold;
              const catColor = categoryColorMap.get(product.category) ?? '#0b6b3e';

              return (
                <div
                  key={product.id}
                  role="button"
                  tabIndex={outOfStock ? -1 : 0}
                  onClick={() => {
                    if (!outOfStock) addToCart(product);
                  }}
                  onKeyDown={(e) => {
                    if (!outOfStock && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      addToCart(product);
                    }
                  }}
                  className={`panel group relative flex flex-col overflow-hidden text-left transition-all ${
                    outOfStock
                      ? 'cursor-not-allowed opacity-55'
                      : 'cursor-pointer hover:-translate-y-0.5 hover:border-accent hover:shadow-md active:translate-y-0'
                  } ${inCart > 0 ? 'border-accent ring-1 ring-accent/40' : ''}`}
                >
                  {/* Visual Media Header */}
                  <div
                    className="relative aspect-[16/10] w-full overflow-hidden border-b border-line bg-surface-2"
                    style={
                      product.imageUrl
                        ? undefined
                        : {
                            background: `linear-gradient(135deg, ${catColor}18 0%, transparent 100%)`,
                          }
                    }
                  >
                    {product.imageUrl ? (
                      <img
                        src={resolveAssetUrl(product.imageUrl)}
                        alt={product.name}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-fg-3">
                        <Package className="h-7 w-7 opacity-40" />
                        <span className="font-mono text-[10px] opacity-55">{product.sku}</span>
                      </div>
                    )}

                    {/* Top Badges */}
                    <div className="pointer-events-none absolute inset-x-2 top-2 flex items-start justify-between gap-1.5">
                      <span className="rounded bg-surface/90 px-1.5 py-0.5 font-mono text-[10px] font-medium text-fg-2 shadow-xs backdrop-blur-xs">
                        {product.sku}
                      </span>
                      <span
                        className={`badge shadow-xs ${
                          outOfStock ? 'badge-danger' : lowStock ? 'badge-warn' : 'badge-ok'
                        }`}
                      >
                        {outOfStock ? 'Out' : `${product.stockQty} ${product.unit}`}
                      </span>
                    </div>

                    {/* Camera Upload Trigger + In Cart Pill */}
                    <div className="absolute inset-x-2 bottom-2 flex items-end justify-between">
                      {canEditCatalog ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openPhotoModal(product);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-line bg-surface/90 px-2 py-1 text-[10px] font-medium text-fg-2 opacity-85 shadow-xs backdrop-blur-xs transition-opacity hover:border-accent hover:text-accent group-hover:opacity-100"
                          title="Upload / change product photo (AWS S3)"
                        >
                          <Camera className="h-3 w-3" />
                          <span className="hidden sm:inline">Photo</span>
                        </button>
                      ) : (
                        <span />
                      )}

                      {inCart > 0 ? (
                        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-2 font-mono text-xs font-bold text-accent-contrast shadow-sm">
                          {inCart}×
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* Card Details */}
                  <div className="flex flex-1 flex-col justify-between p-3">
                    <div>
                      <div className="truncate text-[10px] font-medium uppercase tracking-wider text-fg-3">
                        {product.category}
                        {product.subcategory ? ` · ${product.subcategory}` : ''}
                      </div>
                      <div className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-fg">
                        {product.name}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-line/70 pt-2">
                      <span className="mono-num text-base font-bold text-accent">
                        {formatTaka(product.salePriceMinor)}
                      </span>
                      <span className="text-[11px] font-medium text-fg-3 group-hover:text-accent">
                        {inCart > 0 ? '+1 Add' : '+ Add'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="panel divide-y divide-line overflow-hidden">
            {filteredProducts.map((product) => {
              const inCart = cart.find((c) => c.product.id === product.id)?.quantity ?? 0;
              const outOfStock = product.stockQty <= 0;
              const lowStock = !outOfStock && product.stockQty <= product.lowStockThreshold;
              return (
                <div
                  key={product.id}
                  role="button"
                  tabIndex={outOfStock ? -1 : 0}
                  onClick={() => {
                    if (!outOfStock) addToCart(product);
                  }}
                  onKeyDown={(e) => {
                    if (!outOfStock && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      addToCart(product);
                    }
                  }}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                    outOfStock
                      ? 'cursor-not-allowed opacity-55'
                      : 'cursor-pointer hover:bg-surface-2/70'
                  } ${inCart > 0 ? 'bg-accent-wash/25' : ''}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {product.imageUrl ? (
                      <img
                        src={resolveAssetUrl(product.imageUrl)}
                        alt={product.name}
                        className="h-11 w-11 shrink-0 rounded-md border border-line object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-fg-3">
                        <Package className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-fg">{product.name}</div>
                      <div className="truncate text-[11px] text-fg-3">
                        <span className="mono-num">{product.sku}</span> · {product.category}
                        {product.subcategory ? ` · ${product.subcategory}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    {canEditCatalog ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openPhotoModal(product);
                        }}
                        className="btn py-1 px-2 text-xs"
                        title="Upload product photo (AWS S3)"
                      >
                        <Camera className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    <span
                      className={`badge ${
                        outOfStock ? 'badge-danger' : lowStock ? 'badge-warn' : 'badge-ok'
                      }`}
                    >
                      {outOfStock ? 'Out' : `${product.stockQty} ${product.unit}`}
                    </span>
                    <div className="mono-num w-24 text-right text-sm font-bold text-accent">
                      {formatTaka(product.salePriceMinor)}
                    </div>
                    {inCart > 0 ? (
                      <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-accent px-2 font-mono text-xs font-bold text-accent-contrast">
                        {inCart}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Cart & Checkout Panel */}
      <div className="panel flex h-fit flex-col lg:sticky lg:top-16 lg:col-span-5 xl:col-span-4">
        <div className="panel-head">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-accent" />
            <h2 className="panel-title">Current Order</h2>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-surface-2 px-1.5 font-mono text-[11px] font-semibold text-fg-2 border border-line">
              {cart.reduce((s, i) => s + i.quantity, 0)}
            </span>
          </div>
          {cart.length > 0 ? (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs font-medium text-danger hover:underline"
            >
              Clear
            </button>
          ) : null}
        </div>

        {/* Customer Selector */}
        <div className="border-b border-line bg-surface-2/60 px-4 py-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label className="label !mb-0 leading-none">Customer</label>
            <span className="font-mono text-[10px] text-fg-3">
              Required for Credit / Due
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setRedeemPointsText('');
              }}
              className="input h-9 py-0 text-xs"
            >
              <option value="">Walk-in Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.rewardPoints > 0 ? ` · ${c.rewardPoints} pts` : ''}
                  {c.dueMinor > 0 ? ` (Due: ${formatTaka(c.dueMinor)})` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setNewCustOpen(true)}
              className="btn h-9 w-9 shrink-0 justify-center p-0"
              title="Add new customer"
            >
              <UserPlus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Cart Lines */}
        <div className="max-h-[340px] divide-y divide-line overflow-y-auto px-4">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
              <div className="flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface-2 text-fg-3">
                <ShoppingCart className="h-4 w-4 opacity-60" />
              </div>
              <p className="text-xs text-fg-3">
                Tap products on the left or scan a barcode to start a sale.
              </p>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.product.id} className="py-3">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {item.product.imageUrl ? (
                      <img
                        src={resolveAssetUrl(item.product.imageUrl)}
                        alt={item.product.name}
                        className="h-10 w-10 shrink-0 rounded-md border border-line object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-fg-3">
                        <Package className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-fg">
                        {item.product.name}
                      </div>
                      <div className="mono-num text-[11px] text-fg-3">
                        {formatTaka(item.unitPriceMinor)} × {item.quantity}
                      </div>
                    </div>
                  </div>
                  <div className="mono-num shrink-0 text-xs font-bold text-fg">
                    {formatTaka(item.quantity * item.unitPriceMinor - item.lineDiscountMinor)}
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded border border-line bg-surface-2">
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, -1)}
                      className="px-2 py-1 text-fg-2 hover:text-fg"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="mono-num min-w-7 text-center text-xs font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQty(item.product.id, 1)}
                      className="px-2 py-1 text-fg-2 hover:text-fg"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.product.id)}
                    className="rounded p-1 text-fg-3 hover:bg-danger-wash hover:text-danger"
                    title="Remove line"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Discount & Tax Controls */}
        <div className="grid grid-cols-2 items-end gap-3 border-t border-line bg-surface-2/60 px-4 py-3">
          <div>
            <div className="mb-1.5 flex h-6 items-center justify-between gap-1.5">
              <label className="label !mb-0 leading-none">
                Discount ({discountMode === 'PERCENT' ? '%' : '৳'})
              </label>
              <div className="inline-flex h-6 items-center rounded border border-line bg-surface p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    if (discountMode !== 'FIXED') {
                      setDiscountMode('FIXED');
                      setOrderDiscountText('');
                    }
                  }}
                  className={`rounded px-1.5 py-0.5 font-mono font-semibold leading-none ${
                    discountMode === 'FIXED' ? 'bg-accent text-accent-contrast' : 'text-fg-3 hover:text-fg'
                  }`}
                >
                  ৳
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (discountMode !== 'PERCENT') {
                      setDiscountMode('PERCENT');
                      setOrderDiscountText('');
                    }
                  }}
                  className={`rounded px-1.5 py-0.5 font-mono font-semibold leading-none ${
                    discountMode === 'PERCENT' ? 'bg-accent text-accent-contrast' : 'text-fg-3 hover:text-fg'
                  }`}
                >
                  %
                </button>
              </div>
            </div>
            <input
              type="number"
              min="0"
              max={discountMode === 'PERCENT' ? 100 : undefined}
              step={discountMode === 'PERCENT' ? '0.5' : '0.01'}
              value={orderDiscountText}
              onChange={(e) => setOrderDiscountText(e.target.value)}
              placeholder={discountMode === 'PERCENT' ? '0%' : '0.00'}
              className="input h-9 py-0 text-xs mono-num"
            />
          </div>
          <div>
            <div className="mb-1.5 flex h-6 items-center justify-between gap-1.5">
              <label className="label !mb-0 leading-none">VAT Rate</label>
              <span className="font-mono text-[10px] leading-none text-fg-3">2200</span>
            </div>
            <select
              value={taxRate}
              onChange={(e) => setTaxRate(Number(e.target.value))}
              className="input h-9 py-0 text-xs mono-num"
            >
              <option value={0}>0% (Exempt)</option>
              <option value={5}>5% (Retail VAT)</option>
              <option value={7.5}>7.5%</option>
              <option value={15}>15% (Standard VAT)</option>
            </select>
          </div>
        </div>

        {/* Reward Points Loyalty Bar */}
        {selectedCustomer && settings?.loyaltyEnabled ? (
          <div className="border-t border-line bg-accent-wash/35 px-4 py-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-medium text-fg">
                <Gift className="h-3.5 w-3.5 text-accent" />
                {selectedCustomer.rewardPoints} pts available
                <span className="text-[10px] text-fg-3">
                  (worth {formatTaka(selectedCustomer.rewardPoints * settings.loyaltyPointValueMinor)})
                </span>
              </span>
              {totals.estimatedEarnPoints > 0 ? (
                <span className="mono-num text-[11px] font-semibold text-ok">
                  +{totals.estimatedEarnPoints} pts earn
                </span>
              ) : null}
            </div>
            {selectedCustomer.rewardPoints >= settings.loyaltyMinRedeemPoints && cart.length > 0 ? (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={totals.maxRedeemablePoints}
                  step={1}
                  value={redeemPointsText}
                  onChange={(e) => setRedeemPointsText(e.target.value)}
                  placeholder={`Redeem pts (min ${settings.loyaltyMinRedeemPoints})`}
                  className="input mono-num py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    setRedeemPointsText(
                      totals.maxRedeemablePoints > 0 ? String(totals.maxRedeemablePoints) : '',
                    )
                  }
                  className="btn shrink-0 px-2.5 py-1 text-[11px]"
                >
                  Max ({totals.maxRedeemablePoints})
                </button>
              </div>
            ) : selectedCustomer.rewardPoints > 0 &&
              selectedCustomer.rewardPoints < settings.loyaltyMinRedeemPoints ? (
              <div className="mt-1 text-[10px] text-fg-3">
                Min {settings.loyaltyMinRedeemPoints} pts required to redeem.
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Totals */}
        <div className="space-y-1.5 border-t border-line px-4 py-3 text-xs">
          <div className="flex items-center justify-between text-fg-2">
            <span>Subtotal</span>
            <span className="mono-num">{formatTaka(totals.grossSubtotal)}</span>
          </div>
          {totals.lineDiscounts + totals.orderDiscount > 0 ? (
            <div className="flex items-center justify-between text-warn">
              <span>Discount (4090)</span>
              <span className="mono-num">
                -{formatTaka(totals.lineDiscounts + totals.orderDiscount)}
              </span>
            </div>
          ) : null}
          {totals.pointsDiscountMinor > 0 ? (
            <div className="flex items-center justify-between text-ok">
              <span>Reward Points (-{totals.redeemPoints} pts)</span>
              <span className="mono-num">-{formatTaka(totals.pointsDiscountMinor)}</span>
            </div>
          ) : null}
          {totals.taxMinor > 0 ? (
            <div className="flex items-center justify-between text-fg-2">
              <span>VAT ({taxRate}% → 2200)</span>
              <span className="mono-num">{formatTaka(totals.taxMinor)}</span>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between border-t border-line pt-2.5 text-base font-bold text-fg">
            <span>Payable Total</span>
            <span className="mono-num text-lg text-accent">{formatTaka(totals.grandTotal)}</span>
          </div>
        </div>

        {/* Quick Payment Action Buttons */}
        <div className="grid grid-cols-4 gap-2 border-t border-line p-4">
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => openCheckout('CASH')}
            className="btn-primary col-span-4 h-10 text-sm"
          >
            <Banknote className="h-4 w-4" />
            Pay / Split Tender ({formatTaka(totals.grandTotal)})
          </button>
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => openCheckout('CASH')}
            className="btn h-9 justify-center"
          >
            <Banknote className="h-3.5 w-3.5" />
            Cash
          </button>
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => openCheckout('CARD')}
            className="btn h-9 justify-center"
          >
            <CreditCard className="h-3.5 w-3.5" />
            Card
          </button>
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => openCheckout('MOBILE_WALLET')}
            className="btn h-9 justify-center"
          >
            <Smartphone className="h-3.5 w-3.5" />
           MFS
          </button>
          <button
            type="button"
            disabled={cart.length === 0}
            onClick={() => openCheckout('QR_PAYMENT')}
            className="btn h-9 justify-center"
          >
            <QrCode className="h-3.5 w-3.5" />
            QR Payment
          </button>
        </div>
      </div>

      {/* Checkout / Split Payment Modal */}
      <Modal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        title="Complete POS Payment"
        subtitle="Posts balanced double-entry journals for Sales Revenue, Discounts, VAT, Payments/AR, COGS, and Inventory."
        maxWidth="max-w-xl"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-2 px-4 py-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.1em] text-fg-3">
              Receipt Total
            </div>
            <div className="mono-num text-2xl font-bold text-accent">
              {formatTaka(totals.grandTotal)}
            </div>
            <div className="mt-0.5 text-[11px] text-fg-3">
              Subtotal {formatTaka(totals.grossSubtotal)}
              {totals.orderDiscount + totals.lineDiscounts > 0
                ? ` · Discount -${formatTaka(totals.orderDiscount + totals.lineDiscounts)}`
                : ''}
              {totals.pointsDiscountMinor > 0
                ? ` · Points -${formatTaka(totals.pointsDiscountMinor)}`
                : ''}
              {totals.taxMinor > 0 ? ` · VAT +${formatTaka(totals.taxMinor)}` : ''}
            </div>
          </div>
          <div className="text-right text-xs">
            <div>
              Applied: <strong className="mono-num">{formatTaka(paymentSummary.appliedMinor)}</strong>
            </div>
            {paymentSummary.dueMinor > 0 ? (
              <div className="text-warn">
                Credit / Due (AR):{' '}
                <strong className="mono-num">{formatTaka(paymentSummary.dueMinor)}</strong>
              </div>
            ) : null}
            {paymentSummary.totalChangeMinor > 0 ? (
              <div className="text-ok">
                Change to Return:{' '}
                <strong className="mono-num">{formatTaka(paymentSummary.totalChangeMinor)}</strong>
              </div>
            ) : null}
          </div>
        </div>

        {/* Checkout Order Discount */}
        <div className="mb-3 rounded-md border border-line bg-surface-2/50 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-fg-3">
              Order Discount (4090)
            </span>
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded border border-line bg-surface p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    if (discountMode !== 'FIXED') {
                      setDiscountMode('FIXED');
                      setOrderDiscountText('');
                    }
                  }}
                  className={`rounded px-2 py-0.5 font-medium ${
                    discountMode === 'FIXED' ? 'bg-accent text-accent-contrast' : 'text-fg-3 hover:text-fg'
                  }`}
                >
                  ৳ Fixed
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (discountMode !== 'PERCENT') {
                      setDiscountMode('PERCENT');
                      setOrderDiscountText('');
                    }
                  }}
                  className={`rounded px-2 py-0.5 font-medium ${
                    discountMode === 'PERCENT' ? 'bg-accent text-accent-contrast' : 'text-fg-3 hover:text-fg'
                  }`}
                >
                  % Percent
                </button>
              </div>
              {orderDiscountText ? (
                <button
                  type="button"
                  onClick={() => setOrderDiscountText('')}
                  className="text-[11px] font-medium text-danger hover:underline"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[140px] flex-1">
              <input
                type="number"
                min="0"
                max={discountMode === 'PERCENT' ? 100 : undefined}
                step={discountMode === 'PERCENT' ? '0.5' : '0.01'}
                value={orderDiscountText}
                onChange={(e) => setOrderDiscountText(e.target.value)}
                placeholder={discountMode === 'PERCENT' ? 'Discount % (0-100)' : 'Discount amount (৳)'}
                className="input py-1.5 text-xs mono-num"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {[5, 10, 15, 20].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => {
                    setDiscountMode('PERCENT');
                    setOrderDiscountText(String(pct));
                  }}
                  className={`rounded border px-2 py-1 font-mono text-[11px] transition-colors ${
                    discountMode === 'PERCENT' && orderDiscountText === String(pct)
                      ? 'border-accent bg-accent text-accent-contrast'
                      : 'border-line bg-surface text-fg-2 hover:border-accent hover:text-fg'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            {totals.orderDiscount > 0 ? (
              <span className="mono-num text-xs font-semibold text-warn">
                -{formatTaka(totals.orderDiscount)}
              </span>
            ) : null}
          </div>
        </div>

        {paymentSummary.overApplied ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-danger/30 bg-danger-wash px-3 py-2 text-xs text-danger">
            <span>Applied payments exceed the discounted receipt total.</span>
            <button
              type="button"
              onClick={resetTenderToTotal}
              className="rounded border border-danger/40 bg-surface px-2.5 py-1 text-[11px] font-semibold text-danger hover:bg-danger-wash"
            >
              Reset Tender to Total
            </button>
          </div>
        ) : null}

        <div className="space-y-3">
          {payments.map((row, idx) => (
            <div key={row.id} className="rounded-md border border-line bg-surface-2/50 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-fg-3">
                  Tender #{idx + 1}
                </span>
                {payments.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setPayments((prev) => prev.filter((p) => p.id !== row.id))}
                    className="text-[11px] text-danger hover:underline"
                  >
                    Remove
                  </button>
                ) : null}
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="label">Method</label>
                  <select
                    value={row.method}
                    onChange={(e) => {
                      const method = e.target.value as PaymentMethod;
                      setPayments((prev) =>
                        prev.map((p) =>
                          p.id === row.id
                            ? { ...p, method, paymentAccountId: DEFAULT_PAYMENT_ACCOUNT_ID[method] }
                            : p,
                        ),
                      );
                    }}
                    className="input py-1.5 text-xs"
                  >
                    {(Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((m) => (
                      <option key={m} value={m}>
                        {PAYMENT_METHOD_LABEL[m]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Deposit COA Account</label>
                  <select
                    value={row.paymentAccountId}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((p) =>
                          p.id === row.id ? { ...p, paymentAccountId: e.target.value } : p,
                        ),
                      )
                    }
                    className="input py-1.5 text-xs"
                  >
                    {paymentAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Applied Amount (৳)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.amountText}
                    onChange={(e) =>
                      setPayments((prev) =>
                        prev.map((p) =>
                          p.id === row.id
                            ? {
                                ...p,
                                amountText: e.target.value,
                                tenderedText: p.method === 'CASH' ? e.target.value : p.tenderedText,
                              }
                            : p,
                        ),
                      )
                    }
                    className="input py-1.5 text-xs mono-num"
                  />
                </div>

                {row.method === 'CASH' ? (
                  <div>
                    <label className="label">Cash Tendered (৳)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.tenderedText}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((p) =>
                            p.id === row.id ? { ...p, tenderedText: e.target.value } : p,
                          ),
                        )
                      }
                      className="input py-1.5 text-xs mono-num"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="label">Txn / Card Ref</label>
                    <input
                      type="text"
                      value={row.reference}
                      onChange={(e) =>
                        setPayments((prev) =>
                          prev.map((p) =>
                            p.id === row.id ? { ...p, reference: e.target.value } : p,
                          ),
                        )
                      }
                      placeholder="e.g. BKASH-88219 or VISA-4412"
                      className="input py-1.5 text-xs"
                    />
                  </div>
                )}
              </div>

              {row.method === 'CASH' && idx === 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {[500, 1000, 2000, 5000].map((bill) => (
                    <button
                      key={bill}
                      type="button"
                      onClick={() =>
                        setPayments((prev) =>
                          prev.map((p) =>
                            p.id === row.id ? { ...p, tenderedText: String(bill) } : p,
                          ),
                        )
                      }
                      className="rounded border border-line bg-surface px-2 py-0.5 font-mono text-[10px] hover:border-accent"
                    >
                      ৳{bill}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={addSplitPayment} className="btn text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add Split Payment
          </button>
          <input
            type="text"
            value={saleNotes}
            onChange={(e) => setSaleNotes(e.target.value)}
            placeholder="Optional receipt note…"
            className="input max-w-xs py-1.5 text-xs"
          />
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
          {customerId ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submitCheckout(true)}
              className="btn mr-auto"
            >
              <Building2 className="h-3.5 w-3.5" />
              Post Full Credit / Due (AR)
            </button>
          ) : null}
          <button type="button" className="btn" onClick={() => setCheckoutOpen(false)}>
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || paymentSummary.overApplied}
            onClick={() => void submitCheckout(false)}
            className="btn-primary px-5 py-2"
          >
            <Check className="h-4 w-4" />
            {submitting ? 'Posting…' : 'Confirm & Print Receipt'}
          </button>
        </div>
      </Modal>

      {/* Quick Add Customer Modal */}
      <Modal open={newCustOpen} onClose={() => setNewCustOpen(false)} title="Quick Add Customer">
        <form onSubmit={quickAddCustomer} className="space-y-3">
          <div>
            <label className="label">Customer Name *</label>
            <input
              type="text"
              required
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              className="input"
              placeholder="e.g. Karim Traders"
            />
          </div>
          <div>
            <label className="label">Phone</label>
            <input
              type="text"
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              className="input"
              placeholder="+880 17..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setNewCustOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Product Photo Upload Modal (AWS S3) */}
      <Modal
        open={Boolean(photoProduct)}
        onClose={() => setPhotoProduct(null)}
        title={`Product Photo · ${photoProduct?.name ?? ''}`}
        subtitle="Upload directly to AWS S3 (or local dev fallback) and update the POS catalog card."
      >
        <form onSubmit={saveProductPhoto} className="space-y-4">
          <div className="flex items-center justify-between rounded-md border border-line bg-surface-2 px-3 py-2 text-xs">
            <span className="text-fg-3">Active Storage Backend</span>
            <span className={`badge text-[10px] ${storageInfo?.storage === 's3' ? 'badge-ok' : ''}`}>
              <Cloud className="h-3 w-3" />
              {storageInfo?.storage === 's3'
                ? `AWS S3 · ${storageInfo.bucket}`
                : 'Local Fallback (set AWS_S3_* in .env.local)'}
            </span>
          </div>

          <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line-strong bg-surface-2/40 p-4 text-center">
            <div className="flex h-36 w-52 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface">
              {photoUrlDraft ? (
                <img
                  src={resolveAssetUrl(photoUrlDraft)}
                  alt={photoProduct?.name ?? 'Preview'}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex flex-col items-center gap-1 text-fg-3">
                  <Package className="h-8 w-8 opacity-45" />
                  <span className="text-[11px]">No image selected</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <label className="btn-primary cursor-pointer py-1.5 text-xs">
                {photoUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {photoUploading
                  ? 'Uploading…'
                  : photoUrlDraft
                    ? 'Choose New Photo'
                    : 'Upload Image'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                  className="hidden"
                  disabled={photoUploading}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handlePhotoUpload(file);
                    e.target.value = '';
                  }}
                />
              </label>

              {photoUrlDraft ? (
                <button
                  type="button"
                  onClick={() => setPhotoUrlDraft('')}
                  className="btn py-1.5 text-xs text-danger"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  Remove
                </button>
              ) : null}
            </div>
            <p className="text-[11px] text-fg-3">
              Supports JPEG, PNG, WebP, GIF, AVIF up to 5 MB.
            </p>
          </div>

          <div>
            <label className="label">Image URL (S3 / CDN)</label>
            <input
              type="text"
              value={photoUrlDraft}
              onChange={(e) => setPhotoUrlDraft(e.target.value)}
              placeholder="https://bucket.s3.region.amazonaws.com/products/..."
              className="input font-mono text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setPhotoProduct(null)}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={photoSaving || photoUploading}
              className="btn-primary"
            >
              {photoSaving ? 'Saving…' : 'Save Photo'}
            </button>
          </div>
        </form>
      </Modal>

      <ReceiptModal
        sale={completedSale}
        settings={settings}
        onClose={() => setCompletedSale(null)}
      />
      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
