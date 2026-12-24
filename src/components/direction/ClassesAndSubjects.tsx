import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import { Plus, Layers, BookOpen, GraduationCap, RefreshCw } from 'lucide-react';

export const ClassesAndSubjects: React.FC = () => {
  const { showToast } = useToast();
  const [classes, setClasses] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [activeTab, setActiveTab] = useState<'CLASSES' | 'SUBJECTS'>('CLASSES');
  const [newClassModal, setNewClassModal] = useState(false);
  const [className, setClassName] = useState('');
  const [classLevel, setClassLevel] = useState('Secondaire');

  const [newSubjectModal, setNewSubjectModal] = useState(false);
  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [coefficient, setCoefficient] = useState(2);

  const loadData = async () => {
    setLoading(true);
    try {
      const [cRes, sRes] = await Promise.all([
        apiFetch<any[]>('/classes'),
        apiFetch<any[]>('/subjects'),
      ]);
      setClasses(cRes || []);
      setSubjects(sRes || []);
    } catch (err: any) {
      showToast(err.message || 'Erreur de chargement.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !className.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/classes', {
        method: 'POST',
        body: JSON.stringify({ name: className.trim(), level: classLevel }),
      });
      showToast('Classe ajoutée.', 'success');
      setNewClassModal(false);
      setClassName('');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la classe.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || !subjectName.trim() || !subjectCode.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/subjects', {
        method: 'POST',
        body: JSON.stringify({ name: subjectName.trim(), code: subjectCode.trim().toUpperCase(), coefficient }),
      });
      showToast('Matière ajoutée.', 'success');
      setNewSubjectModal(false);
      setSubjectName('');
      setSubjectCode('');
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Erreur lors de la création de la matière.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-[#DDE7E0] bg-gradient-to-br from-[#0B3D2E] to-[#145A43] p-5 text-white sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div><p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/65">Organisation pédagogique</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">Classes et matières</h2><p className="mt-2 max-w-xl text-sm leading-6 text-white/75">Structurez les niveaux, les classes et les matières enseignées dans votre établissement.</p></div>
        <button type="button" onClick={loadData} disabled={loading} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-white/30 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`} />Actualiser</button>
      </header>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Classes enregistrées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{classes.length}</p></div>
        <div className="rounded-xl border border-[#E3EAE5] bg-white p-4"><p className="text-xs font-semibold text-[#69736D]">Matières enregistrées</p><p className="mt-2 text-2xl font-bold tabular-nums text-[#14251C]">{subjects.length}</p></div>
        <div className="col-span-2 rounded-xl border border-[#E3EAE5] bg-white p-4 sm:col-span-1"><p className="text-xs font-semibold text-[#69736D]">État des données</p><p className="mt-2 text-sm font-bold text-[#17633D]">{loading?'Actualisation…':'Synchronisées'}</p></div>
      </div>
      <div className="flex flex-col gap-3 border-b border-[#E3EAE5] pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-lg border border-[#E3EAE5] bg-[#F4F7F4] p-1">
          <button onClick={()=>setActiveTab('CLASSES')} className={`min-h-10 rounded-md px-4 text-xs font-bold transition ${activeTab==='CLASSES'?'bg-white text-[#0B3D2E] shadow-sm':'text-[#69736D] hover:text-[#14251C]'}`}><span className="inline-flex items-center gap-2"><Layers className="h-4 w-4" />Classes <span className="rounded bg-[#EAF1EB] px-1.5 py-0.5">{classes.length}</span></span></button>
          <button onClick={()=>setActiveTab('SUBJECTS')} className={`min-h-10 rounded-md px-4 text-xs font-bold transition ${activeTab==='SUBJECTS'?'bg-white text-[#0B3D2E] shadow-sm':'text-[#69736D] hover:text-[#14251C]'}`}><span className="inline-flex items-center gap-2"><BookOpen className="h-4 w-4" />Matières <span className="rounded bg-[#EAF1EB] px-1.5 py-0.5">{subjects.length}</span></span></button>
        </div>
        <button onClick={()=>activeTab==='CLASSES'?setNewClassModal(true):setNewSubjectModal(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#145A43]"><Plus className="h-4 w-4" />{activeTab==='CLASSES'?'Ajouter une classe':'Ajouter une matière'}</button>
      </div>
      {loading ? <div className="rounded-xl border border-[#E3EAE5] bg-white p-10 text-center text-sm text-[#69736D]">Chargement de la structure…</div> : activeTab==='CLASSES' ? (
        classes.length===0 ? <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><GraduationCap className="mx-auto h-9 w-9 text-[#9BAAA0]" /><h3 className="mt-3 text-sm font-bold text-[#14251C]">Aucune classe enregistrée</h3><p className="mt-1 text-xs text-[#69736D]">Créez les classes de votre établissement pour organiser les inscriptions et les cours.</p><button onClick={()=>setNewClassModal(true)} className="mt-4 rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white">Créer la première classe</button></div> :
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{classes.map(c=><article key={c.id} className="rounded-xl border border-[#E3EAE5] bg-white p-4 transition hover:border-[#B7C9BB]"><div className="flex items-start justify-between gap-3"><span className="rounded-md bg-[#EAF3EC] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#17633D]">{c.level||'Général'}</span><Layers className="h-5 w-5 text-[#8A9A8F]" /></div><h3 className="mt-4 text-lg font-bold text-[#14251C]">{c.name}</h3><p className="mt-1 text-xs text-[#69736D]">Classe de l’établissement</p><div className="mt-4 border-t border-[#EDF1ED] pt-3 text-[11px] font-medium text-[#69736D]">Année académique en cours</div></article>)}</div>
      ) : (
        subjects.length===0 ? <div className="rounded-xl border border-dashed border-[#C9D6CD] bg-white px-5 py-12 text-center"><BookOpen className="mx-auto h-9 w-9 text-[#9BAAA0]" /><h3 className="mt-3 text-sm font-bold text-[#14251C]">Aucune matière enregistrée</h3><p className="mt-1 text-xs text-[#69736D]">Ajoutez les matières et leurs coefficients pour préparer l’organisation pédagogique.</p><button onClick={()=>setNewSubjectModal(true)} className="mt-4 rounded-lg bg-[#0B3D2E] px-4 py-2.5 text-xs font-bold text-white">Ajouter la première matière</button></div> :
        <div className="overflow-hidden rounded-xl border border-[#E3EAE5] bg-white"><div className="hidden overflow-x-auto sm:block"><table className="w-full text-left text-sm"><thead className="bg-[#F4F7F4] text-[11px] uppercase tracking-wide text-[#69736D]"><tr><th className="px-4 py-3">Matière</th><th className="px-4 py-3">Code</th><th className="px-4 py-3">Coefficient</th></tr></thead><tbody className="divide-y divide-[#EDF1ED]">{subjects.map(s=><tr key={s.id} className="hover:bg-[#F8FAF8]"><td className="px-4 py-3 font-semibold text-[#14251C]">{s.name}</td><td className="px-4 py-3 font-mono text-xs font-semibold text-[#0B3D2E]">{s.code}</td><td className="px-4 py-3"><span className="rounded-md bg-[#EEF4F0] px-2.5 py-1 font-mono text-xs font-bold text-[#0B3D2E]">{s.coefficient||1}</span></td></tr>)}</tbody></table></div><div className="space-y-2 p-3 sm:hidden">{subjects.map(s=><article key={s.id} className="flex items-center justify-between gap-3 rounded-lg border border-[#E3EAE5] p-3"><div className="min-w-0"><h3 className="truncate text-sm font-bold text-[#14251C]">{s.name}</h3><p className="mt-1 font-mono text-[11px] text-[#69736D]">{s.code}</p></div><div className="shrink-0 text-right"><p className="text-[10px] uppercase text-[#87918A]">Coef.</p><p className="text-lg font-bold text-[#0B3D2E]">{s.coefficient||1}</p></div></article>)}</div></div>
      )}
      {newClassModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="create-class-title"><div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0B3D2E]">Structure pédagogique</p><h3 id="create-class-title" className="mt-1 text-lg font-bold text-[#14251C]">Créer une classe</h3><p className="mt-1 text-xs text-[#69736D]">Renseignez le nom et le niveau de cette classe.</p></div><form onSubmit={handleCreateClass} className="space-y-4"><label className="block text-xs font-semibold text-[#46534B]">Nom de la classe *<input type="text" required maxLength={80} placeholder="Ex. : NS4, 9e AF…" value={className} onChange={e=>setClassName(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" /></label><label className="block text-xs font-semibold text-[#46534B]">Niveau *<select value={classLevel} onChange={e=>setClassLevel(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] bg-white px-3 text-sm"><option value="Fondamentale">Fondamentale</option><option value="Secondaire">Secondaire</option><option value="Professionnel">Professionnel</option></select></label><div className="flex flex-col-reverse gap-2 border-t border-[#EDF1ED] pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setNewClassModal(false)} className="min-h-11 rounded-lg border border-[#D8E1DA] px-4 text-sm font-semibold text-[#46534B]">Annuler</button><button type="submit" disabled={saving || !className.trim()} className="min-h-11 rounded-lg bg-[#0B3D2E] px-4 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Création…' : 'Créer la classe'}</button></div></form></div></div>}
      {newSubjectModal && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="create-subject-title"><div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6"><div className="mb-5"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#0B3D2E]">Structure pédagogique</p><h3 id="create-subject-title" className="mt-1 text-lg font-bold text-[#14251C]">Créer une matière</h3><p className="mt-1 text-xs text-[#69736D]">Définissez son intitulé, son code et son coefficient.</p></div><form onSubmit={handleCreateSubject} className="space-y-4"><label className="block text-xs font-semibold text-[#46534B]">Nom de la matière *<input type="text" required maxLength={100} placeholder="Ex. : Mathématiques" value={subjectName} onChange={e=>setSubjectName(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" /></label><label className="block text-xs font-semibold text-[#46534B]">Code / sigle *<input type="text" required maxLength={10} placeholder="Ex. : MATH" value={subjectCode} onChange={e=>setSubjectCode(e.target.value.toUpperCase())} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 font-mono text-sm uppercase outline-none focus:border-[#0B3D2E]" /></label><label className="block text-xs font-semibold text-[#46534B]">Coefficient *<input type="number" min={1} max={1000000} required value={coefficient} onChange={e=>setCoefficient(parseInt(e.target.value)||1)} className="mt-1.5 min-h-11 w-full rounded-lg border border-[#D8E1DA] px-3 text-sm outline-none focus:border-[#0B3D2E]" /></label><div className="flex flex-col-reverse gap-2 border-t border-[#EDF1ED] pt-4 sm:flex-row sm:justify-end"><button type="button" onClick={()=>setNewSubjectModal(false)} className="min-h-11 rounded-lg border border-[#D8E1DA] px-4 text-sm font-semibold text-[#46534B]">Annuler</button><button type="submit" disabled={saving || !subjectName.trim()||!subjectCode.trim()} className="min-h-11 rounded-lg bg-[#0B3D2E] px-4 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Création…' : 'Créer la matière'}</button></div></form></div></div>}
    </section>
  );
};

export default ClassesAndSubjects;
