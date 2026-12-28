import React, { useEffect, useState } from 'react';
import { apiFetch } from '../../api/client';
import { useToast } from '../../context/ToastContext';

type LifecycleEvent = { id:string; eventType:string; fromStatus:string; toStatus:string; reason:string; effectiveDate:string; recordedAt:string; actorName:string };
type LifecycleOptions = { academicYears:Array<{id:string;name:string;isCurrent:boolean}>; classes:Array<{id:string;name:string;level?:string}> };
const transitions:Record<string,string[]> = { ENROLLED:['ACTIVE'], ACTIVE:['SUSPENDED','TRANSFERRED','GRADUATED','ARCHIVED'], SUSPENDED:['ACTIVE','TRANSFERRED','ARCHIVED'], TRANSFERRED:[], GRADUATED:['ARCHIVED'], ARCHIVED:[] };
const labels:Record<string,string> = { ENROLLED:'Inscrit', ACTIVE:'Actif', SUSPENDED:'Suspendu', TRANSFERRED:'Transféré', GRADUATED:'Diplômé', ARCHIVED:'Archivé', WITHDRAWN:'Retiré', STATUS_CHANGED:'Changement de statut', REACTIVATED:'Reprise', REENROLLED:'Réinscription' };
const today = () => new Date().toISOString().slice(0,10);

export const StudentLifecyclePanel:React.FC<{studentId:string;status:string;onUpdated:(status:string)=>void}> = ({studentId,status,onUpdated}) => {
 const {showToast}=useToast();
 const [events,setEvents]=useState<LifecycleEvent[]>([]);
 const [options,setOptions]=useState<LifecycleOptions>({academicYears:[],classes:[]});
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [nextStatus,setNextStatus]=useState(''),[reason,setReason]=useState(''),[effectiveDate,setEffectiveDate]=useState(today());
 const [yearId,setYearId]=useState(''),[classId,setClassId]=useState(''),[reenrollReason,setReenrollReason]=useState('');
 const load=async()=>{
  setLoading(true);
  try{
   const [history,choices]=await Promise.all([
    apiFetch<LifecycleEvent[]>(`/students/${encodeURIComponent(studentId)}/lifecycle-events`),
    apiFetch<LifecycleOptions>(`/students/${encodeURIComponent(studentId)}/lifecycle-options`),
   ]);
   setEvents(Array.isArray(history)?history:[]);setOptions(choices);
   const current=choices.academicYears.find(y=>y.isCurrent);if(current)setYearId(current.id);
  }catch(e:any){showToast(e.message||'Impossible de charger le suivi administratif.','error');}
  finally{setLoading(false);}
 };
 useEffect(()=>{void load();},[studentId]);
 const choices=transitions[status]||[];
 const changeStatus=async(e:React.FormEvent)=>{
  e.preventDefault();if(!nextStatus||saving)return;setSaving(true);
  try{
   const result=await apiFetch<{toStatus:string}>(`/students/${encodeURIComponent(studentId)}/lifecycle`,{method:'POST',body:JSON.stringify({status:nextStatus,reason,effectiveDate})});
   onUpdated(result.toStatus);setNextStatus('');setReason('');showToast('Statut administratif mis à jour.','success');await load();
  }catch(e:any){showToast(e.message||'Transition impossible.','error');}finally{setSaving(false);}
 };
 const reenroll=async(e:React.FormEvent)=>{
  e.preventDefault();if(!yearId||saving)return;setSaving(true);
  try{
   const result=await apiFetch<{status:string}>(`/students/${encodeURIComponent(studentId)}/re-enroll`,{method:'POST',body:JSON.stringify({academicYearId:yearId,...(classId?{classId}:{}),startDate:effectiveDate,reason:reenrollReason})});
   onUpdated(result.status);setReenrollReason('');showToast('Réinscription enregistrée.','success');await load();
  }catch(e:any){showToast(e.message||'Réinscription impossible.','error');}finally{setSaving(false);}
 };
 return <section className="mt-5 space-y-4 border-t border-[#E3EAE5] pt-4">
  <div><h3 className="text-sm font-bold text-[#14251C]">Suivi administratif</h3><p className="mt-1 text-xs text-[#69736D]">État actuel : <strong>{labels[status]||status}</strong>. Chaque décision est datée et attribuée à son auteur.</p></div>
  {choices.length>0&&<form onSubmit={changeStatus} className="grid grid-cols-1 gap-2 rounded-lg border border-[#E3EAE5] p-3 sm:grid-cols-2">
   <label className="text-xs font-semibold">Nouvel état<select required value={nextStatus} onChange={e=>setNextStatus(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm"><option value="">Choisir une décision</option>{choices.map(v=><option key={v} value={v}>{labels[v]||v}</option>)}</select></label>
   <label className="text-xs font-semibold">Date d’effet<input required type="date" value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm"/></label>
   <label className="text-xs font-semibold sm:col-span-2">Motif obligatoire<textarea required minLength={3} maxLength={1000} value={reason} onChange={e=>setReason(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm" rows={2}/></label>
   <button disabled={saving||!nextStatus} className="rounded-lg bg-[#0B3D2E] px-3 py-2 text-xs font-bold text-white disabled:opacity-50 sm:col-span-2">{saving?'Enregistrement…':'Enregistrer la décision'}</button>
  </form>}
  {status!=='SUSPENDED'&&status!=='TRANSFERRED'&&status!=='GRADUATED'&&status!=='ARCHIVED'&&<form onSubmit={reenroll} className="grid grid-cols-1 gap-2 rounded-lg border border-[#E3EAE5] p-3 sm:grid-cols-2">
   <div className="text-xs font-bold sm:col-span-2">Réinscription annuelle</div>
   <label className="text-xs font-semibold">Année scolaire<select required value={yearId} onChange={e=>setYearId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm"><option value="">Choisir une année</option>{options.academicYears.map(y=><option key={y.id} value={y.id}>{y.name}{y.isCurrent?' · Courante':''}</option>)}</select></label>
   <label className="text-xs font-semibold">Classe<select value={classId} onChange={e=>setClassId(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm"><option value="">Sans changement de classe</option>{options.classes.map(c=><option key={c.id} value={c.id}>{c.name}{c.level?' · '+c.level:''}</option>)}</select></label>
   <label className="text-xs font-semibold">Date d’effet<input required type="date" value={effectiveDate} onChange={e=>setEffectiveDate(e.target.value)} className="mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm"/></label>
   <label className="text-xs font-semibold">Motif<textarea required minLength={3} maxLength={1000} value={reenrollReason} onChange={e=>setReenrollReason(e.target.value)} rows={1} className="mt-1 w-full rounded-lg border border-[#D8DED9] bg-white px-3 py-2 text-sm"/></label>
   <button disabled={saving||!yearId} className="rounded-lg border border-[#0B3D2E] px-3 py-2 text-xs font-bold text-[#0B3D2E] disabled:opacity-50 sm:col-span-2">{saving?'Enregistrement…':'Confirmer la réinscription'}</button>
  </form>}
  <div><h4 className="text-xs font-bold text-[#14251C]">Chronologie des décisions</h4>
   {loading?<p className="mt-2 text-xs text-[#69736D]">Chargement…</p>:events.length?<ol className="mt-2 space-y-3 border-l-2 border-[#DCE8DF] pl-3">{events.map(event=><li key={event.id} className="text-xs"><div className="flex flex-wrap justify-between gap-2"><strong>{labels[event.eventType]||event.eventType} · {labels[event.toStatus]||event.toStatus}</strong><span className="text-[#69736D]">{event.effectiveDate}</span></div><p className="mt-1 text-[#46534B]">{event.reason}</p><p className="mt-1 text-[11px] text-[#69736D]">Enregistré par {event.actorName} · {new Date(event.recordedAt).toLocaleString()}</p></li>)}</ol>:<p className="mt-2 text-xs text-[#69736D]">Aucun événement administratif enregistré depuis l’activation du suivi.</p>}
  </div>
 </section>;
};
