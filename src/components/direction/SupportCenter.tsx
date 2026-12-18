import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

type Ticket = { id: string; subject: string; category: string; priority: string; status: string; createdAt: string; updatedAt: string };
type TicketDetail = { ticket: Ticket & { description: string; resolution?: string }; messages: Array<{ id: string; body: string; authorScope: string; authorName: string; createdAt: string }> };

const inputClass = 'mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm outline-none focus:border-[#0B3D2E] focus:ring-2 focus:ring-[#0B3D2E]/10';

export const SupportCenter: React.FC = () => {
  const { showToast } = useToast();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TicketDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newTicketOpen, setNewTicketOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('GENERAL');
  const [priority, setPriority] = useState('NORMAL');
  const [reply, setReply] = useState('');
  const [ticketSearch, setTicketSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const loadTickets = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<Ticket[]>('/support/tickets');
      setTickets(Array.isArray(data) ? data : []);
      if (selectedId && !data.some((ticket) => ticket.id === selectedId)) {
        setSelectedId(null); setDetail(null);
      }
    } catch (error: any) {
      showToast(error.message || 'Impossible de charger vos demandes de support.', 'error');
    } finally { setLoading(false); }
  };

  const openTicket = async (id: string) => {
    setLoading(true);
    try {
      const data = await apiFetch<TicketDetail>(`/support/tickets/${encodeURIComponent(id)}`);
      setSelectedId(id); setDetail(data);
    } catch (error: any) {
      showToast(error.message || 'Impossible de consulter cette demande.', 'error');
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadTickets(); }, []);

  const createTicket = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const result = await apiFetch<{ id: string }>('/support/tickets', {
        method: 'POST', body: JSON.stringify({ subject, description, category, priority }),
      });
      setSubject(''); setDescription(''); setCategory('GENERAL'); setPriority('NORMAL'); setNewTicketOpen(false);
      await loadTickets();
      await openTicket(result.id);
      showToast('Demande transmise au support.', 'success');
    } catch (error: any) {
      showToast(error.message || 'Impossible de créer cette demande.', 'error');
    } finally { setSaving(false); }
  };

  const sendReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId || !reply.trim() || saving) return;
    setSaving(true);
    try {
      await apiFetch(`/support/tickets/${encodeURIComponent(selectedId)}/messages`, {
        method: 'POST', body: JSON.stringify({ body: reply.trim() }),
      });
      setReply('');
      await openTicket(selectedId);
      await loadTickets();
      showToast('Réponse envoyée.', 'success');
    } catch (error: any) {
      showToast(error.message || 'Impossible d’envoyer la réponse.', 'error');
    } finally { setSaving(false); }
  };

  const filteredTickets = useMemo(() => {
    const query = ticketSearch.trim().toLocaleLowerCase('fr');
    return tickets.filter((ticket) => (statusFilter === 'ALL' || ticket.status === statusFilter) && (!query || [ticket.subject, ticket.category, ticket.priority, ticket.status].some((value) => String(value || '').toLocaleLowerCase('fr').includes(query))));
  }, [tickets, ticketSearch, statusFilter]);

  const statusLabel: Record<string, string> = { OPEN: 'Ouvert', IN_PROGRESS: 'En cours', WAITING_SCHOOL: 'Votre réponse attendue', RESOLVED: 'Résolu', CLOSED: 'Clôturé' };
  const priorityLabel: Record<string, string> = { LOW: 'Basse', NORMAL: 'Normale', HIGH: 'Haute', URGENT: 'Urgente' };

  return (
    <section className="n10-screen space-y-5">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#102E25] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/60">Centre d’assistance</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Assistance SCHOOL HAÏTI</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">Centralisez vos demandes, échangez avec l’équipe support et suivez leur résolution.</p></div>
        <button type="button" onClick={() => setNewTicketOpen(true)} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#0B3D2E] hover:bg-[#F0F5F1]">Nouvelle demande</button>
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Total</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{tickets.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Ouvertes</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#0B3D2E]">{tickets.filter(t=>t.status==='OPEN').length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">En cours</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#775A16]">{tickets.filter(t=>t.status==='IN_PROGRESS').length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Résolues</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#17633D]">{tickets.filter(t=>['RESOLVED','CLOSED'].includes(t.status)).length}</p></div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <div className={`overflow-hidden rounded-xl border border-[#E3EAE5] bg-white ${selectedId?'hidden lg:block':''}`}>
          <div className="space-y-3 border-b border-[#E8ECEA] p-3">
            <div className="flex items-center justify-between"><h3 className="text-xs font-bold text-[#14251C]">Vos demandes ({filteredTickets.length})</h3><button type="button" onClick={() => void loadTickets()} disabled={loading} className="text-[11px] font-semibold text-[#0B3D2E] disabled:opacity-50">Actualiser</button></div>
            <input type="search" value={ticketSearch} onChange={e=>setTicketSearch(e.target.value)} placeholder="Rechercher une demande…" className="min-h-10 w-full rounded-lg border border-[#D8DED9] px-3 text-xs outline-none focus:border-[#0B3D2E]" />
            <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className="min-h-10 w-full rounded-lg border border-[#D8DED9] bg-white px-3 text-xs"><option value="ALL">Tous les statuts</option><option value="OPEN">Ouvert</option><option value="IN_PROGRESS">En cours</option><option value="WAITING_SCHOOL">Réponse attendue</option><option value="RESOLVED">Résolu</option><option value="CLOSED">Clôturé</option></select>
          </div>
          {filteredTickets.map((ticket) => (
            <button key={ticket.id} type="button" onClick={() => void openTicket(ticket.id)} className={`block w-full border-b border-[#E8ECEA] p-3 text-left last:border-b-0 hover:bg-[#F7F8F7] ${selectedId === ticket.id ? 'bg-[#EEF4F0]' : ''}`}>
              <div className="flex items-start justify-between gap-2"><strong className="text-xs">{ticket.subject}</strong><span className="text-[10px] font-semibold text-[#0B3D2E]">{statusLabel[ticket.status] || ticket.status}</span></div>
              <p className="mt-1 text-[10px] text-[#69736D]">{ticket.category} · Priorité {priorityLabel[ticket.priority] || ticket.priority}</p>
              <p className="mt-1 text-[10px] text-[#69736D]">{new Date(ticket.updatedAt).toLocaleString('fr-FR')}</p>
            </button>
          ))}
          {filteredTickets.length === 0 && <p className="p-6 text-center text-xs text-[#69736D]">{loading ? 'Chargement…' : ticketSearch || statusFilter !== 'ALL' ? 'Aucune demande ne correspond à ces filtres.' : 'Aucune demande pour le moment.'}</p>}
        </div>

        <div className={`min-w-0 rounded-xl border border-[#E3EAE5] bg-white p-4 ${selectedId?'':'hidden lg:block'}`}>
          {selectedId && <button type="button" onClick={()=>{setSelectedId(null);setDetail(null);}} className="mb-3 inline-flex min-h-10 items-center rounded-lg border border-[#D8DED9] px-3 text-xs font-semibold text-[#0B3D2E] lg:hidden">← Retour aux demandes</button>}
          {!detail ? <p className="py-10 text-center text-xs text-[#69736D]">Sélectionnez une demande pour suivre la conversation.</p> : (
            <div className="space-y-4">
              <div><h3 className="text-sm font-bold">{detail.ticket.subject}</h3><p className="mt-1 text-[11px] text-[#69736D]">{statusLabel[detail.ticket.status] || detail.ticket.status} · Priorité {priorityLabel[detail.ticket.priority] || detail.ticket.priority}</p></div>
              <div className="max-h-[min(55vh,560px)] space-y-3 overflow-y-auto border-y border-[#E8ECEA] py-3">
                {detail.messages.map((message) => (
                  <div key={message.id} className={`rounded-lg p-3 text-xs ${message.authorScope === 'PLATFORM' ? 'mr-4 bg-[#EEF4F0]' : 'ml-4 bg-[#F7F8F7]'}`}>
                    <div className="mb-1 flex justify-between gap-2"><strong>{message.authorScope === 'PLATFORM' ? 'Support SCHOOL HAÏTI' : message.authorName || 'Votre établissement'}</strong><span className="text-[10px] text-[#69736D]">{new Date(message.createdAt).toLocaleString('fr-FR')}</span></div>
                    <p className="whitespace-pre-wrap">{message.body}</p>
                  </div>
                ))}
              </div>
              {['CLOSED', 'RESOLVED'].includes(detail.ticket.status) ? <p className="rounded-lg bg-[#F7F8F7] p-3 text-xs text-[#69736D]">Cette demande est clôturée. Créez une nouvelle demande si le problème persiste.</p> : (
                <form onSubmit={sendReply} className="space-y-2">
                  <label className="block text-xs font-semibold">Votre réponse
                    <textarea rows={3} required maxLength={6000} value={reply} onChange={(event) => setReply(event.target.value)} className={inputClass} placeholder="Ajoutez une précision ou répondez au support…" />
                  </label>
                  <div className="flex justify-end"><button type="submit" disabled={saving || !reply.trim()} className="rounded-lg bg-[#0B3D2E] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Envoi…' : 'Envoyer'}</button></div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {newTicketOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="support-ticket-title">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-5">
            <div className="flex items-start justify-between"><div><h3 id="support-ticket-title" className="text-base font-bold">Créer une demande de support</h3><p className="mt-1 text-xs text-[#69736D]">Ne joignez pas de mot de passe ni de donnée médicale d’élève.</p></div><button type="button" onClick={() => setNewTicketOpen(false)} aria-label="Fermer" className="px-2 text-lg text-[#69736D]">×</button></div>
            <form onSubmit={createTicket} className="mt-4 space-y-3">
              <label className="block text-xs font-semibold">Objet *
                <input required maxLength={160} value={subject} onChange={(event) => setSubject(event.target.value)} className={inputClass} />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-semibold">Catégorie
                  <select value={category} onChange={(event) => setCategory(event.target.value)} className={inputClass}><option value="GENERAL">Général</option><option value="BILLING">Facturation</option><option value="ACCESS">Accès au compte</option><option value="TECHNICAL">Problème technique</option><option value="DATA">Données et dossiers</option><option value="SECURITY">Sécurité</option></select>
                </label>
                <label className="block text-xs font-semibold">Priorité
                  <select value={priority} onChange={(event) => setPriority(event.target.value)} className={inputClass}><option value="LOW">Basse</option><option value="NORMAL">Normale</option><option value="HIGH">Haute</option><option value="URGENT">Urgente</option></select>
                </label>
              </div>
              <label className="block text-xs font-semibold">Description *
                <textarea required rows={5} maxLength={6000} value={description} onChange={(event) => setDescription(event.target.value)} className={inputClass} placeholder="Décrivez le problème, les étapes pour le reproduire et le résultat attendu…" />
              </label>
              <div className="flex justify-end gap-2 border-t border-[#E8ECEA] pt-3"><button type="button" onClick={() => setNewTicketOpen(false)} className="rounded-lg border border-[#D8DED9] px-4 py-2 text-xs font-semibold">Annuler</button><button type="submit" disabled={saving} className="rounded-lg bg-[#0B3D2E] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? 'Transmission…' : 'Envoyer au support'}</button></div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};

export default SupportCenter;
