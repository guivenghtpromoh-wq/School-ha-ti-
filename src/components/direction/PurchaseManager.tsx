import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';

type Supplier = { id: string; name: string; phone?: string; status: string };
type Item = { id: string; code: string; name: string; unit: string; quantity: number; unitValue: string };
type Purchase = {
  id: string; request_number: string; purpose: string; status: string;
  requester_user_id: string; requester_name: string; supplier_name: string;
  line_count: number; requested_total: string; decision_note?: string;
};
type PurchaseLine = {
  id: string; item_id: string; description: string; quantity_requested: number;
  quantity_received: number; unit: string; unit_cost: string; item_code: string;
};
type PurchaseDetail = Purchase & { lines: PurchaseLine[]; approvals: any[]; receipts: any[] };
type FinanceEntry = {
  id: string; request_id: string; request_number: string; supplier_name: string;
  invoice_number: string; invoice_date: string; amount: string; amount_paid: string; status: string;
};
type CashSession = { id: string; cashierId: string; registerName: string; registerCurrency: string; theoreticalBalance: string; status: string };

const PurchaseManager: React.FC = () => {
  const { user, organization } = useAuth();
  const { language } = useLanguage();
  const { showToast } = useToast();
  const ht = language === 'ht';
  const isFinance = user?.role === 'DIRECTION' || user?.role === 'COMPTABILITE';
  const canRequest = ['DIRECTION', 'ADMINISTRATION', 'SERVICES_SCOLAIRES'].includes(user?.role || '');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [requests, setRequests] = useState<Purchase[]>([]);
  const [financeEntries, setFinanceEntries] = useState<FinanceEntry[]>([]);
  const [cashSessions, setCashSessions] = useState<CashSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [supplierName, setSupplierName] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [supplierContact, setSupplierContact] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [purpose, setPurpose] = useState('');
  const [purchaseLines, setPurchaseLines] = useState<Array<{ itemId: string; quantity: string; unitCost: string }>>([
    { itemId: '', quantity: '1', unitCost: '' },
  ]);
  const [detail, setDetail] = useState<PurchaseDetail | null>(null);
  const [decisionNote, setDecisionNote] = useState('');
  const [receiveQuantities, setReceiveQuantities] = useState<Record<string, string>>({});
  const [deliveryReference, setDeliveryReference] = useState('');
  const [invoiceRequestId, setInvoiceRequestId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [invoiceAmount, setInvoiceAmount] = useState('');
  const [paymentValues, setPaymentValues] = useState<Record<string, { amount: string; reference: string; password: string; cashSessionId: string }>>({});

  const currency = (organization as any)?.currency || 'HTG';
  const money = (value: string | number) => {
    const amount = Number(value);
    if (!Number.isFinite(amount)) return '—';
    try { return new Intl.NumberFormat(ht ? 'ht-HT' : 'fr-HT', { style: 'currency', currency }).format(amount); }
    catch { return amount.toFixed(2) + ' ' + currency; }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [supplierRows, itemRows, requestRows] = await Promise.all([
        apiFetch<Supplier[]>('/operations/purchases/suppliers'),
        canRequest ? apiFetch<Item[]>('/operations/purchase-items') : Promise.resolve([] as Item[]),
        apiFetch<Purchase[]>('/operations/purchases'),
      ] as const);
      setSuppliers(Array.isArray(supplierRows) ? supplierRows : []);
      setItems(Array.isArray(itemRows) ? itemRows : []);
      setRequests(Array.isArray(requestRows) ? requestRows : []);
      if (isFinance) {
        const [rows, sessions] = await Promise.all([
          apiFetch<FinanceEntry[]>('/operations/purchases-finance'),
          apiFetch<CashSession[]>('/finance/sessions'),
        ]);
        setFinanceEntries(Array.isArray(rows) ? rows : []);
        setCashSessions(Array.isArray(sessions) ? sessions.filter((session) => session.status === 'OPEN' && session.cashierId === user?.id && session.registerCurrency === currency) : []);
      } else { setFinanceEntries([]); setCashSessions([]); }
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Pa kapab chaje acha yo.' : 'Impossible de charger les achats.'), 'error');
    } finally { setLoading(false); }
  }, [isFinance, canRequest, showToast, ht, user?.id, currency]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!supplierId && suppliers.length) setSupplierId(suppliers.find((item) => item.status === 'ACTIVE')?.id || '');
  }, [supplierId, suppliers]);

  useEffect(() => {
    if (items.length) {
      setPurchaseLines((current) => current.map((line) => {
        if (line.itemId || !items.length) return line;
        return { ...line, itemId: items[0].id, unitCost: String(items[0].unitValue || '0.00') };
      }));
    }
  }, [items]);

  const activeSuppliers = useMemo(() => suppliers.filter((supplier) => supplier.status === 'ACTIVE'), [suppliers]);

  const createSupplier = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supplierName.trim()) return;
    setSaving(true);
    try {
      const supplier = await apiFetch<Supplier>('/operations/purchases/suppliers', {
        method: 'POST',
        body: JSON.stringify({ name: supplierName.trim(), phone: supplierPhone.trim(), contactName: supplierContact.trim() }),
      });
      setSupplierName(''); setSupplierPhone(''); setSupplierContact('');
      setSupplierId(supplier.id);
      showToast(ht ? 'Founisè a anrejistre.' : 'Fournisseur enregistré.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Création impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const createRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supplierId || !purchaseLines.length || purchaseLines.some((line) => !line.itemId || !line.quantity || !line.unitCost || Number(line.quantity) < 1 || Number(line.unitCost) <= 0) || !purpose.trim()) {
      showToast(ht ? 'Chwazi founisè, atik, kantite, pri ak rezon an.' : 'Renseignez le fournisseur, chaque article, quantité, coût et motif.', 'error');
      return;
    }
    if (new Set(purchaseLines.map((line) => line.itemId)).size !== purchaseLines.length) {
      showToast(ht ? 'Chak atik dwe parèt yon sèl fwa.' : 'Chaque article doit apparaître une seule fois.', 'error');
      return;
    }
    setSaving(true);
    try {
      const created = await apiFetch<{ id: string }>('/operations/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId, purpose: purpose.trim(),
          lines: purchaseLines.map((line) => ({
            itemId: line.itemId, quantityRequested: Number(line.quantity), unitCost: line.unitCost,
          })),
        }),
      });
      await apiFetch('/operations/purchases/' + created.id + '/submit', { method: 'POST', body: JSON.stringify({}) });
      setPurpose('');
      showToast(ht ? 'Demann acha a soumèt.' : 'Demande d’achat soumise.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Soumission impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const openDetail = async (id: string) => {
    try {
      const data = await apiFetch<PurchaseDetail>('/operations/purchases/' + id);
      setDetail(data);
      setReceiveQuantities(Object.fromEntries((data.lines || []).map((line) => [line.id, String(Math.max(0, line.quantity_requested - line.quantity_received))])));
    } catch (error: any) { showToast(error?.message || 'Détail indisponible.', 'error'); }
  };

  const decide = async (purchase: Purchase, decision: 'APPROVED' | 'REJECTED') => {
    if (decision === 'REJECTED' && decisionNote.trim().length < 12) {
      showToast(ht ? 'Bay yon rezon ki pi detaye.' : 'Indiquez un motif de refus détaillé.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/operations/purchases/' + purchase.id + '/decision', {
        method: 'POST', body: JSON.stringify({ decision, note: decisionNote.trim() }),
      });
      setDecisionNote('');
      showToast(ht ? 'Desizyon an anrejistre.' : 'Décision enregistrée.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Décision impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const receive = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!detail) return;
    const lines = detail.lines.map((line) => ({
      lineId: line.id, quantityReceived: Number(receiveQuantities[line.id] || 0),
    })).filter((line) => line.quantityReceived > 0);
    if (!lines.length) {
      showToast(ht ? 'Antre kantite ou resevwa a.' : 'Saisissez au moins une quantité reçue.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/operations/purchases/' + detail.id + '/receive', {
        method: 'POST', body: JSON.stringify({ deliveryReference, lines }),
      });
      setDeliveryReference('');
      showToast(ht ? 'Resepsyon an anrejistre; estòk la mete ajou.' : 'Réception enregistrée et stock mis à jour.', 'success');
      await openDetail(detail.id);
      await load();
    } catch (error: any) { showToast(error?.message || 'Réception impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const createInvoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!invoiceRequestId || !invoiceNumber.trim() || !invoiceAmount) return;
    setSaving(true);
    try {
      await apiFetch('/operations/purchases/' + invoiceRequestId + '/invoices', {
        method: 'POST',
        body: JSON.stringify({ invoiceNumber: invoiceNumber.trim(), invoiceDate, amount: invoiceAmount }),
      });
      setInvoiceNumber(''); setInvoiceAmount('');
      showToast(ht ? 'Fakti founisè a anrejistre.' : 'Facture fournisseur enregistrée.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Facture impossible à enregistrer.', 'error'); }
    finally { setSaving(false); }
  };

  const pay = async (entry: FinanceEntry) => {
    const values = paymentValues[entry.id] || { amount: '', reference: '', password: '', cashSessionId: '' };
    if (!values.amount || !values.reference.trim() || !values.password || !values.cashSessionId) {
      showToast(ht ? 'Ranpli peman an ak modpas ou.' : 'Renseignez le paiement et votre mot de passe.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/operations/purchases/finance/' + entry.id + '/payments', {
        method: 'POST',
        body: JSON.stringify({ amount: values.amount, paymentReference: values.reference.trim(), cashSessionId: values.cashSessionId, reauthPassword: values.password }),
      });
      setPaymentValues((current) => ({ ...current, [entry.id]: { amount: '', reference: '', password: '', cashSessionId: '' } }));
      showToast(ht ? 'Peman an anrejistre.' : 'Paiement enregistré.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Paiement impossible.', 'error'); }
    finally { setSaving(false); }
  };

  const statusLabel = (status: string) => ({
    DRAFT: ht ? 'Bouyon' : 'Brouillon',
    SUBMITTED: ht ? 'Soumèt' : 'Soumise',
    APPROVED: ht ? 'Apwouve' : 'Approuvée',
    REJECTED: ht ? 'Refize' : 'Refusée',
    PARTIALLY_RECEIVED: ht ? 'Resevwa an pati' : 'Partiellement reçue',
    RECEIVED: ht ? 'Resevwa' : 'Reçue',
    UNPAID: ht ? 'Pa peye' : 'Non payée',
    PARTIALLY_PAID: ht ? 'Peye an pati' : 'Partiellement payée',
    PAID: ht ? 'Peye' : 'Payée',
  } as Record<string, string>)[status] || status;

  return (
    <section className="mx-auto w-full max-w-6xl space-y-5 p-3 sm:p-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[var(--sh-text)]">{ht ? 'Acha ak founisè' : 'Achats et fournisseurs'}</h2>
          <p className="mt-1 text-sm text-[var(--sh-muted)]">{ht ? 'Demann, apwobasyon, resepsyon estòk ak fakti.' : 'Demandes, approbations, réception du stock et factures fournisseurs.'}</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="min-h-11 rounded-lg border border-[var(--sh-border)] px-4 text-sm">{ht ? 'Rafrechi' : 'Actualiser'}</button>
      </header>

      {isFinance && (
        <form onSubmit={createSupplier} className="grid gap-3 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:grid-cols-3">
          <h3 className="font-semibold sm:col-span-3">{ht ? 'Ajoute yon founisè' : 'Ajouter un fournisseur'}</h3>
          <input value={supplierName} onChange={(e) => setSupplierName(e.target.value)} required maxLength={180} placeholder={ht ? 'Non founisè' : 'Nom du fournisseur'} className="min-h-11 rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm" />
          <input value={supplierContact} onChange={(e) => setSupplierContact(e.target.value)} maxLength={160} placeholder={ht ? 'Moun pou kontakte' : 'Contact'} className="min-h-11 rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm" />
          <input value={supplierPhone} onChange={(e) => setSupplierPhone(e.target.value)} maxLength={40} placeholder={ht ? 'Telefòn' : 'Téléphone'} className="min-h-11 rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm" />
          <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[#176B4A] px-4 font-semibold text-white sm:col-span-3">{ht ? 'Anrejistre founisè' : 'Enregistrer le fournisseur'}</button>
        </form>
      )}

      {canRequest && (
        <form onSubmit={createRequest} className="grid gap-3 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:grid-cols-2">
          <h3 className="font-semibold sm:col-span-2">{ht ? 'Nouvo demann acha' : 'Nouvelle demande d’achat'}</h3>
          <label className="text-sm">{ht ? 'Founisè' : 'Fournisseur'}
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
              <option value="">{ht ? 'Chwazi founisè' : 'Choisir un fournisseur'}</option>
              {activeSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
          </label>
          <div className="space-y-3 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold">{ht ? 'Atik ki nan demann lan' : 'Articles de la demande'}</h4>
              <button type="button" disabled={purchaseLines.length >= 30 || !items.some((item) => !purchaseLines.some((line) => line.itemId === item.id))} onClick={() => setPurchaseLines((current) => [...current, { itemId: items.find((item) => !current.some((line) => line.itemId === item.id))?.id || '', quantity: '1', unitCost: String(items.find((item) => !current.some((line) => line.itemId === item.id))?.unitValue || '0.00') }])} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-sm disabled:opacity-50">{ht ? 'Ajoute yon atik' : 'Ajouter un article'}</button>
            </div>
            {purchaseLines.map((line, index) => (
              <div key={index} className="grid gap-2 rounded-lg border border-[var(--sh-border)] p-3 sm:grid-cols-[minmax(0,2fr)_1fr_1fr_auto]">
                <label className="text-sm">{ht ? 'Atik envantè' : 'Article d’inventaire'}
                  <select value={line.itemId} onChange={(e) => {
                    const selected = items.find((item) => item.id === e.target.value);
                    setPurchaseLines((current) => current.map((entry, i) => i === index ? { ...entry, itemId: e.target.value, unitCost: String(selected?.unitValue || '0.00') } : entry));
                  }} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
                    <option value="">{ht ? 'Chwazi atik' : 'Choisir un article'}</option>
                    {items.filter((item) => item.id === line.itemId || !purchaseLines.some((entry, i) => i !== index && entry.itemId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name} ({item.quantity} {item.unit})</option>)}
                  </select>
                </label>
                <label className="text-sm">{ht ? 'Kantite' : 'Quantité'}
                  <input type="number" min="1" max="1000000" step="1" value={line.quantity} onChange={(e) => setPurchaseLines((current) => current.map((entry, i) => i === index ? { ...entry, quantity: e.target.value } : entry))} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
                </label>
                <label className="text-sm">{ht ? 'Pri inite' : 'Coût unitaire'}
                  <input type="number" min="0.01" step="0.01" value={line.unitCost} onChange={(e) => setPurchaseLines((current) => current.map((entry, i) => i === index ? { ...entry, unitCost: e.target.value } : entry))} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
                </label>
                <button type="button" disabled={purchaseLines.length === 1} onClick={() => setPurchaseLines((current) => current.filter((_, i) => i !== index))} aria-label={ht ? 'Retire atik' : 'Retirer cet article'} className="min-h-11 self-end rounded-lg border border-[var(--sh-border)] px-3 text-sm disabled:opacity-40">{ht ? 'Retire' : 'Retirer'}</button>
              </div>
            ))}
            <p className="text-xs text-[var(--sh-muted)]">{ht ? 'Jiska 30 atik diferan pa demann.' : 'Jusqu’à 30 articles différents par demande.'}</p>
          </div>
          <label className="text-sm sm:col-span-2">{ht ? 'Rezon demann lan' : 'Motif de la demande'}
            <textarea value={purpose} onChange={(e) => setPurpose(e.target.value)} required maxLength={500} rows={2} className="mt-1 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] p-3" />
          </label>
          <button type="submit" disabled={saving || !activeSuppliers.length || !items.length} className="min-h-11 rounded-lg bg-[#176B4A] px-4 font-semibold text-white disabled:opacity-50 sm:col-span-2">{ht ? 'Kreye epi soumèt demann' : 'Créer et soumettre la demande'}</button>
        </form>
      )}

      <div className="overflow-hidden rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)]">
        <div className="border-b border-[var(--sh-border)] p-4"><h3 className="font-semibold">{ht ? 'Demann acha yo' : 'Demandes d’achat'} ({requests.length})</h3></div>
        {loading ? <p className="p-4 text-sm text-[var(--sh-muted)]">{ht ? 'Ap chaje...' : 'Chargement…'}</p> : requests.length === 0 ? <p className="p-4 text-sm text-[var(--sh-muted)]">{ht ? 'Pa gen demann.' : 'Aucune demande.'}</p> : (
          <div className="divide-y divide-[var(--sh-border)]">
            {requests.map((purchase) => (
              <article key={purchase.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{purchase.request_number} · {purchase.supplier_name}</p>
                    <p className="mt-1 text-sm text-[var(--sh-muted)]">{purchase.purpose}</p>
                    <p className="mt-1 text-xs text-[var(--sh-muted)]">{purchase.requester_name} · {purchase.line_count} ligne(s) · {money(purchase.requested_total)}</p>
                  </div>
                  <span className="rounded-full border border-[var(--sh-border)] px-3 py-1 text-xs font-semibold">{statusLabel(purchase.status)}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => void openDetail(purchase.id)} className="min-h-10 rounded-lg border border-[var(--sh-border)] px-3 text-xs">{ht ? 'Detay' : 'Détails'}</button>
                  {purchase.status === 'SUBMITTED' && isFinance && purchase.requester_user_id !== user?.id && (
                    <>
                      <textarea value={decisionNote} onChange={(e) => setDecisionNote(e.target.value)} maxLength={500} rows={2} placeholder={ht ? 'Nòt pou desizyon an (obligatwa pou refi)' : 'Note de décision (obligatoire pour un refus)'} className="min-h-10 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] p-2 text-sm" />
                      <button type="button" disabled={saving} onClick={() => void decide(purchase, 'APPROVED')} className="min-h-10 rounded-lg bg-[#176B4A] px-3 text-xs font-semibold text-white">{ht ? 'Apwouve' : 'Approuver'}</button>
                      <button type="button" disabled={saving} onClick={() => void decide(purchase, 'REJECTED')} className="min-h-10 rounded-lg border border-red-500/40 px-3 text-xs text-red-600">{ht ? 'Refize' : 'Refuser'}</button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {detail && (
        <div className="space-y-3 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">{detail.request_number} · {ht ? 'Detay ak resepsyon' : 'Détail et réception'}</h3>
            <button type="button" onClick={() => setDetail(null)} className="min-h-9 rounded-lg border border-[var(--sh-border)] px-3 text-xs">{ht ? 'Fèmen' : 'Fermer'}</button>
          </div>
          <div className="space-y-2">
            {detail.lines.map((line) => (
              <div key={line.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--sh-bg)] p-3 text-sm">
                <div><p className="font-semibold">{line.description}</p><p className="text-xs text-[var(--sh-muted)]">{line.quantity_received}/{line.quantity_requested} {line.unit} · {money(line.unit_cost)}</p></div>
                {['APPROVED', 'PARTIALLY_RECEIVED'].includes(detail.status) && <input aria-label={ht ? 'Kantite pou resevwa' : 'Quantité à recevoir'} type="number" min="0" max={line.quantity_requested - line.quantity_received} value={receiveQuantities[line.id] || '0'} onChange={(e) => setReceiveQuantities((current) => ({ ...current, [line.id]: e.target.value }))} className="min-h-10 w-24 rounded-lg border border-[var(--sh-border)] bg-[var(--sh-surface)] px-2" />}
              </div>
            ))}
          </div>
          {['APPROVED', 'PARTIALLY_RECEIVED'].includes(detail.status) && canRequest && (
            <form onSubmit={receive} className="flex flex-wrap gap-2">
              <input value={deliveryReference} onChange={(e) => setDeliveryReference(e.target.value)} maxLength={120} placeholder={ht ? 'Referans livrezon' : 'Référence du bon de livraison'} className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm" />
              <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[#176B4A] px-4 text-sm font-semibold text-white">{ht ? 'Anrejistre resepsyon' : 'Enregistrer la réception'}</button>
            </form>
          )}
          {detail.approvals.map((approval) => <p key={approval.id} className="text-xs text-[var(--sh-muted)]">{approval.decision} · {approval.actor_name} · {approval.note}</p>)}
        </div>
      )}

      {isFinance && (
        <>
          <form onSubmit={createInvoice} className="grid gap-3 rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)] p-4 sm:grid-cols-2">
            <h3 className="font-semibold sm:col-span-2">{ht ? 'Anrejistre fakti founisè' : 'Enregistrer une facture fournisseur'}</h3>
            <label className="text-sm">{ht ? 'Demann apwouve' : 'Demande approuvée'}
              <select value={invoiceRequestId} onChange={(e) => setInvoiceRequestId(e.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3">
                <option value="">{ht ? 'Chwazi demann' : 'Choisir une demande'}</option>
                {requests.filter((item) => ['APPROVED', 'PARTIALLY_RECEIVED', 'RECEIVED'].includes(item.status)).map((item) => <option key={item.id} value={item.id}>{item.request_number} · {item.supplier_name}</option>)}
              </select>
            </label>
            <label className="text-sm">{ht ? 'Nimewo fakti' : 'Numéro de facture'}
              <input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} required maxLength={100} className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
            </label>
            <label className="text-sm">{ht ? 'Dat fakti' : 'Date de facture'}
              <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
            </label>
            <label className="text-sm">{ht ? 'Montan fakti' : 'Montant de la facture'}
              <input type="number" min="0.01" step="0.01" value={invoiceAmount} onChange={(e) => setInvoiceAmount(e.target.value)} required className="mt-1 min-h-11 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3" />
            </label>
            <button type="submit" disabled={saving || !invoiceRequestId} className="min-h-11 rounded-lg bg-[#176B4A] px-4 font-semibold text-white sm:col-span-2">{ht ? 'Anrejistre fakti' : 'Enregistrer la facture'}</button>
          </form>

          <div className="overflow-hidden rounded-xl border border-[var(--sh-border)] bg-[var(--sh-surface)]">
            <div className="border-b border-[var(--sh-border)] p-4"><h3 className="font-semibold">{ht ? 'Angajman founisè' : 'Engagements fournisseurs'}</h3></div>
            {financeEntries.map((entry) => {
              const values = paymentValues[entry.id] || { amount: '', reference: '', password: '', cashSessionId: '' };
              return (
                <article key={entry.id} className="space-y-3 border-b border-[var(--sh-border)] p-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div><p className="font-semibold">{entry.invoice_number} · {entry.supplier_name}</p><p className="text-xs text-[var(--sh-muted)]">{entry.request_number} · {entry.invoice_date}</p></div>
                    <div className="text-right"><p className="font-semibold">{money(entry.amount)}</p><p className="text-xs text-[var(--sh-muted)]">{money(entry.amount_paid)} · {statusLabel(entry.status)}</p></div>
                  </div>
                  {entry.status !== 'PAID' && (
                    <>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="text-xs text-[var(--sh-muted)]">{ht ? 'Sesyon kès ouvè' : 'Session de caisse ouverte'}
                        <select value={values.cashSessionId} onChange={(e) => setPaymentValues((current) => ({ ...current, [entry.id]: { ...values, cashSessionId: e.target.value } }))} required className="mt-1 min-h-10 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm">
                          <option value="">{ht ? 'Chwazi sesyon pa ou' : 'Choisir votre session'}</option>
                          {cashSessions.map((session) => <option key={session.id} value={session.id}>{session.registerName} · {money(session.theoreticalBalance)}</option>)}
                        </select>
                      </label>
                      <label className="text-xs text-[var(--sh-muted)]">{ht ? 'Montan peye' : 'Montant payé'}
                        <input type="number" min="0.01" step="0.01" placeholder={ht ? 'Montan peye' : 'Montant payé'} value={values.amount} onChange={(e) => setPaymentValues((current) => ({ ...current, [entry.id]: { ...values, amount: e.target.value } }))} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm" />
                      </label>
                      <label className="text-xs text-[var(--sh-muted)]">{ht ? 'Referans resi kès la' : 'Référence du reçu de caisse'}
                        <input placeholder={ht ? 'Referans resi kès la' : 'Référence du reçu de caisse'} value={values.reference} onChange={(e) => setPaymentValues((current) => ({ ...current, [entry.id]: { ...values, reference: e.target.value } }))} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm" />
                      </label>
                      <label className="text-xs text-[var(--sh-muted)]">{ht ? 'Modpas pou konfime' : 'Mot de passe de confirmation'}
                        <input type="password" autoComplete="current-password" placeholder={ht ? 'Modpas pou konfime' : 'Mot de passe de confirmation'} value={values.password} onChange={(e) => setPaymentValues((current) => ({ ...current, [entry.id]: { ...values, password: e.target.value } }))} className="mt-1 min-h-10 w-full rounded-lg border border-[var(--sh-border)] bg-[var(--sh-bg)] px-3 text-sm" />
                      </label>
                      <button type="button" onClick={() => void pay(entry)} disabled={saving || !values.cashSessionId} className="min-h-10 rounded-lg bg-[#176B4A] px-3 text-sm font-semibold text-white sm:col-span-2">{ht ? 'Anrejistre peman' : 'Enregistrer le paiement'}</button>
                    </div>
                    {!cashSessions.length && <p className="text-xs text-amber-700">{ht ? 'Ou dwe louvri pwòp sesyon kès ou anvan peman an.' : 'Ouvrez votre propre session de caisse avant d’effectuer ce paiement.'}</p>}
                    </>
                  )}
                </article>
              );
            })}
            {!financeEntries.length && <p className="p-4 text-sm text-[var(--sh-muted)]">{ht ? 'Pa gen fakti founisè.' : 'Aucune facture fournisseur.'}</p>}
          </div>
        </>
      )}
    </section>
  );
};

export default PurchaseManager;
