import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useLanguage } from '../../context/LanguageContext';
import StudentSupportPlansPanel from './StudentSupportPlansPanel';
import StudentRiskCasesPanel from './StudentRiskCasesPanel';

type Indicator = 'ABSENCES' | 'TARDINESS' | 'GRADE_DECLINE' | 'MISSED_ASSIGNMENTS';
type RiskRule = { id: string; indicator: Indicator; threshold: number; windowDays: number; enabled: boolean };
type RiskSignal = { indicator: Indicator; observedValue: number; threshold: number; windowDays: number; explanation: string };
type AtRiskStudent = { id: string; firstName: string; lastName: string; matricule: string; className: string | null; signals: RiskSignal[] };
type Draft = { threshold: string; windowDays: string; enabled: boolean };

const indicatorDefinitions: { id: Indicator; title: string; description: string; unit: string }[] = [
  { id: 'ABSENCES', title: 'Absences', description: 'Absences enregistrées comme ABSENT.', unit: 'absence(s)' },
  { id: 'TARDINESS', title: 'Retards', description: 'Retards enregistrés dans le registre de présence.', unit: 'retard(s)' },
  { id: 'GRADE_DECLINE', title: 'Baisse des résultats', description: 'Écart entre deux périodes comparables, à partir des notes publiées.', unit: 'point(s) de pourcentage' },
  { id: 'MISSED_ASSIGNMENTS', title: 'Devoirs non remis', description: 'Devoirs publiés dont la date limite est passée sans remise enregistrée.', unit: 'devoir(s)' },
];

const blankDraft = (): Draft => ({ threshold: '', windowDays: '', enabled: false });

const EarlyWarningManager: React.FC = () => {
  const { language } = useLanguage();
  const isKreyol = language === 'ht';
  const [rules, setRules] = useState<Record<Indicator, Draft>>({
    ABSENCES: blankDraft(), TARDINESS: blankDraft(), GRADE_DECLINE: blankDraft(), MISSED_ASSIGNMENTS: blankDraft(),
  });
  const [students, setStudents] = useState<AtRiskStudent[]>([]);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Indicator | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ruleRows, riskResult] = await Promise.all([
        apiFetch<RiskRule[]>('/students/risk-rules'),
        apiFetch<{ configured: boolean; students: AtRiskStudent[] }>('/students/at-risk'),
      ]);
      const next = {
        ABSENCES: blankDraft(), TARDINESS: blankDraft(), GRADE_DECLINE: blankDraft(), MISSED_ASSIGNMENTS: blankDraft(),
      } as Record<Indicator, Draft>;
      for (const rule of ruleRows) {
        if (indicatorDefinitions.some(item => item.id === rule.indicator)) {
          next[rule.indicator] = {
            threshold: String(rule.threshold),
            windowDays: String(rule.windowDays),
            enabled: Boolean(rule.enabled),
          };
        }
      }
      setRules(next);
      setStudents(Array.isArray(riskResult.students) ? riskResult.students : []);
      setConfigured(Boolean(riskResult.configured));
    } catch (err: any) {
      setError(err?.message || (isKreyol ? 'Done yo pa ka chaje.' : 'Impossible de charger les données.'));
    } finally {
      setLoading(false);
    }
  }, [isKreyol]);

  useEffect(() => { void load(); }, [load]);

  const activeRules = useMemo(() => indicatorDefinitions.filter(item => rules[item.id].enabled).length, [rules]);

  const updateDraft = (indicator: Indicator, patch: Partial<Draft>) => {
    setRules(current => ({ ...current, [indicator]: { ...current[indicator], ...patch } }));
  };

  const saveRule = async (indicator: Indicator) => {
    const draft = rules[indicator];
    const threshold = Number(draft.threshold);
    const windowDays = Number(draft.windowDays);
    if (!draft.threshold.trim() || !Number.isFinite(threshold) || threshold <= 0 ||
        !draft.windowDays.trim() || !Number.isInteger(windowDays) || windowDays < 1 || windowDays > 365) {
      setError(isKreyol ? 'Mete yon papòt pozitif ak yon peryòd ant 1 ak 365 jou.' : 'Saisissez un seuil positif et une période comprise entre 1 et 365 jours.');
      return;
    }
    setSaving(indicator);
    setError('');
    setNotice('');
    try {
      await apiFetch('/students/risk-rules/' + indicator, {
        method: 'PUT',
        body: JSON.stringify({ threshold, windowDays, enabled: draft.enabled }),
      });
      setNotice(isKreyol ? 'Règ la anrejistre.' : 'Règle enregistrée.');
      await load();
    } catch (err: any) {
      setError(err?.message || (isKreyol ? 'Pa kapab anrejistre règ la.' : 'Impossible d’enregistrer la règle.'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="n10-screen mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#64736A]">{isKreyol ? 'Suivi pedagojik' : 'Suivi pédagogique'}</p>
          <h1 className="mt-1 text-2xl font-bold text-[#14251C]">{isKreyol ? 'Siyal avètisman bonè' : 'Alerte précoce'}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#69736D]">
            {isKreyol ? 'Idantifye elèv ki ka bezwen sipò. Siyal yo pa janm yon sanksyon otomatik.' : 'Repérer les élèves qui pourraient avoir besoin de soutien. Un signal ne constitue jamais une sanction automatique.'}
          </p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="border border-[#DCE5DF] bg-white px-4 py-2.5 text-sm font-semibold text-[#14251C] disabled:opacity-50">
          {loading ? (isKreyol ? 'Chajman…' : 'Chargement…') : (isKreyol ? 'Rafrechi' : 'Actualiser')}
        </button>
      </header>

      {error && <div role="alert" className="border border-[#E7B9B7] bg-[#FFF8F7] p-3 text-sm text-[#8E302D]">{error}</div>}
      {notice && <div role="status" className="border border-[#B9DCC7] bg-[#F4FBF6] p-3 text-sm text-[#23623C]">{notice}</div>}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">{isKreyol ? 'Règ aktive' : 'Règles activées'}</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{activeRules}</p></div>
        <div className="border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">{isKreyol ? 'Elèv pou revize' : 'Élèves à examiner'}</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{students.length}</p></div>
        <div className="border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">{isKreyol ? 'Eta modil la' : 'État du module'}</p><p className="mt-2 text-sm font-bold text-[#14251C]">{configured ? (isKreyol ? 'Konfigire' : 'Configuré') : (isKreyol ? 'Pa konfigire' : 'Non configuré')}</p></div>
      </section>

      <section className="space-y-3">
        <div><h2 className="text-lg font-bold text-[#14251C]">{isKreyol ? 'Règ lekòl la' : 'Règles de l’établissement'}</h2><p className="mt-1 text-sm text-[#69736D]">{isKreyol ? 'Pa gen papòt ki aktive otomatikman. Se direksyon an ki defini chak règ.' : 'Aucun seuil n’est activé automatiquement. La direction définit chaque règle.'}</p></div>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {indicatorDefinitions.map(item => {
            const draft = rules[item.id];
            return <article key={item.id} className="border border-[#E3EAE5] bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div><h3 className="font-bold text-[#14251C]">{item.title}</h3><p className="mt-1 text-xs leading-5 text-[#69736D]">{item.description}</p></div>
                <label className="flex items-center gap-2 text-xs font-semibold text-[#34483B]">
                  <input type="checkbox" checked={draft.enabled} onChange={event => updateDraft(item.id, { enabled: event.target.checked })} className="h-4 w-4 accent-[#176B43]" />
                  {isKreyol ? 'Aktive' : 'Activer'}
                </label>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-[#34483B]">{isKreyol ? 'Papòt' : 'Seuil'}
                  <input type="number" min="0.01" step="0.01" value={draft.threshold} onChange={event => updateDraft(item.id, { threshold: event.target.value })} className="mt-1 block min-h-11 w-full border border-[#DCE5DF] bg-white px-3 text-sm font-normal text-[#14251C]" placeholder={item.unit} />
                </label>
                <label className="text-xs font-semibold text-[#34483B]">{isKreyol ? 'Peryòd (jou)' : 'Période (jours)'}
                  <input type="number" min="1" max="365" step="1" value={draft.windowDays} onChange={event => updateDraft(item.id, { windowDays: event.target.value })} className="mt-1 block min-h-11 w-full border border-[#DCE5DF] bg-white px-3 text-sm font-normal text-[#14251C]" placeholder="1–365" />
                </label>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="button" onClick={() => void saveRule(item.id)} disabled={saving !== null || loading} className="min-h-11 border border-[#176B43] bg-[#176B43] px-4 text-sm font-semibold text-white disabled:opacity-50">
                  {saving === item.id ? (isKreyol ? 'Anrejistreman…' : 'Enregistrement…') : (isKreyol ? 'Anrejistre règ la' : 'Enregistrer la règle')}
                </button>
              </div>
            </article>;
          })}
        </div>
      </section>

      <section className="space-y-3">
        <div><h2 className="text-lg font-bold text-[#14251C]">{isKreyol ? 'Elèv pou revize' : 'Élèves nécessitant une revue'}</h2><p className="mt-1 text-sm text-[#69736D]">{isKreyol ? 'Chak siy gen eksplikasyon li. Yon moun dwe egzamine sitiyasyon an.' : 'Chaque signal est accompagné de son explication. Une personne doit examiner la situation.'}</p></div>
        {loading ? <div className="border border-[#E3EAE5] bg-white p-6 text-sm text-[#69736D]">{isKreyol ? 'Chajman done…' : 'Chargement des données…'}</div>
          : students.length === 0 ? <div className="border border-[#E3EAE5] bg-white p-6"><p className="font-semibold text-[#14251C]">{configured ? (isKreyol ? 'Pa gen siyal pou moman an.' : 'Aucun signal détecté pour le moment.') : (isKreyol ? 'Aktive omwen yon règ pou kòmanse.' : 'Activez au moins une règle pour commencer.')}</p><p className="mt-1 text-sm text-[#69736D]">{isKreyol ? 'Pa gen done oswa papòt envante.' : 'Aucune donnée ni aucun seuil ne sont inventés.'}</p></div>
          : <div className="space-y-3">{students.map(student => <article key={student.id} className="border border-[#E3EAE5] bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold text-[#14251C]">{student.firstName} {student.lastName}</h3><p className="mt-1 text-xs text-[#69736D]">{student.matricule} · {student.className || (isKreyol ? 'San klas' : 'Classe non renseignée')}</p></div><span className="border border-[#E3EAE5] px-2 py-1 text-xs font-semibold text-[#34483B]">{student.signals.length} {isKreyol ? 'siyal' : 'signal(aux)'}</span></div>
            <ul className="mt-3 space-y-2">{student.signals.map((signal, index) => <li key={signal.indicator + index} className="border-l-2 border-[#D4A72C] bg-[#FAFAF6] px-3 py-2"><p className="text-sm font-semibold text-[#26372D]">{indicatorDefinitions.find(item => item.id === signal.indicator)?.title}</p><p className="mt-1 text-xs leading-5 text-[#5F6C63]">{signal.explanation} {isKreyol ? 'Papòt:' : 'Seuil :'} {signal.threshold}.</p></li>)}</ul>
            <StudentSupportPlansPanel studentId={student.id} language={language} />
          </article>)}</div>}
      </section>
      <StudentRiskCasesPanel language={language} />
    </div>
  );
};

export default EarlyWarningManager;
