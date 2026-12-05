'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  Percent,
  Sliders,
  ReceiptText,
  Gift,
  Save,
  RotateCcw,
  CheckCircle2,
  Image as ImageIcon,
  Upload,
  X,
} from 'lucide-react';
import { posFetch, posUpload, resolveAssetUrl } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { PageHeader, ToastBanner, useToast } from '@/components/ui';
import type { StoreSettings } from '@/lib/types';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const CURRENCY_PRESETS = [
  { code: 'BDT', symbol: '৳', label: 'Bangladeshi Taka (BDT · ৳)' },
  { code: 'USD', symbol: '$', label: 'US Dollar (USD · $)' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR · €)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP · £)' },
  { code: 'INR', symbol: '₹', label: 'Indian Rupee (INR · ₹)' },
];

export default function BusinessSettingsPage() {
  const [saved, setSaved] = useState<StoreSettings | null>(null);
  const [form, setForm] = useState<StoreSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const data = await posFetch<StoreSettings>('settings');
      setSaved(data);
      setForm(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load business settings.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const isDirty =
    saved !== null &&
    form !== null &&
    JSON.stringify({ ...saved, updatedAt: '' }) !== JSON.stringify({ ...form, updatedAt: '' });

  function updateField<K extends keyof StoreSettings>(key: K, value: StoreSettings[K]) {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function handleLogoFile(file: File) {
    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const json = await posUpload<{ url?: string; storage?: 's3' | 'local' }>(
        'uploads/store-logo',
        fd,
      );
      if (!json.url) {
        throw new Error('Logo upload failed.');
      }
      updateField('logoUrl', json.url);
      showToast(
        json.storage === 's3'
          ? 'Logo uploaded to AWS S3. Save to apply it.'
          : 'Logo uploaded to the local fallback. Save to apply it.',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not upload logo.', 'error');
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const updated = await posFetch<StoreSettings>('settings', {
        method: 'PATCH',
        body: {
          storeName: form.storeName,
          tagline: form.tagline,
          phone: form.phone,
          email: form.email,
          website: form.website,
          logoUrl: form.logoUrl,
          address: form.address,
          vatBin: form.vatBin,
          currencyCode: form.currencyCode,
          currencySymbol: form.currencySymbol,
          defaultTaxRate: form.defaultTaxRate,
          invoicePrefix: form.invoicePrefix,
          returnPolicyDays: form.returnPolicyDays,
          lowStockAlertDefault: form.lowStockAlertDefault,
          requireOpenShift: form.requireOpenShift,
          allowNegativeStock: form.allowNegativeStock,
          fiscalYearStartMonth: form.fiscalYearStartMonth,
          loyaltyEnabled: form.loyaltyEnabled,
          loyaltyEarnSpendMinor: form.loyaltyEarnSpendMinor,
          loyaltyPointValueMinor: form.loyaltyPointValueMinor,
          loyaltyMinRedeemPoints: form.loyaltyMinRedeemPoints,
          receiptFooter: form.receiptFooter,
        },
      });
      setSaved(updated);
      setForm(updated);
      window.dispatchEvent(new Event('pinnacle-settings-updated'));
      showToast('Business settings saved.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    if (saved) setForm(saved);
  }

  if (loading || !form) {
    return (
      <div className="panel p-8 text-center text-xs text-fg-3">
        Loading business settings…
      </div>
    );
  }

  const sampleSubtotal = 2450;
  const sampleTax = Math.round((sampleSubtotal * form.defaultTaxRate) / 100);
  const sampleTotal = sampleSubtotal + sampleTax;
  const year = new Date().getFullYear();
  const sampleReceiptNo = `${(form.invoicePrefix || 'POS').toUpperCase()}-${year}-0001`;
  const sym = form.currencySymbol || '৳';

  return (
    <form onSubmit={handleSave}>
      <PageHeader
        eyebrow="Administration · Store Configuration"
        title="Business Settings"
        subtitle="Configure business identity, VAT/tax defaults, receipt numbering, POS checkout rules, and thermal receipt layout."
        actions={
          <>
            {isDirty ? (
              <button type="button" onClick={handleReset} className="btn">
                <RotateCcw className="h-3.5 w-3.5" />
                Discard Changes
              </button>
            ) : null}
            <button type="submit" disabled={saving || !isDirty} className="btn-primary">
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving…' : 'Save Settings'}
            </button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left Settings Forms */}
        <div className="space-y-5 lg:col-span-8">
          {/* 1. Business Identity & Contact */}
          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-accent" />
                <h2 className="panel-title">Business Identity &amp; Contact</h2>
              </div>
              {saved?.updatedAt ? (
                <span className="text-[11px] text-fg-3">
                  Last saved {formatDateTime(saved.updatedAt)}
                </span>
              ) : null}
            </div>
            <div className="panel-body space-y-3.5">
              {/* Store logo */}
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-surface-2">
                  {form.logoUrl ? (
                    <img
                      src={resolveAssetUrl(form.logoUrl)}
                      alt="Store logo"
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <ImageIcon className="h-7 w-7 text-fg-3" />
                  )}
                </div>
                <div className="min-w-[200px] flex-1">
                  <label className="label">Business Logo</label>
                  <p className="mb-2 text-[11px] text-fg-3">
                    Shown in the app header. A square or wide image with a transparent background
                    works best. JPEG, PNG, WebP, GIF, or AVIF up to 5 MB.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <label className="btn cursor-pointer py-1 text-[11px]">
                      <Upload className="h-3 w-3" />
                      {uploadingLogo
                        ? 'Uploading…'
                        : form.logoUrl
                          ? 'Replace Logo'
                          : 'Upload Logo'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={uploadingLogo}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) void handleLogoFile(file);
                        }}
                      />
                    </label>
                    {form.logoUrl ? (
                      <button
                        type="button"
                        className="btn py-1 text-[11px] text-danger"
                        onClick={() => updateField('logoUrl', '')}
                      >
                        <X className="h-3 w-3" />
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="label">Business / Store Name *</label>
                  <input
                    type="text"
                    required
                    value={form.storeName}
                    onChange={(e) => updateField('storeName', e.target.value)}
                    placeholder="Pinnacle POS Mart"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Tagline / Business Subtitle</label>
                  <input
                    type="text"
                    value={form.tagline}
                    onChange={(e) => updateField('tagline', e.target.value)}
                    placeholder="Retail Point of Sale & Double-Entry Ledger"
                    className="input"
                  />
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="label">Phone Number</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => updateField('phone', e.target.value)}
                    placeholder="+880 17XX-XXXXXX"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Business Email</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => updateField('email', e.target.value)}
                    placeholder="pos@pinnaclemart.com"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Website / Storefront</label>
                  <input
                    type="text"
                    value={form.website}
                    onChange={(e) => updateField('website', e.target.value)}
                    placeholder="www.pinnaclemart.com"
                    className="input"
                  />
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="label">Store Address</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => updateField('address', e.target.value)}
                    placeholder="Street, Area, City"
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">VAT / BIN / Tax ID</label>
                  <input
                    type="text"
                    value={form.vatBin}
                    onChange={(e) => updateField('vatBin', e.target.value)}
                    placeholder="BIN-001482931-0102"
                    className="input font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. Tax, Currency & Fiscal Year */}
          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <Percent className="h-4 w-4 text-accent" />
                <h2 className="panel-title">Tax, Currency &amp; Fiscal Year</h2>
              </div>
            </div>
            <div className="panel-body space-y-3.5">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="label">Default VAT / Tax Rate (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={form.defaultTaxRate}
                    onChange={(e) => updateField('defaultTaxRate', Number(e.target.value))}
                    className="input mono-num"
                  />
                  <p className="mt-1 text-[11px] text-fg-3">
                    Applied by default on new POS checkouts (2200 VAT Payable).
                  </p>
                </div>

                <div>
                  <label className="label">Currency Preset</label>
                  <select
                    value={
                      CURRENCY_PRESETS.some((c) => c.code === form.currencyCode)
                        ? form.currencyCode
                        : 'CUSTOM'
                    }
                    onChange={(e) => {
                      const preset = CURRENCY_PRESETS.find((c) => c.code === e.target.value);
                      if (preset) {
                        updateField('currencyCode', preset.code);
                        updateField('currencySymbol', preset.symbol);
                      }
                    }}
                    className="input"
                  >
                    {CURRENCY_PRESETS.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Fiscal Year Start Month</label>
                  <select
                    value={form.fiscalYearStartMonth}
                    onChange={(e) => updateField('fiscalYearStartMonth', Number(e.target.value))}
                    className="input"
                  >
                    {MONTHS.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="label">Currency Code</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={form.currencyCode}
                    onChange={(e) => updateField('currencyCode', e.target.value.toUpperCase())}
                    className="input font-mono"
                  />
                </div>
                <div>
                  <label className="label">Currency Symbol</label>
                  <input
                    type="text"
                    maxLength={4}
                    value={form.currencySymbol}
                    onChange={(e) => updateField('currencySymbol', e.target.value)}
                    className="input font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 3. POS & Inventory Rules */}
          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-accent" />
                <h2 className="panel-title">POS Operations &amp; Inventory Rules</h2>
              </div>
            </div>
            <div className="panel-body space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="label">Receipt Number Prefix</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={8}
                    value={form.invoicePrefix}
                    onChange={(e) =>
                      updateField(
                        'invoicePrefix',
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''),
                      )
                    }
                    className="input font-mono"
                  />
                  <p className="mt-1 font-mono text-[10px] text-fg-3">
                    Preview: {sampleReceiptNo}
                  </p>
                </div>

                <div>
                  <label className="label">Return Policy Window (Days)</label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={form.returnPolicyDays}
                    onChange={(e) => updateField('returnPolicyDays', Number(e.target.value))}
                    className="input mono-num"
                  />
                </div>

                <div>
                  <label className="label">Default Low-Stock Alert Qty</label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={form.lowStockAlertDefault}
                    onChange={(e) => updateField('lowStockAlertDefault', Number(e.target.value))}
                    className="input mono-num"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-line bg-surface-2 p-3">
                  <input
                    type="checkbox"
                    checked={form.requireOpenShift}
                    onChange={(e) => updateField('requireOpenShift', e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-accent"
                  />
                  <div>
                    <div className="text-xs font-semibold text-fg">
                      Require Open Shift for Checkout
                    </div>
                    <div className="mt-0.5 text-[11px] text-fg-3">
                      Block POS sales unless a cashier has opened a register shift first.
                    </div>
                  </div>
                </label>

                <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-line bg-surface-2 p-3">
                  <input
                    type="checkbox"
                    checked={form.allowNegativeStock}
                    onChange={(e) => updateField('allowNegativeStock', e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-accent"
                  />
                  <div>
                    <div className="text-xs font-semibold text-fg">
                      Allow Negative Stock Sales
                    </div>
                    <div className="mt-0.5 text-[11px] text-fg-3">
                      Permit POS checkout even if a product&apos;s on-hand quantity is zero.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* 4. Reward Points & Loyalty Program */}
          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <Gift className="h-4 w-4 text-accent" />
                <h2 className="panel-title">Reward Points &amp; Loyalty Program</h2>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-fg">
                <input
                  type="checkbox"
                  checked={form.loyaltyEnabled}
                  onChange={(e) => updateField('loyaltyEnabled', e.target.checked)}
                  className="h-4 w-4 accent-accent"
                />
                Enable Loyalty Points
              </label>
            </div>
            <div className="panel-body space-y-3.5">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div>
                  <label className="label">Spend per 1 Point ({sym} {form.currencyCode})</label>
                  <input
                    type="number"
                    min={1}
                    step="0.01"
                    value={(form.loyaltyEarnSpendMinor / 100).toFixed(2)}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value);
                      updateField(
                        'loyaltyEarnSpendMinor',
                        Number.isFinite(val) ? Math.max(100, Math.round(val * 100)) : 10000,
                      );
                    }}
                    className="input mono-num"
                  />
                  <p className="mt-1 text-[11px] text-fg-3">
                    Customer earns 1 point per {sym}
                    {(form.loyaltyEarnSpendMinor / 100).toFixed(2)} spent.
                  </p>
                </div>

                <div>
                  <label className="label">Value per 1 Point ({sym} {form.currencyCode})</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={(form.loyaltyPointValueMinor / 100).toFixed(2)}
                    onChange={(e) => {
                      const val = Number.parseFloat(e.target.value);
                      updateField(
                        'loyaltyPointValueMinor',
                        Number.isFinite(val) ? Math.max(0, Math.round(val * 100)) : 100,
                      );
                    }}
                    className="input mono-num"
                  />
                  <p className="mt-1 text-[11px] text-fg-3">
                    1 point redeems for {sym}
                    {(form.loyaltyPointValueMinor / 100).toFixed(2)} discount.
                  </p>
                </div>

                <div>
                  <label className="label">Min Points to Redeem</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.loyaltyMinRedeemPoints}
                    onChange={(e) =>
                      updateField('loyaltyMinRedeemPoints', Math.max(0, Number(e.target.value) || 0))
                    }
                    className="input mono-num"
                  />
                  <p className="mt-1 text-[11px] text-fg-3">
                    Minimum points balance required at POS checkout.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 5. Thermal Receipt Footer */}
          <div className="panel">
            <div className="panel-head">
              <div className="flex items-center gap-2">
                <ReceiptText className="h-4 w-4 text-accent" />
                <h2 className="panel-title">Thermal Receipt Footer</h2>
              </div>
            </div>
            <div className="panel-body">
              <label className="label">Footer Message Printed on 80mm Receipts</label>
              <textarea
                rows={3}
                value={form.receiptFooter}
                onChange={(e) => updateField('receiptFooter', e.target.value)}
                placeholder="Thank you for shopping with us! Goods sold can be returned within 7 days with receipt."
                className="input resize-none"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Live 80mm Thermal Receipt Preview */}
        <div className="lg:col-span-4">
          <div className="sticky top-18 space-y-3">
            <div className="panel p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h2 className="panel-title">Live 80mm Receipt Preview</h2>
                  <p className="text-[11px] text-fg-3">Updates as you edit business details</p>
                </div>
                {!isDirty ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-ok/30 bg-ok-wash px-2 py-0.5 font-mono text-[10px] text-ok">
                    <CheckCircle2 className="h-3 w-3" />
                    Synced
                  </span>
                ) : (
                  <span className="badge badge-warn">Unsaved</span>
                )}
              </div>

              <div className="rounded-md border border-dashed border-line-strong bg-white p-4 font-mono text-[11px] text-neutral-900 shadow-xs">
                <div className="border-b border-dashed border-neutral-400 pb-2.5 text-center">
                  <div className="text-sm font-bold uppercase tracking-wide">
                    {form.storeName || 'Your Business Name'}
                  </div>
                  {form.tagline ? (
                    <div className="mt-0.5 text-[10px] text-neutral-500">{form.tagline}</div>
                  ) : null}
                  {form.address ? (
                    <div className="mt-1 text-[10px] text-neutral-600">{form.address}</div>
                  ) : null}
                  <div className="text-[10px] text-neutral-600">
                    {[form.phone, form.vatBin].filter(Boolean).join(' · ')}
                  </div>
                  {form.website ? (
                    <div className="text-[10px] text-neutral-500">{form.website}</div>
                  ) : null}
                </div>

                <div className="my-2 flex justify-between text-[10px]">
                  <div>
                    <div>Receipt: {sampleReceiptNo}</div>
                    <div>Customer: Walk-in Customer</div>
                  </div>
                  <div className="text-right">
                    <div>Status: PAID</div>
                    <div>{form.currencyCode}</div>
                  </div>
                </div>

                <div className="border-y border-dashed border-neutral-400 py-2 text-[10px]">
                  <div className="mb-1 flex justify-between font-bold uppercase">
                    <span>Item</span>
                    <span>Amount</span>
                  </div>
                  <div className="flex justify-between">
                    <span>1 × USB-C 65W GaN Charger</span>
                    <span>
                      {sym}
                      {sampleSubtotal.toLocaleString('en-IN')}.00
                    </span>
                  </div>
                </div>

                <div className="space-y-1 border-b border-dashed border-neutral-400 py-2 text-[10px]">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>
                      {sym}
                      {sampleSubtotal.toLocaleString('en-IN')}.00
                    </span>
                  </div>
                  {form.defaultTaxRate > 0 ? (
                    <div className="flex justify-between">
                      <span>VAT ({form.defaultTaxRate}%)</span>
                      <span>
                        {sym}
                        {sampleTax.toLocaleString('en-IN')}.00
                      </span>
                    </div>
                  ) : null}
                  <div className="flex justify-between pt-1 text-xs font-bold">
                    <span>TOTAL</span>
                    <span>
                      {sym}
                      {sampleTotal.toLocaleString('en-IN')}.00
                    </span>
                  </div>
                </div>

                <div className="pt-2.5 text-center text-[10px] text-neutral-600">
                  {form.receiptFooter || 'Thank you for shopping with us!'}
                </div>
              </div>
            </div>

            <div className="panel p-4 text-xs text-fg-2">
              <div className="label mb-2">Active Business Rules</div>
              <ul className="space-y-1.5 text-[11px]">
                <li className="flex justify-between">
                  <span className="text-fg-3">Fiscal Year Start</span>
                  <span className="font-medium text-fg">
                    {MONTHS[(form.fiscalYearStartMonth || 1) - 1]}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span className="text-fg-3">Return Window</span>
                  <span className="mono-num font-medium text-fg">{form.returnPolicyDays} days</span>
                </li>
                <li className="flex justify-between">
                  <span className="text-fg-3">Open Shift Required</span>
                  <span className={form.requireOpenShift ? 'font-medium text-ok' : 'text-fg-3'}>
                    {form.requireOpenShift ? 'Enforced' : 'Optional'}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span className="text-fg-3">Negative Stock</span>
                  <span className={form.allowNegativeStock ? 'font-medium text-warn' : 'text-fg-3'}>
                    {form.allowNegativeStock ? 'Allowed' : 'Blocked'}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span className="text-fg-3">Reward Points</span>
                  <span className={form.loyaltyEnabled ? 'font-medium text-ok' : 'text-fg-3'}>
                    {form.loyaltyEnabled
                      ? `1 pt / ${sym}${(form.loyaltyEarnSpendMinor / 100).toFixed(0)}`
                      : 'Disabled'}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <ToastBanner toast={toast} onClose={clear} />
    </form>
  );
}
