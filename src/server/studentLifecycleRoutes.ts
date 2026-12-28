import { Router, type Response } from 'express';
import crypto from 'crypto';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { students, academicYears, classes, studentEnrollments, studentClassHistory, notifications, studentGuardians, guardians, activationCodes, sessions, users, studentLifecycleEvents } from '../db/schema.ts';
import { logAudit } from './audit.ts';
import { type AuthenticatedRequest, requireAuth, requireRole, requireOperationalPermission } from './auth.ts';

export const studentLifecycleRouter = Router();
const readLifecycle = [requireAuth, requireRole(['DIRECTION','ADMINISTRATION']), requireOperationalPermission('students.read')] as const;
const manageLifecycle = [requireAuth, requireRole(['DIRECTION','ADMINISTRATION']), requireOperationalPermission('students.manage')] as const;
export const studentLifecycleTransitions: Record<string,string[]> = {
  ENROLLED:['ACTIVE'], ACTIVE:['SUSPENDED','TRANSFERRED','GRADUATED','ARCHIVED'],
  SUSPENDED:['ACTIVE','TRANSFERRED','ARCHIVED'], TRANSFERRED:[], GRADUATED:['ARCHIVED'], ARCHIVED:[], WITHDRAWN:[],
};
function dateOnly(v: unknown): string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('La date doit respecter le format AAAA-MM-JJ.');
  const [y,m,d]=v.split('-').map(Number), dt=new Date(Date.UTC(y,m-1,d));
  if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d) throw new Error('Date invalide.');
  return v;
}
function reasonText(v: unknown): string {
  if(typeof v!=='string'||v.trim().length<3||v.trim().length>1000) throw new Error('Un motif de 3 à 1 000 caractères est obligatoire.');
  return v.trim();
}
function rowsOf(r:any):any[]{return r?.rows||r||[];}
function fail(res:Response,e:unknown){
  const x=e as any;
  if(x?.code==='23505') return res.status(409).json({error:'Une inscription existe déjà pour cette année scolaire.'});
  return res.status(400).json({error:e instanceof Error?e.message:'Opération impossible.'});
}

studentLifecycleRouter.get('/students/:studentId/lifecycle-options',...readLifecycle,async(req:AuthenticatedRequest,res:Response)=>{
 const org=req.user!.organizationId!;
 try{
  const [student]=await db.select({id:students.id}).from(students).where(and(eq(students.id,req.params.studentId),eq(students.organizationId,org))).limit(1);
  if(!student)return res.status(404).json({error:'Dossier élève introuvable.'});
  const [academicYearsRows,classRows]=await Promise.all([
   db.select({id:academicYears.id,name:academicYears.name,isCurrent:academicYears.isCurrent}).from(academicYears).where(eq(academicYears.organizationId,org)),
   db.select({id:classes.id,name:classes.name,level:classes.level}).from(classes).where(eq(classes.organizationId,org)).orderBy(classes.name),
  ]);
  res.setHeader('Cache-Control','private, no-store');return res.json({academicYears:academicYearsRows,classes:classRows});
 }catch(e){return fail(res,e);}
});

studentLifecycleRouter.get('/students/:studentId/lifecycle-events',...readLifecycle,async(req:AuthenticatedRequest,res:Response)=>{
 const org=req.user!.organizationId!;
 try{
  const [student]=await db.select({id:students.id}).from(students).where(and(eq(students.id,req.params.studentId),eq(students.organizationId,org))).limit(1);
  if(!student)return res.status(404).json({error:'Dossier élève introuvable.'});
  const result:any=await db.execute(sql`SELECT e.id,e.event_type AS "eventType",e.from_status AS "fromStatus",e.to_status AS "toStatus",
   e.reason,e.effective_date AS "effectiveDate",e.recorded_at AS "recordedAt",u.full_name AS "actorName"
   FROM student_lifecycle_events e INNER JOIN users u ON u.id=e.actor_user_id AND u.organization_id=e.organization_id
   WHERE e.organization_id=${org} AND e.student_id=${student.id}
   ORDER BY e.effective_date DESC,e.recorded_at DESC`);
  res.setHeader('Cache-Control','private, no-store');return res.json(rowsOf(result));
 }catch(e){return fail(res,e);}
});

studentLifecycleRouter.get('/students/:studentId/archive-export',...manageLifecycle,async(req:AuthenticatedRequest,res:Response)=>{
 const org=req.user!.organizationId!,actor=req.user!.id;
 try{
  const [student]=await db.select({
   id:students.id,matricule:students.matricule,firstName:students.firstName,lastName:students.lastName,
   gender:students.gender,birthDate:students.birthDate,classId:students.classId,status:students.status,createdAt:students.createdAt,
  }).from(students).where(and(eq(students.id,req.params.studentId),eq(students.organizationId,org))).limit(1);
  if(!student)return res.status(404).json({error:'Dossier élève introuvable.'});
  const [family,enrollments,classHistory,lifecycleEvents]=await Promise.all([
   db.select({
    relationship:studentGuardians.relationship,isPrimary:studentGuardians.isPrimary,isFinancial:studentGuardians.isFinancial,
    emergencyContact:studentGuardians.emergencyContact,fullName:users.fullName,email:users.email,phone:users.phone,
   }).from(studentGuardians)
    .innerJoin(guardians,and(eq(guardians.id,studentGuardians.guardianId),eq(guardians.organizationId,org)))
    .innerJoin(users,and(eq(users.id,guardians.userId),eq(users.organizationId,org)))
    .where(and(eq(studentGuardians.organizationId,org),eq(studentGuardians.studentId,student.id))),
   db.select().from(studentEnrollments).where(and(eq(studentEnrollments.organizationId,org),eq(studentEnrollments.studentId,student.id))),
   db.select().from(studentClassHistory).where(and(eq(studentClassHistory.organizationId,org),eq(studentClassHistory.studentId,student.id))),
   db.select().from(studentLifecycleEvents).where(and(eq(studentLifecycleEvents.organizationId,org),eq(studentLifecycleEvents.studentId,student.id))),
  ]);
  await logAudit({organizationId:org,userId:actor,action:'STUDENT_ARCHIVE_EXPORT',entity:'STUDENT',entityId:student.id,details:'Export JSON du dossier administratif, liens familiaux et historiques.' ,ip:req.ip});
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Disposition',`attachment; filename="student-${student.matricule.replace(/[^a-zA-Z0-9_-]/g,'_')}-archive.json"`);
  return res.json({schemaVersion:1,exportedAt:new Date().toISOString(),organizationId:org,student,family,enrollments,classHistory,lifecycleEvents});
 }catch(e){return fail(res,e);}
});

studentLifecycleRouter.post('/students/:studentId/lifecycle',...manageLifecycle,async(req:AuthenticatedRequest,res:Response)=>{
 const org=req.user!.organizationId!,actor=req.user!.id,target=String(req.body?.status||'').toUpperCase();
 try{
  const reason=reasonText(req.body?.reason),effectiveDate=dateOnly(req.body?.effectiveDate);
  const outcome=await db.transaction(async tx=>{
   const locked:any=await tx.execute(sql`SELECT id,status,class_id AS "classId",user_id AS "userId",matricule FROM students WHERE id=${req.params.studentId} AND organization_id=${org} FOR UPDATE`);
   const [student]=rowsOf(locked);if(!student)return null;
   const from=String(student.status);if(!(studentLifecycleTransitions[from]||[]).includes(target))throw new Error(`Transition administrative interdite : ${from} → ${target}.`);
   await tx.update(students).set({status:target}).where(and(eq(students.id,student.id),eq(students.organizationId,org)));
   // A suspension immediately invalidates active sessions. Final exits also
   // disable the linked account and revoke every unused activation code.
   if (target === 'SUSPENDED' || ['TRANSFERRED','GRADUATED','ARCHIVED'].includes(target)) {
    await tx.update(sessions).set({isRevoked:true}).where(and(eq(sessions.organizationId,org),eq(sessions.userId,student.userId || '')));
   }
   if (['TRANSFERRED','GRADUATED','ARCHIVED'].includes(target)) {
    await tx.update(activationCodes).set({isRevoked:true}).where(and(
     eq(activationCodes.organizationId,org),eq(activationCodes.targetIdentifier,student.matricule),eq(activationCodes.isUsed,false),
    ));
    if (student.userId) await tx.update(users).set({isActive:false}).where(and(eq(users.id,student.userId),eq(users.organizationId,org)));
   }
   if (target === 'ACTIVE' && from === 'SUSPENDED' && student.userId) {
    await tx.update(users).set({isActive:true}).where(and(eq(users.id,student.userId),eq(users.organizationId,org)));
   }
   if(target==='TRANSFERRED') await tx.update(studentEnrollments).set({status:'WITHDRAWN',endDate:effectiveDate}).where(and(eq(studentEnrollments.organizationId,org),eq(studentEnrollments.studentId,student.id),eq(studentEnrollments.status,'ACTIVE')));
   if(target==='GRADUATED'||target==='ARCHIVED') await tx.update(studentEnrollments).set({status:'COMPLETED',endDate:effectiveDate}).where(and(eq(studentEnrollments.organizationId,org),eq(studentEnrollments.studentId,student.id),eq(studentEnrollments.status,'ACTIVE')));
   const type=target==='SUSPENDED'?'SUSPENDED':target==='ACTIVE'&&from==='SUSPENDED'?'REACTIVATED':['TRANSFERRED','GRADUATED','ARCHIVED'].includes(target)?target:'STATUS_CHANGED';
   await tx.execute(sql`INSERT INTO student_lifecycle_events(id,organization_id,student_id,event_type,from_status,to_status,reason,effective_date,actor_user_id)
    VALUES(${'sle_'+crypto.randomUUID()},${org},${student.id},${type},${from},${target},${reason},${effectiveDate},${actor})`);
   return {studentId:student.id,fromStatus:from,toStatus:target,effectiveDate};
  });
  if(!outcome)return res.status(404).json({error:'Dossier élève introuvable.'});
  // Keep guardian messages generic; never disclose status, reason or sensitive details.
  const recipients=await db.select({userId:guardians.userId}).from(studentGuardians)
   .innerJoin(guardians,and(eq(guardians.id,studentGuardians.guardianId),eq(guardians.organizationId,org)))
   .where(and(eq(studentGuardians.organizationId,org),eq(studentGuardians.studentId,outcome.studentId)));
  if(recipients.length)try{await db.insert(notifications).values(recipients.map(r=>({id:'ntf_'+crypto.randomUUID(),organizationId:org,userId:r.userId,
   type:'STUDENT_ADMIN_UPDATE',title:'Mise à jour administrative',body:'Le dossier scolaire lié à votre compte a fait l’objet d’une mise à jour administrative.',
   link:'/parent/students',isRead:false})));}catch(notificationError){console.warn('Student lifecycle notification delivery failed:',(notificationError as Error)?.name||'UnknownError');}
  return res.json(outcome);
 }catch(e){return fail(res,e);}
});

studentLifecycleRouter.post('/students/:studentId/re-enroll',...manageLifecycle,async(req:AuthenticatedRequest,res:Response)=>{
 const org=req.user!.organizationId!,actor=req.user!.id;
 try{
  const yearId=String(req.body?.academicYearId||'').trim(),classId=typeof req.body?.classId==='string'&&req.body.classId.trim()?req.body.classId.trim():null,hasClassChange=Object.prototype.hasOwnProperty.call(req.body||{},'classId');
  const startDate=dateOnly(req.body?.startDate),reason=reasonText(req.body?.reason);if(!yearId)throw new Error('Année scolaire obligatoire.');
  const outcome=await db.transaction(async tx=>{
   const locked:any=await tx.execute(sql`SELECT id,status FROM students WHERE id=${req.params.studentId} AND organization_id=${org} FOR UPDATE`);
   const [student]=rowsOf(locked);if(!student)return null;
   if(['TRANSFERRED','GRADUATED','ARCHIVED'].includes(String(student.status)))throw new Error('Ce dossier ne peut pas être réinscrit dans son état actuel.');
   if(String(student.status)==='SUSPENDED')throw new Error('Réactivez le dossier avant de procéder à une réinscription annuelle.');
   const [year]=await tx.select({id:academicYears.id,status:academicYears.status,startDate:academicYears.startDate,endDate:academicYears.endDate}).from(academicYears).where(and(eq(academicYears.id,yearId),eq(academicYears.organizationId,org))).limit(1);
   if(!year)throw new Error('Année scolaire introuvable dans cet établissement.');
   if(year.status!=='ACTIVE')throw new Error('Seules les années scolaires actives peuvent recevoir une réinscription.');
   if(startDate<year.startDate||startDate>year.endDate)throw new Error('La date d’effet doit se situer dans la période de l’année scolaire sélectionnée.');
   if(classId){const [cl]=await tx.select({id:classes.id}).from(classes).where(and(eq(classes.id,classId),eq(classes.organizationId,org))).limit(1);if(!cl)throw new Error('Classe introuvable dans cet établissement.');}
   const nextClassId=hasClassChange?classId:student.classId;
   const [existing]=await tx.select({id:studentEnrollments.id}).from(studentEnrollments).where(and(eq(studentEnrollments.organizationId,org),eq(studentEnrollments.studentId,student.id),eq(studentEnrollments.academicYearId,yearId))).limit(1);
   if(existing)throw new Error('Cet élève possède déjà une inscription pour cette année scolaire.');
   await tx.update(studentEnrollments).set({status:'COMPLETED',endDate:startDate}).where(and(eq(studentEnrollments.organizationId,org),eq(studentEnrollments.studentId,student.id),eq(studentEnrollments.status,'ACTIVE')));
   await tx.insert(studentEnrollments).values({id:'sen_'+crypto.randomUUID(),organizationId:org,studentId:student.id,academicYearId:yearId,classId:nextClassId,status:'ACTIVE',startDate,endDate:'',createdByUserId:actor});
   const from=String(student.status),to='ACTIVE';
   await tx.update(students).set({status:to,classId:nextClassId}).where(and(eq(students.id,student.id),eq(students.organizationId,org)));
   if (nextClassId !== student.classId) await tx.insert(studentClassHistory).values({ id:'sch_'+crypto.randomUUID(), organizationId:org, studentId:student.id, academicYearId:yearId, fromClassId:student.classId || null, toClassId:nextClassId || null, effectiveDate:startDate, reason, changedByUserId:actor });
   await tx.execute(sql`INSERT INTO student_lifecycle_events(id,organization_id,student_id,event_type,from_status,to_status,reason,effective_date,actor_user_id,metadata)
    VALUES(${'sle_'+crypto.randomUUID()},${org},${student.id},'REENROLLED',${from},${to},${reason},${startDate},${actor},${JSON.stringify({academicYearId:yearId,classId:nextClassId})}::jsonb)`);
   return {studentId:student.id,academicYearId:yearId,classId:nextClassId,status:to,effectiveDate:startDate};
  });
  if(!outcome)return res.status(404).json({error:'Dossier élève introuvable.'});
  return res.status(201).json(outcome);
 }catch(e){return fail(res,e);}
});
