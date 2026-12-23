import React, { useCallback, useEffect, useState } from 'react';
type CalendarIconName = 'plus' | 'edit' | 'delete' | 'lock' | 'landmark' | 'school' | 'close';
function CalendarIcon({ name, size = 18, className = '' }: { name: CalendarIconName; size?: number; className?: string }) {
  const paths: Record<CalendarIconName, React.ReactNode> = {
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    edit: <><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
    delete: <><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="m19 6-1 14H6L5 6" /><path d="M10 11v5M14 11v5" /></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></>,
    landmark: <><path d="m3 10 9-7 9 7" /><path d="M4 10h16M5 20h14M7 10v10M12 10v10M17 10v10" /></>,
    school: <><path d="m3 9 9-6 9 6" /><path d="M5 10v10h14V10M9 20v-6h6v6M3 20h18" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  };
  return <svg aria-hidden="true" className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

type CalendarEvent = {
  id: string; scope: 'MENFP' | 'SCHOOL'; academicYear: string; title: string; description: string;
  category: string; startDate: string; endDate: string; sourceReference?: string;
};
const categories = [
  ['OPENING', 'Ouverture / reprise'], ['CLOSURE', 'Fermeture'], ['HOLIDAY', 'Congé / vacances'],
  ['EXAM', 'Examens'], ['ASSESSMENT', 'Contrôles'], ['MEETING', 'Réunion'], ['ADMINISTRATIVE', 'Échéance administrative'], ['OTHER', 'Autre'],
] as const;
const categoryLabel = (value: string) => categories.find(([key]) => key === value)?.[1] || value;
const dateLabel = (value: string) => new Date(value + 'T12:00:00').toLocaleDateString('fr-HT', { day: 'numeric', month: 'long', year: 'numeric' });

export default function AcademicCalendar() {
  const { user } = useAuth();
  const canManage = user?.role === 'DIRECTION';
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notifyMembers, setNotifyMembers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', category: 'OTHER', startDate: '', endDate: '', academicYear: '2026-2027' });

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const data = await apiFetch('/academic-calendar/events?year=2026-2027');
      setEvents(Array.isArray(data?.events) ? data.events : []);
    } catch (e: any) { setError(e?.message || 'Impossible de charger le calendrier.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const resetForm = () => {
    setForm({ title: '', description: '', category: 'OTHER', startDate: '', endDate: '', academicYear: '2026-2027' });
    setEditingId(null); setShowForm(false); setNotifyMembers(true);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setError('');
    try {
      const payload = { ...form, notifyMembers };
      await apiFetch(editingId ? '/academic-calendar/events/' + editingId : '/academic-calendar/events', {
        method: editingId ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      resetForm(); await load();
    } catch (e: any) { setError(e?.message || 'Enregistrement impossible.'); }
    finally { setSaving(false); }
  };
  const edit = (event: CalendarEvent) => {
    setEditingId(event.id);
    setForm({ title: event.title, description: event.description || '', category: event.category, startDate: event.startDate, endDate: event.endDate, academicYear: event.academicYear });
    setShowForm(true);
  };
  const remove = async (event: CalendarEvent) => {
    if (!window.confirm('Supprimer cette date du calendrier de l’établissement ?')) return;
    try { await apiFetch('/academic-calendar/events/' + event.id, { method: 'DELETE' }); await load(); }
    catch (e: any) { setError(e?.message || 'Suppression impossible.'); }
  };

  const ministry = events.filter(event => event.scope === 'MENFP');
  const school = events.filter(event => event.scope === 'SCHOOL');
  const renderEvent = (event: CalendarEvent) => (
    <article key={event.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className={'rounded-full px-2.5 py-1 text-[10px] font-bold ' + (event.scope === 'MENFP' ? 'bg-[#EAF0FF] text-[#294A83]' : 'bg-[#EAF7EF] text-[#087C4B]')}>{event.scope === 'MENFP' ? 'MENFP · RÉFÉRENCE' : 'ÉTABLISSEMENT'}</span>
            <span className="text-xs text-[#78857E]">{categoryLabel(event.category)}</span>
          </div>
          <h3 className="font-semibold text-[#183B30]">{event.title}</h3>
          <p className="mt-1 text-sm font-medium text-[#31564A]">{dateLabel(event.startDate)}{event.endDate !== event.startDate ? ' — ' + dateLabel(event.endDate) : ''}</p>
          {event.description && <p className="mt-2 whitespace-pre-line text-sm text-[#69736D]">{event.description}</p>}
        </div>
        {event.scope === 'SCHOOL' && canManage && <div className="flex shrink-0 gap-1">
          <button type="button" onClick={() => edit(event)} aria-label="Modifier" className="rounded-lg p-2 text-[#31564A] hover:bg-[#F1F6F2]"><CalendarIcon name="edit" size={17}/></button>
          <button type="button" onClick={() => void remove(event)} aria-label="Supprimer" className="rounded-lg p-2 text-[#A33D3D] hover:bg-[#FFF1F1]"><CalendarIcon name="delete" size={17}/></button>
        </div>}
      </div>
    </article>
  );

  return <section className="mx-auto w-full max-w-6xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-xs font-bold uppercase tracking-[0.14em] text-[#78857E]">Organisation scolaire</p><h1 className="mt-1 text-2xl font-bold text-[#183B30]">Calendrier académique</h1><p className="mt-1 text-sm text-[#69736D]">Année scolaire 2026–2027 · Référence ministérielle et dates de votre établissement</p></div>
      {canManage && <button type="button" onClick={() => { resetForm(); setShowForm(true); }} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#087C4B] px-4 text-sm font-semibold text-white hover:bg-[#06683F]"><CalendarIcon name="plus" size={18}/> Ajouter une date</button>}
    </header>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
    {showForm && canManage && <form onSubmit={save} className="space-y-4 rounded-xl border border-[#DDE7E0] bg-[#F8FBF9] p-4 sm:p-5">
      <div className="flex items-center justify-between"><h2 className="font-semibold text-[#183B30]">{editingId ? 'Modifier une date locale' : 'Nouvelle date de l’établissement'}</h2><button type="button" onClick={resetForm} aria-label="Fermer" className="rounded-lg p-2 hover:bg-white"><CalendarIcon name="close" size={18}/></button></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-[#31564A] sm:col-span-2">Titre<input required maxLength={160} value={form.title} onChange={e => setForm({...form,title:e.target.value})} className="mt-1 min-h-11 w-full rounded-lg border border-[#D6E1DA] bg-white px-3 text-[#183B30]"/></label>
        <label className="text-sm font-medium text-[#31564A]">Catégorie<select value={form.category} onChange={e => setForm({...form,category:e.target.value})} className="mt-1 min-h-11 w-full rounded-lg border border-[#D6E1DA] bg-white px-3">{categories.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label className="text-sm font-medium text-[#31564A]">Début<input required type="date" value={form.startDate} onChange={e => setForm({...form,startDate:e.target.value,endDate:form.endDate && form.endDate < e.target.value ? e.target.value : form.endDate})} className="mt-1 min-h-11 w-full rounded-lg border border-[#D6E1DA] bg-white px-3"/></label>
        <label className="text-sm font-medium text-[#31564A]">Fin<input required type="date" min={form.startDate || undefined} value={form.endDate} onChange={e => setForm({...form,endDate:e.target.value})} className="mt-1 min-h-11 w-full rounded-lg border border-[#D6E1DA] bg-white px-3"/></label>
        <label className="text-sm font-medium text-[#31564A] sm:col-span-2">Description<textarea rows={3} maxLength={2000} value={form.description} onChange={e => setForm({...form,description:e.target.value})} className="mt-1 w-full rounded-lg border border-[#D6E1DA] bg-white p-3"/></label>
      </div>
      <label className="flex items-start gap-2 text-sm text-[#31564A]"><input type="checkbox" checked={notifyMembers} onChange={e=>setNotifyMembers(e.target.checked)} className="mt-1"/> Envoyer une notification aux membres après publication ou modification.</label>
      <p className="text-xs text-[#78857E]">Cette date sera publiée uniquement dans le calendrier de votre établissement. Elle ne modifie pas le calendrier du MENFP.</p>
      <div className="flex justify-end gap-2"><button type="button" onClick={resetForm} className="min-h-10 rounded-lg border border-[#D6E1DA] px-4 text-sm">Annuler</button><button disabled={saving} className="min-h-10 rounded-lg bg-[#087C4B] px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Enregistrement…' : 'Enregistrer'}</button></div>
    </form>}
    {loading ? <p className="py-10 text-center text-sm text-[#69736D]">Chargement du calendrier…</p> : <>
      <section className="space-y-3"><div className="flex items-center gap-2"><CalendarIcon name="landmark" size={19} className="text-[#294A83]"/><div><h2 className="font-semibold text-[#183B30]">Calendrier officiel du MENFP</h2><p className="text-xs text-[#78857E]">Référence nationale · Lecture seule pour tous les établissements</p></div><CalendarIcon name="lock" size={15} className="ml-auto text-[#78857E]"/></div>
        <p className="text-xs text-[#78857E]">Copie du document MENFP consultée. Vérifier les éventuelles mises à jour auprès du ministère. {ministry[0]?.sourceReference && <a href={ministry[0].sourceReference} target="_blank" rel="noreferrer" className="font-semibold text-[#294A83] underline">Consulter le document source</a>}</p>
        {ministry.length ? ministry.map(renderEvent) : <p className="rounded-xl border border-dashed border-[#D6E1DA] p-5 text-sm text-[#69736D]">Les dates officielles du MENFP ne sont pas encore chargées dans cette version.</p>}
      </section>
      <section className="space-y-3"><div className="flex items-center gap-2"><CalendarIcon name="school" size={19} className="text-[#087C4B]"/><div><h2 className="font-semibold text-[#183B30]">Calendrier de l’établissement</h2><p className="text-xs text-[#78857E]">Dates et décisions propres à votre établissement</p></div>{canManage && <span className="ml-auto text-xs font-semibold text-[#087C4B]">Direction : gestion autorisée</span>}</div>
        {school.length ? school.map(renderEvent) : <p className="rounded-xl border border-dashed border-[#D6E1DA] p-5 text-sm text-[#69736D]">Aucune date locale publiée pour le moment.</p>}
      </section>
    </>}
  </section>;
}
