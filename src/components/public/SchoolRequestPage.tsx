import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Building2, CheckCircle2, Send, ArrowRight, ShieldCheck, ClipboardCheck, School, Users, MapPin } from 'lucide-react';
import { apiFetch } from '../../api/client';

const DEPARTMENTS = ['Ouest','Artibonite','Nord','Nord-Est','Nord-Ouest','Sud','Sud-Est','Grand’Anse','Nippes','Centre'];
type SchoolRequest = { institutionName:string; institutionType:string; address:string; city:string; department:string; phone:string; email:string; responsibleName:string; responsibleFunction:string; estimatedStudentCount:number; message:string };
const initialForm:SchoolRequest = { institutionName:'', institutionType:'FONDAMENTALE', address:'', city:'', department:'Ouest', phone:'', email:'', responsibleName:'', responsibleFunction:'Directeur Général', estimatedStudentCount:1, message:'' };
const photo = {
  campus: 'https://images.unsplash.com/photo-1562774053-701939374585?auto=format&fit=crop&w=1600&q=85',
  students: 'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=900&q=85',
  library: 'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=900&q=85',
};
const rise = { hidden:{opacity:0,y:28}, show:{opacity:1,y:0,transition:{duration:.65,ease:'easeOut'}} } as const;

export default function SchoolRequestPage() {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [form,setForm]=useState<SchoolRequest>(initialForm);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<{requestId:string;message:string}|null>(null);
  const update=(key:keyof SchoolRequest,value:string|number)=>setForm(current=>({...current,[key]:value}));
  const submit=async(event:React.FormEvent)=>{event.preventDefault();setLoading(true);setError('');try{const response=await apiFetch('/school-requests',{method:'POST',body:JSON.stringify(form)});setResult(response as {requestId:string;message:string});}catch(err){setError(err instanceof Error?err.message:'Impossible d’envoyer la demande.');}finally{setLoading(false);}};
  const field='w-full min-h-12 rounded-xl border border-[#D5E0D8] bg-[#F8FAF8] px-4 py-3 text-sm text-[#17251D] outline-none transition duration-200 placeholder:text-[#8A978F] hover:border-[#A9C7B4] focus:border-[#15945D] focus:bg-white focus:ring-4 focus:ring-[#15945D]/10';
  const label='mb-2 block text-xs font-bold tracking-wide text-[#35463B]';
  return <main className="min-h-screen overflow-hidden bg-[#F5F8F5] text-[#17251D]">
    <div className="mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 lg:px-8">
      <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-[#DCE6DF] bg-white/80 px-4 py-2 text-sm font-semibold text-[#536159] transition hover:border-[#9FC8AD] hover:text-[#087C4B]"><ArrowLeft className="h-4 w-4"/> Accueil School Haïti</Link>
      <section className="mt-5 grid items-stretch gap-5 lg:grid-cols-[1.02fr_.98fr]">
        <motion.div initial={reduceMotion?false:{opacity:0,y:25}} animate={{opacity:1,y:0}} transition={{duration:.7}} className="relative flex min-h-[460px] flex-col justify-between overflow-hidden rounded-[2rem] bg-[#092F24] p-7 text-white sm:p-10 lg:min-h-[600px]">
          <div className="absolute inset-0 opacity-25" style={{backgroundImage:'radial-gradient(circle at 15% 20%, #65C995 0, transparent 32%), radial-gradient(circle at 90% 85%, #E5C65B 0, transparent 28%)'}}/>
          <div className="relative z-10 flex items-center gap-3"><img src="/school-haiti.svg" alt="" className="h-11 w-11 rounded-xl bg-white p-1"/><div><p className="text-xs font-black tracking-[.18em]">SCHOOL HAÏTI</p><p className="text-xs text-white/60">Espace établissements</p></div></div>
          <div className="relative z-10 max-w-xl py-12">
            <motion.p initial={reduceMotion?false:{opacity:0,x:-15}} animate={{opacity:1,x:0}} transition={{delay:.15,duration:.6}} className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.16em] text-[#BDE8CC]"><Building2 className="h-3.5 w-3.5"/> Rejoindre le réseau scolaire</motion.p>
            <h1 className="text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl">Faites grandir votre établissement.</h1>
            <p className="mt-5 max-w-lg text-base leading-7 text-white/75">Présentez votre école et demandez son intégration à School Haïti. Votre dossier sera étudié avant l'activation de l'espace établissement.</p>
            <div className="mt-8 flex flex-wrap gap-3 text-xs font-semibold text-white/80"><span className="rounded-full bg-white/10 px-3 py-2">Dossier vérifié</span><span className="rounded-full bg-white/10 px-3 py-2">Accompagnement</span><span className="rounded-full bg-white/10 px-3 py-2">Gestion centralisée</span></div>
          </div>
          <div className="relative z-10 flex items-end justify-between gap-4"><p className="max-w-xs text-xs leading-5 text-white/55">Une demande ne crée pas automatiquement un compte ni un établissement actif.</p><span className="hidden items-center gap-2 text-xs font-bold text-[#C8E9D3] sm:flex">Commencer <ArrowRight className="h-4 w-4"/></span></div>
        </motion.div>
        <motion.div initial={reduceMotion?false:{opacity:0,scale:.97}} animate={{opacity:1,scale:1}} transition={{duration:.8,delay:.12}} className="relative min-h-[460px] overflow-hidden rounded-[2rem] bg-[#DDE9E0] lg:min-h-[600px]">
          <img src={photo.campus} alt="Bâtiment d'un établissement scolaire" className="absolute inset-0 h-full w-full object-cover"/>
          <div className="absolute inset-0 bg-gradient-to-t from-[#071C15]/80 via-[#071C15]/10 to-transparent"/>
          <motion.div animate={reduceMotion?undefined:{y:[0,-9,0]}} transition={{duration:6,repeat:Infinity,ease:'easeInOut'}} className="absolute bottom-6 left-6 right-6 rounded-2xl border border-white/25 bg-white/90 p-5 shadow-2xl backdrop-blur-md sm:bottom-8 sm:left-8 sm:right-8">
            <div className="flex items-start gap-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E8F5EC] text-[#087C4B]"><School className="h-5 w-5"/></span><div><p className="text-sm font-extrabold text-[#10271C]">Une école mieux organisée</p><p className="mt-1 text-xs leading-5 text-[#607067]">Centralisez les informations, les équipes et les services de votre établissement.</p></div></div>
          </motion.div>
          <div className="absolute right-5 top-5 rounded-full border border-white/30 bg-[#092F24]/65 px-3 py-2 text-[10px] font-bold uppercase tracking-[.14em] text-white backdrop-blur">Éducation · Organisation · Suivi</div>
        </motion.div>
      </section>

      <section className="mt-16 grid gap-8 lg:grid-cols-[.85fr_1.15fr] lg:items-start">
        <div className="space-y-7 lg:sticky lg:top-8">
          <motion.div variants={rise} initial="hidden" whileInView="show" viewport={{once:true,amount:.2}}>
            <p className="text-xs font-black uppercase tracking-[.18em] text-[#15945D]">Votre établissement</p>
            <h2 className="mt-3 text-3xl font-black leading-tight tracking-tight sm:text-4xl">Une demande claire, un examen sérieux.</h2>
            <p className="mt-4 text-sm leading-7 text-[#647168]">Les informations transmises permettent à l'équipe d'identifier l'établissement, de vérifier le dossier et de préparer son intégration.</p>
          </motion.div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {[{icon:ClipboardCheck,title:'Présentez votre école',desc:'Identité, localisation et type d’établissement.'},{icon:Users,title:'Identifiez le responsable',desc:'Une personne de contact pour le suivi du dossier.'},{icon:ShieldCheck,title:'Attendez la validation',desc:'L’activation intervient après vérification.'}].map((item,i)=><motion.div key={item.title} variants={rise} initial="hidden" whileInView="show" viewport={{once:true}} transition={{delay:i*.08}} className="flex gap-4 rounded-2xl border border-[#E0E9E2] bg-white p-4 shadow-[0_8px_28px_rgba(18,55,34,.04)]"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><item.icon className="h-5 w-5"/></span><div><p className="text-sm font-bold">{item.title}</p><p className="mt-1 text-xs leading-5 text-[#758178]">{item.desc}</p></div></motion.div>)}
          </div>
          <motion.div variants={rise} initial="hidden" whileInView="show" viewport={{once:true}} className="grid grid-cols-2 gap-3">
            <img src={photo.students} alt="Élèves dans une salle de classe" className="h-40 w-full rounded-2xl object-cover"/>
            <img src={photo.library} alt="Bibliothèque scolaire" className="h-40 w-full rounded-2xl object-cover"/>
          </motion.div>
        </div>

        <motion.div initial={reduceMotion?false:{opacity:0,y:35}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.08}} transition={{duration:.7}} className="rounded-[2rem] border border-[#DFE8E1] bg-white p-5 shadow-[0_24px_70px_rgba(20,53,34,.08)] sm:p-8">
          {result ? <div className="py-8 text-center"><CheckCircle2 className="mx-auto h-12 w-12 text-[#15945D]"/><h2 className="mt-5 text-2xl font-black">Demande transmise</h2><p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#607067]">{result.message}</p><div className="mx-auto mt-6 max-w-md rounded-2xl bg-[#F0F7F1] p-5 text-left"><p className="text-xs font-bold text-[#607067]">Référence de votre demande</p><p className="mt-2 break-all font-mono text-lg font-black">{result.requestId}</p></div><p className="mt-4 text-xs text-[#607067]">Conservez cette référence pour vos échanges avec l'administration School Haïti.</p><button onClick={()=>navigate('/')} className="mt-7 rounded-xl bg-[#0B3D2E] px-6 py-3 text-sm font-bold text-white transition hover:bg-[#087C4B]">Retour à l’accueil</button></div> : <>
            <div className="mb-7 flex items-start justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.16em] text-[#15945D]">Formulaire d’adhésion</p><h2 className="mt-2 text-2xl font-black">Informations de l’école</h2><p className="mt-2 text-sm text-[#758178]">Les champs marqués d’un astérisque sont obligatoires.</p></div><span className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF7EF] text-[#087C4B] sm:flex"><Building2 className="h-6 w-6"/></span></div>
            <form onSubmit={submit} className="space-y-7">
              {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
              <section><h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold"><MapPin className="h-4 w-4 text-[#15945D]"/> Identité et localisation</h3><div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><label className={label}>Nom officiel de l’école *</label><input required minLength={2} className={field} placeholder="Ex. Institution ..." value={form.institutionName} onChange={e=>update('institutionName',e.target.value)}/></div>
                <div><label className={label}>Type d’établissement *</label><select className={field} value={form.institutionType} onChange={e=>update('institutionType',e.target.value)}><option value="FONDAMENTALE">Fondamentale</option><option value="SECONDAIRE">Secondaire</option><option value="COLLEGE">Collège</option><option value="UNIVERSITE">Université</option><option value="AUTRE">Autre</option></select></div>
                <div><label className={label}>Département *</label><select className={field} value={form.department} onChange={e=>update('department',e.target.value)}>{DEPARTMENTS.map(x=><option key={x}>{x}</option>)}</select></div>
                <div><label className={label}>Commune / ville *</label><input required className={field} placeholder="Votre commune" value={form.city} onChange={e=>update('city',e.target.value)}/></div>
                <div><label className={label}>Effectif estimé *</label><input required type="number" min="1" max="100000" className={field} value={form.estimatedStudentCount} onChange={e=>update('estimatedStudentCount',Number(e.target.value))}/></div>
                <div className="sm:col-span-2"><label className={label}>Adresse physique *</label><input required minLength={3} className={field} placeholder="Rue, quartier, repère..." value={form.address} onChange={e=>update('address',e.target.value)}/></div>
              </div></section>
              <section className="border-t border-[#E8EEE9] pt-6"><h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold"><Users className="h-4 w-4 text-[#15945D]"/> Responsable de l’établissement</h3><div className="grid gap-4 sm:grid-cols-2">
                <div><label className={label}>Nom complet *</label><input required minLength={3} className={field} placeholder="Nom et prénom" value={form.responsibleName} onChange={e=>update('responsibleName',e.target.value)}/></div>
                <div><label className={label}>Fonction *</label><select required className={field} value={form.responsibleFunction} onChange={e=>update('responsibleFunction',e.target.value)}><option>Directeur Général</option><option>Directeur</option><option>Directrice</option><option>Fondateur / Fondatrice</option><option>Représentant légal</option><option>Autre responsable autorisé</option></select></div>
                <div><label className={label}>Téléphone *</label><input required minLength={8} type="tel" className={field} placeholder="+509 ..." value={form.phone} onChange={e=>update('phone',e.target.value)}/></div>
                <div><label className={label}>Adresse e-mail *</label><input required type="email" className={field} placeholder="nom@ecole.ht" value={form.email} onChange={e=>update('email',e.target.value)}/></div>
              </div></section>
              <section className="border-t border-[#E8EEE9] pt-6"><label className={label}>Informations complémentaires</label><textarea rows={4} maxLength={3000} className={field} placeholder="Présentez brièvement votre établissement, ses niveaux et ses besoins..." value={form.message} onChange={e=>update('message',e.target.value)}/></section>
              <div className="flex flex-col-reverse justify-between gap-3 border-t border-[#E8EEE9] pt-6 sm:flex-row sm:items-center"><p className="max-w-md text-xs leading-5 text-[#758178]">L’envoi ne crée pas encore l’établissement et ne génère pas de compte directeur.</p><button disabled={loading} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0B3D2E] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-[#0B3D2E]/15 transition hover:-translate-y-0.5 hover:bg-[#087C4B] disabled:opacity-50"><Send className="h-4 w-4"/>{loading?'Envoi…':'Transmettre la demande'}</button></div>
            </form>
          </>}
        </motion.div>
      </section>
    </div>
  </main>;
}
