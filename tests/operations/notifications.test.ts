import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq, inArray } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import { organizations, users, personnel, personnelPermissions, sessions, notifications, notificationPreferences, auditLogs } from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';
describe('School notifications (Phase 5 N08)',()=>{
 let app:any;let directionToken:string;let teacherToken:string;let parentToken:string;
 const orgA='org_notifications_n08_a',orgB='org_notifications_n08_b',directionId='usr_notifications_n08_dir',teacherId='usr_notifications_n08_teacher',parentId='usr_notifications_n08_parent',foreignId='usr_notifications_n08_foreign',csrf='csrf_notifications_n08_test';
 const auth=(token:string)=>{const apply=(t:any)=>t.set('Cookie',[`sh_session=${token}`,`sh_csrf=${csrf}`]).set('x-csrf-token',csrf);return{get:(p:string)=>apply(request(app).get(p)),post:(p:string,b:any={})=>apply(request(app).post(p).send(b)),put:(p:string,b:any={})=>apply(request(app).put(p).send(b))};};
 const direction=()=>auth(directionToken),teacher=()=>auth(teacherToken),parent=()=>auth(parentToken);
 beforeAll(async()=>{await initDatabase();app=await createExpressApp();await db.insert(organizations).values([{id:orgA,name:'Notifications School A',code:'NSA',status:'ACTIVE'},{id:orgB,name:'Notifications School B',code:'NSB',status:'ACTIVE'}]).onConflictDoNothing();await db.insert(users).values([
 {id:directionId,organizationId:orgA,institutionalId:'DIR-N08',email:'direction.notifications.n08@test.ht',passwordHash:'test',role:'DIRECTION',fullName:'Direction N08',isActive:true},
 {id:teacherId,organizationId:orgA,institutionalId:'PROF-N08',email:'teacher.notifications.n08@test.ht',passwordHash:'test',role:'PROFESSEUR',fullName:'Professeur N08',isActive:true},
 {id:parentId,organizationId:orgA,institutionalId:'PARENT-N08',email:'parent.notifications.n08@test.ht',passwordHash:'test',role:'PARENT',fullName:'Parent N08',isActive:true},
 {id:foreignId,organizationId:orgB,institutionalId:'DIR-N08-B',email:'foreign.notifications.n08@test.ht',passwordHash:'test',role:'DIRECTION',fullName:'Direction école B',isActive:true},
 ]).onConflictDoNothing();await seedDirectionPersonnelPermissions(orgA,directionId,['notifications.manage']);const base={phone:'',avatarUrl:'',isActive:true,createdAt:new Date().toISOString()};directionToken=await createSession({...base,id:directionId,organizationId:orgA,institutionalId:'DIR-N08',email:'direction.notifications.n08@test.ht',role:'DIRECTION',fullName:'Direction N08'} as any);teacherToken=await createSession({...base,id:teacherId,organizationId:orgA,institutionalId:'PROF-N08',email:'teacher.notifications.n08@test.ht',role:'PROFESSEUR',fullName:'Professeur N08'} as any);parentToken=await createSession({...base,id:parentId,organizationId:orgA,institutionalId:'PARENT-N08',email:'parent.notifications.n08@test.ht',role:'PARENT',fullName:'Parent N08'} as any);});
 afterAll(async()=>{
   for(const id of [directionId,teacherId,parentId]) await db.delete(sessions).where(eq(sessions.userId,id));
   await db.delete(notifications).where(eq(notifications.organizationId,orgA));
   await db.delete(notifications).where(eq(notifications.organizationId,orgB));
   await db.delete(notificationPreferences).where(eq(notificationPreferences.organizationId,orgA));
   await db.delete(auditLogs).where(inArray(auditLogs.userId,[directionId,teacherId,parentId,foreignId]));
   await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId,orgA));
   await db.delete(personnel).where(eq(personnel.organizationId,orgA));
   for(const id of [directionId,teacherId,parentId,foreignId]) await db.delete(users).where(eq(users.id,id));
   await db.delete(organizations).where(eq(organizations.id,orgA));
   await db.delete(organizations).where(eq(organizations.id,orgB));
 });
 it('sends an announcement to a role in the same school only',async()=>{expect((await teacher().post('/api/operations/notifications',{title:'Annonce',body:'Message'})).status).toBe(403);const sent=await direction().post('/api/operations/notifications',{title:'Réunion',body:'Réunion pédagogique demain.',type:'ANNOUNCEMENT',targetRole:'PROFESSEUR',link:'/dashboard'});expect(sent.status).toBe(201);expect(sent.body.sent).toBe(1);const inbox=await teacher().get('/api/operations/notifications');expect(inbox.status).toBe(200);expect(inbox.body).toHaveLength(1);expect(inbox.body[0].title).toBe('Réunion');expect(inbox.headers['cache-control']).toContain('no-store');expect((await parent().get('/api/operations/notifications')).body).toHaveLength(0);});
 it('respects preferences and rejects external links',async()=>{const defaults=await teacher().get('/api/operations/notifications/preferences');expect(defaults.body.every((p:any)=>p.enabled===true)).toBe(true);expect((await teacher().put('/api/operations/notifications/preferences',{preferences:[{type:'ANNOUNCEMENT',enabled:false}]})).status).toBe(200);expect((await direction().post('/api/operations/notifications',{title:'Test',body:'Message',targetRole:'PROFESSEUR',link:'https://example.com'})).status).toBe(400);const sent=await direction().post('/api/operations/notifications',{title:'Test',body:'Message',targetRole:'PROFESSEUR'});expect(sent.status).toBe(201);expect(sent.body.sent).toBe(0);expect(sent.body.skippedByPreferences).toBe(1);});
 it('isolates personal reads and supports unread count and bulk read',async()=>{await direction().post('/api/operations/notifications',{title:'Info',body:'Pour la direction.',type:'MESSAGE',userId:directionId});await db.insert(notifications).values({id:'ntf_n08_foreign',organizationId:orgB,userId:foreignId,type:'ANNOUNCEMENT',title:'Privé',body:'École B',isRead:false});const inbox=await direction().get('/api/operations/notifications?unreadOnly=true');expect(inbox.body.some((p:any)=>p.title==='Info')).toBe(true);expect(inbox.body.some((p:any)=>p.title==='Privé')).toBe(false);expect((await direction().get('/api/operations/notifications/unread-count')).body.count).toBeGreaterThanOrEqual(1);const read=await direction().post('/api/operations/notifications/read-all');expect(read.status).toBe(200);expect(read.body.markedRead).toBeGreaterThanOrEqual(1);expect((await direction().get('/api/operations/notifications/unread-count')).body.count).toBe(0);});
 it('rejects invalid roles and mixed recipient targeting',async()=>{expect((await direction().post('/api/operations/notifications',{title:'Test',body:'Test',targetRole:'PLATFORM_ADMIN'})).status).toBe(400);expect((await direction().post('/api/operations/notifications',{title:'Test',body:'Test',targetRole:'PROFESSEUR',userId:teacherId})).status).toBe(400);});
});
