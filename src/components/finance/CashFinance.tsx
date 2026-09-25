import React, { useState, useEffect } from 'react';
import { Invoice, Payment, Student } from '../../types/index.ts';
import { apiRequest } from '../../api/client.ts';
import { DollarSign, Receipt, PlusCircle, Search, Printer, CheckCircle, X, Eye } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';

export const CashFinance: React.FC = () => {
  const { organization } = useAuth();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<'INVOICES' | 'PAY' | 'PAYMENTS' | 'ACCOUNTING'>('INVOICES');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [accountingEntries, setAccountingEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // New Invoice Form state
  const [showNewInvoiceModal, setShowNewInvoiceModal] = useState(false);
  const [invStudentId, setInvStudentId] = useState('');
  const [invTitle, setInvTitle] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invDueDate, setInvDueDate] = useState(new Date().toISOString().split('T')[0]);

  // Cash Payment Execution state
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [cashReceived, setCashReceived] = useState('');
  const [paymentResult, setPaymentResult] = useState<any | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState(false);

  // Official Receipt Modal state
  const [viewingReceipt, setViewingReceipt] = useState<any | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [invList, payList, stuList] = await Promise.all([
        apiRequest<Invoice[]>('/finance/invoices'),
        apiRequest<Payment[]>('/finance/payments'),
        apiRequest<Student[]>('/students'),
      ]);
      setInvoices(invList);
      setPayments(payList);
      setStudents(stuList);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchAccounting = async () => {
    try {
      const data = await apiRequest<any[]>('/finance/accounting');
      setAccountingEntries(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invStudentId || !invTitle || !invAmount) return;
    try {
      await apiRequest('/finance/invoices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: invStudentId,
          title: invTitle,
          amount: parseFloat(invAmount),
          dueDate: invDueDate,
        }),
      });
      setShowNewInvoiceModal(false);
      setInvTitle('');
      setInvAmount('');
      showToast('Facture créée avec succès.', 'success');
      await fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la facture.', 'error');
    }
  };

  const handleProcessCashPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || !cashReceived) return;

    setSubmittingPayment(true);
    try {
      const res = await apiRequest('/finance/payments', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: selectedInvoice.id,
          amountReceived: parseFloat(cashReceived),
        }),
      });
      setPaymentResult(res);
      showToast('Paiement en espèces enregistré. Quittance générée.', 'success');
      await fetchData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors du paiement.', 'error');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleOpenReceipt = async (receiptNumber: string) => {
    try {
      setLoadingReceipt(true);
      const data = await apiRequest<any>(`/finance/receipts/${receiptNumber}`);
      setViewingReceipt(data);
    } catch (err: any) {
      showToast(err.message || 'Impossible de charger la quittance.', 'error');
    } finally {
      setLoadingReceipt(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex items-center justify-between border-b border-[#E8ECEA] pb-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('INVOICES')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeTab === 'INVOICES' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-white'
            }`}
          >
            Factures scolarité
          </button>
          <button
            onClick={() => setActiveTab('PAY')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeTab === 'PAY' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-white'
            }`}
          >
            Guichet Caisse Cash
          </button>
          <button
            onClick={() => setActiveTab('PAYMENTS')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeTab === 'PAYMENTS' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-white'
            }`}
          >
            Historique Reçus Cash
          </button>
          <button
            onClick={() => {
              setActiveTab('ACCOUNTING');
              fetchAccounting();
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
              activeTab === 'ACCOUNTING' ? 'bg-[#0B3D2E] text-white' : 'text-[#69736D] hover:bg-white'
            }`}
          >
            Grand Livre & Journal
          </button>
        </div>

        {activeTab === 'INVOICES' && (
          <button
            onClick={() => setShowNewInvoiceModal(true)}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" /> Émettre une facture
          </button>
        )}
      </div>

      {/* Tab 1: Invoices */}
      {activeTab === 'INVOICES' && (
        <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
          <div className="p-4 border-b border-[#E8ECEA] flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">
              Factures scolaires ({invoices.length})
            </h3>
            <span className="text-[11px] text-[#69736D]">Devise officielle : Gourdes Haïtiennes (HTG)</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-[#69736D]">Chargement des factures...</div>
          ) : invoices.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-[#0A0A0A] mb-1">Aucune facture enregistrée.</p>
              <p className="text-xs text-[#69736D] mb-4">
                Créez une première facture de scolarité pour un élève inscrit.
              </p>
              <button
                onClick={() => setShowNewInvoiceModal(true)}
                className="px-4 py-2 bg-[#0B3D2E] text-white text-xs font-medium rounded-lg hover:bg-[#18A66A] transition cursor-pointer"
              >
                Émettre une facture
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F8F7] text-[#69736D] border-b border-[#E8ECEA]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Élève</th>
                    <th className="py-2.5 px-4 font-semibold">Libellé</th>
                    <th className="py-2.5 px-4 font-semibold">Montant total</th>
                    <th className="py-2.5 px-4 font-semibold">Solde restant</th>
                    <th className="py-2.5 px-4 font-semibold">Échéance</th>
                    <th className="py-2.5 px-4 font-semibold">Statut</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEA]">
                  {invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-[#F7F8F7]/50 transition">
                      <td className="py-3 px-4 font-medium text-[#0A0A0A]">{inv.studentName || 'Élève'}</td>
                      <td className="py-3 px-4 text-[#69736D]">{inv.title}</td>
                      <td className="py-3 px-4 font-semibold text-[#0A0A0A]">{inv.amount.toLocaleString()} HTG</td>
                      <td className="py-3 px-4 font-bold text-[#0B3D2E]">{inv.balance.toLocaleString()} HTG</td>
                      <td className="py-3 px-4 text-[#69736D]">{inv.dueDate}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            inv.status === 'PAID'
                              ? 'text-[#18A66A]'
                              : inv.status === 'PARTIAL'
                              ? 'text-amber-600'
                              : 'text-red-600'
                          }`}
                        >
                          {inv.status === 'PAID' ? 'Soldée' : inv.status === 'PARTIAL' ? 'Partielle' : 'En attente'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {inv.balance > 0 && (
                          <button
                            onClick={() => {
                              setSelectedInvoice(inv);
                              setCashReceived(inv.balance.toString());
                              setPaymentResult(null);
                              setActiveTab('PAY');
                            }}
                            className="px-2.5 py-1 rounded bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-[11px] font-medium transition cursor-pointer"
                          >
                            Encaisser Cash
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Guichet Caisse Cash */}
      {activeTab === 'PAY' && (
        <div className="max-w-xl mx-auto bg-white rounded-xl border border-[#E8ECEA] p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-6 pb-4 border-b border-[#E8ECEA]">
            <div className="w-10 h-10 rounded-lg bg-[#0B3D2E] text-white flex items-center justify-center">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0A0A0A]">Guichet Encaissement Espèces (Cash)</h3>
              <p className="text-xs text-[#69736D]">
                Enregistrement physique du paiement comptant et émission du reçu certifié.
              </p>
            </div>
          </div>

          {paymentResult ? (
            /* Printable official receipt */
            <div className="p-5 border-2 border-dashed border-[#18A66A] rounded-xl bg-[#F7F8F7] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#18A66A] font-bold text-sm">
                  <CheckCircle className="w-5 h-5" /> Paiement Cash Validé
                </div>
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1 text-xs text-[#0B3D2E] hover:underline cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimer reçu
                </button>
              </div>

              <div className="bg-white p-4 rounded-lg border border-[#E8ECEA] text-xs space-y-2">
                <div className="flex justify-between border-b border-[#E8ECEA] pb-2">
                  <span className="text-[#69736D]">Numéro de Reçu :</span>
                  <span className="font-mono font-bold text-[#0A0A0A]">{paymentResult.receiptNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#69736D]">Montant encaissé :</span>
                  <span className="font-bold text-[#18A66A] text-sm">
                    {paymentResult.amountReceived?.toLocaleString()} HTG (CASH)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#69736D]">Solde restant sur facture :</span>
                  <span className="font-semibold text-[#0A0A0A]">
                    {paymentResult.balanceRemaining?.toLocaleString()} HTG
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#69736D]">Statut facture :</span>
                  <span className="font-semibold text-[#0B3D2E]">{paymentResult.invoiceStatus}</span>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenReceipt(paymentResult.receiptNumber)}
                  className="flex-1 py-2 bg-[#18A66A] text-white text-xs font-semibold rounded-lg hover:bg-[#0B3D2E] transition cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" /> Ouvrir la Quittance Officielle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedInvoice(null);
                    setPaymentResult(null);
                    setActiveTab('INVOICES');
                  }}
                  className="py-2 px-3 border border-[#E8ECEA] text-[#0A0A0A] text-xs font-semibold rounded-lg hover:bg-white transition cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleProcessCashPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Facture à encaisser</label>
                <select
                  required
                  value={selectedInvoice?.id || ''}
                  onChange={(e) => {
                    const found = invoices.find((inv) => inv.id === e.target.value);
                    setSelectedInvoice(found || null);
                    if (found) setCashReceived(found.balance.toString());
                  }}
                  className="w-full px-3.5 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A] text-[#0A0A0A]"
                >
                  <option value="">-- Sélectionner la facture de l'élève --</option>
                  {invoices
                    .filter((inv) => inv.balance > 0)
                    .map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.studentName} — {inv.title} (Reste: {inv.balance} HTG)
                      </option>
                    ))}
                </select>
              </div>

              {selectedInvoice && (
                <div className="p-3 bg-[#F7F8F7] rounded-lg text-xs space-y-1 border border-[#E8ECEA]">
                  <div className="flex justify-between">
                    <span className="text-[#69736D]">Élève concerné :</span>
                    <span className="font-semibold text-[#0A0A0A]">{selectedInvoice.studentName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#69736D]">Solde dû :</span>
                    <span className="font-bold text-[#0B3D2E]">{selectedInvoice.balance.toLocaleString()} HTG</span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                  Montant physique reçu en espèces (HTG)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  placeholder="Ex: 5000"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-semibold border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A] text-[#0A0A0A]"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submittingPayment || !selectedInvoice || !cashReceived}
                  className="w-full py-2.5 px-4 bg-[#0B3D2E] hover:bg-[#18A66A] text-white font-medium text-xs rounded-lg transition disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
                >
                  <Receipt className="w-4 h-4" />
                  {submittingPayment ? 'Validation du paiement...' : 'Confirmer encaissement et émettre reçu'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Tab 3: Payments & Receipts */}
      {activeTab === 'PAYMENTS' && (
        <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
          <div className="p-4 border-b border-[#E8ECEA]">
            <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">
              Historique des reçus d'encaissement cash ({payments.length})
            </h3>
          </div>

          {payments.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#69736D]">Aucun encaissement enregistré.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F7F8F7] text-[#69736D] border-b border-[#E8ECEA]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">N° Reçu</th>
                    <th className="py-2.5 px-4 font-semibold">Élève</th>
                    <th className="py-2.5 px-4 font-semibold">Facture</th>
                    <th className="py-2.5 px-4 font-semibold">Montant</th>
                    <th className="py-2.5 px-4 font-semibold">Mode</th>
                    <th className="py-2.5 px-4 font-semibold">Caissier</th>
                    <th className="py-2.5 px-4 font-semibold">Date</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Quittance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8ECEA]">
                  {payments.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F7F8F7]/50">
                      <td className="py-3 px-4 font-mono font-bold text-[#0B3D2E]">{p.receiptNumber}</td>
                      <td className="py-3 px-4 font-medium text-[#0A0A0A]">{p.studentName}</td>
                      <td className="py-3 px-4 text-[#69736D]">{p.invoiceTitle}</td>
                      <td className="py-3 px-4 font-bold text-[#18A66A]">{p.amountReceived.toLocaleString()} HTG</td>
                      <td className="py-3 px-4 text-[#69736D]">ESPÈCES (CASH)</td>
                      <td className="py-3 px-4 text-[#69736D]">{p.cashierName}</td>
                      <td className="py-3 px-4 text-[#69736D]">{new Date(p.createdAt).toLocaleString('fr-FR')}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(p.receiptNumber)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B3D2E]/10 hover:bg-[#0B3D2E] text-[#0B3D2E] hover:text-white font-semibold text-[11px] transition cursor-pointer"
                        >
                          <Eye className="w-3 h-3" /> Voir
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Double-entry Bookkeeping */}
      {activeTab === 'ACCOUNTING' && (
        <div className="bg-white rounded-xl border border-[#E8ECEA] overflow-hidden shadow-sm">
          <div className="p-4 border-b border-[#E8ECEA] flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-[#0A0A0A] uppercase tracking-wider">
                Journal Comptable Général
              </h3>
              <p className="text-[11px] text-[#69736D]">
                Comptabilité en partie double. Invariant respecté : Débit Total = Crédit Total.
              </p>
            </div>
          </div>

          {accountingEntries.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#69736D]">Aucune écriture comptable.</div>
          ) : (
            <div className="divide-y divide-[#E8ECEA]">
              {accountingEntries.map((entry) => (
                <div key={entry.id} className="p-4 text-xs">
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-bold text-[#0A0A0A]">
                      {entry.entryNumber} · {entry.date} · {entry.description}
                    </span>
                    <span className="text-[#69736D] font-mono text-[11px]">Réf: {entry.reference}</span>
                  </div>
                  <table className="w-full text-left">
                    <thead className="bg-[#F7F8F7] text-[#69736D]">
                      <tr>
                        <th className="p-2 font-semibold">Compte</th>
                        <th className="p-2 font-semibold text-right">Débit (HTG)</th>
                        <th className="p-2 font-semibold text-right">Crédit (HTG)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entry.lines?.map((line: any) => (
                        <tr key={line.id} className="border-t border-[#E8ECEA]/60">
                          <td className="p-2 font-medium">
                            {line.accountCode} — {line.accountName}
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-[#0B3D2E]">
                            {line.debit > 0 ? line.debit.toLocaleString() : '-'}
                          </td>
                          <td className="p-2 text-right font-mono font-bold text-[#18A66A]">
                            {line.credit > 0 ? line.credit.toLocaleString() : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* New Invoice Modal */}
      {showNewInvoiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-md w-full p-5 shadow-xl">
            <h3 className="text-sm font-bold text-[#0A0A0A] mb-3">Émettre une facture de scolarité</h3>
            <form onSubmit={handleCreateInvoice} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Élève bénéficiaire</label>
                <select
                  required
                  value={invStudentId}
                  onChange={(e) => setInvStudentId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                >
                  <option value="">-- Sélectionner l'élève --</option>
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.firstName} {s.lastName} ({s.matricule})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Libellé</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Frais de scolarité - Mois d'Octobre"
                  value={invTitle}
                  onChange={(e) => setInvTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Montant (HTG)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="5000"
                    value={invAmount}
                    onChange={(e) => setInvAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">Date d'échéance</label>
                  <input
                    type="date"
                    required
                    value={invDueDate}
                    onChange={(e) => setInvDueDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#E8ECEA] rounded-lg focus:outline-none focus:border-[#18A66A]"
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-[#E8ECEA]">
                <button
                  type="button"
                  onClick={() => setShowNewInvoiceModal(false)}
                  className="px-3 py-1.5 text-xs text-[#69736D] hover:text-[#0A0A0A] cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-medium rounded-lg transition cursor-pointer"
                >
                  Créer la facture
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Quittance Print/View Modal */}
      {viewingReceipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#E8ECEA] max-w-2xl w-full p-6 shadow-2xl space-y-6 my-8">
            <div className="flex items-center justify-between border-b border-[#E8ECEA] pb-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#0B3D2E]" />
                <h3 className="text-sm font-bold text-[#0A0A0A] uppercase tracking-wider">
                  Quittance Officielle d'Encaissement Espèces
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0B3D2E] hover:bg-[#18A66A] text-white text-xs font-semibold transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Imprimer la quittance
                </button>
                <button
                  onClick={() => setViewingReceipt(null)}
                  className="p-1.5 rounded-lg text-[#69736D] hover:text-[#0A0A0A] hover:bg-[#F7F8F7] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div id="printable-quittance" className="space-y-6">
              {/* Part 1: SOUCHE ÉCOLE / ADMINISTRATION */}
              <div className="border border-[#0B3D2E]/40 rounded-lg p-4 bg-[#F7F8F7]/40 relative">
                <span className="absolute top-2 right-2 text-[10px] font-mono font-bold bg-[#0B3D2E]/10 text-[#0B3D2E] px-2 py-0.5 rounded">
                  VOLET 1 : SOUCHE ÉCOLE (ARCHIVES)
                </span>
                <div className="flex items-start justify-between border-b border-[#E8ECEA] pb-3 mb-3">
                  <div>
                    <h4 className="font-bold text-xs text-[#0A0A0A] uppercase">
                      {organization?.name || 'Non renseigné'}
                    </h4>
                    <p className="text-[10px] text-[#69736D]">
                      {organization?.address || 'Non renseigné'} · Tél : {organization?.phone || 'Non renseigné'}
                    </p>
                    <p className="text-[10px] font-bold text-[#0B3D2E] mt-0.5">
                      RÉCÉPISSÉ D'ENCAISSEMENT EN ESPÈCES (CASH)
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-xs font-bold text-[#0B3D2E] block">
                      {viewingReceipt.receiptNumber}
                    </span>
                    <span className="text-[10px] text-[#69736D] block">
                      Date : {new Date(viewingReceipt.createdAt || Date.now()).toLocaleString('fr-FR')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs mb-3">
                  <div>
                    <span className="text-[#69736D] text-[11px] block">Élève :</span>
                    <span className="font-bold text-[#0A0A0A]">{viewingReceipt.studentName}</span>
                    <span className="text-[#69736D] text-[10px] block">Matricule: {viewingReceipt.studentMatricule}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D] text-[11px] block">Classe & Motif :</span>
                    <span className="font-semibold text-[#0A0A0A]">{viewingReceipt.className || 'Secondaire'}</span>
                    <span className="text-[#69736D] text-[10px] block">{viewingReceipt.invoiceTitle}</span>
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded border border-[#E8ECEA] flex items-center justify-between text-xs mb-3">
                  <div>
                    <span className="text-[10px] text-[#69736D] block">Mode : COMPTANT (ESPÈCES)</span>
                    <span className="text-[10px] text-[#69736D] block">
                      Solde restant dû : <strong className="text-[#0A0A0A]">{viewingReceipt.balanceRemaining?.toLocaleString()} HTG</strong>
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-[#69736D] block">Montant versé :</span>
                    <span className="font-mono font-bold text-sm text-[#18A66A]">
                      {viewingReceipt.amount?.toLocaleString()} HTG
                    </span>
                  </div>
                </div>

                <div className="flex justify-between items-end text-[10px] text-[#69736D] pt-1">
                  <span>Caissier : <strong>{viewingReceipt.cashierName}</strong></span>
                  <span className="border-t border-[#69736D]/40 pt-1 px-4 text-center">Signature & Sceau</span>
                </div>
              </div>

              {/* Dotted cutting separator line */}
              <div className="relative flex items-center justify-center">
                <div className="border-t-2 border-dashed border-[#69736D]/30 w-full"></div>
                <span className="absolute bg-white px-3 text-[10px] text-[#69736D] font-mono">
                  ✂ Couper ici / Koupe la — Volet Parent
                </span>
              </div>

              {/* Part 2: REÇU PARENT / ÉLÈVE */}
              <div className="border border-[#18A66A]/50 rounded-lg p-4 bg-emerald-50/20 relative">
                <span className="absolute top-2 right-2 text-[10px] font-mono font-bold bg-[#18A66A]/20 text-[#0B3D2E] px-2 py-0.5 rounded">
                  VOLET 2 : REÇU ÉLÈVE / PARENT (JUSTIFICATIF)
                </span>
                <div className="flex items-start justify-between border-b border-[#E8ECEA] pb-3 mb-3">
                  <div>
                    <h4 className="font-bold text-xs text-[#0A0A0A] uppercase">
                      {organization?.name || 'Non renseigné'}
                    </h4>
                    <p className="text-[10px] text-[#69736D]">
                      {organization?.address || 'Non renseigné'} · Tél : {organization?.phone || 'Non renseigné'}
                    </p>
                    <p className="text-[10px] font-bold text-[#18A66A] mt-0.5">
                      QUITTANCE DE PAIEMENT SCOLARITÉ COMPTANT
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-mono text-xs font-bold text-[#0B3D2E] block">
                      {viewingReceipt.receiptNumber}
                    </span>
                    <span className="text-[10px] text-[#69736D] block">
                      Date : {new Date(viewingReceipt.createdAt || Date.now()).toLocaleString('fr-FR')}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs mb-3">
                  <div>
                    <span className="text-[#69736D] text-[11px] block">Nom de l'élève :</span>
                    <span className="font-bold text-[#0A0A0A]">{viewingReceipt.studentName}</span>
                    <span className="text-[#69736D] text-[10px] block">Matricule: {viewingReceipt.studentMatricule}</span>
                  </div>
                  <div>
                    <span className="text-[#69736D] text-[11px] block">Classe & Libellé :</span>
                    <span className="font-semibold text-[#0A0A0A]">{viewingReceipt.className || 'Secondaire'}</span>
                    <span className="text-[#69736D] text-[10px] block">{viewingReceipt.invoiceTitle}</span>
                  </div>
                </div>

                <div className="bg-white p-2.5 rounded border border-[#E8ECEA] flex items-center justify-between text-xs mb-3">
                  <div>
                    <span className="text-[10px] text-[#69736D] block">Paiement : ESPÈCES (CASH)</span>
                    <span className="text-[10px] text-[#69736D] block">
                      Solde restant dû : <strong className="text-[#0A0A0A]">{viewingReceipt.balanceRemaining?.toLocaleString()} HTG</strong>
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-[#69736D] block">Montant versé en espèces :</span>
                    <span className="font-mono font-bold text-sm text-[#18A66A]">
                      {viewingReceipt.amount?.toLocaleString()} HTG
                    </span>
                  </div>
                </div>

                <div className="flex justify-between items-end text-[10px] text-[#69736D] pt-1">
                  <span>Reçu par : <strong>{viewingReceipt.cashierName}</strong> (Caisse Principale)</span>
                  <div className="border border-dashed border-[#0B3D2E]/40 rounded p-2 text-center text-[9px] w-36">
                    Cachet officiel de l'Établissement
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 text-center text-[11px] text-[#69736D]">
              Cette quittance fait foi de paiement libératoire pour les montants indiqués ci-dessus. Conservez précieusement ce document.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
