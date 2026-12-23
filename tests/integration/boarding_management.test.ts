import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations, users, students, sessions, personnel, personnelPermissions, auditLogs,
  boardingRooms, boardingAssignments,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';
import type { User } from '../../src/types/index.ts';
import { eq } from 'drizzle-orm';

describe('Boarding management — tenant isolation, capacity and permissions', () => {
  const suffix = crypto.randomUUID().slice(0, 8);
  const orgA = 'org_board_a_' + suffix;
  const orgB = 'org_board_b_' + suffix;
  const directionId = 'usr_board_dir_' + suffix;
  const servicesId = 'usr_board_svc_' + suffix;
  const studentAId = 'std_board_a_' + suffix;
  const studentA2Id = 'std_board_a2_' + suffix;
  const studentBId = 'std_board_b_' + suffix;
  const staffId = 'per_board_svc_' + suffix;
  let app: any;
  let directionToken = '';
  let servicesToken = '';

  const makeUser = (id: string, organizationId: string, role: User['role'], email: string): User => ({
    id, organizationId, institutionalId: id, email, role,
    fullName: email, phone: '', avatarUrl: '', isActive: true,
  });

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    await db.insert(organizations).values([
      { id: orgA, name: 'Établissement internat A', code: 'BDA-' + suffix, status: 'ACTIVE' },
      { id: orgB, name: 'Établissement internat B', code: 'BDB-' + suffix, status: 'ACTIVE' },
    ]);

    await db.insert(users).values([
      { id: directionId, organizationId: orgA, institutionalId: directionId, email: directionId + '@test.ht', passwordHash: 'test-hash', role: 'DIRECTION', fullName: 'Direction Test', isActive: true },
      { id: servicesId, organizationId: orgA, institutionalId: servicesId, email: servicesId + '@test.ht', passwordHash: 'test-hash', role: 'SERVICES_SCOLAIRES', fullName: 'Services Test', isActive: true },
    ]);

    await seedDirectionPersonnelPermissions(orgA, directionId, ['boarding.read', 'boarding.manage']);
    await db.insert(students).values([
      { id: studentAId, organizationId: orgA, matricule: 'MAT-A-' + suffix, firstName: 'Jean', lastName: 'Pierre', gender: 'M', birthDate: '2010-01-10', status: 'ENROLLED' },
      { id: studentA2Id, organizationId: orgA, matricule: 'MAT-A2-' + suffix, firstName: 'Paul', lastName: 'Louis', gender: 'M', birthDate: '2010-03-10', status: 'ENROLLED' },
      { id: studentBId, organizationId: orgB, matricule: 'MAT-B-' + suffix, firstName: 'Marie', lastName: 'Joseph', gender: 'F', birthDate: '2010-02-10', status: 'ENROLLED' },
    ]);

    await db.insert(personnel).values({
      id: staffId, organizationId: orgA, userId: servicesId,
      matricule: 'STAFF-' + suffix, firstName: 'Services', lastName: 'Test',
      gender: 'M', functionTitle: 'Responsable internat', departmentName: 'Services',
      contractType: 'CDI', status: 'ACTIVE',
    });
    await db.insert(personnelPermissions).values({
      id: 'perm_board_read_' + suffix, organizationId: orgA, personnelId: staffId,
      permission: 'boarding.read', grantedByUserId: directionId,
    });

    directionToken = await createSession(makeUser(directionId, orgA, 'DIRECTION', directionId + '@test.ht'));
    servicesToken = await createSession(makeUser(servicesId, orgA, 'SERVICES_SCOLAIRES', servicesId + '@test.ht'));
  });

  it('lets Direction create a room and assign an enrolled student from the same school', async () => {
    const roomRes = await request(app)
      .post('/api/operations/boarding/rooms')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ code: 'A101-' + suffix, name: 'Chambre A101', capacity: 1, genderPolicy: 'BOYS' });

    expect(roomRes.status).toBe(201);
    expect(roomRes.body.availableBeds).toBe(1);

    const assignRes = await request(app)
      .post('/api/operations/boarding/assignments')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ roomId: roomRes.body.id, studentId: studentAId, bedLabel: 'Lit 1', startDate: '2026-12-12' });

    expect(assignRes.status).toBe(201);
    expect(assignRes.body.studentId).toBe(studentAId);

    const fullRoomRes = await request(app)
      .post('/api/operations/boarding/assignments')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ roomId: roomRes.body.id, studentId: studentA2Id, bedLabel: 'Lit 2', startDate: '2026-12-12' });
    expect(fullRoomRes.status).toBe(400);
    expect(fullRoomRes.body.error).toContain('capacité maximale');

    const listRes = await request(app)
      .get('/api/operations/boarding/assignments')
      .set('Authorization', `Bearer ${directionToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.some((item: any) => item.studentId === studentAId)).toBe(true);
  });

  it('rejects cross-tenant students and gender-policy mismatches', async () => {
    const roomRes = await request(app)
      .get('/api/operations/boarding/rooms')
      .set('Authorization', `Bearer ${directionToken}`);
    const room = roomRes.body.find((item: any) => item.code === 'A101-' + suffix);

    const foreignStudentRes = await request(app)
      .post('/api/operations/boarding/assignments')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ roomId: room.id, studentId: studentBId, startDate: '2026-12-12' });
    expect(foreignStudentRes.status).toBe(400);

    const girlsRoomRes = await request(app)
      .post('/api/operations/boarding/rooms')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ code: 'G201-' + suffix, name: 'Chambre filles', capacity: 2, genderPolicy: 'GIRLS' });
    expect(girlsRoomRes.status).toBe(201);

    const genderMismatchRes = await request(app)
      .post('/api/operations/boarding/assignments')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ roomId: girlsRoomRes.body.id, studentId: studentAId, startDate: '2026-12-12' });
    expect(genderMismatchRes.status).toBe(400);
    expect(genderMismatchRes.body.error).toContain('politique d’occupation');
  });

  it('enforces read-only boarding permissions for school-services staff', async () => {
    const listRes = await request(app)
      .get('/api/operations/boarding/rooms')
      .set('Authorization', `Bearer ${servicesToken}`);
    expect(listRes.status).toBe(200);

    const writeRes = await request(app)
      .post('/api/operations/boarding/rooms')
      .set('Authorization', `Bearer ${servicesToken}`)
      .send({ code: 'NO-WRITE-' + suffix, name: 'Non autorisée', capacity: 2 });
    expect(writeRes.status).toBe(403);
  });

  it('records checkout and releases the room capacity', async () => {
    const listRes = await request(app)
      .get('/api/operations/boarding/assignments')
      .set('Authorization', `Bearer ${directionToken}`);
    const assignment = listRes.body.find((item: any) => item.studentId === studentAId);
    expect(assignment).toBeDefined();

    const closeRes = await request(app)
      .patch(`/api/operations/boarding/assignments/${assignment.id}/status`)
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ status: 'COMPLETED', endDate: '2026-12-20' });

    expect(closeRes.status).toBe(200);
    expect(closeRes.body.status).toBe('COMPLETED');

    const roomsRes = await request(app)
      .get('/api/operations/boarding/rooms')
      .set('Authorization', `Bearer ${directionToken}`);
    const room = roomsRes.body.find((item: any) => item.id === assignment.roomId);
    expect(room.availableBeds).toBe(1);

    const nextStudentRes = await request(app)
      .post('/api/operations/boarding/assignments')
      .set('Authorization', `Bearer ${directionToken}`)
      .send({ roomId: assignment.roomId, studentId: studentA2Id, bedLabel: 'Lit 1', startDate: '2026-12-21' });
    expect(nextStudentRes.status).toBe(201);
  });

  afterAll(async () => {
    await db.delete(boardingAssignments).where(eq(boardingAssignments.organizationId, orgA));
    await db.delete(boardingRooms).where(eq(boardingRooms.organizationId, orgA));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(sessions).where(eq(sessions.organizationId, orgA));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, servicesId));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgB));
    await db.delete(users).where(eq(users.id, directionId));
    await db.delete(users).where(eq(users.id, servicesId));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });
});
