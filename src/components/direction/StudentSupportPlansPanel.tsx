import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';

type Staff = { id: string; fullName: string; role: string };
type Plan = { id: string; title: string; status: string; responsibleName: string; targetDate: string | null };
type Detail = Plan & {
  context: string;
  goals: Array<{ id: string; title: string; description: string; successCriteria: string; status: string; targetDate: string | null }>;
  actions: Array<{ id: string; goalId: string | null; title: string; description: string; responsibleUserId: string; responsibleName: string; dueDate: string | null; status: string }>;
  reviews: Array<{ id: string; reviewerName: string; progressSummary: string; nextSteps: string; reviewedAt: string }>;
};

const field = 'mt-1 block min-h-11 w-full border border-[#E3EAE5] bg-white px-3 text-sm text-[#17251D]';
const button = 'min-h-11 border border-[#0B3D2E] bg-[#0B3D2E] px-4 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'min-h-11 border border-[#E3EAE5] bg-white px-3 text-sm font-semibold text-[#34443A] disabled:opacity-50';

const StudentSupportPlansPanel: React.FC<{ studentId: string; language: string }> = ({ studentId, language }) => {
  const ht = language === 'ht';
  const [staff, setStaff] = useState<Staff[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [responsible, setResponsible] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDescription, setGoalDescription] = useState('');
  const [actionTitle, setActionTitle] = useState('');
  const [actionResponsible, setActionResponsible] = useState('');
  const [review, setReview] = useState('');
  const [nextSteps, setNextSteps] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadPlans = useCallback(async () => {
    try {
      const rows = await apiFetch<Plan[]>(`/students/${studentId}/support-plans`);
      setPlans(rows);
    } catch (e: any) { setError(e?.message || (ht ? 'Plan yo pa chaje.' : 'Impossible de charger les plans.')); }
  }, [studentId, ht]);

  useEffect(() => {
    apiFetch<Staff[]>('/students/support-responsibles').then(rows => {
      setStaff(rows);
      if (rows[0]) { setResponsible(rows[0].id); setActionResponsible(rows[0].id); }
    }).catch((e: any) => setError(e?.message || 'Impossible de charger les responsables.'));
    void loadPlans();
  }, [loadPlans]);

  const refreshDetail = async (id: string) => {
    setError('');
    try { setDetail(await apiFetch<Detail>(`/students/support-plans/${id}`)); }
    catch (e: any) { setError(e?.message || 'Impossible de charger le plan.'); }
  };

  const run = async (operation: () => Promise<any>, success: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await operation(); setNotice(success); await loadPlans(); if (detail) await refreshDetail(detail.id); }
    catch (e: any) { setError(e?.message || (ht ? 'Aksyon an echwe.' : 'L’action a échoué.')); }
    finally { setBusy(false); }
  };

  const createPlan = () => run(async () => {
    if (!title.trim() || !responsible) throw new Error(ht ? 'Ranpli tit la epi chwazi responsab la.' : 'Saisissez un titre et choisissez un responsable.');
    const created = await apiFetch<Plan>(`/students/${studentId}/support-plans`, { method: 'POST', body: JSON.stringify({ title, context, responsibleUserId: responsible }) });
    setTitle(''); setContext(''); await refreshDetail(created.id);
  }, ht ? 'Plan an kreye.' : 'Plan créé.');

  const addGoal = () => detail && run(async () => {
    if (!goalTitle.trim()) throw new Error(ht ? 'Mete tit objektif la.' : 'Saisissez le titre de l’objectif.');
    await apiFetch(`/students/support-plans/${detail.id}/goals`, { method: 'POST', body: JSON.stringify({ title: goalTitle, description: goalDescription }) });
    setGoalTitle(''); setGoalDescription('');
  }, ht ? 'Objektif la ajoute.' : 'Objectif ajouté.');

  const addAction = () => detail && run(async () => {
    if (!actionTitle.trim() || !actionResponsible) throw new Error(ht ? 'Chwazi aksyon ak responsab.' : 'Saisissez une action et choisissez son responsable.');
    await apiFetch(`/students/support-plans/${detail.id}/actions`, { method: 'POST', body: JSON.stringify({ title: actionTitle, responsibleUserId: actionResponsible }) });
    setActionTitle('');
  }, ht ? 'Aksyon an ajoute.' : 'Action ajoutée.');

  const addReview = () => detail && run(async () => {
    if (!review.trim()) throw new Error(ht ? 'Ekri rezime swivi a.' : 'Saisissez le compte-rendu du suivi.');
    await apiFetch(`/students/support-plans/${detail.id}/reviews`, { method: 'POST', body: JSON.stringify({ progressSummary: review, nextSteps }) });
    setReview(''); setNextSteps('');
  }, ht ? 'Swivi a anrejistre.' : 'Suivi enregistré.');

  return <section className="mt-4 border-t border-[#E3EAE5] pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-sm font-bold text-[#34443A]">{ht ? 'Plan akonpayman' : 'Plans d’accompagnement'}</h4>
      <span className="text-xs text-[#69766F]">{plans.length} {ht ? 'plan' : 'plan(s)'}</span>
    </div>
    {error && <p role="alert" className="mt-2 border border-[#FECACA] bg-[#FEF2F2] p-2 text-xs text-[#B91C1C]">{error}</p>}
    {notice && <p role="status" className="mt-2 border border-[#B9DCC7] bg-[#EAF7EF] p-2 text-xs text-[#0B3D2E]">{notice}</p>}
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label className="text-xs font-semibold text-[#34443A]">{ht ? 'Tit plan' : 'Titre du plan'}<input className={field} value={title} onChange={e => setTitle(e.target.value)} maxLength={3000} /></label>
      <label className="text-xs font-semibold text-[#34443A]">{ht ? 'Responsab' : 'Responsable'}<select className={field} value={responsible} onChange={e => setResponsible(e.target.value)}><option value="">{ht ? 'Chwazi' : 'Sélectionner'}</option>{staff.map(person => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#34443A] sm:col-span-2">{ht ? 'Kontèks konfidansyèl' : 'Contexte confidentiel'}<textarea className={field} rows={2} value={context} onChange={e => setContext(e.target.value)} maxLength={8000} /></label>
    </div>
    <div className="mt-2 flex justify-end"><button type="button" className={button} disabled={busy || !staff.length} onClick={() => void createPlan()}>{ht ? 'Kreye plan' : 'Créer le plan'}</button></div>
    {plans.length > 0 && <div className="mt-3 space-y-2">{plans.map(plan => <div key={plan.id} className="flex flex-wrap items-center justify-between gap-2 border border-[#E3EAE5] p-3">
      <div><p className="text-sm font-semibold text-[#34443A]">{plan.title}</p><p className="text-xs text-[#69766F]">{plan.responsibleName} · {plan.status}{plan.targetDate ? ` · ${plan.targetDate}` : ''}</p></div>
      <button type="button" className={secondary} onClick={() => void refreshDetail(plan.id)}>{ht ? 'Louvri' : 'Ouvrir'}</button>
    </div>)}</div>}
    {detail && <div className="mt-4 space-y-4 border border-[#E3EAE5] bg-[#F7F9F7] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h5 className="font-bold text-[#17251D]">{detail.title}</h5><p className="text-xs text-[#69766F]">{detail.responsibleName} · {detail.status}</p></div>{detail.status !== 'CLOSED' && <button type="button" className={secondary} disabled={busy} onClick={() => void run(() => apiFetch(`/students/support-plans/${detail.id}`, { method: 'PATCH', body: JSON.stringify({ status: detail.status === 'DRAFT' ? 'ACTIVE' : 'CLOSED' }) }), ht ? 'Estati plan an mete ajou.' : 'Statut du plan mis à jour.')}>{detail.status === 'DRAFT' ? (ht ? 'Aktive' : 'Activer') : (ht ? 'Fèmen plan' : 'Clôturer')}</button>}</div>
      <div><h6 className="text-xs font-bold uppercase tracking-wide text-[#69766F]">{ht ? 'Objektif' : 'Objectifs'}</h6>{detail.goals.map(g => <p key={g.id} className="mt-1 border-l-2 border-[#0B3D2E] bg-white px-2 py-1 text-sm text-[#34443A]">{g.title} <span className="text-xs text-[#69766F]">· {g.status}</span></p>)}
        {detail.status !== 'CLOSED' && <div className="mt-2 grid grid-cols-1 gap-2"><input className={field} value={goalTitle} onChange={e => setGoalTitle(e.target.value)} placeholder={ht ? 'Nouvo objektif' : 'Nouvel objectif'} /><textarea className={field} rows={2} value={goalDescription} onChange={e => setGoalDescription(e.target.value)} placeholder={ht ? 'Detay' : 'Description'} /><div className="flex justify-end"><button type="button" className={secondary} disabled={busy} onClick={() => void addGoal()}>{ht ? 'Ajoute objektif' : 'Ajouter un objectif'}</button></div></div>}
      </div>
      <div><h6 className="text-xs font-bold uppercase tracking-wide text-[#69766F]">{ht ? 'Aksyon' : 'Actions'}</h6>{detail.actions.map(a => <p key={a.id} className="mt-1 border-l-2 border-[#D4A72C] bg-white px-2 py-1 text-sm text-[#34443A]">{a.title} <span className="text-xs text-[#69766F]">· {a.responsibleName} · {a.status}</span></p>)}
        {detail.status !== 'CLOSED' && <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2"><input className={field} value={actionTitle} onChange={e => setActionTitle(e.target.value)} placeholder={ht ? 'Nouvo aksyon' : 'Nouvelle action'} /><select className={field} value={actionResponsible} onChange={e => setActionResponsible(e.target.value)}>{staff.map(person => <option key={person.id} value={person.id}>{person.fullName}</option>)}</select><div className="flex justify-end sm:col-span-2"><button type="button" className={secondary} disabled={busy} onClick={() => void addAction()}>{ht ? 'Ajoute aksyon' : 'Ajouter une action'}</button></div></div>}
      </div>
      <div><h6 className="text-xs font-bold uppercase tracking-wide text-[#69766F]">{ht ? 'Swivi ak reyizyon' : 'Suivis et révisions'}</h6>{detail.reviews.map(r => <article key={r.id} className="mt-2 bg-white p-2"><p className="text-xs font-semibold text-[#34443A]">{r.reviewerName} · {new Date(r.reviewedAt).toLocaleDateString()}</p><p className="mt-1 text-sm text-[#34443A]">{r.progressSummary}</p>{r.nextSteps && <p className="mt-1 text-xs text-[#69766F]">{r.nextSteps}</p>}</article>)}
        {detail.status !== 'CLOSED' && <div className="mt-2 space-y-2"><textarea className={field} rows={2} value={review} onChange={e => setReview(e.target.value)} placeholder={ht ? 'Rezime pwogrè' : 'Compte-rendu de progression'} /><textarea className={field} rows={2} value={nextSteps} onChange={e => setNextSteps(e.target.value)} placeholder={ht ? 'Pwochen etap' : 'Prochaines étapes'} /><div className="flex justify-end"><button type="button" className={secondary} disabled={busy} onClick={() => void addReview()}>{ht ? 'Anrejistre swivi' : 'Enregistrer le suivi'}</button></div></div>}
      </div>
    </div>}
  </section>;
};

export default StudentSupportPlansPanel;
