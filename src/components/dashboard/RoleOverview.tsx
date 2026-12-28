import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Activity, Award, BookOpen, Building2, CalendarDays, ClipboardCheck, FileText, GraduationCap, MessageSquare, Users, Wallet, Eye, EyeOff, GripVertical, ArrowUpRight, RotateCcw } from 'lucide-react';

type SchoolRole = 'DIRECTION' | 'ADMINISTRATION' | 'COMPTABILITE' | 'RH' | 'SERVICES_SCOLAIRES' | 'PROFESSEUR' | 'ELEVE' | 'PARENT';
type DashboardStats = {
  studentsCount?: number; teachersCount?: number; classesCount?: number; invoicesCount?: number; paymentsCount?: number;
  hasOpenRegister?: boolean; totalCashBalance?: string; admissionsCount?: number; openRegistersCount?: number;
  hrEmployeesCount?: number; hrContractsCount?: number; hrLeavesCount?: number; hrPayrollCount?: number;
  libraryLoansCount?: number; transportAssignmentsCount?: number; maintenanceTicketsCount?: number; healthRecordsCount?: number;
  inventoryItemsCount?: number; teacherClassesCount?: number; teacherCoursesCount?: number; teacherAssignmentsCount?: number;
  teacherAttendanceSessionsCount?: number; gradesCount?: number; reportCardsCount?: number; attendanceRecordsCount?: number;
  assignmentSubmissionsCount?: number; childrenCount?: number;
};
type Props = { role: SchoolRole; name: string; organizationName?: string; stats: DashboardStats | null; onNavigate: (tab: string) => void; language: 'fr' | 'ht' };
type Metric = { key: keyof DashboardStats; label: string; note: string; icon: React.ElementType; color: string; tab: string; value: number | string };

const metricConfig: Record<SchoolRole, Array<Omit<Metric, 'value'>>> = {
  DIRECTION: [
    {key:'studentsCount',label:'Élèves inscrits',note:'Effectif de l’établissement',icon:GraduationCap,color:'#2563EB',tab:'STUDENTS'},
    {key:'teachersCount',label:'Enseignants',note:'Équipe pédagogique',icon:Users,color:'#16A36A',tab:'PERSONNEL'},
    {key:'classesCount',label:'Classes actives',note:'Groupes scolaires',icon:Building2,color:'#8B5CF6',tab:'CLASSES_SUBJECTS'},
    {key:'invoicesCount',label:'Factures',note:'Documents de facturation',icon:FileText,color:'#D69E21',tab:'FINANCE'},
  ],
  ADMINISTRATION: [
    {key:'studentsCount',label:'Élèves inscrits',note:'Dossiers élèves',icon:GraduationCap,color:'#2563EB',tab:'STUDENTS'},
    {key:'teachersCount',label:'Enseignants',note:'Personnel enseignant',icon:Users,color:'#16A36A',tab:'PERSONNEL'},
    {key:'classesCount',label:'Classes',note:'Classes enregistrées',icon:Building2,color:'#8B5CF6',tab:'CLASSES_SUBJECTS'},
    {key:'admissionsCount',label:'Admissions',note:'Demandes enregistrées',icon:ClipboardCheck,color:'#D69E21',tab:'OPERATIONS'},
  ],
  COMPTABILITE: [
    {key:'invoicesCount',label:'Factures',note:'Factures enregistrées',icon:FileText,color:'#2563EB',tab:'FINANCE'},
    {key:'paymentsCount',label:'Paiements',note:'Transactions enregistrées',icon:Wallet,color:'#16A36A',tab:'FINANCE'},
    {key:'openRegistersCount',label:'Caisses ouvertes',note:'Sessions de caisse actives',icon:Activity,color:'#8B5CF6',tab:'FINANCE'},
    {key:'totalCashBalance',label:'Solde des caisses',note:'Montant agrégé disponible',icon:Wallet,color:'#D69E21',tab:'FINANCE'},
  ],
  RH: [
    {key:'hrEmployeesCount',label:'Employés',note:'Dossiers RH',icon:Users,color:'#2563EB',tab:'OPERATIONS'},
    {key:'hrContractsCount',label:'Contrats',note:'Contrats enregistrés',icon:FileText,color:'#16A36A',tab:'OPERATIONS'},
    {key:'hrLeavesCount',label:'Congés',note:'Demandes enregistrées',icon:CalendarDays,color:'#8B5CF6',tab:'OPERATIONS'},
    {key:'hrPayrollCount',label:'Paies',note:'Fiches de paie enregistrées',icon:Wallet,color:'#D69E21',tab:'OPERATIONS'},
  ],
  SERVICES_SCOLAIRES: [
    {key:'libraryLoansCount',label:'Prêts bibliothèque',note:'Opérations de prêt',icon:BookOpen,color:'#2563EB',tab:'OPERATIONS'},
    {key:'transportAssignmentsCount',label:'Transport',note:'Affectations enregistrées',icon:Building2,color:'#16A36A',tab:'OPERATIONS'},
    {key:'maintenanceTicketsCount',label:'Maintenance',note:'Tickets enregistrés',icon:ClipboardCheck,color:'#8B5CF6',tab:'OPERATIONS'},
    {key:'inventoryItemsCount',label:'Articles en stock',note:'Références inventoriées',icon:FileText,color:'#D69E21',tab:'OPERATIONS'},
  ],
  PROFESSEUR: [
    {key:'teacherClassesCount',label:'Groupes suivis',note:'Affectations pédagogiques',icon:GraduationCap,color:'#2563EB',tab:'TIMETABLE'},
    {key:'teacherCoursesCount',label:'Cours',note:'Cours associés au compte',icon:BookOpen,color:'#16A36A',tab:'COURSES'},
    {key:'teacherAssignmentsCount',label:'Devoirs',note:'Travaux créés',icon:FileText,color:'#8B5CF6',tab:'COURSES'},
    {key:'teacherAttendanceSessionsCount',label:'Appels effectués',note:'Séances de présence',icon:ClipboardCheck,color:'#D69E21',tab:'ATTENDANCE'},
  ],
  ELEVE: [
    {key:'gradesCount',label:'Notes disponibles',note:'Évaluations enregistrées',icon:Award,color:'#2563EB',tab:'GRADES'},
    {key:'reportCardsCount',label:'Bulletins publiés',note:'Relevés accessibles',icon:FileText,color:'#16A36A',tab:'BULLETINS'},
    {key:'attendanceRecordsCount',label:'Présences suivies',note:'Enregistrements disponibles',icon:ClipboardCheck,color:'#8B5CF6',tab:'ATTENDANCE'},
    {key:'assignmentSubmissionsCount',label:'Devoirs remis',note:'Travaux soumis',icon:BookOpen,color:'#D69E21',tab:'COURSES'},
  ],
  PARENT: [
    {key:'childrenCount',label:'Enfants suivis',note:'Élèves liés au compte',icon:Users,color:'#2563EB',tab:'ATTENDANCE'},
    {key:'reportCardsCount',label:'Bulletins publiés',note:'Bulletins accessibles',icon:FileText,color:'#16A36A',tab:'BULLETINS'},
    {key:'attendanceRecordsCount',label:'Présences suivies',note:'Enregistrements accessibles',icon:ClipboardCheck,color:'#8B5CF6',tab:'ATTENDANCE'},
  ],
};
const roleTitles: Record<SchoolRole,string> = {DIRECTION:'Pilotage de l’établissement',ADMINISTRATION:'Espace Administration',COMPTABILITE:'Espace Comptabilité et Finances',RH:'Espace Ressources humaines',SERVICES_SCOLAIRES:'Espace Services scolaires',PROFESSEUR:'Espace pédagogique',ELEVE:'Mon parcours scolaire',PARENT:'Suivi de la scolarité familiale'};
const roleDescriptions: Record<SchoolRole,string> = {DIRECTION:'Vue générale des activités scolaires et accès aux outils de gestion.',ADMINISTRATION:'Gestion des dossiers scolaires, admissions et opérations quotidiennes.',COMPTABILITE:'Suivi des factures, encaissements, reçus et opérations comptables.',RH:'Suivi des dossiers du personnel, contrats, congés et paie.',SERVICES_SCOLAIRES:'Coordination des services et suivi des opérations quotidiennes.',PROFESSEUR:'Vos cours, classes, présences et évaluations.',ELEVE:'Cours, devoirs, résultats et informations de scolarité.',PARENT:'Informations scolaires des enfants rattachés à votre compte.'};

function Donut({items,selected,onSelect}:{items:Metric[];selected:string|null;onSelect:(key:string)=>void}) {
  const total=items.reduce((s,m)=>s+(typeof m.value==='number'?Math.max(0,m.value):0),0);
  let offset=0;
  const segments=items.map((m)=>{const value=typeof m.value==='number'?Math.max(0,m.value):0;const pct=total?value/total:0;const segment={...m,pct,offset};offset+=pct;return segment;});
  return <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
    <div className="relative h-52 w-52 shrink-0">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" role="img" aria-label="Graphique circulaire de répartition">
        <circle cx="60" cy="60" r="44" fill="none" stroke="#EDF1EE" strokeWidth="16"/>
        {segments.map(s=><circle key={s.key} cx="60" cy="60" r="44" fill="none" stroke={s.color} strokeWidth={selected===s.key?20:16} strokeDasharray={`${s.pct*276.46} 276.46`} strokeDashoffset={-s.offset*276.46} strokeLinecap="butt" className="cursor-pointer transition-all duration-500" onClick={()=>onSelect(String(s.key))} />)}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center"><strong className="text-3xl font-bold tracking-tight text-[#14251C]">{total.toLocaleString('fr-FR')}</strong><span className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-[#7B8980]">Total mesuré</span></div>
    </div>
    <div className="w-full min-w-0 space-y-3">{segments.map(s=><button key={s.key} type="button" onClick={()=>onSelect(String(s.key))} className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition ${selected===s.key?'bg-[#F0F5F1] ring-1 ring-[#D5E2D8]':'hover:bg-[#F7F9F7]'}`}><span className="h-3 w-3 shrink-0 rounded-sm" style={{background:s.color}}/><span className="min-w-0 flex-1 truncate text-xs font-medium text-[#435047]">{s.label}</span><strong className="text-xs tabular-nums text-[#17251D]">{(typeof s.value==='number'?s.value:0).toLocaleString('fr-FR')}</strong><span className="w-10 text-right text-[10px] text-[#849087]">{Math.round(s.pct*100)}%</span></button>)}</div>
  </div>;
}

export const RoleOverview: React.FC<Props> = ({role,name,organizationName,stats,onNavigate,language}) => {
  const reduceMotion=useReducedMotion();
  const metrics=useMemo(()=>metricConfig[role].filter(m=>stats && (typeof stats[m.key]==='number'||typeof stats[m.key]==='string')).map(m=>({...m,value:stats?.[m.key] as number|string})),[role,stats]);
  const storageKey=`school-haiti-dashboard-layout-${role}`;
  const [order,setOrder]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem(storageKey)||'[]') as string[]}catch{return []}});
  const [hidden,setHidden]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem(storageKey+'-hidden')||'[]') as string[]}catch{return []}});
  const [selected,setSelected]=useState<string|null>(null);
  const [layoutOpen,setLayoutOpen]=useState(false);
  const [period,setPeriod]=useState('snapshot');
  const [dragged,setDragged]=useState<string|null>(null);
  const ordered=useMemo(()=>{const map=new Map(metrics.map(m=>[String(m.key),m]));const arranged=[...order.map(k=>map.get(k)).filter((m):m is Metric=>Boolean(m)),...metrics.filter(m=>!order.includes(String(m.key)))];return arranged.filter(m=>!hidden.includes(String(m.key)));},[metrics,order,hidden]);
  const saveOrder=(next:string[])=>{setOrder(next);try{localStorage.setItem(storageKey,JSON.stringify(next))}catch{}};
  const toggleHidden=(key:string)=>{const next=hidden.includes(key)?hidden.filter(k=>k!==key):[...hidden,key];setHidden(next);try{localStorage.setItem(storageKey+'-hidden',JSON.stringify(next))}catch{}};
  const moveMetric=(from:string,to:string)=>{const keys=ordered.map(m=>String(m.key));const a=keys.indexOf(from),b=keys.indexOf(to);if(a<0||b<0)return;keys.splice(b,0,...keys.splice(a,1));saveOrder(keys)};
  const selectedMetric=metrics.find(m=>String(m.key)===selected);
  const format=(v:number|string)=>typeof v==='number'?v.toLocaleString(language==='fr'?'fr-FR':'ht-HT'):v;
  return <motion.section className="mx-auto w-full max-w-[1440px] space-y-6" aria-labelledby="role-overview-title" initial={reduceMotion?false:{opacity:0,y:18}} animate={{opacity:1,y:0}} transition={{duration:.55}}>
    <header className="relative isolate overflow-hidden rounded-lg border-b-[5px] border-[#D9B64B] bg-[#071C15] px-5 py-7 text-white sm:px-8 sm:py-9">
      <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border border-white/10"/><div className="pointer-events-none absolute right-10 top-10 h-32 w-32 rounded-full border border-[#D9B64B]/30"/>
      <p className="relative text-[10px] font-bold uppercase tracking-[.2em] text-[#C9E4D5]">{organizationName||'SCHOOL HAÏTI'} · CENTRE DE PILOTAGE</p>
      <h2 id="role-overview-title" className="relative mt-4 text-2xl font-semibold tracking-tight sm:text-3xl">{roleTitles[role]}</h2>
      <p className="relative mt-2 max-w-2xl text-sm leading-6 text-[#D2DFD8]">{roleDescriptions[role]}</p>
      <div className="relative mt-5 flex flex-wrap items-center gap-3 text-xs text-[#D2DFD8]"><span className="inline-flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[#55C58B]"/>Connexion aux données autorisées</span><span className="text-white/35">|</span><span>{name}</span></div>
    </header>

    <section className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCE4DE] pb-4">
      <div><h3 className="text-lg font-bold tracking-tight text-[#17251D]">Indicateurs clés</h3><p className="mt-1 text-xs text-[#718078]">Chaque indicateur ouvre directement son module.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-[11px] font-semibold text-[#637168]">Période des données<select value={period} onChange={e=>setPeriod(e.target.value)} className="ml-2 min-h-10 rounded-md border border-[#D7E0D9] bg-white px-3 text-xs font-semibold text-[#24352A]"><option value="snapshot">État actuel</option></select></label>
        <button type="button" onClick={()=>setLayoutOpen(v=>!v)} className="inline-flex min-h-10 items-center gap-2 border border-[#D7E0D9] bg-white px-3 text-xs font-semibold text-[#26372D] hover:bg-[#F1F5F2]"><GripVertical size={15}/> Personnaliser</button>
      </div>
    </section>
    {layoutOpen&&<section className="rounded-lg border border-[#DCE4DE] bg-[#F7F9F7] p-4"><div className="mb-3 flex items-center justify-between"><h4 className="text-xs font-bold text-[#26372D]">Disposition du tableau de bord</h4><button type="button" onClick={()=>{saveOrder([]);setHidden([]);try{localStorage.removeItem(storageKey+'-hidden')}catch{}}} className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#087C4B]"><RotateCcw size={13}/> Réinitialiser</button></div><div className="flex flex-wrap gap-2">{metrics.map(m=><button key={m.key} type="button" onClick={()=>toggleHidden(String(m.key))} className="inline-flex min-h-10 items-center gap-2 border border-[#D7E0D9] bg-white px-3 text-xs text-[#34443A]">{hidden.includes(String(m.key))?<Eye size={14}/>:<EyeOff size={14}/>} {m.label} · {hidden.includes(String(m.key))?'Masqué':'Visible'}</button>)}</div><p className="mt-3 text-[10px] text-[#77847B]">Survolez ou touchez un indicateur, puis utilisez les flèches de déplacement pour modifier son ordre. Votre disposition est conservée sur cet appareil.</p></section>}

    {ordered.length>0?<section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {ordered.map((m,index)=>{const Icon=m.icon;return <motion.article key={m.key} layout initial={reduceMotion?false:{opacity:0,y:16}} animate={{opacity:1,y:0}} transition={{duration:.38,delay:index*.055}} draggable onDragStart={()=>setDragged(String(m.key))} onDragOver={e=>e.preventDefault()} onDrop={()=>{if(dragged)moveMetric(dragged,String(m.key));setDragged(null)}} className="group relative min-w-0 rounded-lg border border-[#DCE4DE] border-l-[4px] bg-white p-4 shadow-[0_2px_10px_rgba(20,45,30,.035)] transition duration-300 hover:-translate-y-1 hover:border-[#B7CBBE] hover:shadow-[0_12px_30px_rgba(20,45,30,.10)]" style={{borderLeftColor:m.color}}>
        <button type="button" onClick={()=>onNavigate(m.tab)} className="w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B754B]"><div className="flex items-start justify-between gap-3"><span className="text-[10px] font-bold uppercase tracking-[.12em] text-[#748178]">{m.label}</span><span className="flex h-9 w-9 items-center justify-center" style={{color:m.color,background:m.color+'16'}}><Icon size={19}/></span></div><p className="mt-3 text-3xl font-bold tracking-tight tabular-nums text-[#17251D]">{format(m.value)}</p><p className="mt-1 text-[11px] text-[#758178]">{m.note}</p><span className="mt-4 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide" style={{color:m.color}}>Ouvrir le module <ArrowUpRight size={13}/></span></button>
        {layoutOpen&&<div className="mt-3 flex justify-end gap-1 border-t border-[#EDF1EE] pt-2"><button type="button" aria-label="Déplacer avant" onClick={()=>{const keys=ordered.map(x=>String(x.key));const i=keys.indexOf(String(m.key));if(i>0)moveMetric(keys[i],keys[i-1])}} className="min-h-8 border px-2 text-xs">↑</button><button type="button" aria-label="Déplacer après" onClick={()=>{const keys=ordered.map(x=>String(x.key));const i=keys.indexOf(String(m.key));if(i<keys.length-1)moveMetric(keys[i],keys[i+1])}} className="min-h-8 border px-2 text-xs">↓</button><button type="button" aria-label="Masquer l’indicateur" onClick={()=>toggleHidden(String(m.key))} className="min-h-8 border px-2 text-xs"><EyeOff size={13}/></button></div>}
      </motion.article>})}
    </section>:metrics.length>0?<div className="rounded-lg border border-dashed border-[#CBD6CE] p-8 text-center text-sm text-[#68766D]">Aucun indicateur visible. Ouvrez « Personnaliser » pour les rétablir.</div>:<div className="rounded-lg border border-dashed border-[#CBD6CE] bg-white p-8 text-center"><Activity className="mx-auto text-[#0B754B]"/><p className="mt-3 text-sm font-semibold text-[#17251D]">Aucune donnée disponible</p><p className="mt-1 text-xs text-[#69766F]">Les indicateurs apparaîtront dès que des données réelles seront associées à votre compte.</p></div>}

    {ordered.length>0&&<section className="grid grid-cols-1 gap-4 xl:grid-cols-5">
      <article className="rounded-lg border border-[#DCE4DE] bg-white p-5 xl:col-span-3"><div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EDF1EE] pb-4"><div><h3 className="text-sm font-bold text-[#17251D]">Répartition des indicateurs</h3><p className="mt-1 text-[11px] text-[#7A877F]">Comparaison des volumes actuellement disponibles · touchez une catégorie.</p></div><span className="text-[10px] font-bold uppercase tracking-wider text-[#0B754B]">Graphique circulaire</span></div><div className="pt-5"><Donut items={ordered} selected={selected} onSelect={setSelected}/></div>{selectedMetric&&<div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EDF1EE] pt-4"><div><p className="text-[10px] font-bold uppercase tracking-wider text-[#7A877F]">Élément sélectionné</p><p className="mt-1 text-sm font-bold text-[#17251D]">{selectedMetric.label} : {format(selectedMetric.value)}</p></div><button type="button" onClick={()=>onNavigate(selectedMetric.tab)} className="inline-flex min-h-10 items-center gap-2 bg-[#0B3D2E] px-4 text-xs font-bold text-white hover:bg-[#126347]">Explorer les données <ArrowUpRight size={14}/></button></div>}</article>
      <article className="rounded-lg border border-[#DCE4DE] bg-white p-5 xl:col-span-2"><div className="border-b border-[#EDF1EE] pb-4"><h3 className="text-sm font-bold text-[#17251D]">Comparaison des volumes</h3><p className="mt-1 text-[11px] text-[#7A877F]">Échelle relative entre les indicateurs chargés.</p></div><div className="mt-5 space-y-4">{ordered.map((m,i)=>{const n=typeof m.value==='number'?Math.max(0,m.value):0;const max=Math.max(1,...ordered.map(x=>typeof x.value==='number'?Math.max(0,x.value):0));const pct=n/max*100;return <button key={m.key} type="button" onClick={()=>{setSelected(String(m.key));onNavigate(m.tab)}} className="block w-full text-left"><div className="mb-1.5 flex items-center justify-between gap-3"><span className="truncate text-xs font-medium text-[#46534B]">{m.label}</span><strong className="text-xs tabular-nums text-[#17251D]">{format(m.value)}</strong></div><div className="h-3 overflow-hidden bg-[#EEF2EF]"><motion.div className="h-full" style={{background:m.color}} initial={reduceMotion?false:{width:0}} animate={{width:`${pct}%`}} transition={{duration:.9,delay:i*.08,ease:'easeOut'}}/></div></button>})}</div><p className="mt-5 border-t border-[#EDF1EE] pt-3 text-[10px] leading-5 text-[#7A877F]">Les graphiques décrivent l’état actuel renvoyé par le serveur. Aucune évolution historique n’est inventée : le filtrage par dates sera activé lorsque les séries temporelles seront disponibles côté données.</p></article>
    </section>}
    <section className="border-t border-[#DCE4DE] pt-5"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold text-[#17251D]">Accès rapides</h3><span className="text-[10px] uppercase tracking-wider text-[#849087]">Navigation par module</span></div><div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{([
      {tab:'ATTENDANCE',label:'Présences',icon:ClipboardCheck},{tab:'GRADES',label:'Notes et résultats',icon:Award},{tab:'COURSES',label:'Cours et devoirs',icon:BookOpen},{tab:'TIMETABLE',label:'Emploi du temps',icon:CalendarDays},{tab:'MESSAGES',label:'Messages',icon:MessageSquare},{tab:role==='DIRECTION'?'SUPPORT':'OPERATIONS',label:role==='DIRECTION'?'Assistance':'Opérations',icon:role==='DIRECTION'?MessageSquare:Activity},
    ]).map(item=>{const Icon=item.icon;return <button key={item.tab+item.label} type="button" onClick={()=>onNavigate(item.tab)} className="flex min-h-[68px] items-center gap-2 rounded-lg border border-[#DCE4DE] bg-white px-3 text-left text-xs font-semibold text-[#34443A] transition hover:border-[#9DB9A6] hover:bg-[#F5F8F5]"><Icon size={17} className="shrink-0 text-[#0B754B]"/>{item.label}<ArrowUpRight size={12} className="ml-auto shrink-0 text-[#849087]"/></button>})}</div></section>
  </motion.section>;
};
export default RoleOverview;
