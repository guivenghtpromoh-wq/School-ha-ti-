import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, CheckCircle2, Send } from 'lucide-react';
import { apiFetch } from '../../api/client';

const DEPARTMENTS = ['Ouest','Artibonite','Nord','Nord-Est','Nord-Ouest','Sud','Sud-Est','Grand’Anse','Nippes','Centre'];

type SchoolRequest = {
  institutionName: string; institutionType: string; address: string; city: string;
  department: string; phone: string; email: string; responsibleName: string;
  responsibleFunction: string; estimatedStudentCount: number; message: string;
};

const initialForm: SchoolRequest = {
  institutionName:'', institutionType:'FONDAMENTALE', address:'', city:'',
  department:'Ouest', phone:'', email:'', responsibleName:'',
  responsibleFunction:'Directeur Général', estimatedStudentCount:1, message:'',
};

export default function SchoolRequestPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState<SchoolRequest>(initialForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{requestId:string; message:string}|null>(null);
  const update = (key: keyof SchoolRequest, value: string | number) => setForm(current => ({...current,[key]:value}));
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setLoading(true); setError('');
    try {
      const response = await apiFetch('/school-requests', {method:'POST', body:JSON.stringify(form)});
      setResult(response as {requestId:string;message:string});
    } catch (err) { setError(err instanceof Error ? err.message : 'Impossible d’envoyer la demande.'); }
    finally { setLoading(false); }
  };
  const field = 'w-full rounded-xl border border-[#DCE5DE] bg-white px-3.5 py-3 text-sm text-[#17251D] outline-none transition focus:border-[#15945D] focus:ring-2 focus:ring-[#15945D]/10';
  const label = 'mb-1.5 block text-xs font-semibold text-[#35463B]';
  return <main className="min-h-screen bg-[#F7F9F7] px-4 py-8 text-[#17251D] sm:px-6">
    <div className="mx-auto max-w-3xl">
      <Link to="/" className="inline-flex items-center gap-2 text-sm font-semibold text-[#536159] hover:text-[#087C4B]"><ArrowLeft className="h-4 w-4"/> Retour au portail public</Link>
      <header className="mb-7 mt-6 rounded-2xl bg-[#0B3D2E] p-6 text-white sm:p-8">
        <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><Building2 className="h-5 w-5"/></span><span className="text-xs font-bold uppercase tracking-[.16em] text-[#A9D8BE]">School Haïti · Adhésion établissement</span></div>
        <h1 className="mt-5 text-2xl font-black sm:text-3xl">Demande de création d’un établissement</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75">Transmettez les informations de votre école. L’équipe School Haïti examinera le dossier avant toute création et activation du compte établissement.</p>
      </header>
      {result ? <section className="rounded-2xl border border-[#CFE6D7] bg-white p-7">
        <CheckCircle2 className="h-9 w-9 text-[#15945D]"/><h2 className="mt-4 text-xl font-bold">Demande transmise</h2>
        <p className="mt-2 text-sm leading-6 text-[#607067]">{result.message}</p>
        <div className="mt-5 rounded-xl bg-[#F1F6F2] p-4"><p className="text-xs font-semibold text-[#607067]">Référence de votre demande</p><p className="mt-1 break-all font-mono text-sm font-bold">{result.requestId}</p></div>
        <p className="mt-4 text-xs text-[#607067]">Conservez cette référence pour vos échanges avec l’administration School Haïti.</p>
        <button onClick={()=>navigate('/')} className="mt-6 rounded-xl bg-[#0B3D2E] px-5 py-3 text-sm font-bold text-white">Retour à l’accueil</button>
      </section> : <form onSubmit={submit} className="space-y-6 rounded-2xl border border-[#E1E9E3] bg-white p-5 shadow-sm sm:p-7">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        <section><h2 className="mb-4 text-base font-bold">Informations de l’établissement</h2><div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><label className={label}>Nom officiel de l’école *</label><input required minLength={2} className={field} value={form.institutionName} onChange={e=>update('institutionName',e.target.value)} /></div>
          <div><label className={label}>Type d’établissement *</label><select className={field} value={form.institutionType} onChange={e=>update('institutionType',e.target.value)}><option value="FONDAMENTALE">Fondamentale</option><option value="SECONDAIRE">Secondaire</option><option value="COLLEGE">Collège</option><option value="UNIVERSITE">Université</option><option value="AUTRE">Autre</option></select></div>
          <div><label className={label}>Département *</label><select className={field} value={form.department} onChange={e=>update('department',e.target.value)}>{DEPARTMENTS.map(x=><option key={x}>{x}</option>)}</select></div>
          <div><label className={label}>Commune / ville *</label><input required className={field} value={form.city} onChange={e=>update('city',e.target.value)}/></div>
          <div><label className={label}>Effectif estimé *</label><input required type="number" min="1" max="100000" className={field} value={form.estimatedStudentCount} onChange={e=>update('estimatedStudentCount',Number(e.target.value))}/></div>
          <div className="sm:col-span-2"><label className={label}>Adresse physique *</label><input required minLength={3} className={field} value={form.address} onChange={e=>update('address',e.target.value)}/></div>
        </div></section>
        <section className="border-t border-[#E8EEE9] pt-5"><h2 className="mb-4 text-base font-bold">Responsable de l’établissement</h2><div className="grid gap-4 sm:grid-cols-2">
          <div><label className={label}>Nom complet *</label><input required minLength={3} className={field} value={form.responsibleName} onChange={e=>update('responsibleName',e.target.value)}/></div>
          <div><label className={label}>Fonction *</label><input required className={field} value={form.responsibleFunction} onChange={e=>update('responsibleFunction',e.target.value)}/></div>
          <div><label className={label}>Téléphone *</label><input required minLength={8} type="tel" className={field} value={form.phone} onChange={e=>update('phone',e.target.value)}/></div>
          <div><label className={label}>Adresse e-mail *</label><input required type="email" className={field} value={form.email} onChange={e=>update('email',e.target.value)}/></div>
        </div></section>
        <section className="border-t border-[#E8EEE9] pt-5"><label className={label}>Informations complémentaires</label><textarea rows={4} maxLength={3000} className={field} value={form.message} onChange={e=>update('message',e.target.value)}/></section>
        <div className="flex flex-col-reverse justify-between gap-3 border-t border-[#E8EEE9] pt-5 sm:flex-row sm:items-center"><p className="max-w-md text-xs leading-5 text-[#758178]">L’envoi de cette demande ne crée pas encore l’établissement et ne génère pas de compte directeur.</p><button disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B3D2E] px-5 py-3 text-sm font-bold text-white disabled:opacity-50"><Send className="h-4 w-4"/>{loading?'Envoi…':'Envoyer la demande'}</button></div>
      </form>}
    </div>
  </main>;
}
