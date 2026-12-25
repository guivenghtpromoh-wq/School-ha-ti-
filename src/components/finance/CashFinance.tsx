import React, { useState, useEffect, useMemo, useRef } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import { Banknote, Receipt, Plus, Printer, CheckCircle2, History } from 'lucide-react';

const fetchAllFinancePages = async <T,>(path: string): Promise<T[]> => {
  const rows: T[] = [];
  let page = 1;
  while (page <= 10000) {
    const response = await apiFetch<any>(`${path}?limit=100&page=${page}&paginated=true`);
    if (Array.isArray(response)) return page === 1 ? response : rows.concat(response);
    const pageRows = Array.isArray(response?.data) ? response.data as T[] : [];
    rows.push(...pageRows);
    if (!response?.pagination?.hasMore) return rows;
    if (pageRows.length === 0) throw new Error('La pagination financière a renvoyé une page vide avant la fin des résultats.');
    page += 1;
  }
  throw new Error('Le nombre de pages financières dépasse la limite de sécurité.');
};

export const CashFinance: React.FC = () => {
  const { showToast } = useToast();
  const { user, organization } = useAuth();
  const paymentAttemptKey = useRef<{ key: string; payload: string } | null>(null);
  const refundAttemptKey = useRef<{ key: string; payload: string } | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const financeStaff = user?.role === 'DIRECTION' || user?.role === 'COMPTABILITE';
  const canReadInvoices = !financeStaff || permissions.includes('finance.invoices.read');
  const canReadCash = !financeStaff || permissions.includes('finance.cash.read');
  const canReadCashOperations = financeStaff && permissions.includes('finance.cash.read');
  const canManageCash = financeStaff && permissions.includes('finance.payments.manage') && permissions.includes('finance.invoices.read');
  const canManageSessions = financeStaff && permissions.includes('finance.cash.manage') && permissions.includes('finance.cash.read');
  const canManageInstallments = financeStaff && permissions.includes('finance.invoices.manage') && permissions.includes('finance.invoices.read');
  const isFinanceStaffView = financeStaff && permissions.some((permission) => permission.startsWith('finance.'));
  const isDirectorFinanceView = user?.role === 'DIRECTION' && isFinanceStaffView;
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
  const [selectedRefundCashSessionId, setSelectedRefundCashSessionId] = useState('');
  const [openingRegisterId, setOpeningRegisterId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0.00');
  const [closingSessionId, setClosingSessionId] = useState('');
  const [actualCashBalance, setActualCashBalance] = useState('');
  const [cashSessionSaving, setCashSessionSaving] = useState(false);
  const [loading, setLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<'COUNTER' | 'HISTORY'>('COUNTER');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [cashAmount, setCashAmount] = useState<number>(0);
  const [payerName, setPayerName] = useState('');
  const [processing, setProcessing] = useState(false);

  const [lastReceipt, setLastReceipt] = useState<any | null>(null);
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [receiptSearch, setReceiptSearch] = useState('');
  const [showInstallmentSetup, setShowInstallmentSetup] = useState(false);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [financeClasses, setFinanceClasses] = useState<any[]>([]);
  const [enrolledStudentsCount, setEnrolledStudentsCount] = useState(0);
  const [installments, setInstallments] = useState<any[]>([]);
  const [installmentForm, setInstallmentForm] = useState({ academicYearId: '', classId: '', installmentNumber: '1', amount: '', currency: 'HTG', dueDate: '', requiredForReportCard: true });
  const [savingInstallment, setSavingInstallment] = useState(false);
  const [editingInstallmentId, setEditingInstallmentId] = useState<string | null>(null);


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
  const selectedRefundPayment = paymentRows.find((payment) => payment.id === selectedRefundPaymentId);
  const refundedForSelectedPayment = selectedRefundPayment
    ? refundRows.filter((refund) => refund.paymentId === selectedRefundPayment.id).reduce((sum, refund) => sum + Number(refund.amount || 0), 0)
    : 0;
  const remainingRefundableAmount = selectedRefundPayment
    ? Math.max(0, Number(selectedRefundPayment.amountReceived || 0) - refundedForSelectedPayment)
    : 0;
  const paymentCurrency = selectedInvoice?.currency || 'HTG';
  const selectedOpenBalance = selectedInvoice ? Number(selectedInvoice.balance ?? selectedInvoice.amount) : 0;
  const installmentAmount = Number(installmentForm.amount) || 0;
  const selectedClassCount = Number(financeClasses.find((item) => item.id === installmentForm.classId)?.enrolledCount || 0);
  const installmentEstimatedTotal = installmentAmount * selectedClassCount;

  const loadData = async () => {
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        canReadInvoices ? fetchAllFinancePages<any>('/finance/invoices') : Promise.resolve([]),
        canReadCash ? fetchAllFinancePages<any>('/finance/receipts') : Promise.resolve([]),
        canReadCashOperations ? apiFetch<any[]>('/finance/registers') : Promise.resolve([]),
        canReadCashOperations ? apiFetch<any[]>('/finance/sessions') : Promise.resolve([]),
        canReadCash ? fetchAllFinancePages<any>('/finance/payments') : Promise.resolve([]),
        canReadCashOperations ? fetchAllFinancePages<any>('/finance/refunds') : Promise.resolve([]),
      ]);
      const failures: string[] = [];
      const readResult = <T,>(index: number, fallback: T): T => {
        const result = results[index];
        if (result.status === 'fulfilled') return result.value as T;
        failures.push(result.reason?.message || 'Une partie des données financières n’a pas pu être chargée.');
        return fallback;
      };
      const invRes = readResult<any[]>(0, []);
      const recRes = readResult<any[]>(1, []);
      const registerRows = readResult<any[]>(2, []);
      const sessionRows = readResult<any[]>(3, []);
      const paymentData = readResult<any[]>(4, []);
      const refundData = readResult<any[]>(5, []);
      setInvoices(invRes || []);
      setReceipts(recRes || []);
      setPaymentRows(Array.isArray(paymentData) ? paymentData : []);
      setRefundRows(Array.isArray(refundData) ? refundData : []);
      setCashRegisters(Array.isArray(registerRows) ? registerRows : []);
      setCashSessions(Array.isArray(sessionRows) ? sessionRows : []);
      if (failures.length) showToast(failures.join(' '), 'error');
      const openRows = (Array.isArray(sessionRows) ? sessionRows : []).filter((session: any) => session.status === 'OPEN');
      setSelectedCashSessionId((current) => openRows.some((session: any) => session.id === current) ? current : (openRows[0]?.id || ''));
      setOpeningRegisterId((current) => current || (Array.isArray(registerRows) ? registerRows.find((register: any) => !register.isOpen)?.id : '') || '');
      if (isDirectorFinanceView && permissions.includes('finance.invoices.read')) {
        const [feeResult, contextResult] = await Promise.allSettled([
          apiFetch<any[]>('/finance/installments'),
          apiFetch<{ academicYears?: any[]; classes?: any[]; enrolledStudentsCount?: number; currency?: string }>('/finance/installment-context'),
        ]);
        if (feeResult.status === 'fulfilled') setInstallments(feeResult.value || []);
        else showToast(feeResult.reason?.message || 'Impossible de charger les versements.', 'error');
        if (contextResult.status === 'fulfilled') {
          const context = contextResult.value;
          const yearRows = Array.isArray(context.academicYears) ? context.academicYears : [];
          setAcademicYears(yearRows);
          setFinanceClasses(Array.isArray(context.classes) ? context.classes : []);
          setEnrolledStudentsCount(Number(context.enrolledStudentsCount || 0));
          const current = yearRows.find((year: any) => year.isCurrent) || yearRows[0];
          if (current) setInstallmentForm((previous) => ({
            ...previous,
            academicYearId: previous.academicYearId || current.id,
            currency: previous.amount || previous.dueDate ? previous.currency : (context.currency === 'USD' ? 'USD' : 'HTG'),
          }));
        } else showToast(contextResult.reason?.message || 'Impossible de charger le contexte des versements.', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du chargement des données financières.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => setPermissions(Array.isArray(data.permissions) ? data.permissions : []))
      .catch(() => setPermissions([]));
  }, []);

  useEffect(() => {
    const schoolCurrency = organization?.currency === 'USD' ? 'USD' : 'HTG';
    setInstallmentForm(current => current.amount || current.dueDate ? current : { ...current, currency: schoolCurrency });
  }, [organization?.currency]);

  useEffect(() => {
    void loadData();
  }, [canManageCash, isDirectorFinanceView, permissions]);

  useEffect(() => {
    if (!selectedCashSessionId || !selectedInvoice) return;
    const selectedSession = cashSessions.find(session => session.id === selectedCashSessionId);
    if (selectedSession && (selectedSession.registerCurrency || 'HTG') !== paymentCurrency) {
      setSelectedCashSessionId('');
    }
  }, [selectedInvoiceId, selectedCashSessionId, selectedInvoice, cashSessions, paymentCurrency]);

  const handleCashPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoiceId || payerName.trim().length < 2 || cashAmount <= 0 || cashAmount > selectedOpenBalance) {
      showToast('Sélectionnez une facture et indiquez un montant positif qui ne dépasse pas le solde restant.', 'error');
      return;
    }

    setProcessing(true);
    try {
      const paymentPayload = {
        invoiceId: selectedInvoiceId,
        payerName: payerName.trim(),
        amountReceived: cashAmount,
        ...(selectedCashSessionId ? { cashSessionId: selectedCashSessionId } : {}),
      };
      const payloadFingerprint = JSON.stringify(paymentPayload);
      const idempotencyKey = paymentAttemptKey.current?.payload === payloadFingerprint
        ? paymentAttemptKey.current.key
        : `cash-payment-${crypto.randomUUID()}`;
      paymentAttemptKey.current = { key: idempotencyKey, payload: payloadFingerprint };
      const res = await apiFetch<any>('/finance/payments', {
        method: 'POST',
        body: JSON.stringify({ ...paymentPayload, idempotencyKey }),
      });
      const receipt = res?.receiptNumber
        ? await apiFetch<any>('/finance/receipts/' + encodeURIComponent(res.receiptNumber))
        : null;
      showToast('Encaissement en espèces enregistré et quittance générée.', 'success');
      setLastReceipt(receipt);
      paymentAttemptKey.current = null;
      setCashAmount(0);
      setPayerName('');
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
    const refundSession = cashSessions.find((session) => session.id === selectedRefundCashSessionId && session.status === 'OPEN');
    if (!payment || !Number.isFinite(amount) || amount <= 0 || amount > remainingRefundableAmount || !refundReason.trim() || !refundSession) {
      showToast('Sélectionnez un paiement, un montant inférieur au solde remboursable, une session ouverte et un motif.', 'error');
      return;
    }
    if ((refundSession.registerCurrency || 'HTG') !== (payment.currency || 'HTG')) {
      showToast('La devise de la session de caisse doit correspondre à celle du paiement.', 'error');
      return;
    }
    setRefundSaving(true);
    try {
      const refundPayload = { amount, reason: refundReason.trim(), cashSessionId: selectedRefundCashSessionId };
      const payloadFingerprint = JSON.stringify({ paymentId: payment.id, ...refundPayload });
      const idempotencyKey = refundAttemptKey.current?.payload === payloadFingerprint
        ? refundAttemptKey.current.key
        : `refund-${crypto.randomUUID()}`;
      refundAttemptKey.current = { key: idempotencyKey, payload: payloadFingerprint };
      await apiFetch<any>('/finance/payments/' + encodeURIComponent(payment.id) + '/refund', {
        method: 'POST',
        body: JSON.stringify({ ...refundPayload, idempotencyKey }),
      });
      showToast('Remboursement enregistré avec son écriture comptable inverse.', 'success');
      setRefundAmount('');
      setRefundReason('');
      setSelectedRefundPaymentId('');
      setSelectedRefundCashSessionId('');
      refundAttemptKey.current = null;
      await loadData();
    } catch (error: any) {
      showToast(error.message || 'Impossible d’enregistrer le remboursement.', 'error');
    } finally { setRefundSaving(false); }
  };

  const createInstallment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!installmentForm.academicYearId || !installmentForm.classId || !installmentForm.amount || !installmentForm.dueDate) {
      showToast('Complétez tous les champs du versement.', 'error'); return;
    }
    setSavingInstallment(true);
    try {
      if (editingInstallmentId) {
        await apiFetch<any>('/finance/installments/' + encodeURIComponent(editingInstallmentId), {
          method: 'PUT',
          body: JSON.stringify({ amount: Number(installmentForm.amount), dueDate: installmentForm.dueDate, requiredForReportCard: installmentForm.requiredForReportCard }),
        });
        showToast('Montant du versement mis à jour. Les paiements déjà encaissés sont conservés.', 'success');
        setEditingInstallmentId(null);
        setInstallmentForm((previous) => ({ ...previous, amount: '', dueDate: '' }));
      } else {
        const result = await apiFetch<any>('/finance/installments', {
          method: 'POST',
          body: JSON.stringify({
            ...installmentForm,
            installmentNumber: Number(installmentForm.installmentNumber),
            amount: Number(installmentForm.amount),
          }),
        });
        showToast('Versement créé et factures générées pour ' + result.assignedStudents + ' élèves.', 'success');
        setInstallmentForm((previous) => ({ ...previous, amount: '', dueDate: '', installmentNumber: String(Math.min(3, Number(previous.installmentNumber) + 1)) }));
      }
      await loadData();
    } catch (error: any) { showToast(error.message || 'Impossible d’enregistrer le versement.', 'error'); }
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
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">{canManageCash?'Gestion financière':isFinanceStaffView?'Consultation financière':'Espace famille'}</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">{canManageCash ? 'Caisse & finances scolaires' : isFinanceStaffView ? 'Consultation financière' : 'Mes frais de scolarité'}</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">{canManageCash ? 'Encaissements en espèces, suivi des factures et consultation des quittances.' : isFinanceStaffView ? 'Consultez les données financières autorisées par vos habilitations.' : 'Consultez les factures et les reçus de paiement de votre famille.'}</p></div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <button type="button" onClick={loadData} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/30 px-3 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-50"><History className={`h-4 w-4 ${loading?'animate-spin':''}`}/>Actualiser</button>
          <button
            onClick={() => setActiveTab('COUNTER')}
            className={`min-h-10 rounded-lg px-3 py-2 transition cursor-pointer ${
              activeTab === 'COUNTER' ? 'bg-[#0B3D2E] text-white' : 'bg-white border border-[#E8ECEA] text-[#69736D]'
            }`}
          >
            {canManageCash ? 'Guichet Encaissement' : (user?.role === 'PARENT' ? 'Mes factures' : 'Factures')}
          </button>
          {canManageInstallments && <button type="button" onClick={() => setShowInstallmentSetup((value) => !value)} className="min-h-10 rounded-lg border border-white/30 px-3 py-2 text-white hover:bg-white/10">{showInstallmentSetup ? 'Fermer les versements' : 'Configurer les versements'}</button>}
          {(!financeStaff || canReadCash) && <button
            onClick={() => setActiveTab('HISTORY')}
            className={`min-h-10 rounded-lg px-3 py-2 transition cursor-pointer ${
              activeTab === 'HISTORY' ? 'bg-[#0B3D2E] text-white' : 'bg-white border border-[#E8ECEA] text-[#69736D]'
            }`}
          >
            {user?.role === 'PARENT' ? 'Mes reçus' : `Historique des reçus (${receipts.length})`}
          </button>}
        </div>
      </header>

      {showInstallmentSetup && canManageInstallments && (
        <section className="rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5 space-y-4">
          <div><h3 className="text-sm font-bold text-[#14251C]">{editingInstallmentId ? 'Modifier un versement configuré' : 'Configurer les trois versements d’une classe'}</h3><p className="mt-1 text-xs text-[#69736D]">Chaque versement est propre à une classe et à une année scolaire. Les élèves inscrits dans cette classe reçoivent automatiquement leur facture.</p></div>
          <form onSubmit={createInstallment} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs font-semibold text-[#46534B]">Année scolaire<select required disabled={Boolean(editingInstallmentId)} value={installmentForm.academicYearId} onChange={(event) => setInstallmentForm({ ...installmentForm, academicYearId: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="">Choisir une année</option>{academicYears.map((year) => <option key={year.id} value={year.id}>{year.name}{year.isCurrent ? ' — en cours' : ''}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#46534B]">Classe<select required disabled={Boolean(editingInstallmentId)} value={installmentForm.classId} onChange={(event) => setInstallmentForm({ ...installmentForm, classId: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="">Choisir une classe</option>{financeClasses.map((item) => <option key={item.id} value={item.id}>{item.name} — {item.level}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#46534B]">Versement<select required disabled={Boolean(editingInstallmentId)} value={installmentForm.installmentNumber} onChange={(event) => setInstallmentForm({ ...installmentForm, installmentNumber: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="1">Premier versement</option><option value="2">Deuxième versement</option><option value="3">Troisième versement</option></select></label>
            <label className="text-xs font-semibold text-[#46534B]">Montant<input required type="number" min="0.01" step="0.01" value={installmentForm.amount} onChange={(event) => setInstallmentForm({ ...installmentForm, amount: event.target.value })} placeholder="50.00" className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/></label>
            <label className="text-xs font-semibold text-[#46534B]">Devise<select disabled={Boolean(editingInstallmentId)} value={installmentForm.currency} onChange={(event) => setInstallmentForm({ ...installmentForm, currency: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"><option value="USD">Dollar américain (USD)</option><option value="HTG">Gourde (HTG)</option></select></label>
            <label className="text-xs font-semibold text-[#46534B]">Date limite<input required type="date" value={installmentForm.dueDate} onChange={(event) => setInstallmentForm({ ...installmentForm, dueDate: event.target.value })} className="mt-1 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm"/></label>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#46534B] sm:col-span-2"><input type="checkbox" checked={installmentForm.requiredForReportCard} onChange={(event) => setInstallmentForm({ ...installmentForm, requiredForReportCard: event.target.checked })}/> Ce versement doit être intégralement payé pour débloquer le bulletin.</label>
            <div className="sm:col-span-2 rounded-xl border border-[#DCE8DF] bg-[#F3F8F4] p-3">
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div><p className="text-[10px] text-[#69736D]">Élèves concernés</p><p className="mt-1 font-bold tabular-nums text-[#14251C]">{selectedClassCount}</p></div>
                <div><p className="text-[10px] text-[#69736D]">Par élève</p><p className="mt-1 font-bold tabular-nums text-[#14251C]">{installmentAmount.toFixed(2)} {installmentForm.currency}</p></div>
                <div><p className="text-[10px] text-[#69736D]">Total estimé</p><p className="mt-1 font-bold tabular-nums text-[#0B3D2E]">{installmentEstimatedTotal.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {installmentForm.currency}</p></div>
              </div>
              <p className="mt-2 text-[10px] leading-4 text-[#69736D]">{selectedClassCount === 0 ? 'Aucun élève dans cette classe pour le moment. Le versement sera automatiquement appliqué aux prochains élèves inscrits.' : 'Estimation calculée sur les élèves actuellement inscrits dans cette classe.'}</p>
            </div>
            <button type="submit" disabled={savingInstallment || !academicYears.length || !financeClasses.length || !installmentForm.classId} className="min-h-11 rounded-lg bg-[#0B3D2E] px-4 text-xs font-bold text-white disabled:opacity-50">{savingInstallment ? 'Enregistrement…' : editingInstallmentId ? 'Enregistrer les modifications' : 'Créer le versement et les factures'}</button>
            {editingInstallmentId && <button type="button" onClick={() => { setEditingInstallmentId(null); setInstallmentForm((previous) => ({ ...previous, amount: '', dueDate: '' })); }} className="min-h-11 rounded-lg border border-[#D8E1DA] px-4 text-xs font-semibold text-[#46534B]">Annuler la modification</button>}
          </form>
          <div className="space-y-2"><h4 className="text-xs font-bold text-[#14251C]">Versements configurés</h4>{installments.length ? installments.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E8ECEA] p-3 text-xs"><div><p className="font-semibold text-[#14251C]">{item.name}</p><p className="text-[#69736D]">{item.className} · {item.assignedStudents} élèves · échéance {item.dueDate} · {item.requiredForReportCard ? 'Bloque le bulletin' : 'Non bloquant'}</p></div><div className="flex items-center gap-3"><strong className="text-[#0B3D2E]">{Number(item.amount).toFixed(2)} {item.currency}</strong><button type="button" onClick={() => { setEditingInstallmentId(item.id); setInstallmentForm({ academicYearId: item.academicYearId, classId: item.classId, installmentNumber: String(item.installmentNumber), amount: String(item.amount), currency: item.currency, dueDate: item.dueDate, requiredForReportCard: Boolean(item.requiredForReportCard) }); }} className="min-h-9 rounded-md border border-[#D8E1DA] px-3 font-semibold text-[#34423A]">Modifier</button></div></div>) : <p className="text-xs text-[#69736D]">Aucun versement configuré.</p>}</div>
        </section>
      )}
      {canReadCashOperations && (
        <section className="space-y-4 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
          <div><h3 className="text-sm font-bold text-[#14251C]">Sessions de caisse</h3><p className="mt-1 text-xs text-[#69736D]">Ouverture, suivi du solde théorique et clôture après comptage physique.</p></div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {canManageSessions && <form onSubmit={openCashSession} className="space-y-3 rounded-lg border border-[#E8ECEA] bg-[#F8FAF8] p-3">
              <h4 className="text-xs font-bold text-[#14251C]">Ouvrir une session</h4>
              <label className="block text-xs font-semibold text-[#46534B]">Caisse
                <select required value={openingRegisterId} onChange={(event) => setOpeningRegisterId(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
                  <option value="">Choisir une caisse disponible</option>
                  {cashRegisters.filter((register) => !register.isOpen).map((register) => <option key={register.id} value={register.id}>{register.name} — {register.currency || 'HTG'}</option>)}
                </select>
              </label>
              <label className="block text-xs font-semibold text-[#46534B]">Solde initial
                <input type="number" min="0" step="0.01" required value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm" />
              </label>
              <button type="submit" disabled={cashSessionSaving || !openingRegisterId} className="min-h-10 rounded-lg bg-[#0B3D2E] px-4 text-xs font-bold text-white disabled:opacity-50">{cashSessionSaving ? 'Traitement…' : 'Ouvrir la caisse'}</button>
              {!cashRegisters.length && <p className="text-xs text-[#69736D]">Aucune caisse n’est configurée pour cet établissement.</p>}
            </form>}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-[#14251C]">Sessions ouvertes</h4>
              {cashSessions.filter((session) => session.status === 'OPEN').map((session) => (
                <div key={session.id} className="space-y-2 rounded-lg border border-[#E8ECEA] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div><p className="font-semibold text-[#14251C]">{session.registerName}</p><p className="text-[#69736D]">Ouverte le {new Date(session.openedAt).toLocaleString('fr-FR')}</p></div>
                    <strong className="tabular-nums text-[#0B3D2E]">{Number(session.theoreticalBalance).toFixed(2)} {session.registerCurrency || 'HTG'}</strong>
                  </div>
                  {canManageSessions && (closingSessionId === session.id ? (
                    <form onSubmit={(event) => { event.preventDefault(); void closeCashSession(session.id); }} className="flex flex-col gap-2 sm:flex-row">
                      <input type="number" min="0" step="0.01" required value={actualCashBalance} onChange={(event) => setActualCashBalance(event.target.value)} placeholder="Montant réellement compté" className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#D8E1DA] px-3 text-sm" />
                      <button type="submit" disabled={cashSessionSaving} className="min-h-10 rounded-lg border border-[#0B3D2E] px-3 text-xs font-semibold text-[#0B3D2E] disabled:opacity-50">Confirmer clôture</button>
                      <button type="button" onClick={() => { setClosingSessionId(''); setActualCashBalance(''); }} className="min-h-10 rounded-lg border border-[#D8E1DA] px-3 text-xs">Annuler</button>
                    </form>
                  ) : <button type="button" onClick={() => setClosingSessionId(session.id)} className="min-h-9 rounded-lg border border-[#D8E1DA] px-3 text-xs font-semibold text-[#34423A]">Clôturer après comptage</button>)}
                </div>
              ))}
              {!cashSessions.some((session) => session.status === 'OPEN') && <p className="rounded-lg bg-[#F8FAF8] p-3 text-xs text-[#69736D]">Aucune session de caisse ouverte.</p>}
            </div>
          </div>
          {cashSessions.some((session) => session.status === 'CLOSED') && <details className="text-xs">
            <summary className="cursor-pointer font-semibold text-[#46534B]">Afficher les dernières clôtures</summary>
            <div className="mt-2 space-y-2">{cashSessions.filter((session) => session.status === 'CLOSED').slice(0, 5).map((session) => <div key={session.id} className="flex flex-wrap justify-between gap-2 border-b border-[#EEF1EE] py-2"><span>{session.registerName} · {new Date(session.closedAt).toLocaleString('fr-FR')}</span><span>Écart : {Number(session.variance || 0).toFixed(2)}</span></div>)}</div>
          </details>}
        </section>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Factures non soldées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B3D2E]">{canReadInvoices ? openInvoices.length : '—'}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-[11px] font-semibold text-[#69736D]">Quittances enregistrées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B3D2E]">{canReadCash ? receipts.length : '—'}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-[11px] font-semibold text-[#69736D]">Solde facturé restant</p><p className="mt-2 text-xl font-bold tabular-nums text-[#0B3D2E]">{canReadInvoices ? (Object.entries(openBalanceByCurrency).map(([currency, amount]) => `${Number(amount).toLocaleString('fr-FR')} ${currency}`).join(' · ') || '0.00') : '—'}</p></div>
      </div>

      {activeTab === 'COUNTER' ? (
        canManageCash ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Payment form */}
          <div className="bg-white p-6 rounded-2xl border border-[#E8ECEA] shadow-xs space-y-4">
            <div className="flex items-center gap-3 pb-3 border-b border-[#E8ECEA]">
              <div className="w-10 h-10 rounded-xl bg-[#18A66A]/20 text-[#0B3D2E] flex items-center justify-center font-bold">
                <Banknote className="w-5 h-5 text-[#18A66A]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0A0A0A]">Encaissement en espèces</h3>
                <p className="text-xs text-[#69736D]">Paiement physique immédiat avec quittance</p>
              </div>
            </div>

            <form onSubmit={handleCashPayment} className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                  Facture scolaire / Frais d'inscription *
                </label>
                <input type="search" value={invoiceSearch} onChange={(e)=>setInvoiceSearch(e.target.value)} placeholder="Filtrer par élève ou facture…" className="mb-2 min-h-10 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" />
                <select
                  required
                  value={selectedInvoiceId}
                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  className="min-h-11 w-full px-3 py-2.5 border border-[#E8ECEA] rounded-xl text-sm focus:border-[#18A66A] focus:outline-none"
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

              {selectedInvoice && <div className="rounded-xl border border-[#E3EAE5] bg-[#F8FAF8] p-3">
                <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold text-[#14251C]">{selectedInvoice.studentFirstName} {selectedInvoice.studentLastName}</p><p className="mt-1 text-[11px] text-[#69736D]">{selectedInvoice.studentMatricule || 'Matricule non renseigné'} · {selectedInvoice.className || 'Classe non renseignée'}</p><p className="mt-1 text-xs text-[#46534B]">{selectedInvoice.title}</p></div><span className="rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]">{selectedInvoice.status}</span></div>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#E3EAE5] pt-3 text-xs"><div><p className="text-[#69736D]">Montant initial</p><p className="mt-1 font-semibold text-[#14251C]">{Number(selectedInvoice.amount).toFixed(2)} {paymentCurrency}</p></div><div><p className="text-[#69736D]">Solde restant</p><p className="mt-1 font-bold text-[#0B3D2E]">{selectedOpenBalance.toFixed(2)} {paymentCurrency}</p></div><div className="col-span-2"><p className="text-[#69736D]">Date limite</p><p className="mt-1 font-semibold text-[#14251C]">{selectedInvoice.dueDate ? new Date(selectedInvoice.dueDate).toLocaleDateString('fr-FR') : 'Non renseignée'}</p></div></div>
              </div>}

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Session de caisse (facultatif)</label>
                <select value={selectedCashSessionId} onChange={(event) => setSelectedCashSessionId(event.target.value)} className="min-h-11 w-full rounded-xl border border-[#E8ECEA] px-3 text-sm focus:border-[#18A66A] focus:outline-none">
                  <option value="">Ne pas rattacher à une session</option>
                  {cashSessions.filter((session) => session.status === 'OPEN' && (!selectedInvoice || (session.registerCurrency || 'HTG') === paymentCurrency)).map((session) => <option key={session.id} value={session.id}>{session.registerName} — solde théorique {Number(session.theoreticalBalance).toFixed(2)} {session.registerCurrency || 'HTG'}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">Nom complet du payeur *</label>
                <input type="text" required minLength={2} maxLength={160} autoComplete="name" value={payerName} onChange={(event) => setPayerName(event.target.value)} placeholder="Nom de la personne qui effectue le paiement" className="min-h-11 w-full rounded-xl border border-[#E8ECEA] px-3 py-2.5 text-sm focus:border-[#18A66A] focus:outline-none" />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#0A0A0A] mb-1">
                  Montant en espèces encaissé ({paymentCurrency}) *
                </label>
                <input
                  type="number"
                  min={0.01}
                  max={selectedInvoice ? selectedOpenBalance : undefined}
                  step="0.01"
                  required
                  placeholder="ex: 50.00"
                  value={cashAmount || ''}
                  onChange={(e) => setCashAmount(parseFloat(e.target.value) || 0)}
                  className="min-h-12 w-full px-3.5 py-3 border border-[#E8ECEA] rounded-xl text-base font-mono font-bold text-[#0B3D2E] focus:border-[#18A66A] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={processing || !selectedInvoice || cashAmount <= 0 || cashAmount > selectedOpenBalance}
                className="min-h-12 w-full py-3 rounded-xl bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-sm font-bold transition disabled:opacity-50 cursor-pointer shadow-none flex items-center justify-center gap-2"
              >
                <Banknote className="w-4 h-4" />
                <span>{processing ? 'Validation du paiement...' : 'Encaisser et émettre le reçu'}</span>
              </button>
            </form>
          </div>

          {/* Last receipt view */}
          <div className="bg-white p-6 rounded-2xl border border-[#E8ECEA] shadow-xs flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-[#E8ECEA]">
                <div className="flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-[#18A66A]" />
                  <h3 className="text-sm font-bold text-[#0A0A0A]">Dernier Reçu Généré</h3>
                </div>
                {lastReceipt && (
                  <button
                    onClick={handlePrintReceipt}
                    className="p-1.5 rounded-lg border border-[#E8ECEA] hover:bg-[#F7F8F7] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#0B3D2E]" /> Imprimer
                  </button>
                )}
              </div>

              {lastReceipt ? (
                <article id="school-haiti-receipt-print" className="school-receipt-document mx-auto w-full max-w-[760px] border border-[#CBD5CE] bg-white p-6 text-[#17251D] sm:p-8">
                  <header className="flex flex-col gap-4 border-b-2 border-[#173F30] pb-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#617168]">Établissement scolaire</p>
                      <h4 className="mt-1 text-xl font-bold tracking-tight text-[#173F30]">{lastReceipt.organizationName || 'Établissement scolaire'}</h4>
                      {lastReceipt.organizationAddress && <p className="mt-2 text-xs leading-5 text-[#526158]">{lastReceipt.organizationAddress}</p>}
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#526158]">
                        {lastReceipt.organizationPhone && <span>Tél. : {lastReceipt.organizationPhone}</span>}
                        {lastReceipt.organizationEmail && <span>{lastReceipt.organizationEmail}</span>}
                      </div>
                    </div>
                    <div className="shrink-0 border border-[#AAB8AF] px-4 py-3 sm:min-w-[190px] sm:text-right">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#617168]">Reçu de paiement</p>
                      <p className="mt-1 text-base font-bold tabular-nums text-[#173F30]">{lastReceipt.receiptNumber || lastReceipt.id}</p>
                      <p className="mt-1 text-[11px] text-[#526158]">{lastReceipt.createdAt ? new Date(lastReceipt.createdAt).toLocaleString('fr-FR') : '—'}</p>
                    </div>
                  </header>

                  <section className="grid grid-cols-1 gap-x-8 gap-y-3 border-b border-[#D8E0DA] py-5 sm:grid-cols-2">
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718078]">Payeur</p><p className="mt-1 text-sm font-semibold">{lastReceipt.payerName || '—'}</p></div>
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718078]">Élève</p><p className="mt-1 text-sm font-semibold">{lastReceipt.studentName || '—'}</p></div>
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718078]">Matricule</p><p className="mt-1 text-sm font-medium tabular-nums">{lastReceipt.studentMatricule || '—'}</p></div>
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718078]">Classe</p><p className="mt-1 text-sm font-medium">{lastReceipt.className || '—'}</p></div>
                    <div><p className="text-[10px] font-semibold uppercase tracking-wide text-[#718078]">Mode de paiement</p><p className="mt-1 text-sm font-medium">{lastReceipt.paymentMethod === 'CASH' ? 'Espèces' : (lastReceipt.paymentMethod || '—')}</p></div>
                  </section>

                  <table className="mt-5 w-full border-collapse text-left text-xs">
                    <thead><tr className="border-y border-[#AAB8AF] bg-[#F2F5F2] text-[10px] uppercase tracking-wide text-[#405248]"><th className="px-3 py-3 font-bold">Désignation</th><th className="px-3 py-3 text-right font-bold">Montant</th><th className="px-3 py-3 text-right font-bold">Balance</th></tr></thead>
                    <tbody><tr className="border-b border-[#D8E0DA]"><td className="px-3 py-4 font-semibold">{lastReceipt.invoiceTitle || 'Versement scolaire'}</td><td className="px-3 py-4 text-right font-medium tabular-nums">{Number(lastReceipt.amount || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {lastReceipt.currency || 'HTG'}</td><td className="px-3 py-4 text-right font-medium tabular-nums">{Number(lastReceipt.balanceRemaining || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {lastReceipt.currency || 'HTG'}</td></tr></tbody>
                  </table>

                  <section className="ml-auto mt-5 grid max-w-sm grid-cols-2 gap-y-2 border-t border-[#AAB8AF] pt-4 text-xs">
                    <span className="text-[#617168]">Montant encaissé</span><strong className="text-right tabular-nums">{Number(lastReceipt.amount || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {lastReceipt.currency || 'HTG'}</strong>
                    <span className="text-[#617168]">Solde restant</span><strong className="text-right tabular-nums">{Number(lastReceipt.balanceRemaining || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {lastReceipt.currency || 'HTG'}</strong>
                  </section>

                  <footer className="mt-12 grid grid-cols-2 gap-8 text-center text-[11px]">
                    <div className="border-t border-[#87958C] pt-2"><p className="font-semibold">Signature du payeur</p></div>
                    <div className="border-t border-[#87958C] pt-2"><p className="font-semibold">Caissier / Caissière</p><p className="mt-1 text-[#617168]">{lastReceipt.cashierName || 'Signature et cachet'}</p></div>
                  </footer>
                  <p className="mt-6 border-t border-[#E0E6E1] pt-3 text-center text-[9px] text-[#718078]">Document généré par le système de gestion scolaire.</p>
                </article>
              ) : (
                <div className="py-12 text-center text-xs text-[#69736D]">
                  Aucun encaissement récent dans cette session.
                </div>
              )}
            </div>
          </div>
        </div>
        ) : !canReadInvoices ? (
        <div className="rounded-xl border border-dashed border-[#D8E1DA] bg-white p-8 text-center text-sm text-[#69736D]">
          Votre habilitation actuelle ne permet pas de consulter les factures de l’établissement.
        </div>
        ) : (
        <div className="space-y-4 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:p-5">
          <div><h3 className="text-sm font-bold text-[#14231D]">Factures scolaires</h3><p className="mt-1 text-[11px] text-[#69736D]">Consultez les montants et le statut de chaque facture.</p></div>
          <input type="search" value={invoiceSearch} onChange={event=>setInvoiceSearch(event.target.value)} placeholder="Rechercher une facture ou un élève…" className="min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" />
          {filteredInvoices.length ? filteredInvoices.map((invoice) => (
            <div key={invoice.id} className="flex flex-col gap-2 border-b border-[#E8ECEA] py-3 last:border-0 sm:flex-row sm:items-center sm:justify-between">
              <div><div className="text-xs font-semibold text-[#14231D]">{invoice.title}</div><div className="text-[11px] text-[#69736D]">{invoice.studentFirstName} {invoice.studentLastName} · {invoice.studentMatricule}</div></div>
              <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end"><div className="text-xs font-bold text-[#14231D]">{invoice.balance ?? invoice.amount} {invoice.currency || 'HTG'}</div><div className="rounded-md bg-[#F4F7F4] px-2 py-1 text-[10px] font-semibold text-[#69736D]">{invoice.status}</div></div>
            </div>
          )) : <p className="py-8 text-center text-xs text-[#69736D]">{loading?'Chargement…':invoices.length?'Aucune facture ne correspond à la recherche.':'Aucune facture disponible.'}</p>}
        </div>
      )) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-[#E3EAE5] bg-white p-3"><label className="block text-xs font-semibold text-[#46534B]">Rechercher une quittance<input type="search" value={receiptSearch} onChange={event=>setReceiptSearch(event.target.value)} placeholder="Numéro, élève ou montant…" className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" /></label><p className="mt-2 text-[11px] text-[#69736D]">{filteredReceipts.length} résultat(s) sur {receipts.length} quittance(s).</p></div>
        <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white shadow-xs">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F7F8F7] border-b border-[#E8ECEA] text-[#69736D] uppercase text-[10px] tracking-wider font-semibold">
                <tr>
                  <th className="p-3.5">Numéro Reçu</th>
                  <th className="p-3.5">Élève</th>
                  <th className="p-3.5">Montant</th>
                  <th className="p-3.5">Mode</th>
                  <th className="p-3.5">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8ECEA]">
                {filteredReceipts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-[#69736D]">
                      {loading ? 'Chargement...' : 'Aucun paiement enregistré.'}
                    </td>
                  </tr>
                ) : (
                  filteredReceipts.map((rec) => (
                    <tr key={rec.id} className="hover:bg-[#F7F8F7]/50 font-mono text-[11px]">
                      <td className="p-3.5 font-bold text-[#0B3D2E]">{rec.receiptNumber || rec.id}</td>
                      <td className="p-3.5 font-sans font-semibold text-[#0A0A0A]">{rec.studentName || '—'}</td>
                      <td className="p-3.5 font-bold text-sm text-[#0B3D2E]">{rec.amount} {rec.currency || 'HTG'}</td>
                      <td className="p-3.5 font-sans">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#18A66A]/15 text-[#0B3D2E]">
                          CASH
                        </span>
                      </td>
                      <td className="p-3.5 text-[#69736D]">
                        {rec.createdAt ? new Date(rec.createdAt).toLocaleDateString('fr-FR') : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="divide-y divide-[#E8ECEA] md:hidden">
            {filteredReceipts.length === 0 ? (
              <p className="p-8 text-center text-sm text-[#69736D]">{loading ? 'Chargement...' : 'Aucun paiement enregistré.'}</p>
            ) : filteredReceipts.map((rec) => (
              <article key={rec.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-all font-mono text-xs font-bold text-[#0B3D2E]">{rec.receiptNumber || rec.id}</p>
                    <p className="mt-1 text-sm font-semibold text-[#14231D]">{rec.studentName || '—'}</p>
                  </div>
                  <strong className="shrink-0 text-sm tabular-nums text-[#0B3D2E]">{rec.amount} {rec.currency || 'HTG'}</strong>
                </div>
                <div className="flex items-center justify-between border-t border-[#EDF0ED] pt-2 text-xs text-[#69736D]">
                  <span className="rounded-full bg-[#EAF7EF] px-2.5 py-1 text-[10px] font-semibold text-[#087C4B]">CASH</span>
                  <time>{rec.createdAt ? new Date(rec.createdAt).toLocaleDateString('fr-FR') : '—'}</time>
                </div>
              </article>
            ))}
          </div>
        </div>
        {canManageCash && canReadCashOperations && <section className="space-y-3 rounded-xl border border-[#E3EAE5] bg-white p-4">
          <div><h3 className="text-sm font-bold text-[#14231D]">Remboursements en espèces</h3><p className="mt-1 text-[11px] text-[#69736D]">Un remboursement conserve le paiement initial, restaure le solde de la facture et génère une écriture comptable inverse. Une session de caisse ouverte est obligatoire.</p></div>
          <form onSubmit={handleRefund} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-xs font-semibold text-[#46534B] sm:col-span-2">Paiement d’origine
              <select required value={selectedRefundPaymentId} onChange={(event) => { setSelectedRefundPaymentId(event.target.value); setRefundAmount(''); setSelectedRefundCashSessionId(''); }} className="min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
                <option value="">Choisir un paiement...</option>
                {paymentRows.map((payment) => {
                  const refunded = refundRows.filter((refund) => refund.paymentId === payment.id).reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
                  const remaining = Number(payment.amountReceived || 0) - refunded;
                  return remaining > 0 ? <option key={payment.id} value={payment.id}>{payment.receiptNumber} — {payment.studentFirstName} {payment.studentLastName} — {remaining.toFixed(2)} {payment.currency || 'HTG'} remboursable(s)</option> : null;
                })}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-[#46534B]">Montant à rembourser
              <input required type="number" min="0.01" max={remainingRefundableAmount || undefined} step="0.01" value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} disabled={!selectedRefundPaymentId || remainingRefundableAmount <= 0} className="min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm disabled:bg-[#F4F6F4]" />
            </label>
            <label className="space-y-1 text-xs font-semibold text-[#46534B]">Session de caisse de sortie
              <select required value={selectedRefundCashSessionId} onChange={(event) => setSelectedRefundCashSessionId(event.target.value)} className="min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm">
                <option value="">Choisir une session ouverte...</option>
                {cashSessions.filter((session) => session.status === 'OPEN' && (!selectedRefundPayment || (session.registerCurrency || 'HTG') === (selectedRefundPayment.currency || 'HTG'))).map((session) => <option key={session.id} value={session.id}>{session.registerName} — {Number(session.theoreticalBalance).toFixed(2)} {session.registerCurrency || 'HTG'}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-xs font-semibold text-[#46534B] sm:col-span-2">Motif obligatoire
              <textarea required maxLength={500} rows={2} value={refundReason} onChange={(event) => setRefundReason(event.target.value)} className="w-full rounded-lg border border-[#D8E1DA] px-3 py-2 text-sm" placeholder="Expliquez la raison du remboursement..." />
            </label>
            <div className="sm:col-span-2 flex justify-end"><button type="submit" disabled={refundSaving || !selectedRefundPaymentId || !selectedRefundCashSessionId} className="min-h-10 rounded-lg bg-[#0B3D2E] px-4 text-xs font-bold text-white disabled:opacity-50">{refundSaving ? 'Traitement...' : 'Enregistrer le remboursement'}</button></div>
          </form>
          <div className="border-t border-[#E8ECEA] pt-3"><h4 className="text-xs font-bold text-[#14231D]">Historique des remboursements</h4>
            {refundRows.length ? <div className="mt-2 divide-y divide-[#E8ECEA]">{refundRows.map((refund) => <div key={refund.id} className="flex flex-wrap justify-between gap-2 py-2 text-xs"><div><strong className="text-[#0B3D2E]">{refund.refundNumber || refund.id}</strong><p className="text-[11px] text-[#69736D]">{refund.receiptNumber} · {refund.reason}</p></div><strong>{Number(refund.amount).toFixed(2)} {refund.currency}</strong></div>)}</div> : <p className="mt-2 text-xs text-[#69736D]">Aucun remboursement enregistré.</p>}
          </div>
        </section>}
        </div>
      )}
    </div>
  );
};

export default CashFinance;
