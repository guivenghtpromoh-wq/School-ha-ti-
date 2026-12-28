import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';

type Staff = { id: string; fullName: string; role: string };
type Plan = { id: string; title: string; status: string; responsibleName: string; startDate: string | null; targetDate: string | null };
type Detail = Plan & {
  context: string;
  goals: Array<{ id: string; title: string; description: string; successCriteria: string; status: string; targetDate: string | null }>;
  actions: Array<{ id: string; goalId: string | null; title: string; description: string; responsibleUserId: string; responsibleName: string; dueDate: string | null; status: string }>;
  reviews: Array<{ id: string; reviewerName: string; progressSummary: string; nextSteps: string; reviewedAt: string }>;
};

const field = 'mt-1 block min-h-11 w-full border border-[#DCE5DF] bg-white px-3 text-sm text-[#14251C]';
const button = 'min-h-11 border border-[#176B43] bg-[#176B43] px-4 text-sm font-semibold text-white disabled:opacity-50';
const secondary = 'min-h-11 border border-[#DCE5DF] bg-white px-3 text-sm font-semibold text-[#26372D] disabled:opacity-50';

const StudentSupportPlansPanel: React.FC<{ studentId: string; language: string }> = ({ studentId, language }) => {
  const ht = language === 'ht';
  const [staff, setStaff] = useState<Staff[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [title, setTitle] = useState('');
  const [context, setContext] = useState('');
  const [responsible, setResponsible] = useState('');
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [goalTargetDate, setGoalTargetDate] = useState('');
  const [actionDueDate, setActionDueDate] = useState('');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDescription, setGoalDescription] = useState('');
  const [goalSuccessCriteria, setGoalSuccessCriteria] = useState('');
  const [actionDescription, setActionDescription] = useState('');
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

  const run = async (operation: () => Promise<any>, success: string, refreshCurrentDetail = true) => {
    setBusy(true); setError(''); setNotice('');
    try { await operation(); setNotice(success); await loadPlans(); if (refreshCurrentDetail && detail) await refreshDetail(detail.id); }
    catch (e: any) { setError(e?.message || (ht ? 'Aksyon an echwe.' : 'L’action a échoué.')); }
    finally { setBusy(false); }
  };

  const createPlan = () => run(async () => {
    if (!title.trim() || !responsible || !startDate || !targetDate) throw new Error(ht ? 'Ranpli tit, responsab ak dat plan an.' : 'Renseignez le titre, le responsable et les deux dates du plan.');
    if (targetDate < startDate) throw new Error(ht ? 'Dat fen an pa ka anvan dat kòmansman an.' : 'La date cible ne peut pas précéder la date de début.');
    const created = await apiFetch<Plan>(`/students/${studentId}/support-plans`, { method: 'POST', body: JSON.stringify({ title: title.trim(), context: context.trim(), responsibleUserId: responsible, startDate, targetDate }) });
    setTitle(''); setContext(''); setStartDate(''); setTargetDate(''); await refreshDetail(created.id);
  }, ht ? 'Plan an kreye.' : 'Plan créé.', false);

  const addGoal = () => detail && run(async () => {
    if (!goalTitle.trim() || !goalTargetDate) throw new Error(ht ? 'Mete tit objektif la ak dat sib la.' : 'Saisissez le titre de l’objectif et sa date cible.');
    await apiFetch(`/students/support-plans/${detail.id}/goals`, { method: 'POST', body: JSON.stringify({ title: goalTitle.trim(), description: goalDescription.trim(), successCriteria: goalSuccessCriteria.trim(), targetDate: goalTargetDate }) });
    setGoalTitle(''); setGoalDescription(''); setGoalSuccessCriteria(''); setGoalTargetDate('');
  }, ht ? 'Objektif la ajoute.' : 'Objectif ajouté.');

  const addAction = () => detail && run(async () => {
    if (!actionTitle.trim() || !actionResponsible || !actionDueDate) throw new Error(ht ? 'Mete aksyon, responsab ak dat limit.' : 'Saisissez l’action, son responsable et son échéance.');
    await apiFetch(`/students/support-plans/${detail.id}/actions`, { method: 'POST', body: JSON.stringify({ title: actionTitle.trim(), description: actionDescription.trim(), responsibleUserId: actionResponsible, dueDate: actionDueDate }) });
    setActionTitle(''); setActionDescription(''); setActionDueDate('');
  }, ht ? 'Aksyon an ajoute.' : 'Action ajoutée.');

  const addReview = () => detail && run(async () => {
    if (!review.trim()) throw new Error(ht ? 'Ekri rezime swivi a.' : 'Saisissez le compte-rendu du suivi.');
    await apiFetch(`/students/support-plans/${detail.id}/reviews`, { method: 'POST', body: JSON.stringify({ progressSummary: review, nextSteps }) });
    setReview(''); setNextSteps('');
  }, ht ? 'Swivi a anrejistre.' : 'Suivi enregistré.');

  return <section className="mt-4 border-t border-[#E3EAE5] pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-sm font-bold text-[#26372D]">{ht ? 'Plan akonpayman' : 'Plans d’accompagnement'}</h4>
      <span className="text-xs text-[#69736D]">{plans.length} {ht ? 'plan' : 'plan(s)'}</span>
    </div>
    {error && <p role="alert" className="mt-2 border border-[#E7B9B7] bg-[#FFF8F7] p-2 text-xs text-[#8E302D]">{error}</p>}
    {notice && <p role="status" className="mt-2 border border-[#B9DCC7] bg-[#F4FBF6] p-2 text-xs text-[#23623C]">{notice}</p>}
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label className="text-xs font-semibold text-[#34483B]">{ht ? 'Tit plan an *' : 'Titre du plan *'}<input required className={field} value={title} onChange={e => setTitle(e.target.value)} maxLength={3000} placeholder={ht ? 'Eg. : Sipò pou lekti' : 'Ex. : Accompagnement en lecture'} /></label>
      <label className="text-xs font-semibold text-[#34483B]">{ht ? 'Responsab *' : 'Responsable *'}<select required className={field} value={responsible} onChange={e => setResponsible(e.target.value)}><option value="">{ht ? 'Chwazi yon responsab' : 'Choisir un responsable'}</option>{staff.map(person => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}</select></label>
      <label className="text-xs font-semibold text-[#34483B]">{ht ? 'Dat kòmansman *' : 'Date de début *'}<input required type="date" className={field} value={startDate} onChange={e => setStartDate(e.target.value)} /></label>
      <label className="text-xs font-semibold text-[#34483B]">{ht ? 'Dat sib *' : 'Date cible *'}<input required type="date" min={startDate || undefined} className={field} value={targetDate} onChange={e => setTargetDate(e.target.value)} /></label>
      <label className="text-xs font-semibold text-[#34483B] sm:col-span-2">{ht ? 'Kontèks konfidansyèl' : 'Contexte confidentiel'}<textarea className={field} rows={2} value={context} onChange={e => setContext(e.target.value)} maxLength={8000} placeholder={ht ? 'Dekri bezwen elèv la ak objektif swivi a…' : 'Décrivez les besoins observés et l’objectif de l’accompagnement…'} /></label>
    </div>
    <div className="mt-2 flex justify-end"><button type="button" className={button} disabled={busy || !staff.length} onClick={() => void createPlan()}>{ht ? 'Kreye plan' : 'Créer le plan'}</button></div>
    {plans.length > 0 && <div className="mt-3 space-y-2">{plans.map(plan => <div key={plan.id} className="flex flex-wrap items-center justify-between gap-2 border border-[#E3EAE5] p-3">
      <div><p className="text-sm font-semibold text-[#26372D]">{plan.title}</p><p className="text-xs text-[#69736D]">{plan.responsibleName} · {plan.status}{plan.targetDate ? ` · ${plan.targetDate}` : ''}</p></div>
      <button type="button" className={secondary} onClick={() => void refreshDetail(plan.id)}>{ht ? 'Louvri' : 'Ouvrir'}</button>
    </div>)}</div>}
    {detail && <div className="mt-4 space-y-4 border border-[#DCE5DF] bg-[#FBFCFB] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h5 className="font-bold text-[#14251C]">{detail.title}</h5><p className="text-xs text-[#69736D]">{detail.responsibleName} · {detail.status}{detail.startDate ? ` · ${detail.startDate}` : ''}{detail.targetDate ? ` → ${detail.targetDate}` : ''}</p></div>{detail.status !== 'CLOSED' && <button type="button" className={secondary} disabled={busy} onClick={() => void run(() => apiFetch(`/students/support-plans/${detail.id}`, { method: 'PATCH', body: JSON.stringify({ status: detail.status === 'DRAFT' ? 'ACTIVE' : 'CLOSED' }) }), ht ? 'Estati plan an mete ajou.' : 'Statut du plan mis à jour.')}>{detail.status === 'DRAFT' ? (ht ? 'Aktive' : 'Activer') : (ht ? 'Fèmen plan' : 'Clôturer')}</button>}</div>
      <div><h6 className="text-xs font-bold uppercase tracking-wide text-[#69736D]">{ht ? 'Objektif' : 'Objectifs'}</h6>{detail.goals.map(g => <article key={g.id} className="mt-2 border-l-2 border-[#176B43] bg-white px-3 py-2"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-[#26372D]">{g.title}</p><span className="rounded-full bg-[#EEF4F0] px-2 py-0.5 text-[10px] font-semibold text-[#46534B]">{g.status}</span></div>{g.description && <p className="mt-1 text-xs text-[#69736D]">{g.description}</p>}{g.successCriteria && <p className="mt-1 text-xs text-[#46534B]">{ht ? 'Kritè siksè' : 'Critère de réussite'} : {g.successCriteria}</p>}{g.targetDate && <p className="mt-1 text-[10px] text-[#69736D]">{ht ? 'Dat sib' : 'Date cible'} : {g.targetDate}</p>}</article>)}
        {detail.status !== 'CLOSED' && <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2"><label className="text-xs font-semibold text-[#34483B] sm:col-span-2">{ht ? 'Objektif *' : 'Objectif *'}<input required className={field} value={goalTitle} onChange={e => setGoalTitle(e.target.value)} maxLength={3000} placeholder={ht ? 'Eg. : Li yon tèks kout pou kont li' : 'Ex. : Lire un court texte de façon autonome'} /></label><label className="text-xs font-semibold text-[#34483B]">{ht ? 'Dat sib *' : 'Date cible *'}<input required type="date" min={detail.startDate || undefined} max={detail.targetDate || undefined} className={field} value={goalTargetDate} onChange={e => setGoalTargetDate(e.target.value)} /></label><label className="text-xs font-semibold text-[#34483B]">{ht ? 'Detay' : 'Description'}<textarea className={field} rows={2} value={goalDescription} onChange={e => setGoalDescription(e.target.value)} maxLength={3000} placeholder={ht ? 'Kijan n ap mezire pwogrè a?' : 'Comment les progrès seront-ils observés ?'} /></label><label className="text-xs font-semibold text-[#34483B] sm:col-span-2">{ht ? 'Kritè siksè' : 'Critères de réussite'}<textarea className={field} rows={2} value={goalSuccessCriteria} onChange={e => setGoalSuccessCriteria(e.target.value)} maxLength={3000} placeholder={ht ? 'Ki rezilta ki pral montre objektif la reyalize?' : 'Quels résultats concrets permettront de valider cet objectif ?'} /></label><div className="flex justify-end sm:col-span-2"><button type="button" className={secondary} disabled={busy || !goalTitle.trim() || !goalTargetDate} onClick={() => void addGoal()}>{ht ? 'Ajoute objektif' : 'Ajouter un objectif'}</button></div></div>}
      </div>
      <div><h6 className="text-xs font-bold uppercase tracking-wide text-[#69736D]">{ht ? 'Aksyon' : 'Actions'}</h6>{detail.actions.map(a => <article key={a.id} className="mt-2 border-l-2 border-[#D4A72C] bg-white px-3 py-2"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold text-[#26372D]">{a.title}</p><span className="rounded-full bg-[#FFF6DE] px-2 py-0.5 text-[10px] font-semibold text-[#76540A]">{a.status}</span></div>{a.description && <p className="mt-1 text-xs text-[#69736D]">{a.description}</p>}<p className="mt-1 text-[10px] text-[#69736D]">{a.responsibleName}{a.dueDate ? ` · ${ht ? 'Dat limit' : 'Échéance'} : ${a.dueDate}` : ''}</p></article>)}
        {detail.status !== 'CLOSED' && <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2"><label className="text-xs font-semibold text-[#34483B]">{ht ? 'Aksyon *' : 'Action *'}<input required className={field} value={actionTitle} onChange={e => setActionTitle(e.target.value)} maxLength={3000} placeholder={ht ? 'Eg. : Fè de egzèsis lekti pa semèn' : 'Ex. : Prévoir deux exercices de lecture par semaine'} /></label><label className="text-xs font-semibold text-[#34483B]">{ht ? 'Responsab *' : 'Responsable *'}<select required className={field} value={actionResponsible} onChange={e => setActionResponsible(e.target.value)}><option value="">{ht ? 'Chwazi' : 'Sélectionner'}</option>{staff.map(person => <option key={person.id} value={person.id}>{person.fullName}</option>)}</select></label><label className="text-xs font-semibold text-[#34483B]">{ht ? 'Dat limit *' : 'Échéance *'}<input required type="date" min={detail.startDate || undefined} max={detail.targetDate || undefined} className={field} value={actionDueDate} onChange={e => setActionDueDate(e.target.value)} /></label><label className="text-xs font-semibold text-[#34483B] sm:col-span-2">{ht ? 'Detay aksyon an' : 'Détail de l’action'}<textarea className={field} rows={2} value={actionDescription} onChange={e => setActionDescription(e.target.value)} maxLength={3000} placeholder={ht ? 'Dekri sa responsab la dwe fè…' : 'Précisez le travail attendu du responsable…'} /></label><div className="flex items-end justify-end sm:col-span-2"><button type="button" className={secondary} disabled={busy || !actionTitle.trim() || !actionResponsible || !actionDueDate} onClick={() => void addAction()}>{ht ? 'Ajoute aksyon' : 'Ajouter une action'}</button></div></div>}
      </div>
      <div><h6 className="text-xs font-bold uppercase tracking-wide text-[#69736D]">{ht ? 'Swivi ak reyizyon' : 'Suivis et révisions'}</h6>{detail.reviews.map(r => <article key={r.id} className="mt-2 bg-white p-2"><p className="text-xs font-semibold text-[#26372D]">{r.reviewerName} · {new Date(r.reviewedAt).toLocaleDateString()}</p><p className="mt-1 text-sm text-[#26372D]">{r.progressSummary}</p>{r.nextSteps && <p className="mt-1 text-xs text-[#69736D]">{r.nextSteps}</p>}</article>)}
        {detail.status !== 'CLOSED' && <div className="mt-2 space-y-2"><textarea className={field} rows={2} value={review} onChange={e => setReview(e.target.value)} placeholder={ht ? 'Rezime pwogrè' : 'Compte-rendu de progression'} /><textarea className={field} rows={2} value={nextSteps} onChange={e => setNextSteps(e.target.value)} placeholder={ht ? 'Pwochen etap' : 'Prochaines étapes'} /><div className="flex justify-end"><button type="button" className={secondary} disabled={busy} onClick={() => void addReview()}>{ht ? 'Anrejistre swivi' : 'Enregistrer le suivi'}</button></div></div>}
      </div>
    </div>}
  </section>;
};

export default StudentSupportPlansPanel;
