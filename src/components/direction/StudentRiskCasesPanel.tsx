import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

type RiskCase = {
  id: string; studentId: string; firstName: string; lastName: string; matricule: string;
  className: string | null; indicator: string; observedValue: number; threshold: number;
  windowDays: number; explanation: string; status: string; assignedToUserId: string | null;
  assignedToName: string | null; firstDetectedAt: string; lastDetectedAt: string;
  occurrenceCount: number; resolvedAt: string | null;
};
type Staff = { id: string; fullName: string; role: string };
type CaseEvent = {
  id: string; eventType: string; actorName: string; previousValue: string | null;
  newValue: string | null; note: string; createdAt: string;
};

const statusOptions = ['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'DISMISSED'];
const StudentRiskCasesPanel: React.FC<{ language: string }> = ({ language }) => {
  const { showToast } = useToast();
  const ht = language === 'ht';
  const [cases, setCases] = useState<RiskCase[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [histories, setHistories] = useState<Record<string, CaseEvent[]>>({});
  const [openHistory, setOpenHistory] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [caseRows, staffRows] = await Promise.all([
        apiFetch<RiskCase[]>('/students/at-risk/cases'),
        apiFetch<Staff[]>('/students/support-responsibles'),
      ]);
      setCases(Array.isArray(caseRows) ? caseRows : []);
      setStaff(Array.isArray(staffRows) ? staffRows : []);
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Dosye risk yo pa ka chaje.' : 'Impossible de charger les dossiers de risque.'), 'error');
    } finally { setLoading(false); }
  }, [showToast, ht]);

  useEffect(() => { void load(); }, [load]);

  const evaluate = async () => {
    setEvaluating(true);
    try {
      const result = await apiFetch<{ created: number; refreshed: number; configured: boolean }>('/students/at-risk/evaluate', {
        method: 'POST', body: JSON.stringify({}),
      });
      showToast(ht
        ? 'Evalyasyon fini: ' + result.created + ' nouvo, ' + result.refreshed + ' mete ajou.'
        : 'Évaluation terminée : ' + result.created + ' nouveau(x), ' + result.refreshed + ' actualisé(s).',
        'success');
      await load();
    } catch (error: any) {
      showToast(error?.message || (ht ? 'Evalyasyon an echwe.' : 'Évaluation impossible.'), 'error');
    } finally { setEvaluating(false); }
  };

  const update = async (item: RiskCase, patch: { status?: string; assignedToUserId?: string | null; resolutionNote?: string }) => {
    setBusyId(item.id);
    try {
      await apiFetch('/students/at-risk/cases/' + item.id, { method: 'PATCH', body: JSON.stringify(patch) });
      showToast(ht ? 'Dosye a mete ajou.' : 'Dossier mis à jour.', 'success');
      await load();
    } catch (error: any) { showToast(error?.message || 'Mise à jour impossible.', 'error'); }
    finally { setBusyId(''); }
  };

  const addNote = async (item: RiskCase) => {
    const note = (notes[item.id] || '').trim();
    if (!note) return;
    setBusyId(item.id);
    try {
      await apiFetch('/students/at-risk/cases/' + item.id + '/events', {
        method: 'POST', body: JSON.stringify({ note }),
      });
      setNotes((current) => ({ ...current, [item.id]: '' }));
      showToast(ht ? 'Nòt entèvansyon an anrejistre.' : 'Note de suivi enregistrée.', 'success');
      if (openHistory === item.id) await loadHistory(item.id);
    } catch (error: any) { showToast(error?.message || 'Note impossible à enregistrer.', 'error'); }
    finally { setBusyId(''); }
  };

  const loadHistory = async (id: string) => {
    try {
      const rows = await apiFetch<CaseEvent[]>('/students/at-risk/cases/' + id + '/events');
      setHistories((current) => ({ ...current, [id]: Array.isArray(rows) ? rows : [] }));
      setOpenHistory(id);
    } catch (error: any) { showToast(error?.message || 'Historique indisponible.', 'error'); }
  };

  const label = (status: string) => ({
    OPEN: ht ? 'Louvri' : 'Ouvert',
    ACKNOWLEDGED: ht ? 'Pran an konsiderasyon' : 'Pris en compte',
    IN_PROGRESS: ht ? 'An tretman' : 'En cours',
    RESOLVED: ht ? 'Rezoud' : 'Résolu',
    DISMISSED: ht ? 'Fèmen san swivi' : 'Classé sans suite',
  } as Record<string, string>)[status] || status;

  const eventLabel = (type: string) => ({
    DETECTED: ht ? 'Siyal detekte' : 'Signal détecté',
    ASSIGNED: ht ? 'Responsab chanje' : 'Responsable modifié',
    STATUS_CHANGED: ht ? 'Estati chanje' : 'Statut modifié',
    NOTE_ADDED: ht ? 'Nòt ajoute' : 'Note ajoutée',
  } as Record<string, string>)[type] || type;

  return (
    <section className="space-y-3 border border-[#DCE5DF] bg-[#F9FBF9] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-[#14251C]">{ht ? 'Dosye alèt ak entèvansyon' : 'Dossiers d’alerte et interventions'}</h3>
          <p className="mt-1 text-xs text-[#69736D]">{ht ? 'Evalye siyal yo, bay yon responsab epi konsève tras swivi.' : 'Évaluez les signaux, attribuez un responsable et conservez l’historique des suivis.'}</p>
        </div>
        <button type="button" onClick={() => void evaluate()} disabled={evaluating || loading} className="min-h-11 border border-[#176B43] bg-[#176B43] px-4 text-sm font-semibold text-white disabled:opacity-50">
          {evaluating ? (ht ? 'Evalyasyon…' : 'Évaluation…') : (ht ? 'Evalye epi mete ajou dosye yo' : 'Évaluer et actualiser les dossiers')}
        </button>
      </div>
      {loading ? <p className="border border-[#E3EAE5] bg-white p-4 text-sm text-[#69736D]">{ht ? 'Ap chaje dosye yo…' : 'Chargement des dossiers…'}</p>
        : cases.length === 0 ? <p className="border border-[#E3EAE5] bg-white p-4 text-sm text-[#69736D]">{ht ? 'Pa gen dosye pou kounye a. Lanse yon evalyasyon.' : 'Aucun dossier pour le moment. Lancez une évaluation.'}</p>
        : <div className="space-y-3">{cases.map((item) => {
          const closed = ['RESOLVED', 'DISMISSED'].includes(item.status);
          return (
            <article key={item.id} className="space-y-3 border border-[#E3EAE5] bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="font-bold text-[#14251C]">{item.firstName} {item.lastName}</h4>
                  <p className="text-xs text-[#69736D]">{item.matricule} · {item.className || (ht ? 'San klas' : 'Classe non renseignée')}</p>
                  <p className="mt-2 text-sm font-semibold text-[#34483B]">{item.indicator} · {item.observedValue} / {item.threshold}</p>
                  <p className="mt-1 text-xs leading-5 text-[#69736D]">{item.explanation}</p>
                </div>
                <span className="border border-[#DCE5DF] px-2 py-1 text-xs font-semibold text-[#34483B]">{label(item.status)}</span>
              </div>
              <p className="text-xs text-[#69736D]">
                {ht ? 'Premye deteksyon' : 'Première détection'} : {new Date(item.firstDetectedAt).toLocaleDateString()} ·
                {ht ? ' Dènye deteksyon' : ' Dernière détection'} : {new Date(item.lastDetectedAt).toLocaleDateString()} ·
                {item.occurrenceCount} {ht ? 'deteksyon' : 'détection(s)'}
              </p>
              {!closed && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-[#34483B]">{ht ? 'Responsab dosye a' : 'Responsable du dossier'}
                    <select value={item.assignedToUserId || ''} disabled={busyId === item.id} onChange={(e) => void update(item, { assignedToUserId: e.target.value || null })} className="mt-1 min-h-10 w-full border border-[#DCE5DF] bg-white px-2 text-sm font-normal">
                      <option value="">{ht ? 'Pa asiyen' : 'Non attribué'}</option>
                      {staff.map((person) => <option key={person.id} value={person.id}>{person.fullName} — {person.role}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-[#34483B]">{ht ? 'Estati dosye a' : 'Statut du dossier'}
                    <select value={item.status} disabled={busyId === item.id} onChange={(e) => {
                      const nextStatus = e.target.value;
                      const reason = (notes[item.id] || '').trim();
                      if (['RESOLVED', 'DISMISSED'].includes(nextStatus) && reason.length < 12) {
                        showToast(ht ? 'Ekri yon rezon ki gen omwen 12 karaktè anvan ou fèmen dosye a.' : 'Saisissez un motif d’au moins 12 caractères avant de clôturer le dossier.', 'error');
                        return;
                      }
                      void update(item, { status: nextStatus, resolutionNote: reason || undefined });
                    }} className="mt-1 min-h-10 w-full border border-[#DCE5DF] bg-white px-2 text-sm font-normal">
                      {statusOptions.map((status) => <option key={status} value={status}>{label(status)}</option>)}
                    </select>
                  </label>
                  <div className="flex gap-2 sm:col-span-2">
                    <input value={notes[item.id] || ''} onChange={(e) => setNotes((current) => ({ ...current, [item.id]: e.target.value }))} maxLength={3000} placeholder={ht ? 'Nòt swivi oswa rezon pou fèmen dosye a' : 'Note de suivi ou motif de clôture'} className="min-h-10 min-w-0 flex-1 border border-[#DCE5DF] px-3 text-sm" />
                    <button type="button" disabled={busyId === item.id || !(notes[item.id] || '').trim()} onClick={() => void addNote(item)} className="min-h-10 border border-[#176B43] px-3 text-xs font-semibold text-[#176B43] disabled:opacity-50">{ht ? 'Ajoute' : 'Ajouter'}</button>
                  </div>
                </div>
              )}
              <button type="button" onClick={() => openHistory === item.id ? setOpenHistory('') : void loadHistory(item.id)} className="min-h-9 border border-[#DCE5DF] px-3 text-xs font-semibold text-[#34483B]">
                {openHistory === item.id ? (ht ? 'Kache istorik' : 'Masquer l’historique') : (ht ? 'Wè istorik entèvansyon' : 'Voir l’historique des interventions')}
              </button>
              {openHistory === item.id && (
                <div className="space-y-2 border-l-2 border-[#176B43] pl-3">
                  {(histories[item.id] || []).map((event) => (
                    <div key={event.id} className="text-xs">
                      <p className="font-semibold text-[#34483B]">{eventLabel(event.eventType)} · {event.actorName} · {new Date(event.createdAt).toLocaleString()}</p>
                      {event.note && <p className="mt-1 whitespace-pre-wrap text-[#69736D]">{event.note}</p>}
                      {(event.previousValue || event.newValue) && <p className="mt-1 text-[#69736D]">{event.previousValue || '—'} → {event.newValue || '—'}</p>}
                    </div>
                  ))}
                  {!histories[item.id]?.length && <p className="text-xs text-[#69736D]">{ht ? 'Pa gen evènman.' : 'Aucun événement.'}</p>}
                </div>
              )}
            </article>
          );
        })}</div>}
    </section>
  );
};

export default StudentRiskCasesPanel;
