'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Plus, Trash2, Banknote, Building2, ListOrdered } from 'lucide-react';
import { posFetch } from '@/lib/api-client';
import { formatDate, formatTaka, parseTaka, todayIsoDate } from '@/lib/format';
import { Modal, PageHeader, StatusBadge, ToastBanner, useToast } from '@/components/ui';
import { ACCOUNT_IDS, type ChartAccount, type Product, type Purchase, type Supplier } from '@/lib/types';

type PurchaseDraftLine = {
  id: string;
  productId: string;
  quantity: string;
  unitCostText: string;
};

export default function PurchasesPage() {
  const [tab, setTab] = useState<'purchases' | 'suppliers'>('purchases');
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentAccounts, setPaymentAccounts] = useState<ChartAccount[]>([]);

  const [newPoOpen, setNewPoOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [purchasedAt, setPurchasedAt] = useState(todayIsoDate());
  const [lines, setLines] = useState<PurchaseDraftLine[]>([]);
  const [paidText, setPaidText] = useState('');
  const [paymentAccountId, setPaymentAccountId] = useState<string>(ACCOUNT_IDS.BANK);
  const [notes, setNotes] = useState('');

  const [payPo, setPayPo] = useState<Purchase | null>(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [payAccId, setPayAccId] = useState<string>(ACCOUNT_IDS.BANK);
  const [payRef, setPayRef] = useState('');

  const [newSupOpen, setNewSupOpen] = useState(false);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supEmail, setSupEmail] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const { toast, show: showToast, clear } = useToast();

  const load = useCallback(async () => {
    try {
      const [poList, supList, prodList, accs] = await Promise.all([
        posFetch<Purchase[]>('purchases'),
        posFetch<Supplier[]>('suppliers'),
        posFetch<Product[]>('products'),
        posFetch<ChartAccount[]>('accounts'),
      ]);
      setPurchases(poList);
      setSuppliers(supList);
      setProducts(prodList);
      setPaymentAccounts(accs.filter((a) => a.active && a.type === 'ASSET' && a.isPaymentAccount));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load purchasing data.', 'error');
    }
  }, [showToast]);

  useEffect(() => {
    void load();
  }, [load]);

  function openNewPo() {
    const first = products[0];
    setSupplierId(suppliers[0]?.id ?? '');
    setPurchasedAt(todayIsoDate());
    setLines(
      first
        ? [
            {
              id: 'l1',
              productId: first.id,
              quantity: '10',
              unitCostText: (first.costPriceMinor / 100).toFixed(2),
            },
          ]
        : [],
    );
    setPaidText('');
    setPaymentAccountId(ACCOUNT_IDS.BANK);
    setNotes('');
    setNewPoOpen(true);
  }

  const poTotalMinor = lines.reduce((sum, l) => {
    const q = Number.parseInt(l.quantity, 10) || 0;
    const c = parseTaka(l.unitCostText) ?? 0;
    return sum + q * c;
  }, 0);

  async function submitPurchase(e: React.FormEvent) {
    e.preventDefault();
    const items = lines
      .map((l) => ({
        productId: l.productId,
        quantity: Number.parseInt(l.quantity, 10) || 0,
        unitCostMinor: parseTaka(l.unitCostText) ?? 0,
      }))
      .filter((i) => i.productId && i.quantity > 0);
    if (items.length === 0) {
      showToast('Add at least one product line.', 'error');
      return;
    }
    const paidMinor = paidText.trim() === '' ? poTotalMinor : (parseTaka(paidText) ?? 0);
    setSubmitting(true);
    try {
      await posFetch('purchases', {
        method: 'POST',
        body: {
          supplierId: supplierId || null,
          purchasedAt,
          paidMinor,
          paymentAccountId,
          notes,
          items,
        },
      });
      setNewPoOpen(false);
      showToast('Stock-in recorded — Inventory (1200) & Payment/AP (2000) posted!');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not record purchase.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitPaySupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!payPo) return;
    const amountMinor = parseTaka(payAmountText);
    if (!amountMinor || amountMinor <= 0) {
      showToast('Enter a valid amount.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await posFetch(`purchases/${payPo.id}/pay`, {
        method: 'POST',
        body: { amountMinor, paymentAccountId: payAccId, reference: payRef },
      });
      setPayPo(null);
      showToast('Supplier payment posted (2000 Accounts Payable debited).');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Payment failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitNewSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supName.trim()) return;
    setSubmitting(true);
    try {
      await posFetch('suppliers', {
        method: 'POST',
        body: { name: supName, contactName: supContact, phone: supPhone, email: supEmail },
      });
      setNewSupOpen(false);
      setSupName('');
      setSupContact('');
      setSupPhone('');
      setSupEmail('');
      showToast('Supplier added.');
      void load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not add supplier.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Inventory Restocking & Payables"
        title="Purchases & Suppliers (AP)"
        subtitle="Record inventory stock-in (Debits 1200 Merchandise Inventory, Credits Cash/Bank or 2000 Accounts Payable) and settle supplier dues."
        actions={
          <>
            <button type="button" onClick={() => setNewSupOpen(true)} className="btn">
              <Building2 className="h-3.5 w-3.5" />
              New Supplier
            </button>
            <button type="button" onClick={openNewPo} className="btn-primary">
              <Plus className="h-3.5 w-3.5" />
              Record Stock-In / Purchase
            </button>
          </>
        }
      />

      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setTab('purchases')}
          className={tab === 'purchases' ? 'btn-primary' : 'btn'}
        >
          Purchase Orders ({purchases.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={tab === 'suppliers' ? 'btn-primary' : 'btn'}
        >
          Suppliers ({suppliers.length})
        </button>
      </div>

      {tab === 'purchases' ? (
        <div className="panel">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ref #</th>
                  <th>Date</th>
                  <th>Supplier</th>
                  <th>Items</th>
                  <th>Status</th>
                  <th className="text-right">Total</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Payable (AP)</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((po) => (
                  <tr key={po.id}>
                    <td className="mono-num font-semibold">
                      <Link href={`/purchases/${po.id}`} className="hover:text-accent hover:underline">
                        {po.referenceNo}
                      </Link>
                    </td>
                    <td className="text-xs text-fg-3">{formatDate(po.purchasedAt)}</td>
                    <td>{po.supplierName}</td>
                    <td className="text-xs text-fg-2">
                      {po.items.map((i) => `${i.quantity}× ${i.productName}`).join(', ')}
                    </td>
                    <td>
                      <StatusBadge status={po.status} />
                    </td>
                    <td className="mono-num text-right font-medium">{formatTaka(po.totalMinor)}</td>
                    <td className="mono-num text-right text-ok">{formatTaka(po.paidMinor)}</td>
                    <td className="mono-num text-right text-warn">
                      {po.dueMinor > 0 ? formatTaka(po.dueMinor) : '—'}
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1.5">
                        <Link href={`/purchases/${po.id}`} className="btn py-1 text-[11px]">
                          <ListOrdered className="h-3 w-3" />
                          Details
                        </Link>
                        {po.dueMinor > 0 ? (
                          <button
                            type="button"
                            className="btn-primary py-1 text-[11px]"
                            onClick={() => {
                              setPayPo(po);
                              setPayAmountText((po.dueMinor / 100).toFixed(2));
                              setPayAccId(ACCOUNT_IDS.BANK);
                              setPayRef('');
                            }}
                          >
                            <Banknote className="h-3 w-3" />
                            Pay AP
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {purchases.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-xs text-fg-3">
                      No purchases recorded yet. Click &ldquo;Record Stock-In / Purchase&rdquo; to restock products.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="panel">
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Supplier</th>
                  <th>Contact</th>
                  <th>Orders</th>
                  <th className="text-right">Total Purchased</th>
                  <th className="text-right">Paid</th>
                  <th className="text-right">Payable Balance (AP)</th>
                </tr>
              </thead>
              <tbody>
                {suppliers.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="font-medium">{s.name}</div>
                      {s.address ? <div className="text-xs text-fg-3">{s.address}</div> : null}
                    </td>
                    <td className="text-xs text-fg-2">
                      <div>{s.contactName || '—'}</div>
                      <div className="text-fg-3">{s.phone || s.email || ''}</div>
                    </td>
                    <td className="mono-num">{s.purchaseCount}</td>
                    <td className="mono-num text-right">{formatTaka(s.totalPurchasesMinor)}</td>
                    <td className="mono-num text-right text-ok">{formatTaka(s.totalPaidMinor)}</td>
                    <td className="mono-num text-right font-semibold text-warn">
                      {s.payableMinor > 0 ? formatTaka(s.payableMinor) : '৳0.00'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Purchase / Stock-In Modal */}
      <Modal
        open={newPoOpen}
        onClose={() => setNewPoOpen(false)}
        title="Record Inventory Purchase / Stock-In"
        subtitle="Debits 1200 Merchandise Inventory, updates product stock & weighted cost, and credits Payment Account and/or 2000 Accounts Payable."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={submitPurchase} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Supplier</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="input text-xs"
              >
                <option value="">Direct Supplier</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Purchase Date</label>
              <input
                type="date"
                value={purchasedAt}
                onChange={(e) => setPurchasedAt(e.target.value)}
                className="input text-xs"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="label mb-0">Stock Lines</span>
              <button
                type="button"
                className="btn py-1 text-[11px]"
                onClick={() => {
                  const first = products[0];
                  if (!first) return;
                  setLines((prev) => [
                    ...prev,
                    {
                      id: `l_${Date.now()}`,
                      productId: first.id,
                      quantity: '5',
                      unitCostText: (first.costPriceMinor / 100).toFixed(2),
                    },
                  ]);
                }}
              >
                <Plus className="h-3 w-3" /> Add Item
              </button>
            </div>
            {lines.map((line) => (
              <div key={line.id} className="grid grid-cols-12 items-center gap-2">
                <select
                  value={line.productId}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    setLines((prev) =>
                      prev.map((l) =>
                        l.id === line.id
                          ? {
                              ...l,
                              productId: e.target.value,
                              unitCostText: p ? (p.costPriceMinor / 100).toFixed(2) : l.unitCostText,
                            }
                          : l,
                      ),
                    );
                  }}
                  className="input col-span-6 py-1.5 text-xs"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) => (l.id === line.id ? { ...l, quantity: e.target.value } : l)),
                    )
                  }
                  placeholder="Qty"
                  className="input col-span-2 py-1.5 text-xs mono-num"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.unitCostText}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l) =>
                        l.id === line.id ? { ...l, unitCostText: e.target.value } : l,
                      ),
                    )
                  }
                  placeholder="Unit Cost"
                  className="input col-span-3 py-1.5 text-xs mono-num"
                />
                <button
                  type="button"
                  onClick={() => setLines((prev) => prev.filter((l) => l.id !== line.id))}
                  className="col-span-1 flex justify-center text-fg-3 hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between rounded-md border border-line bg-surface-2 px-4 py-2.5 text-xs">
            <span>Total Purchase Value (Debit 1200 Inventory)</span>
            <strong className="mono-num text-base">{formatTaka(poTotalMinor)}</strong>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Amount Paid Now (৳) — leave blank for full paid, 0 for AP credit</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={paidText}
                onChange={(e) => setPaidText(e.target.value)}
                placeholder={(poTotalMinor / 100).toFixed(2)}
                className="input mono-num"
              />
            </div>
            <div>
              <label className="label">Payment COA Account</label>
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

          <div>
            <label className="label">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Supplier invoice number or delivery note"
              className="input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setNewPoOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Posting…' : 'Post Stock-In & Journal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Pay Supplier AP Modal */}
      <Modal
        open={Boolean(payPo)}
        onClose={() => setPayPo(null)}
        title={`Pay Supplier Payable · ${payPo?.referenceNo ?? ''}`}
        subtitle="Debits 2000 Accounts Payable and credits the selected payment account."
      >
        <form onSubmit={submitPaySupplier} className="space-y-3.5">
          <div className="flex justify-between rounded-md border border-line bg-surface-2 px-3 py-2 text-xs">
            <span>Remaining Payable ({payPo?.supplierName})</span>
            <strong className="mono-num text-warn">
              {payPo ? formatTaka(payPo.dueMinor) : '—'}
            </strong>
          </div>
          <div>
            <label className="label">Payment Amount (৳ BDT) *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={payAmountText}
              onChange={(e) => setPayAmountText(e.target.value)}
              className="input mono-num"
            />
          </div>
          <div>
            <label className="label">Pay From Account</label>
            <select
              value={payAccId}
              onChange={(e) => setPayAccId(e.target.value)}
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
            <label className="label">Reference</label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Bank transfer / cheque ref"
              className="input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setPayPo(null)}>
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? 'Posting…' : 'Confirm Supplier Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* New Supplier Modal */}
      <Modal open={newSupOpen} onClose={() => setNewSupOpen(false)} title="Add Supplier">
        <form onSubmit={submitNewSupplier} className="space-y-3">
          <div>
            <label className="label">Supplier Name *</label>
            <input type="text" required value={supName} onChange={(e) => setSupName(e.target.value)} className="input" />
          </div>
          <div>
            <label className="label">Contact Person</label>
            <input type="text" value={supContact} onChange={(e) => setSupContact(e.target.value)} className="input" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="label">Phone</label>
              <input type="text" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className="input" />
            </div>
            <div>
              <label className="label">Email</label>
              <input type="email" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className="input" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn" onClick={() => setNewSupOpen(false)}>Cancel</button>
            <button type="submit" disabled={submitting} className="btn-primary">Save Supplier</button>
          </div>
        </form>
      </Modal>

      <ToastBanner toast={toast} onClose={clear} />
    </div>
  );
}
