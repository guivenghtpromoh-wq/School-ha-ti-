import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, GraduationCap, Send, CheckCircle2, ArrowRight, BookOpen, Users, ClipboardCheck, Search, MapPin, CalendarCheck } from 'lucide-react';
import { apiFetch } from '../../api/client';

type School={id:string;name:string;address?:string};
type SchoolClass={id:string;name:string;level?:string;availablePlaces?:number};
type FormState={organizationId:string;classId:string;studentFirstName:string;studentLastName:string;birthDate:string;gender:string;guardianName:string;guardianPhone:string;guardianEmail:string;address:string;notes:string};
const initial:FormState={organizationId:'',classId:'',studentFirstName:'',studentLastName:'',birthDate:'',gender:'',guardianName:'',guardianPhone:'',guardianEmail:'',address:'',notes:''};
const photo={learning:'https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1600&q=85',student:'https://images.unsplash.com/photo-1503676260728-1c00da094a0b?auto=format&fit=crop&w=900&q=85',books:'https://images.unsplash.com/photo-1507842217343-583bb7270b66?auto=format&fit=crop&w=900&q=85'};
const rise={hidden:{opacity:0,y:28},show:{opacity:1,y:0,transition:{duration:.65,ease:'easeOut'}}} as const;

export default function StudentEnrollmentPage(){
 const reduceMotion=useReducedMotion();
 const [schools,setSchools]=useState<School[]>([]);const [classes,setClasses]=useState<SchoolClass[]>([]);
 const [form,setForm]=useState<FormState>(initial);const [loadingSchools,setLoadingSchools]=useState(true);const [loadingClasses,setLoadingClasses]=useState(false);const [submitting,setSubmitting]=useState(false);
 const [error,setError]=useState('');const [result,setResult]=useState<{trackingCode:string;message:string}|null>(null);
 const [trackingCode,setTrackingCode]=useState('');const [trackingLoading,setTrackingLoading]=useState(false);const [trackingError,setTrackingError]=useState('');const [trackingResult,setTrackingResult]=useState<any>(null);
 useEffect(()=>{let active=true;apiFetch('/public/enrollment-schools').then((data:any)=>{if(active)setSchools(Array.isArray(data)?data:[]);}).catch((e:any)=>{if(active)setError(e?.message||'Impossible de charger les établissements.');}).finally(()=>{if(active)setLoadingSchools(false);});return()=>{active=false;};},[]);
 useEffect(()=>{if(!form.organizationId){setClasses([]);return;}let active=true;setLoadingClasses(true);apiFetch('/public/enrollment-schools/'+encodeURIComponent(form.organizationId)+'/classes').then((data:any)=>{if(active)setClasses(Array.isArray(data)?data:[]);}).catch((e:any)=>{if(active)setError(e?.message||'Impossible de charger les classes.');}).finally(()=>{if(active)setLoadingClasses(false);});return()=>{active=false;};},[form.organizationId]);
 const update=(key:keyof FormState,value:string)=>setForm(s=>({...s,[key]:value}));
 const lookupTracking=async(e:React.FormEvent)=>{e.preventDefault();setTrackingLoading(true);setTrackingError('');setTrackingResult(null);try{const data=await apiFetch('/public/student-admission-requests/'+encodeURIComponent(trackingCode.trim().toUpperCase()));setTrackingResult(data);}catch(err){setTrackingError(err instanceof Error?err.message:'Suivi indisponible.');}finally{setTrackingLoading(false);}};
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setSubmitting(true);setError('');try{const data:any=await apiFetch('/public/student-admission-requests',{method:'POST',body:JSON.stringify(form)});setResult(data);}catch(err){setError(err instanceof Error?err.message:'Impossible de transmettre la demande.');}finally{setSubmitting(false);}};
 const field='w-full min-h-12 rounded-xl border border-[#D5E0D8] bg-[#F8FAF8] px-4 py-3 text-sm text-[#17251D] outline-none transition duration-200 placeholder:text-[#8A978F] hover:border-[#A9C7B4] focus:border-[#15945D] focus:bg-white focus:ring-4 focus:ring-[#15945D]/10';
 const label='mb-2 block text-xs font-bold tracking-wide text-[#35463B]';
 const statusLabels:Record<string,string>={PENDING:'En attente de traitement',UNDER_REVIEW:'En cours d’examen',NEEDS_INFORMATION:'Informations complémentaires demandées',CONTACTED:'Établissement en contact',APPROVED:'Demande acceptée',REJECTED:'Demande refusée',CANCELLED:'Demande annulée',FINALIZED:'Inscription finalisée'};
 return <main className="min-h-screen overflow-hidden bg-[#F5F8F5] text-[#17251D]">
  <div className="mx-auto max-w-7xl px-4 pb-16 pt-5 sm:px-6 lg:px-8">
   <Link to="/" className="inline-flex items-center gap-2 rounded-full border border-[#DCE6DF] bg-white/80 px-4 py-2 text-sm font-semibold text-[#536159] transition hover:border-[#9FC8AD] hover:text-[#087C4B]"><ArrowLeft className="h-4 w-4"/> Accueil School Haïti</Link>
   <section className="mt-5 grid items-stretch gap-5 lg:grid-cols-[.96fr_1.04fr]">
    <motion.div initial={reduceMotion?false:{opacity:0,y:25}} animate={{opacity:1,y:0}} transition={{duration:.7}} className="relative flex min-h-[460px] flex-col justify-between overflow-hidden rounded-[2rem] bg-[#092F24] p-7 text-white sm:p-10 lg:min-h-[600px]">
     <div className="absolute inset-0 opacity-25" style={{backgroundImage:'radial-gradient(circle at 10% 15%, #65C995 0, transparent 32%), radial-gradient(circle at 90% 85%, #E5C65B 0, transparent 28%)'}}/>
     <div className="relative z-10 flex items-center gap-3"><img src="/school-haiti.svg" alt="" className="h-11 w-11 rounded-xl bg-white p-1"/><div><p className="text-xs font-black tracking-[.18em]">SCHOOL HAÏTI</p><p className="text-xs text-white/60">Préinscription scolaire</p></div></div>
     <div className="relative z-10 max-w-xl py-12">
      <motion.p initial={reduceMotion?false:{opacity:0,x:-15}} animate={{opacity:1,x:0}} transition={{delay:.15,duration:.6}} className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[.16em] text-[#BDE8CC]"><GraduationCap className="h-3.5 w-3.5"/> Une nouvelle année commence ici</motion.p>
      <h1 className="text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl">Le prochain chapitre de sa réussite.</h1>
      <p className="mt-5 max-w-lg text-base leading-7 text-white/75">Choisissez un établissement, indiquez la classe souhaitée et transmettez une demande de préinscription. L’école vous recontactera pour finaliser le dossier.</p>
      <div className="mt-8 flex flex-wrap gap-3 text-xs font-semibold text-white/80"><span className="rounded-full bg-white/10 px-3 py-2">Demande en ligne</span><span className="rounded-full bg-white/10 px-3 py-2">Code de suivi</span><span className="rounded-full bg-white/10 px-3 py-2">Validation par l’école</span></div>
     </div>
     <p className="relative z-10 max-w-sm text-xs leading-5 text-white/55">La préinscription ne vaut pas admission définitive. L’établissement confirme l’inscription après examen du dossier.</p>
    </motion.div>
    <motion.div initial={reduceMotion?false:{opacity:0,scale:.97}} animate={{opacity:1,scale:1}} transition={{duration:.8,delay:.12}} className="relative min-h-[460px] overflow-hidden rounded-[2rem] bg-[#DDE9E0] lg:min-h-[600px]">
     <img src={photo.learning} alt="Élèves qui apprennent dans une salle de classe" className="absolute inset-0 h-full w-full object-cover"/>
     <div className="absolute inset-0 bg-gradient-to-t from-[#071C15]/75 via-transparent to-transparent"/>
     <motion.div animate={reduceMotion?undefined:{y:[0,-9,0]}} transition={{duration:6,repeat:Infinity,ease:'easeInOut'}} className="absolute bottom-6 left-6 right-6 rounded-2xl border border-white/25 bg-white/90 p-5 shadow-2xl backdrop-blur-md sm:bottom-8 sm:left-8 sm:right-8">
      <div className="flex items-start gap-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#E8F5EC] text-[#087C4B]"><BookOpen className="h-5 w-5"/></span><div><p className="text-sm font-extrabold text-[#10271C]">Un parcours qui lui ressemble</p><p className="mt-1 text-xs leading-5 text-[#607067]">Trouvez l’établissement et le niveau adaptés à son parcours scolaire.</p></div></div>
     </motion.div>
     <div className="absolute right-5 top-5 rounded-full border border-white/30 bg-[#092F24]/65 px-3 py-2 text-[10px] font-bold uppercase tracking-[.14em] text-white backdrop-blur">Élèves · Apprentissage · Avenir</div>
    </motion.div>
   </section>

   <section className="mt-14 grid gap-5 md:grid-cols-3">
    {[{icon:Search,title:'1. Choisir une école',desc:'Parcourez les établissements qui reçoivent des demandes.'},{icon:ClipboardCheck,title:'2. Envoyer le dossier',desc:'Renseignez les informations de l’élève et du responsable.'},{icon:CalendarCheck,title:'3. Finaliser avec l’école',desc:'Suivez la demande puis rendez-vous à l’établissement si elle est acceptée.'}].map((item,i)=><motion.div key={item.title} variants={rise} initial="hidden" whileInView="show" viewport={{once:true,amount:.2}} transition={{delay:i*.08}} className="rounded-2xl border border-[#E0E9E2] bg-white p-5 shadow-[0_8px_28px_rgba(18,55,34,.04)]"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF7EF] text-[#087C4B]"><item.icon className="h-5 w-5"/></span><h2 className="mt-4 text-base font-extrabold">{item.title}</h2><p className="mt-2 text-sm leading-6 text-[#758178]">{item.desc}</p></motion.div>)}
   </section>

   <section className="mt-14 grid gap-8 lg:grid-cols-[.72fr_1.28fr] lg:items-start">
    <aside className="space-y-5 lg:sticky lg:top-8">
     <div><p className="text-xs font-black uppercase tracking-[.18em] text-[#15945D]">Inscription scolaire</p><h2 className="mt-3 text-3xl font-black leading-tight tracking-tight sm:text-4xl">Chaque parcours mérite une bonne rentrée.</h2><p className="mt-4 text-sm leading-7 text-[#647168]">Une demande en ligne permet de commencer les démarches sans se déplacer immédiatement. L’établissement reste responsable de l’examen et de la validation finale.</p></div>
     <div className="grid grid-cols-2 gap-3"><img src={photo.student} alt="Élèves participant à un cours" className="h-40 w-full rounded-2xl object-cover"/><img src={photo.books} alt="Livres et ressources scolaires" className="h-40 w-full rounded-2xl object-cover"/></div>
     <div className="rounded-2xl border border-[#DDE8E0] bg-white p-5"><div className="flex items-center gap-3"><Users className="h-5 w-5 text-[#15945D]"/><p className="text-sm font-bold">Le responsable légal reste le contact de l’établissement.</p></div><p className="mt-2 text-xs leading-5 text-[#758178]">Veillez à fournir un numéro de téléphone joignable pour le suivi du dossier.</p></div>
    </aside>

    <div className="space-y-5">
     <motion.section initial={reduceMotion?false:{opacity:0,y:25}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.1}} transition={{duration:.65}} className="rounded-[1.75rem] border border-[#DFE8E1] bg-white p-5 shadow-[0_18px_55px_rgba(20,53,34,.07)] sm:p-7">
      <div className="mb-4"><p className="text-xs font-black uppercase tracking-[.16em] text-[#15945D]">Déjà une demande ?</p><h2 className="mt-2 text-xl font-black">Suivre son avancement</h2><p className="mt-1 text-sm text-[#758178]">Saisissez le code de suivi reçu après l’envoi.</p></div>
      <form onSubmit={lookupTracking} className="flex flex-col gap-3 sm:flex-row"><input required aria-label="Code de suivi" placeholder="SH-XXXXXXXXXXXXXXXXXXXXXXXX" className={field} value={trackingCode} onChange={e=>setTrackingCode(e.target.value)}/><button disabled={trackingLoading} className="min-h-12 shrink-0 rounded-xl bg-[#EAF7EF] px-5 py-3 text-sm font-bold text-[#0B3D2E] transition hover:bg-[#D9F0E1] disabled:opacity-50">{trackingLoading?'Recherche…':'Consulter le suivi'}</button></form>
      {trackingError&&<p role="alert" className="mt-3 text-sm text-red-700">{trackingError}</p>}
      {trackingResult&&<div className="mt-4 rounded-xl bg-[#F1F6F2] p-4"><p className="text-xs text-[#607067]">Établissement : <strong>{trackingResult.schoolName}</strong></p><p className="mt-1 text-sm font-bold">Statut : {statusLabels[trackingResult.status]||trackingResult.status}</p></div>}
     </motion.section>

     <motion.div initial={reduceMotion?false:{opacity:0,y:30}} whileInView={{opacity:1,y:0}} viewport={{once:true,amount:.06}} transition={{duration:.7}} className="rounded-[1.75rem] border border-[#DFE8E1] bg-white p-5 shadow-[0_24px_70px_rgba(20,53,34,.08)] sm:p-8">
      {result?<div className="py-8 text-center"><CheckCircle2 className="mx-auto h-12 w-12 text-[#15945D]"/><h2 className="mt-5 text-2xl font-black">Demande envoyée à l’établissement</h2><p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#607067]">{result.message}</p><div className="mx-auto mt-6 max-w-md rounded-2xl bg-[#F0F7F1] p-5 text-left"><p className="text-xs font-bold text-[#607067]">Votre code de suivi</p><p className="mt-2 break-all font-mono text-lg font-black">{result.trackingCode}</p></div><p className="mt-4 text-xs text-[#607067]">Conservez ce code. Il ne constitue pas une confirmation d’inscription.</p><Link to="/" className="mt-7 inline-flex rounded-xl bg-[#0B3D2E] px-6 py-3 text-sm font-bold text-white">Retour à l’accueil</Link></div>:<form onSubmit={submit} className="space-y-7">
       <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-black uppercase tracking-[.16em] text-[#15945D]">Préinscription en ligne</p><h2 className="mt-2 text-2xl font-black">Informations du dossier</h2><p className="mt-2 text-sm text-[#758178]">Complétez les informations de l’élève et de son responsable.</p></div><span className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF7EF] text-[#087C4B] sm:flex"><GraduationCap className="h-6 w-6"/></span></div>
       {error&&<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
       <section><h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold"><MapPin className="h-4 w-4 text-[#15945D]"/> Établissement et classe demandés</h3><div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className={label}>Établissement *</label><select required className={field} value={form.organizationId} onChange={e=>setForm(s=>({...s,organizationId:e.target.value,classId:''}))} disabled={loadingSchools}><option value="">{loadingSchools?'Chargement…':'Choisir un établissement'}</option>{schools.map(s=><option key={s.id} value={s.id}>{s.name}{s.address?' — '+s.address:''}</option>)}</select>{!loadingSchools&&!schools.length&&<p className="mt-2 text-xs text-[#758178]">Aucun établissement n’accepte actuellement les demandes en ligne.</p>}</div>
        <div className="sm:col-span-2"><label className={label}>Classe souhaitée *</label><select required className={field} value={form.classId} onChange={e=>update('classId',e.target.value)} disabled={!form.organizationId||loadingClasses}><option value="">{loadingClasses?'Chargement…':'Choisir une classe'}</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}{c.availablePlaces!==undefined?' — '+c.availablePlaces+' place(s) disponible(s)':''}</option>)}</select></div>
       </div></section>
       <section className="border-t border-[#E8EEE9] pt-6"><h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold"><GraduationCap className="h-4 w-4 text-[#15945D]"/> Informations de l’élève</h3><div className="grid gap-4 sm:grid-cols-2">
        <div><label className={label}>Prénom *</label><input required className={field} placeholder="Prénom de l’élève" value={form.studentFirstName} onChange={e=>update('studentFirstName',e.target.value)}/></div>
        <div><label className={label}>Nom *</label><input required className={field} placeholder="Nom de l’élève" value={form.studentLastName} onChange={e=>update('studentLastName',e.target.value)}/></div>
        <div><label className={label}>Date de naissance *</label><input required type="date" max={new Date().toISOString().slice(0,10)} className={field} value={form.birthDate} onChange={e=>update('birthDate',e.target.value)}/></div>
        <div><label className={label}>Sexe *</label><select required className={field} value={form.gender} onChange={e=>update('gender',e.target.value)}><option value="">Sélectionner</option><option value="M">Masculin</option><option value="F">Féminin</option><option value="OTHER">Autre / non précisé</option></select></div>
       </div></section>
       <section className="border-t border-[#E8EEE9] pt-6"><h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold"><Users className="h-4 w-4 text-[#15945D]"/> Parent ou responsable légal</h3><div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className={label}>Nom complet du responsable *</label><input required className={field} placeholder="Nom et prénom" value={form.guardianName} onChange={e=>update('guardianName',e.target.value)}/></div>
        <div><label className={label}>Téléphone *</label><input required type="tel" minLength={8} className={field} placeholder="+509 ..." value={form.guardianPhone} onChange={e=>update('guardianPhone',e.target.value)}/></div>
        <div><label className={label}>E-mail</label><input type="email" className={field} placeholder="adresse@email.com" value={form.guardianEmail} onChange={e=>update('guardianEmail',e.target.value)}/></div>
        <div className="sm:col-span-2"><label className={label}>Adresse du domicile *</label><input required className={field} placeholder="Rue, quartier, commune..." value={form.address} onChange={e=>update('address',e.target.value)}/></div>
       </div></section>
       <section className="border-t border-[#E8EEE9] pt-6"><label className={label}>Informations complémentaires</label><textarea rows={4} maxLength={2000} className={field} placeholder="Précisez toute information utile à l’étude du dossier..." value={form.notes} onChange={e=>update('notes',e.target.value)}/></section>
       <div className="flex flex-col-reverse justify-between gap-3 border-t border-[#E8EEE9] pt-6 sm:flex-row sm:items-center"><p className="max-w-md text-xs leading-5 text-[#758178]">Cette demande est une préinscription. Elle ne crée ni compte utilisateur ni dossier scolaire définitif.</p><button disabled={submitting||loadingSchools||!schools.length} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#0B3D2E] px-6 py-3 text-sm font-bold text-white shadow-lg shadow-[#0B3D2E]/15 transition hover:-translate-y-0.5 hover:bg-[#087C4B] disabled:opacity-50"><Send className="h-4 w-4"/>{submitting?'Envoi…':'Envoyer la demande'}</button></div>
      </form>}
     </motion.div>
    </div>
   </section>
  </div>
 </main>;
}
