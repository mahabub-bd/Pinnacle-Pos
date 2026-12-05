'use client';

import { useState } from 'react';
import { Document, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { FileDown, Loader2 } from 'lucide-react';
import { resolveAssetUrl } from '@/lib/api-client';
import type { Purchase, StoreSettings } from '@/lib/types';

async function loadLogoDataUrl(logoUrl: string | null | undefined): Promise<string | null> {
  if (!logoUrl) return null;
  try {
    const response = await fetch(resolveAssetUrl(logoUrl));
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/**
 * Money for the PDF. The built-in PDF fonts are WinAnsi, so a non-Latin symbol
 * such as ৳ (U+09F3) renders as a blank box — fall back to the ISO code there.
 */
function money(minor: number, settings: StoreSettings | null): string {
  const code = settings?.currencyCode?.trim() || 'BDT';
  const symbol = settings?.currencySymbol?.trim() ?? '';
  const prefix = symbol && /^[\x20-\x7E]+$/.test(symbol) ? symbol : `${code} `;
  const value = (Math.abs(minor) / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${minor < 0 ? '-' : ''}${prefix}${value}`;
}

function dateTime(value: string): string {
  return new Date(value).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const INK = '#111827';
const MUTED = '#6b7280';
const LINE = '#d1d5db';

const styles = StyleSheet.create({
  page: {
    paddingVertical: 32,
    paddingHorizontal: 32,
    fontSize: 9,
    fontFamily: 'Helvetica',
    color: INK,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between' },
  storeName: { fontSize: 15, fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  storeLine: { color: MUTED, marginBottom: 1.5 },
  docTitle: { fontSize: 14, fontFamily: 'Helvetica-Bold', textAlign: 'right', marginBottom: 3 },
  docMeta: { textAlign: 'right', color: MUTED, marginBottom: 1.5 },
  rule: { borderBottomWidth: 1, borderBottomColor: LINE, marginVertical: 12 },
  sectionLabel: {
    fontSize: 7.5,
    color: MUTED,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  metaGrid: { flexDirection: 'row', justifyContent: 'space-between' },
  metaCol: { width: '48%' },
  metaLine: { marginBottom: 1.5 },
  tableHead: {
    flexDirection: 'row',
    backgroundColor: '#f3f4f6',
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#eef0f2',
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  headCell: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: MUTED, textTransform: 'uppercase' },
  colNum: { width: '6%' },
  colItem: { width: '48%' },
  colQty: { width: '12%', textAlign: 'right' },
  colCost: { width: '16%', textAlign: 'right' },
  colTotal: { width: '18%', textAlign: 'right' },
  itemName: { fontFamily: 'Helvetica-Bold' },
  itemSku: { color: MUTED, fontSize: 7.5, marginTop: 1 },
  logo: { width: 110, height: 38, objectFit: 'contain', marginBottom: 6 },
  totalsWrap: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 },
  totalsBox: { width: '52%' },
  totalLine: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  totalLabel: { color: MUTED },
  grandLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: LINE,
    marginTop: 4,
    paddingTop: 5,
  },
  grandLabel: { fontFamily: 'Helvetica-Bold' },
  grandValue: { fontFamily: 'Helvetica-Bold', fontSize: 11 },
  paymentHead: {
    flexDirection: 'row',
    backgroundColor: '#f3f4f6',
    borderBottomWidth: 1,
    borderBottomColor: LINE,
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  paymentRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#eef0f2',
    paddingVertical: 5,
    paddingHorizontal: 4,
  },
  payType: { width: '18%' },
  payAccount: { width: '28%' },
  payRef: { width: '18%' },
  payDate: { width: '18%' },
  payAmount: { width: '18%', textAlign: 'right' },
  notes: { marginTop: 14, color: MUTED, lineHeight: 1.4 },
  footer: {
    position: 'absolute',
    bottom: 28,
    left: 32,
    right: 32,
    borderTopWidth: 1,
    borderTopColor: LINE,
    paddingTop: 6,
    color: MUTED,
    fontSize: 7.5,
    textAlign: 'center',
  },
});

/** A4 document covering the purchase header, supplier details, line items, totals, and payments. */
export function PurchaseDocument({
  purchase,
  settings,
  logoDataUrl,
}: {
  purchase: Purchase;
  settings: StoreSettings | null;
  logoDataUrl?: string | null;
}) {
  const subtotalMinor = purchase.items.reduce((sum, item) => sum + item.lineTotalMinor, 0);
  const payments = purchase.payments ?? [];
  const accountDisplay = purchase.paymentAccountName
    ? `${purchase.paymentAccountCode ? `${purchase.paymentAccountCode} — ` : ''}${purchase.paymentAccountName}`
    : purchase.paymentAccountId || '—';

  return (
    <Document
      title={`Purchase ${purchase.referenceNo}`}
      author={settings?.storeName || 'Pinnacle POS'}
      subject={`Purchase order details for ${purchase.referenceNo}`}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.headerRow}>
          <View style={{ width: '58%' }}>
            {logoDataUrl ? <Image src={logoDataUrl} style={styles.logo} /> : null}
            <Text style={styles.storeName}>{settings?.storeName || 'Pinnacle POS Mart'}</Text>
            {settings?.tagline ? <Text style={styles.storeLine}>{settings.tagline}</Text> : null}
            {settings?.address ? <Text style={styles.storeLine}>{settings.address}</Text> : null}
            {settings?.phone ? <Text style={styles.storeLine}>{settings.phone}</Text> : null}
            {settings?.email ? <Text style={styles.storeLine}>{settings.email}</Text> : null}
            {settings?.vatBin ? <Text style={styles.storeLine}>VAT / BIN: {settings.vatBin}</Text> : null}
          </View>
          <View style={{ width: '38%' }}>
            <Text style={styles.docTitle}>PURCHASE ORDER</Text>
            <Text style={styles.docMeta}>Ref #: {purchase.referenceNo}</Text>
            <Text style={styles.docMeta}>Date: {dateTime(purchase.purchasedAt)}</Text>
            <Text style={styles.docMeta}>Status: {purchase.status.replace(/_/g, ' ')}</Text>
          </View>
        </View>

        <View style={styles.rule} />

        <View style={styles.metaGrid}>
          <View style={styles.metaCol}>
            <Text style={styles.sectionLabel}>Supplier</Text>
            <Text style={styles.metaLine}>{purchase.supplierName || 'Direct Supplier'}</Text>
            {purchase.supplierContactName ? (
              <Text style={[styles.metaLine, { color: MUTED }]}>
                Contact: {purchase.supplierContactName}
              </Text>
            ) : null}
            {purchase.supplierPhone ? (
              <Text style={[styles.metaLine, { color: MUTED }]}>Phone: {purchase.supplierPhone}</Text>
            ) : null}
            {purchase.supplierEmail ? (
              <Text style={[styles.metaLine, { color: MUTED }]}>Email: {purchase.supplierEmail}</Text>
            ) : null}
            {purchase.supplierAddress ? (
              <Text style={[styles.metaLine, { color: MUTED }]}>{purchase.supplierAddress}</Text>
            ) : null}
            {purchase.supplierId ? (
              <Text style={[styles.metaLine, { color: MUTED }]}>
                Supplier ID: {purchase.supplierId}
              </Text>
            ) : null}
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.sectionLabel}>Purchase Reference</Text>
            <Text style={styles.metaLine}>Purchase ID: {purchase.id}</Text>
            <Text style={[styles.metaLine, { color: MUTED }]}>
              Payment Account: {accountDisplay}
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 14 }}>
          <Text style={styles.sectionLabel}>Item Details ({purchase.items.length})</Text>
          <View style={styles.tableHead}>
            <Text style={[styles.headCell, styles.colNum]}>#</Text>
            <Text style={[styles.headCell, styles.colItem]}>Item</Text>
            <Text style={[styles.headCell, styles.colQty]}>Qty</Text>
            <Text style={[styles.headCell, styles.colCost]}>Unit Cost</Text>
            <Text style={[styles.headCell, styles.colTotal]}>Line Total</Text>
          </View>

          {purchase.items.map((item, index) => (
            <View key={item.id} style={styles.tableRow} wrap={false}>
              <Text style={styles.colNum}>{index + 1}</Text>
              <View style={styles.colItem}>
                <Text style={styles.itemName}>{item.productName}</Text>
                <Text style={styles.itemSku}>{item.sku}</Text>
              </View>
              <Text style={styles.colQty}>{item.quantity}</Text>
              <Text style={styles.colCost}>{money(item.unitCostMinor, settings)}</Text>
              <Text style={styles.colTotal}>{money(item.lineTotalMinor, settings)}</Text>
            </View>
          ))}

          <View style={styles.totalsWrap}>
            <View style={styles.totalsBox}>
              <View style={styles.totalLine}>
                <Text style={styles.totalLabel}>Items Subtotal</Text>
                <Text>{money(subtotalMinor, settings)}</Text>
              </View>
              <View style={styles.grandLine}>
                <Text style={styles.grandLabel}>Total</Text>
                <Text style={styles.grandValue}>{money(purchase.totalMinor, settings)}</Text>
              </View>
              <View style={styles.totalLine}>
                <Text style={styles.totalLabel}>Paid</Text>
                <Text>{money(purchase.paidMinor, settings)}</Text>
              </View>
              {purchase.dueMinor > 0 ? (
                <View style={styles.totalLine}>
                  <Text style={[styles.totalLabel, { color: '#b42318' }]}>Payable (AP)</Text>
                  <Text style={{ color: '#b42318' }}>{money(purchase.dueMinor, settings)}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {payments.length > 0 ? (
          <View style={{ marginTop: 16 }}>
            <Text style={styles.sectionLabel}>Payments ({payments.length})</Text>
            <View style={styles.paymentHead}>
              <Text style={[styles.headCell, styles.payType]}>Type</Text>
              <Text style={[styles.headCell, styles.payAccount]}>Account</Text>
              <Text style={[styles.headCell, styles.payRef]}>Reference</Text>
              <Text style={[styles.headCell, styles.payDate]}>Date</Text>
              <Text style={[styles.headCell, styles.payAmount]}>Amount</Text>
            </View>
            {payments.map((payment) => (
              <View key={payment.id} style={styles.paymentRow} wrap={false}>
                <Text style={styles.payType}>{payment.isInitial ? 'Initial' : 'AP Payment'}</Text>
                <Text style={styles.payAccount}>
                  {payment.paymentAccountName
                    ? `${payment.paymentAccountCode ? `${payment.paymentAccountCode} — ` : ''}${payment.paymentAccountName}`
                    : '—'}
                </Text>
                <Text style={styles.payRef}>{payment.reference || '—'}</Text>
                <Text style={styles.payDate}>{dateTime(payment.paidAt)}</Text>
                <Text style={styles.payAmount}>{money(payment.amountMinor, settings)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {purchase.notes ? (
          <View style={styles.notes}>
            <Text style={styles.sectionLabel}>Notes</Text>
            <Text>{purchase.notes}</Text>
          </View>
        ) : null}

        <Text style={styles.footer} fixed>
          {settings?.storeName || 'Pinnacle POS'} · PO {purchase.referenceNo} · Generated{' '}
          {dateTime(new Date().toISOString())}
        </Text>
      </Page>
    </Document>
  );
}

/**
 * Renders the purchase order to a PDF entirely in the browser and saves it.
 */
export default function PurchasePdfButton({
  purchase,
  settings,
  className = 'btn',
  label = 'Download PDF',
}: {
  purchase: Purchase;
  settings: StoreSettings | null;
  className?: string;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleDownload() {
    setBusy(true);
    setError('');
    try {
      const logoDataUrl = await loadLogoDataUrl(settings?.logoUrl);
      const blob = await pdf(
        <PurchaseDocument purchase={purchase} settings={settings} logoDataUrl={logoDataUrl} />,
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `purchase-${purchase.referenceNo}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build the PDF.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={handleDownload} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
        {busy ? 'Building PDF…' : label}
      </button>
      {error ? <span className="text-[11px] text-danger">{error}</span> : null}
    </>
  );
}
