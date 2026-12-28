import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

type Framework = { id: string; name: string; description: string; status: string; subjectId: string | null };
type Domain = { id: string; name: string; description: string; orderIndex: number };
type Competency = { id: string; domainId: string; code: string; title: string; description: string };
type Level = { id: string; code: string; name: string; description: string; rank: number };
type Student = { id: string; firstName: string; lastName: string; matricule: string };
type Term = { id: string; name: string };
type Subject = { id: string; name: string };
type SchoolClass = { id: string; name: string };
type Evaluation = { id: string; studentId: string; studentName: string; competencyTitle: string; competencyCode: string; masteryLevelName: string; masteryRank: number; termName: string; evaluatedAt: string; comment: string };

const CompetencyFrameworkManager: React.FC = () => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const ht = language === 'ht';
  const [permissions, setPermissions] = useState<string[]>([]);
  const direction = user?.role === 'DIRECTION' && permissions.includes('academic.competencies.manage');
  const canEvaluate = user?.role === 'PROFESSEUR' || (user?.role === 'DIRECTION' && permissions.includes('academic.competencies.evaluate'));

  useEffect(() => {
    if (user?.role !== 'DIRECTION') return;
    let cancelled = false;
    apiFetch<{ permissions: string[] }>('/auth/permissions')
      .then((data) => { if (!cancelled) setPermissions(Array.isArray(data.permissions) ? data.permissions : []); })
      .catch(() => { if (!cancelled) setPermissions([]); });
    return () => { cancelled = true; };
  }, [user?.role]);
  const [frameworks, setFrameworks] = useState<Framework[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [framework, setFramework] = useState<Framework | null>(null);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [competencies, setCompetencies] = useState<Competency[]>([]);
  const [levels, setLevels] = useState<Level[]>([]);
  const [evaluations, setEvaluations] = useState<Evaluation[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [terms, setTerms] = useState<Term[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [classId, setClassId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [domainName, setDomainName] = useState('');
  const [competencyDomainId, setCompetencyDomainId] = useState('');
  const [competencyCode, setCompetencyCode] = useState('');
  const [competencyTitle, setCompetencyTitle] = useState('');
  const [levelCode, setLevelCode] = useState('');
  const [levelName, setLevelName] = useState('');
  const [levelRank, setLevelRank] = useState('1');
  const [studentId, setStudentId] = useState('');
  const [competencyId, setCompetencyId] = useState('');
  const [masteryLevelId, setMasteryLevelId] = useState('');
  const [termId, setTermId] = useState('');
  const [comment, setComment] = useState('');
  const [evidenceTitle, setEvidenceTitle] = useState('');
  const [evidenceType, setEvidenceType] = useState('OBSERVATION');
  const [evidenceSourceId, setEvidenceSourceId] = useState('');

  const loadFrameworks = useCallback(async () => {
    const rows = await apiFetch<Framework[]>('/competency-frameworks');
    setFrameworks(rows || []);
    setSelectedId(current => rows?.some(row => row.id === current) ? current : (rows?.[0]?.id || ''));
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    if (!id) { setFramework(null); setDomains([]); setCompetencies([]); setLevels([]); setEvaluations([]); return; }
    const data = await apiFetch<{ framework: Framework; domains: Domain[]; competencies: Competency[]; masteryLevels: Level[]; evaluations: Evaluation[] }>(`/competency-frameworks/${encodeURIComponent(id)}`);
    setFramework(data.framework);
    setDomains(data.domains || []);
    setCompetencies(data.competencies || []);
    setLevels(data.masteryLevels || []);
    setEvaluations(data.evaluations || []);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadFrameworks(),
      apiFetch<Subject[]>('/subjects'),
      apiFetch<Term[]>('/terms'),
      apiFetch<SchoolClass[]>('/classes?limit=100'),
    ]).then(([, subjectRows, termRows, classRows]) => {
      if (!active) return;
      setSubjects(subjectRows || []);
      setTerms(termRows || []);
      setClassId(classRows?.[0]?.id || '');
      setTermId(termRows?.[0]?.id || '');
    }).catch((e: any) => active && setError(e.message || 'Chargement impossible.'));
    return () => { active = false; };
  }, [loadFrameworks]);

  useEffect(() => {
    if (selectedId) loadDetail(selectedId).catch((e: any) => setError(e.message || 'Référentiel inaccessible.'));
    else { setFramework(null); setDomains([]); setCompetencies([]); setLevels([]); setEvaluations([]); }
  }, [selectedId, loadDetail]);

  useEffect(() => {
    let active = true;
    if (!classId) { setStudents([]); return; }
    apiFetch<any>(`/students?classId=${encodeURIComponent(classId)}&limit=100&page=1&paginated=true`)
      .then(result => { if (active) setStudents(result?.data || result || []); })
      .catch((e: any) => { if (active) setError(e.message || 'Élèves indisponibles.'); });
    return () => { active = false; };
  }, [classId]);

  const availableCompetencies = useMemo(() => competencies, [competencies]);
  const competencySummary = useMemo(() => competencies.map(item => ({
    ...item,
    evaluationCount: evaluations.filter(evaluation => evaluation.competencyCode === item.code).length,
  })), [competencies, evaluations]);
  const run = async (operation: () => Promise<unknown>, message: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await operation(); if (selectedId) await loadDetail(selectedId); await loadFrameworks(); setNotice(message); }
    catch (e: any) { setError(e.message || 'Opération impossible.'); }
    finally { setBusy(false); }
  };

  const createFramework = () => run(async () => {
    const created = await apiFetch<Framework>('/competency-frameworks', { method: 'POST', body: JSON.stringify({ name, description, subjectId: subjectId || null }) });
    setSelectedId(created.id); setName(''); setDescription('');
  }, ht ? 'Referans lan kreye.' : 'Référentiel créé.');

  const addDomain = () => run(async () => {
    if (!framework) return;
    await apiFetch(`/competency-frameworks/${framework.id}/domains`, { method: 'POST', body: JSON.stringify({ name: domainName }) });
    setDomainName('');
  }, ht ? 'Domèn nan ajoute.' : 'Domaine ajouté.');

  const addCompetency = () => run(async () => {
    await apiFetch(`/competency-domains/${competencyDomainId}/competencies`, { method: 'POST', body: JSON.stringify({ code: competencyCode, title: competencyTitle }) });
    setCompetencyCode(''); setCompetencyTitle('');
  }, ht ? 'Konpetans lan ajoute.' : 'Compétence ajoutée.');

  const addLevel = () => run(async () => {
    if (!framework) return;
    await apiFetch(`/competency-frameworks/${framework.id}/mastery-levels`, { method: 'POST', body: JSON.stringify({ code: levelCode, name: levelName, rank: Number(levelRank) }) });
    setLevelCode(''); setLevelName('');
  }, ht ? 'Nivo metriz la ajoute.' : 'Niveau de maîtrise ajouté.');

  const evaluate = () => run(async () => {
    const created = await apiFetch<{ id: string }>('/competency-evaluations', { method: 'POST', body: JSON.stringify({ frameworkId: selectedId, competencyId, studentId, termId, masteryLevelId, comment }) });
    if (evidenceTitle.trim()) {
      await apiFetch(`/competency-evaluations/${created.id}/evidence`, { method: 'POST', body: JSON.stringify({ title: evidenceTitle, sourceType: evidenceType, sourceId: evidenceSourceId || null }) });
      setEvidenceTitle(''); setEvidenceSourceId('');
    }
    setComment('');
  }, ht ? 'Evalyasyon an anrejistre.' : 'Évaluation enregistrée.');

  const title = ht ? 'Referans konpetans' : 'Référentiel de compétences';
  const field = 'block w-full min-h-11 border border-[#D8E1DA] bg-white px-3 text-sm text-[#14251C]';
  const label = 'block text-xs font-semibold text-[#46534B]';
  return <main className="mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-6">
    <header className="border-b border-[#DCE5DF] pb-4">
      <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#64736A]">{ht ? 'Swivi pedagojik' : 'Suivi pédagogique'}</p>
      <h1 className="mt-1 text-2xl font-bold text-[#14251C]">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[#69736D]">{ht ? 'Evalye sa elèv la metrize, dapre konpetans ak peryòd; pa sèlman yon mwayèn.' : 'Évaluer ce que l’élève maîtrise, par compétence et par période, au-delà d’une simple moyenne.'}</p>
    </header>
    {error && <div role="alert" className="border border-[#E7B9B7] bg-[#FFF8F7] p-3 text-sm text-[#8E302D]">{error}</div>}
    {notice && <div role="status" className="border border-[#B9DCC7] bg-[#F4FBF6] p-3 text-sm text-[#23623C]">{notice}</div>}
    {direction && <section className="space-y-3 border border-[#E3EAE5] bg-white p-4">
      <h2 className="font-bold text-[#14251C]">{ht ? 'Kreye yon referans' : 'Créer un référentiel'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>{ht ? 'Non' : 'Nom'}<input className={field} value={name} onChange={e => setName(e.target.value)} maxLength={160} /></label>
        <label className={label}>{ht ? 'Matyè' : 'Matière'}<select className={field} value={subjectId} onChange={e => setSubjectId(e.target.value)}><option value="">{ht ? 'Tout matyè' : 'Toutes les matières'}</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className={label + ' sm:col-span-2'}>{ht ? 'Deskripsyon' : 'Description'}<textarea className={field + ' min-h-20 py-2'} value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} /></label>
      </div>
      <button disabled={busy || !name.trim()} onClick={createFramework} className="min-h-11 bg-[#176B43] px-4 text-sm font-semibold text-white disabled:opacity-50">{ht ? 'Kreye referans lan' : 'Créer le référentiel'}</button>
    </section>}
    <section className="border border-[#E3EAE5] bg-white p-4">
      <label className={label}>{ht ? 'Referans disponib' : 'Référentiel disponible'}
        <select className={field + ' mt-1'} value={selectedId} onChange={e => setSelectedId(e.target.value)}><option value="">{ht ? 'Chwazi yon referans' : 'Sélectionner un référentiel'}</option>{frameworks.map(f => <option key={f.id} value={f.id}>{f.name} · {f.status}</option>)}</select>
      </label>
      {!framework && <p className="mt-4 text-sm text-[#69736D]">{ht ? 'Pa gen referans ki disponib.' : 'Aucun référentiel sélectionné.'}</p>}
      {framework && <div className="mt-4 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-[#14251C]">{framework.name}</h2><p className="text-sm text-[#69736D]">{framework.description || (ht ? 'Pa gen deskripsyon.' : 'Aucune description.')}</p></div>{direction && <button disabled={busy || framework.status === 'ACTIVE'} onClick={() => void run(async () => { await apiFetch(`/competency-frameworks/${framework.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: 'ACTIVE' }) }); }, ht ? 'Referans lan aktive.' : 'Référentiel activé.')} className="min-h-10 border border-[#176B43] px-3 text-sm font-semibold text-[#176B43] disabled:opacity-40">{framework.status === 'ACTIVE' ? (ht ? 'Aktif' : 'Actif') : (ht ? 'Aktive referans lan' : 'Activer le référentiel')}</button>}</div>
        {direction && <div className="grid gap-3 lg:grid-cols-3">
          <form className="space-y-2 border border-[#E3EAE5] p-3" onSubmit={e => { e.preventDefault(); void addDomain(); }}><h3 className="text-sm font-bold">{ht ? 'Ajoute domèn' : 'Ajouter un domaine'}</h3><input className={field} value={domainName} onChange={e => setDomainName(e.target.value)} placeholder={ht ? 'Non domèn' : 'Nom du domaine'} /><button disabled={busy || !domainName.trim()} className="min-h-10 w-full bg-[#176B43] px-3 text-sm font-semibold text-white disabled:opacity-50">{ht ? 'Ajoute' : 'Ajouter'}</button></form>
          <form className="space-y-2 border border-[#E3EAE5] p-3" onSubmit={e => { e.preventDefault(); void addCompetency(); }}><h3 className="text-sm font-bold">{ht ? 'Ajoute konpetans' : 'Ajouter une compétence'}</h3><select required className={field} value={competencyDomainId} onChange={e => setCompetencyDomainId(e.target.value)}><option value="">{ht ? 'Domèn' : 'Domaine'}</option>{domains.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select><input className={field} value={competencyCode} onChange={e => setCompetencyCode(e.target.value)} placeholder="Code" /><input className={field} value={competencyTitle} onChange={e => setCompetencyTitle(e.target.value)} placeholder={ht ? 'Konpetans' : 'Intitulé'} /><button disabled={busy || !competencyDomainId || !competencyCode.trim() || !competencyTitle.trim()} className="min-h-10 w-full bg-[#176B43] px-3 text-sm font-semibold text-white disabled:opacity-50">{ht ? 'Ajoute' : 'Ajouter'}</button></form>
          <form className="space-y-2 border border-[#E3EAE5] p-3" onSubmit={e => { e.preventDefault(); void addLevel(); }}><h3 className="text-sm font-bold">{ht ? 'Nivo metriz' : 'Niveau de maîtrise'}</h3><input className={field} value={levelCode} onChange={e => setLevelCode(e.target.value)} placeholder="Code (ex. ACQUIS)" /><input className={field} value={levelName} onChange={e => setLevelName(e.target.value)} placeholder={ht ? 'Non nivo' : 'Nom du niveau'} /><input type="number" min="1" max="20" className={field} value={levelRank} onChange={e => setLevelRank(e.target.value)} placeholder="Rang" /><button disabled={busy || !levelCode.trim() || !levelName.trim()} className="min-h-10 w-full bg-[#176B43] px-3 text-sm font-semibold text-white disabled:opacity-50">{ht ? 'Ajoute' : 'Ajouter'}</button></form>
        </div>}
        <div className="space-y-3">
          <h3 className="font-bold text-[#14251C]">{ht ? 'Domèn ak konpetans' : 'Domaines et compétences'}</h3>
          {domains.length === 0 ? <p className="text-sm text-[#69736D]">{ht ? 'Pa gen domèn anrejistre.' : 'Aucun domaine enregistré.'}</p> : domains.map(domain => <article key={domain.id} className="border-l-2 border-[#176B43] bg-[#F8FAF8] p-3"><h4 className="font-semibold text-[#14251C]">{domain.name}</h4><ul className="mt-2 space-y-1">{competencies.filter(c => c.domainId === domain.id).map(c => <li key={c.id} className="text-sm text-[#46534B]"><span className="mr-2 font-mono text-xs">{c.code}</span>{c.title}</li>)}</ul></article>)}
        </div>
        <div><h3 className="font-bold text-[#14251C]">{ht ? 'Nivo metriz yo' : 'Niveaux de maîtrise'}</h3><div className="mt-2 flex flex-wrap gap-2">{levels.map(level => <span key={level.id} className="border border-[#DCE5DF] px-3 py-2 text-sm">{level.rank}. {level.name} <span className="text-xs text-[#69736D]">({level.code})</span></span>)}</div>{levels.length === 0 && <p className="mt-1 text-sm text-[#69736D]">{ht ? 'Pa gen nivo defini.' : 'Aucun niveau défini.'}</p>}</div>
        <section className="space-y-3 border-t border-[#E3EAE5] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-[#14251C]">{ht ? 'Rapò pwogrè' : 'Rapport de progression'}</h3><span className="text-xs text-[#69736D]">{evaluations.length} {ht ? 'evalyasyon' : 'évaluation(s)'}</span></div>
          {evaluations.length > 0 && <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{competencySummary.filter(item => item.evaluationCount > 0).map(item => <div key={item.id} className="border border-[#E3EAE5] p-3"><p className="text-xs text-[#69736D]">{item.code}</p><p className="mt-1 text-sm font-semibold text-[#14251C]">{item.title}</p><p className="mt-1 text-lg font-bold tabular-nums text-[#176B43]">{item.evaluationCount} <span className="text-xs font-normal text-[#69736D]">{ht ? 'evalyasyon' : 'évaluation(s)'}</span></p></div>)}</div>}
          {evaluations.length === 0 ? <p className="text-sm text-[#69736D]">{ht ? 'Pa gen evalyasyon anrejistre.' : 'Aucune évaluation enregistrée.'}</p> : <div className="overflow-x-auto"><table className="w-full min-w-[620px] border-collapse text-left text-sm"><thead><tr className="border-b border-[#DCE5DF] text-xs text-[#69736D]"><th className="py-2 pr-3">{ht ? 'Elèv' : 'Élève'}</th><th className="py-2 pr-3">{ht ? 'Konpetans' : 'Compétence'}</th><th className="py-2 pr-3">{ht ? 'Nivo' : 'Maîtrise'}</th><th className="py-2 pr-3">{ht ? 'Peryòd' : 'Période'}</th></tr></thead><tbody>{evaluations.map(item => <tr key={item.id} className="border-b border-[#EEF1EE]"><td className="py-2 pr-3">{item.studentName}</td><td className="py-2 pr-3">{item.competencyCode} · {item.competencyTitle}</td><td className="py-2 pr-3">{item.masteryRank}. {item.masteryLevelName}</td><td className="py-2 pr-3">{item.termName}</td></tr>)}</tbody></table></div>}
        </section>
        {canEvaluate && <section className="space-y-3 border-t border-[#E3EAE5] pt-4">
          <h3 className="font-bold text-[#14251C]">{ht ? 'Anrejistre evalyasyon' : 'Enregistrer une évaluation'}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={label}>{ht ? 'Klas' : 'Classe'}<select className={field} value={classId} onChange={e => setClassId(e.target.value)}><option value="">{ht ? 'Chwazi klas' : 'Choisir une classe'}</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className={label}>{ht ? 'Elèv' : 'Élève'}<select className={field} value={studentId} onChange={e => setStudentId(e.target.value)}><option value="">{ht ? 'Chwazi elèv' : 'Choisir un élève'}</option>{students.map(s => <option key={s.id} value={s.id}>{s.firstName} {s.lastName} · {s.matricule}</option>)}</select></label>
            <label className={label}>{ht ? 'Konpetans' : 'Compétence'}<select className={field} value={competencyId} onChange={e => setCompetencyId(e.target.value)}><option value="">{ht ? 'Chwazi konpetans' : 'Choisir une compétence'}</option>{availableCompetencies.map(c => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}</select></label>
            <label className={label}>{ht ? 'Nivo' : 'Niveau de maîtrise'}<select className={field} value={masteryLevelId} onChange={e => setMasteryLevelId(e.target.value)}><option value="">{ht ? 'Chwazi nivo' : 'Choisir un niveau'}</option>{levels.map(l => <option key={l.id} value={l.id}>{l.rank}. {l.name}</option>)}</select></label>
            <label className={label}>{ht ? 'Peryòd' : 'Période scolaire'}<select className={field} value={termId} onChange={e => setTermId(e.target.value)}><option value="">{ht ? 'Chwazi peryòd' : 'Choisir une période'}</option>{terms.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
            <label className={label + ' sm:col-span-2'}>{ht ? 'Obsèvasyon' : 'Observation'}<textarea className={field + ' min-h-20 py-2'} value={comment} onChange={e => setComment(e.target.value)} maxLength={2000} /></label>
            <label className={label + ' sm:col-span-2'}>{ht ? 'Tit prèv (opsyonèl)' : 'Titre de la preuve (facultatif)'}<input className={field} value={evidenceTitle} onChange={e => setEvidenceTitle(e.target.value)} maxLength={160} placeholder={ht ? 'Egzanp: travay pratik, egzèsis...' : 'Ex. : travail pratique, exercice observé…'} /></label>
            {evidenceTitle.trim() && <>
              <label className={label}>{ht ? 'Kalite prèv' : 'Type de preuve'}<select className={field} value={evidenceType} onChange={e => setEvidenceType(e.target.value)}><option value="OBSERVATION">{ht ? 'Obsèvasyon' : 'Observation'}</option><option value="COURSE">{ht ? 'Kou' : 'Cours'}</option><option value="ASSESSMENT">{ht ? 'Evalyasyon' : 'Évaluation scolaire'}</option><option value="DOCUMENT">{ht ? 'Dokiman' : 'Document'}</option></select></label>
              <label className={label}>{ht ? 'ID sous (si genyen)' : 'Identifiant de la source (si applicable)'}<input className={field} value={evidenceSourceId} onChange={e => setEvidenceSourceId(e.target.value)} maxLength={160} /></label>
            </>}
          </div>
          <button onClick={evaluate} disabled={busy || !studentId || !competencyId || !masteryLevelId || !termId} className="min-h-11 bg-[#176B43] px-4 text-sm font-semibold text-white disabled:opacity-50">{ht ? 'Anrejistre evalyasyon' : 'Enregistrer l’évaluation'}</button>
        </section>}
      </div>}
    </section>
  </main>;
};

export default CompetencyFrameworkManager;
