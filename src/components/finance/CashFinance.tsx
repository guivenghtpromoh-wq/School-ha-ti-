import React, { useState, useEffect, useMemo } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { Banknote, Receipt, Plus, Printer, CheckCircle2, History } from 'lucide-react';

export const CashFinance: React.FC = () => {
  const { showToast } = useToast();
  const { user } = useAuth();
  const [permissions, setPermissions] = useState<string[]>([]);
  const canManageCash = user?.role === 'DIRECTION' || (user?.role === 'COMPTABILITE' && ['finance.payments.manage', 'finance.invoices.read', 'finance.cash.read'].every((permission) => permissions.includes(permission)));
  const [invoices, setInvoices] = useState<any[]>([]);
  const [receipts, setReceipts] = useState<any[]>([]);
  const [paymentRows, setPaymentRows] = useState<any[]>([]);
  const [refundRows, setRefundRows] = useState<any[]>([]);
  const [selectedRefundPaymentId, setSelectedRefundPaymentId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundSaving, setRefundSaving] = useState(false);
  const [cashRegisters, setCashRegisters] = useState<any[]>([]);
  const [cashSessions, setCashSessions] = useState<any[]>([]);
  const [selectedCashSessionId, setSelectedCashSessionId] = useState('');
  const [openingRegisterId, setOpeningRegisterId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0.00');
  const [closingSessionId, setClosingSessionId] = useState('');
  const [actualCashBalance, setActualCashBalance] = useState('');
  const [cashSessionSaving, setCashSessionSaving] = useState(false);
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'COUNTER' | 'HISTORY'>('COUNTER');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [cashAmount, setCashAmount] = useState<number>(0);
  const [processing, setProcessing] = useState(false);

  const [lastReceipt, setLastReceipt] = useState<any | null>(null);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [receiptSearch, setReceiptSearch] = useState('');
  const [showInstallmentSetup, setShowInstallmentSetup] = useState(false);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [installments, setInstallments] = useState<any[]>([]);
  const [installmentForm, setInstallmentForm] = useState({ academicYearId: '', name: '', installmentNumber: '1', amount: '', currency: 'USD', dueDate: '', requiredForReportCard: true });
  const [savingInstallment, setSavingInstallment] = useState(false);


  const openInvoices = useMemo(() => invoices.filter((invoice) => invoice.status !== 'PAID'), [invoices]);
  const filteredOpenInvoices = useMemo(() => { const term=invoiceSearch.trim().toLocaleLowerCase('fr'); return openInvoices.filter((invoice) => !term || [invoice.title, invoice.studentFirstName, invoice.studentLastName, invoice.studentMatricule, invoice.status].some((value) => String(value || '').toLocaleLowerCase('fr').includes(term))); }, [openInvoices, invoiceSearch]);
  const filteredInvoices = useMemo(() => { const term=invoiceSearch.trim().toLocaleLowerCase('fr'); return invoices.filter((invoice) => !term || [invoice.title, invoice.studentFirstName, invoice.studentLastName, invoice.studentMatricule, invoice.status].some((value) => String(value || '').toLocaleLowerCase('fr').includes(term))); }, [invoices, invoiceSearch]);
  const filteredReceipts = useMemo(() => { const term=receiptSearch.trim().toLocaleLowerCase('fr'); return receipts.filter((receipt) => !term || [receipt.receiptNumber, receipt.id, receipt.studentName, receipt.amount, receipt.currency, receipt.createdAt].some((value) => String(value || '').toLocaleLowerCase('fr').includes(term))); }, [receipts, receiptSearch]);
  const openBalanceByCurrency = openInvoices.reduce((totals: Record<string, number>, invoice) => {
    const currency = invoice.currency || 'HTG';
    totals[currency] = (totals[currency] || 0) + (Number(invoice.balance ?? invoice.amount) || 0);
    return totals;
  }, {});
  const selectedInvoice = invoices.find((invoice) => invoice.id === selectedInvoiceId);
  const paymentCurrency = selectedInvoice?.currency || 'HTG';

  const loadData = async () => {
    setLoading(true);
    try {
      const [invRes, recRes, registerRows, sessionRows, paymentData, refundData] = await Promise.all([
        apiFetch<any[]>('/finance/invoices').catch(() => []),
        apiFetch<any[]>('/finance/receipts').catch(() => []),
        apiFetch<any[]>('/finance/registers').catch(() => []),
        apiFetch<any[]>('/finance/sessions').catch(() => []),
        canManageCash ? apiFetch<any[]>('/finance/payments').catch(() => []) : Promise.resolve([]),
        canManageCash ? apiFetch<any[]>('/finance/refunds').catch(() => []) : Promise.resolve([]),
      ]);
      setInvoices(invRes || []);
      setReceipts(recRes || []);
      setPaymentRows(Array.isArray(paymentData) ? paymentData : []);
      setRefundRows(Array.isArray(refundData) ? refundData : []);
      setCashRegisters(Array.isArray(registerRows) ? registerRows : []);
      setCashSessions(Array.isArray(sessionRows) ? sessionRows : []);
      const openRows = (Array.isArray(sessionRows) ? sessionRows : []).filter((session: any) => session.status === 'OPEN');
      setSelectedCashSessionId((current) => openRows.some((session: any) => session.id === current) ? current : (openRows[0]?.id || ''));
      setOpeningRegisterId((current) => current || (Array.isArray(registerRows) ? registerRows.find((register: any) => !register.isOpen)?.id : '') || '');
      if (user?.role === 'DIRECTION') {
        const [feeRows, yearRows] = await Promise.all([
          apiFetch<any[]>('/finance/installments').catch(() => []),
          apiFetch<any[]>('/finance/installment-context').catch(() => []),
        ]);
        setInstallments(feeRows || []);
        setAcademicYears(yearRows || []);
        const current = (yearRows || []).find((year: any) => year.isCurrent) || (yearRows || [])[0];
        if (current) setInstallmentForm((previous) => ({ ...previous, academicYearId: previous.academicYearId || current.id }));
      }
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des données financières.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { setPermissions(Array.isArray(data.permissions) ? data.permissions : []); void loadData(); })
      .catch(() => setPermissions([]));
  }, []);

  const handleCashPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoiceId || cashAmount <= 0) {
      showToast('Sélectionnez une facture et indiquez un montant valide.', 'error');
      return;
    }

    setProcessing(true);
    try {
      const res = await apiFetch<any>('/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: selectedInvoiceId,
          amountReceived: cashAmount,
          ...(selectedCashSessionId ? { cashSessionId: selectedCashSessionId } : {}),
        }),
      });
      const receipt = res?.receiptNumber
        ? await apiFetch<any>('/finance/receipts/' + encodeURIComponent(res.receiptNumber))
        : null;
      showToast('Encaissement en espèces enregistré et quittance générée.', 'success');
      setLastReceipt(receipt);
      setCashAmount(0);
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de l’encaissement.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleRefund = async (event: React.FormEvent) => {
    event.preventDefault();
    const payment = paymentRows.find((row) => row.id === selectedRefundPaymentId);
    const amount = Number(refundAmount);
    if (!payment || !Number.isFinite(amount) || amount <= 0 || !refundReason.trim() || !selectedCashSessionId) {
      showToast('Sélectionnez un paiement, une session ouverte, un montant et un motif.', 'error');
      return;
    }
    setRefundSaving(true);
    try {
      await apiFetch<any>('/finance/payments/' + encodeURIComponent(payment.id) + '/refund', {
        method: 'POST',
        body: JSON.stringify({
          amount,
          reason: refundReason.trim(),
          cashSessionId: selectedCashSessionId,
          idempotencyKey: 'refund-' + payment.id + '-' + Date.now() + '-' + Math.random().toString(36).slice(2),
        }),
      });
      showToast('Remboursement enregistré avec son écriture comptable inverse.', 'success');
      setRefundAmount('');
      setRefundReason('');
      setSelectedRefundPaymentId('');
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'Impossible d’enregistrer le remboursement.', 'error');
    } finally { setRefundSaving(false); }
  };

  const createInstallment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!installmentForm.academicYearId || !installmentForm.name.trim() || !installmentForm.amount || !installmentForm.dueDate) {
      showToast('Complétez tous les champs du versement.', 'error'); return;
    }
    setSavingInstallment(true);
    try {
      const result = await apiFetch<any>('/finance/installments', {
        method: 'POST',
        body: JSON.stringify({
          ...installmentForm,
          installmentNumber: Number(installmentForm.installmentNumber),
          amount: Number(installmentForm.amount),
        }),
      });
      showToast('Versement créé et factures générées pour ' + result.assignedStudents + ' élèves.', 'success');
      setInstallmentForm((previous) => ({ ...previous, name: '', amount: '', dueDate: '', installmentNumber: String(Number(previous.installmentNumber) + 1) }));
      await loadData();
    } catch (error: any) { showToast(error.message || 'Impossible de créer le versement.', 'error'); }
    finally { setSavingInstallment(false); }
  };

  const openCashSession = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!openingRegisterId || !Number.isFinite(Number(openingBalance)) || Number(openingBalance) < 0) {
      showToast('Sélectionnez une caisse et indiquez un solde initial valide.', 'error');
      return;
    }
    setCashSessionSaving(true);
    try {
      await apiFetch('/finance/registers/open', { method: 'POST', body: JSON.stringify({ cashRegisterId: openingRegisterId, openingBalance: Number(openingBalance) }) });
      setOpeningBalance('0.00');
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'Impossible d’ouvrir la session de caisse.', 'error');
    } finally { setCashSessionSaving(false); }
  };

  const closeCashSession = async (sessionId: string) => {
    if (!actualCashBalance.trim() || !Number.isFinite(Number(actualCashBalance)) || Number(actualCashBalance) < 0) {
      showToast('Saisissez le montant réellement compté.', 'error');
      return;
    }
    setCashSessionSaving(true);
    try {
      await apiFetch('/finance/sessions/' + encodeURIComponent(sessionId) + '/close', {
        method: 'POST', body: JSON.stringify({ actualBalance: Number(actualCashBalance) }),
      });
      setClosingSessionId('');
      setActualCashBalance('');
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'Impossible de clôturer la session.', 'error');
    } finally { setCashSessionSaving(false); }
  };

  const handlePrintReceipt = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#E3EAE5] bg-gradient-to-br from-[#087C4B] to-[#0B3D2E] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">{canManageCash?'Gestion financière':'Espace famille'}</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">{canManageCash ? 'Caisse & finances scolaires' : 'Mes frais de scolarité'}</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">{canManageCash ? 'Encaissements en espèces, suivi des factures et consultation des quittances.' : 'Consultez les factures et les reçus de paiement de votre famille.'}</p></div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <button type="button" onClick={loadData} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/30 px-3 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50"><History className={`h-4 w-4 ${loading?'animate-spin':''}`}/>Actualiser</button>
          <button
            onClick={() => setActiveTab('COUNTER')}
            className={`min-h-10 rounded-lg px-3 py-2 transition cursor-pointer ${
              activeTab === 'COUNTER' ? 'bg-[#087C4B] text-white' : 'bg-white border border-[#E3EAE5] text-[#69766F]'
            }`}
          >
            {canManageCash ? 'Guichet Encaissement' : (user?.role === 'PARENT' ? 'Mes factures' : 'Factures')}
          </button>
          {user?.role === 'DIRECTION' && <button type="button" onClick={() => setShowInstallmentSetup((value) => !value)} className="min-h-10 rounded-lg border border-white/30 px-3 py-2 text-white hover:bg-white/10">{showInstallmentSetup ? 'Fermer les versements' : 'Configurer les versements'}</button>}
          <button
            onClick={() => setActiveTab('HISTORY')}
            className={`min-h-10 rounded-lg px-3 py-2 transition cursor-pointer ${
              activeTab === 'HISTORY' ? 'bg-[#087C4B] text-white' : 'bg-white border border-[#E3EAE5] text-[#69766F]'
            }`}
          >
            {user?.role === 'PARENT' ? 'Mes reçus' : `Historique des reçus (${receipts.length})`}
          </button>
        </div>
      </header>

      {showInstallmentSetup && user?.role === 'DIRECTION' && (
        <section className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5 space-y-4">
          <div><h3 className="text-sm font-bold text-[#17251D]">Planifier un versement</h3><p className="mt-1 text-xs text-[#69766F]">Le système crée une facture pour chaque élève inscrit. Tout solde restant bloque le bulletin si le versement est obligatoire.</p></div>
          <form onSubmit={createInstallment} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-[#34443A]">Année scolaire<select required value={installmentForm.academicYearId} onChange={(event) => setInstallmentForm({ ...installmentForm, academicYearId: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm"><option value="">Choisir une année</option>{academicYears.map((year) => <option key={year.id} value={year.id}>{year.name}{year.isCurrent ? ' — en cours' : ''}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#34443A]">Nom du versement<input required maxLength={120} value={installmentForm.name} onChange={(event) => setInstallmentForm({ ...installmentForm, name: event.target.value })} placeholder="Ex. Premier versement" className="mt-1 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm"/></label>
            <label className="text-xs font-semibold text-[#34443A]">Numéro<input required type="number" min="1" max="30" value={installmentForm.installmentNumber} onChange={(event) => setInstallmentForm({ ...installmentForm, installmentNumber: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm"/></label>
            <label className="text-xs font-semibold text-[#34443A]">Montant<input required type="number" min="0.01" step="0.01" value={installmentForm.amount} onChange={(event) => setInstallmentForm({ ...installmentForm, amount: event.target.value })} placeholder="50.00" className="mt-1 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm"/></label>
            <label className="text-xs font-semibold text-[#34443A]">Devise<select value={installmentForm.currency} onChange={(event) => setInstallmentForm({ ...installmentForm, currency: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm"><option value="USD">Dollar américain (USD)</option><option value="HTG">Gourde (HTG)</option></select></label>
            <label className="text-xs font-semibold text-[#34443A]">Date limite<input required type="date" value={installmentForm.dueDate} onChange={(event) => setInstallmentForm({ ...installmentForm, dueDate: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm"/></label>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#34443A] sm:col-span-2"><input type="checkbox" checked={installmentForm.requiredForReportCard} onChange={(event) => setInstallmentForm({ ...installmentForm, requiredForReportCard: event.target.checked })}/> Ce versement doit être intégralement payé pour débloquer le bulletin.</label>
            <button type="submit" disabled={savingInstallment || !academicYears.length} className="min-h-11 rounded-lg bg-[#087C4B] px-4 text-xs font-bold text-white disabled:opacity-50">{savingInstallment ? 'Création…' : 'Créer le versement et les factures'}</button>
          </form>
          <div className="space-y-2"><h4 className="text-xs font-bold text-[#17251D]">Versements configurés</h4>{installments.length ? installments.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E3EAE5] p-3 text-xs"><div><p className="font-semibold text-[#17251D]">{item.installmentNumber}. {item.name}</p><p className="text-[#69766F]">{item.assignedStudents} élèves · échéance {item.dueDate} · {item.requiredForReportCard ? 'Bloque le bulletin' : 'Non bloquant'}</p></div><strong className="text-[#087C4B]">{Number(item.amount).toFixed(2)} {item.currency}</strong></div>) : <p className="text-xs text-[#69766F]">Aucun versement configuré.</p>}</div>
        </section>
      )}
      {canManageCash && (
        <section className="space-y-4 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
          <div><h3 className="text-sm font-bold text-[#17251D]">Sessions de caisse</h3><p className="mt-1 text-xs text-[#69766F]">Ouverture, suivi du solde théorique et clôture après comptage physique.</p></div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <form onSubmit={openCashSession} className="space-y-3 rounded-lg border border-[#E3EAE5] bg-[#F7F9F7] p-3">
              <h4 className="text-xs font-bold text-[#17251D]">Ouvrir une session</h4>
              <label className="block text-xs font-semibold text-[#34443A]">Caisse
                <select required value={openingRegisterId} onChange={(event) => setOpeningRegisterId(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm">
                  <option value="">Choisir une caisse disponible</option>
                  {cashRegisters.filter((register) => !register.isOpen).map((register) => <option key={register.id} value={register.id}>{register.name} — {register.currency || 'HTG'}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#34443A]">Solde initial
                <input type="number" min="0" step="0.01" required value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm" />
              </label>
              <button type="submit" disabled={cashSessionSaving || !openingRegisterId} className="min-h-10 rounded-lg bg-[#087C4B] px-4 text-xs font-bold text-white disabled:opacity-50">{cashSessionSaving ? 'Traitement…' : 'Ouvrir la caisse'}</button>
              {!cashRegisters.length && <p className="text-xs text-[#69766F]">Aucune caisse n’est configurée pour cet établissement.</p>}
            </form>
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#17251D]">Sessions ouvertes</h4>
              {cashSessions.filter((session) => session.status === 'OPEN').map((session) => (
                <div key={session.id} className="space-y-2 rounded-lg border border-[#E3EAE5] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div><p className="font-semibold text-[#17251D]">{session.registerName}</p><p className="text-[#69766F]">Ouverte le {new Date(session.openedAt).toLocaleString('fr-FR')}</p></div>
                    <strong className="tabular-nums text-[#087C4B]">{Number(session.theoreticalBalance).toFixed(2)} {session.registerCurrency || 'HTG'}</strong>
                  </div>
                  {closingSessionId === session.id ? (
                    <form onSubmit={(event) => { event.preventDefault(); void closeCashSession(session.id); }} className="flex flex-col gap-2 sm:flex-row">
                      <input type="number" min="0" step="0.01" required value={actualCashBalance} onChange={(event) => setActualCashBalance(event.target.value)} placeholder="Montant réellement compté" className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#E3EAE5] px-3 text-sm" />
                      <button type="submit" disabled={cashSessionSaving} className="min-h-10 rounded-lg border border-[#087C4B] px-3 text-xs font-semibold text-[#087C4B] disabled:opacity-50">Confirmer clôture</button>
                      <button type="button" onClick={() => { setClosingSessionId(''); setActualCashBalance(''); }} className="min-h-10 rounded-lg border border-[#E3EAE5] px-3 text-xs">Annuler</button>
                    </form>
                  ) : <button type="button" onClick={() => setClosingSessionId(session.id)} className="min-h-9 rounded-lg border border-[#E3EAE5] px-3 text-xs font-semibold text-[#34443A]">Clôturer après comptage</button>}
                </div>
              ))}
              {!cashSessions.some((session) => session.status === 'OPEN') && <p className="rounded-lg bg-[#F7F9F7] p-3 text-xs text-[#69766F]">Aucune session de caisse ouverte.</p>}
            </div>
          </div>
          {cashSessions.some((session) => session.status === 'CLOSED') && <details className="text-xs">
            <summary className="cursor-pointer font-semibold text-[#34443A]">Afficher les dernières clôtures</summary>
            <div className="mt-2 space-y-2">{cashSessions.filter((session) => session.status === 'CLOSED').slice(0, 5).map((session) => <div key={session.id} className="flex flex-wrap justify-between gap-2 border-b border-[#EEF1EE] py-2"><span>{session.registerName} · {new Date(session.closedAt).toLocaleString('fr-FR')}</span><span>Écart : {Number(session.variance || 0).toFixed(2)}</span></div>)}</div>
          </details>}
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69766F]">Factures non soldées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#087C4B]">{openInvoices.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69766F]">Quittances enregistrées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#087C4B]">{receipts.length}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-[11px] font-semibold text-[#69766F]">Solde facturé restant</p><p className="mt-2 text-xl font-bold tabular-nums text-[#087C4B]">{Object.entries(openBalanceByCurrency).map(([currency, amount]) => `${Number(amount).toLocaleString('fr-FR')} ${currency}`).join(' · ') || '0.00'}</p></div>
      </div>

      {activeTab === 'COUNTER' ? (
        canManageCash ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Payment form */}
          <div className="bg-white p-6 rounded-2xl border border-[#E3EAE5] shadow-xs space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-[#E3EAE5]">
              <div className="w-10 h-10 rounded-xl bg-[#00B96B]/20 text-[#087C4B] flex items-center justify-center font-bold">
                <Banknote className="w-5 h-5 text-[#00B96B]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#17251D]">Encaissement en espèces</h3>
                <p className="text-xs text-[#69766F]">Paiement physique immédiat avec quittance</p>
              </div>
            </div>

            <form onSubmit={handleCashPayment} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#17251D] mb-1">
                  Facture scolaire / Frais d'inscription *
                </label>
                <input type="search" value={invoiceSearch} onChange={(e)=>setInvoiceSearch(e.target.value)} placeholder="Filtrer par élève ou facture…" className="mb-2 min-h-10 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" />
                <select
                  required
                  value={selectedInvoiceId}
                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  className="min-h-11 w-full px-3 py-2.5 border border-[#E3EAE5] rounded-xl text-sm focus:border-[#00B96B] focus:outline-none"
                >
                  <option value="">Sélectionnez une facture en attente...</option>
                  {filteredOpenInvoices
                    .map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.studentFirstName} {inv.studentLastName} — {inv.title} (Reste : {inv.balance ?? inv.amount} {inv.currency || 'HTG'})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#17251D] mb-1">Session de caisse (facultatif)</label>
                <select value={selectedCashSessionId} onChange={(event) => setSelectedCashSessionId(event.target.value)} className="min-h-11 w-full rounded-xl border border-[#E3EAE5] px-3 text-sm focus:border-[#00B96B] focus:outline-none">
                  <option value="">Ne pas rattacher à une session</option>
                  {cashSessions.filter((session) => session.status === 'OPEN').map((session) => <option key={session.id} value={session.id}>{session.registerName} — solde théorique {Number(session.theoreticalBalance).toFixed(2)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#17251D] mb-1">
                  Montant en espèces encaissé ({paymentCurrency}) *
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  placeholder="ex: 50.00"
                  value={cashAmount || ''}
                  onChange={(e) => setCashAmount(parseFloat(e.target.value) || 0)}
                  className="min-h-12 w-full px-3.5 py-3 border border-[#E3EAE5] rounded-xl text-base font-mono font-bold text-[#087C4B] focus:border-[#00B96B] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={processing}
                className="min-h-12 w-full py-3 rounded-xl bg-[#087C4B] hover:bg-[#00B96B] text-white text-sm font-bold transition disabled:opacity-50 cursor-pointer shadow-none flex items-center justify-center gap-2"
              >
                <Banknote className="w-4 h-4" />
                <span>{processing ? 'Validation du paiement...' : 'Encaisser et émettre le reçu'}</span>
              </button>
            </form>
          </div>

          {/* Last receipt view */}
          <div className="bg-white p-6 rounded-2xl border border-[#E3EAE5] shadow-xs flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E3EAE5]">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#00B96B]" />
                  <h3 className="text-sm font-bold text-[#17251D]">Dernier Reçu Généré</h3>
                </div>
                {lastReceipt && (
                  <button
                    onClick={handlePrintReceipt}
                    className="p-1.5 rounded-lg border border-[#E3EAE5] hover:bg-[#F7F9F7] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#087C4B]" /> Imprimer
                  </button>
                )}
              </div>

              {lastReceipt ? (
                <div className="p-4 rounded-xl border border-dashed border-[#E3EAE5] bg-[#F7F9F7] space-y-3 text-xs font-mono">
                  <div className="text-center pb-2 border-b border-[#E3EAE5]">
                    <div className="font-bold text-sm text-[#087C4B]">SCHOOL HAÏT</div>
                    <div className="text-[10px] text-[#69766F]">QUITTANCE OFFICIELLE DE PAIEMENT</div>
                    <div className="text-[10px] text-[#69766F]">Réf : {lastReceipt.receiptNumber || lastReceipt.id}</div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[#69766F]">Élève :</span>
                      <span className="font-bold">{lastReceipt.studentName || 'Élève'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#69766F]">Mode :</span>
                      <span className="font-bold text-[#00B96B]">ESPÈCES (CASH)</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#69766F]">Montant payé :</span>
                      <span className="font-black text-sm text-[#087C4B]">{lastReceipt.amount} {lastReceipt.currency || 'HTG'}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#E3EAE5] text-[10px] text-center text-[#69766F]">
                    Paiement garanti et certifié par l'établissement.
                  </div>
                </div>
              ) : (
                <div className="py-12 text-center text-xs text-[#69766F]">
                  Aucun encaissement récent dans cette session.
                </div>
              )}
            </div>
          </div>
        </div>
        ) : (
        <div className="space-y-4 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
          <div><h3 className="text-sm font-bold text-[#17251D]">Factures scolaires</h3><p className="mt-1 text-[11px] text-[#69766F]">Consultez les montants et le statut de chaque facture.</p></div>
          <input type="search" value={invoiceSearch} onChange={event=>setInvoiceSearch(event.target.value)} placeholder="Rechercher une facture ou un élève…" className="min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" />
          {filteredInvoices.length ? filteredInvoices.map((invoice) => (
            <div key={invoice.id} className="flex flex-col gap-2 border-b border-[#E3EAE5] py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
              <div><div className="text-xs font-semibold text-[#17251D]">{invoice.title}</div><div className="text-[11px] text-[#69766F]">{invoice.studentFirstName} {invoice.studentLastName} · {invoice.studentMatricule}</div></div>
              <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end"><div className="text-xs font-bold text-[#17251D]">{invoice.balance ?? invoice.amount} {invoice.currency || 'HTG'}</div><div className="rounded-md bg-[#F1F6F2] px-2 py-1 text-[10px] font-semibold text-[#69766F]">{invoice.status}</div></div>
            </div>
          )) : <p className="py-8 text-center text-xs text-[#69766F]">{loading?'Chargement…':invoices.length?'Aucune facture ne correspond à la recherche.':'Aucune facture disponible.'}</p>}
        </div>
      )) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#E3EAE5] bg-white p-3"><label className="block text-xs font-semibold text-[#34443A]">Rechercher une quittance<input type="search" value={receiptSearch} onChange={event=>setReceiptSearch(event.target.value)} placeholder="Numéro, élève ou montant…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm outline-none focus:border-[#087C4B]" /></label><p className="mt-2 text-[11px] text-[#69766F]">{filteredReceipts.length} résultat(s) sur {receipts.length} quittance(s).</p></div>
        <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white shadow-xs">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F9F7] border-b border-[#E3EAE5] text-[#69766F] uppercase text-[10px] tracking-wider font-semibold">
                <tr>
                  <th className="p-3.5">Numéro Reçu</th>
                  <th className="p-3.5">Élève</th>
                  <th className="p-3.5">Montant</th>
                  <th className="p-3.5">Mode</th>
                  <th className="p-3.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3EAE5]">
                {filteredReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-[#69766F]">
                      {loading ? 'Chargement...' : 'Aucun paiement enregistré.'}
                    </td>
                  </tr>
                ) : (
                  filteredReceipts.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#F7F9F7]/50 font-mono text-[11px]">
                      <td className="p-3.5 font-bold text-[#087C4B]">{rec.receiptNumber || rec.id}</td>
                      <td className="p-3.5 font-sans font-semibold text-[#17251D]">{rec.studentName || '—'}</td>
                      <td className="p-3.5 font-bold text-sm text-[#087C4B]">{rec.amount} {rec.currency || 'HTG'}</td>
                      <td className="p-3.5 font-sans">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00B96B]/15 text-[#087C4B]">
                          CASH
                        </span>
                      </td>
                      <td className="p-3.5 text-[#69766F]">
                        {rec.createdAt ? new Date(rec.createdAt).toLocaleDateString('fr-FR') : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-[#E3EAE5] md:hidden">
            {filteredReceipts.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#69766F]">{loading ? 'Chargement...' : 'Aucun paiement enregistré.'}</p>
            ) : filteredReceipts.map((rec) => (
              <article key={rec.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all font-mono text-xs font-bold text-[#087C4B]">{rec.receiptNumber || rec.id}</p>
                    <p className="mt-1 text-sm font-semibold text-[#17251D]">{rec.studentName || '—'}</p>
                  </div>
                  <strong className="shrink-0 text-sm tabular-nums text-[#087C4B]">{rec.amount} {rec.currency || 'HTG'}</strong>
                </div>
                <div className="flex items-center justify-between border-t border-[#F1F6F2] pt-2 text-xs text-[#69766F]">
                  <span className="rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]">CASH</span>
                  <time>{rec.createdAt ? new Date(rec.createdAt).toLocaleDateString('fr-FR') : '—'}</time>
                </div>
              </article>
            ))}
          </div>
        </div>
        {canManageCash && <section className="space-y-3 rounded-xl border border-[#E3EAE5] bg-white p-4">
          <div><h3 className="text-sm font-bold text-[#17251D]">Remboursements en espèces</h3><p className="mt-1 text-[11px] text-[#69766F]">Un remboursement conserve le paiement initial, restaure le solde de la facture et génère une écriture comptable inverse. Une session de caisse ouverte est obligatoire.</p></div>
          <form onSubmit={handleRefund} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold text-[#34443A] sm:col-span-2">Paiement d’origine
              <select required value={selectedRefundPaymentId} onChange={(event) => { setSelectedRefundPaymentId(event.target.value); setRefundAmount(''); }} className="min-h-11 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm">
                <option value="">Choisir un paiement...</option>
                {paymentRows.map((payment) => {
                  const refunded = refundRows.filter((refund) => refund.paymentId === payment.id).reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
                  const remaining = Number(payment.amountReceived || 0) - refunded;
                  return remaining > 0 ? <option key={payment.id} value={payment.id}>{payment.receiptNumber} — {payment.studentFirstName} {payment.studentLastName} — {remaining.toFixed(2)} {payment.currency || 'HTG'} remboursable(s)</option> : null;
                })}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-[#34443A]">Montant à rembourser
              <input required type="number" min="0.01" step="0.01" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} className="min-h-11 w-full rounded-lg border border-[#E3EAE5] px-3 text-sm" />
            </label>
            <label className="space-y-1 text-xs font-semibold text-[#34443A]">Session de caisse de sortie
              <select required value={selectedCashSessionId} onChange={(event) => setSelectedCashSessionId(event.target.value)} className="min-h-11 w-full rounded-lg border border-[#E3EAE5] bg-white px-3 text-sm">
                <option value="">Choisir une session ouverte...</option>
                {cashSessions.filter((session) => session.status === 'OPEN').map((session) => <option key={session.id} value={session.id}>{session.registerName} — {Number(session.theoreticalBalance).toFixed(2)} {session.registerCurrency || 'HTG'}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-[#34443A] sm:col-span-2">Motif obligatoire
              <textarea required maxLength={500} rows={2} value={refundReason} onChange={(event) => setRefundReason(event.target.value)} className="w-full rounded-lg border border-[#E3EAE5] px-3 py-2 text-sm" placeholder="Expliquez la raison du remboursement..." />
            </label>
            <div className="sm:col-span-2 flex justify-end"><button type="submit" disabled={refundSaving || !selectedRefundPaymentId || !selectedCashSessionId} className="min-h-10 rounded-lg bg-[#087C4B] px-4 text-xs font-bold text-white disabled:opacity-50">{refundSaving ? 'Traitement...' : 'Enregistrer le remboursement'}</button></div>
          </form>
          <div className="border-t border-[#E3EAE5] pt-3"><h4 className="text-xs font-bold text-[#17251D]">Historique des remboursements</h4>
            {refundRows.length ? <div className="mt-2 divide-y divide-[#E3EAE5]">{refundRows.map((refund) => <div key={refund.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs"><div><strong className="text-[#087C4B]">{refund.refundNumber || refund.id}</strong><p className="text-[11px] text-[#69766F]">{refund.receiptNumber} · {refund.reason}</p></div><strong>{Number(refund.amount).toFixed(2)} {refund.currency}</strong></div>)}</div> : <p className="mt-2 text-xs text-[#69766F]">Aucun remboursement enregistré.</p>}
          </div>
        </section>}
        </div>
      )}
    </div>
  );
};

export default CashFinance;
