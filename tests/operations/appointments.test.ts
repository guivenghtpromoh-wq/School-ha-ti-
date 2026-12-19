import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, sessions, auditLogs, students, guardians, studentGuardians,
  appointmentSlots, appointments, appointmentEvents, notifications, notificationPreferences,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('School appointment workflow (Phase 9)', () => {
  let app: any;
  let parentToken = '';
  let teacherToken = '';
  const org = 'org_appointments_p9';
  const parentId = 'usr_appointments_parent';
  const teacherId = 'usr_appointments_teacher';
  const studentId = 'stu_appointments_p9';
  const guardianId = 'guardian_appointments_p9';
  const csrf = 'csrf_appointments_p9';

  const auth = (token: string) => {
    const apply = (test: any) => test.set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`]).set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      post: (path: string, body: any) => apply(request(app).post(path).send(body)),
      patch: (path: string, body: any) => apply(request(app).patch(path).send(body)),
    };
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({ id: org, name: 'Appointments test', code: 'AP9', status: 'ACTIVE' }).onConflictDoNothing();
    await db.insert(users).values([
      { id: parentId, organizationId: org, institutionalId: 'PAR-AP9', email: 'parent.ap9@test.ht', passwordHash: 'test', role: 'PARENT', fullName: 'Parent Test', isActive: true },
      { id: teacherId, organizationId: org, institutionalId: 'PRO-AP9', email: 'teacher.ap9@test.ht', passwordHash: 'test', role: 'PROFESSEUR', fullName: 'Teacher Test', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(students).values({
      id: studentId, organizationId: org, userId: null, matricule: 'AP9-001',
      firstName: 'Élève', lastName: 'Test', gender: 'M', birthDate: '2012-01-01', classId: null, status: 'ENROLLED',
    }).onConflictDoNothing();
    await db.insert(guardians).values({ id: guardianId, organizationId: org, userId: parentId, relationship: 'Parent' }).onConflictDoNothing();
    await db.insert(studentGuardians).values({
      id: 'sg_appointments_p9', organizationId: org, studentId, guardianId,
      isPrimary: true, isFinancial: true, emergencyContact: false,
    }).onConflictDoNothing();
    teacherToken = await createSession({
      id: teacherId, organizationId: org, institutionalId: 'PRO-AP9',
      email: 'teacher.ap9@test.ht', role: 'PROFESSEUR', fullName: 'Teacher Test',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    parentToken = await createSession({
      id: parentId, organizationId: org, institutionalId: 'PAR-AP9',
      email: 'parent.ap9@test.ht', role: 'PARENT', fullName: 'Parent Test',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, parentId));
    await db.delete(sessions).where(eq(sessions.userId, teacherId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, org));
    await db.delete(notifications).where(eq(notifications.organizationId, org));
    await db.delete(notificationPreferences).where(eq(notificationPreferences.organizationId, org));
    await db.delete(appointmentEvents).where(eq(appointmentEvents.organizationId, org));
    await db.delete(appointments).where(eq(appointments.organizationId, org));
    await db.delete(appointmentSlots).where(eq(appointmentSlots.organizationId, org));
    await db.delete(studentGuardians).where(eq(studentGuardians.organizationId, org));
    await db.delete(guardians).where(eq(guardians.organizationId, org));
    await db.delete(students).where(eq(students.organizationId, org));
    await db.delete(users).where(eq(users.organizationId, org));
    await db.delete(organizations).where(eq(organizations.id, org));
  });

  it('creates non-overlapping staff slots and rejects overlapping availability', async () => {
    const start = new Date(Date.now() + 48 * 60 * 60 * 1000);
    start.setUTCMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const created = await auth(teacherToken).post('/api/appointments/slots', { startsAt: start.toISOString(), endsAt: end.toISOString() });
    expect(created.status).toBe(201);
    const overlapping = await auth(teacherToken).post('/api/appointments/slots', {
      startsAt: new Date(start.getTime() + 10 * 60 * 1000).toISOString(),
      endsAt: new Date(end.getTime() + 10 * 60 * 1000).toISOString(),
    });
    expect(overlapping.status).toBe(400);
  });

  it('allows a linked parent to request, receive an alternative and accept it', async () => {
    const start = new Date(Date.now() + 72 * 60 * 60 * 1000);
    start.setUTCMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const altStart = new Date(start.getTime() + 60 * 60 * 1000);
    const altEnd = new Date(altStart.getTime() + 30 * 60 * 1000);
    const slot = await auth(teacherToken).post('/api/appointments/slots', { startsAt: start.toISOString(), endsAt: end.toISOString() });
    const alternative = await auth(teacherToken).post('/api/appointments/slots', { startsAt: altStart.toISOString(), endsAt: altEnd.toISOString() });
    expect(slot.status).toBe(201);
    expect(alternative.status).toBe(201);

    const invalid = await auth(parentToken).post('/api/appointments', {
      slotId: slot.body.id, studentId: 'student_from_another_family', subject: 'Rencontre pédagogique',
    });
    expect(invalid.status).toBe(403);

    const requested = await auth(parentToken).post('/api/appointments', {
      slotId: slot.body.id, studentId, subject: 'Rencontre pédagogique', message: 'Faire le point sur le trimestre.',
    });
    expect(requested.status).toBe(201);
    expect(requested.body.status).toBe('PENDING');
    const requestNotifications = await db.select().from(notifications).where(eq(notifications.userId, teacherId));
    expect(requestNotifications.some((item) => item.type === 'APPOINTMENT' && item.title === 'Nouvelle demande de rendez-vous' && item.link.includes(requested.body.id))).toBe(true);

    const teacherView = await auth(teacherToken).get('/api/appointments');
    expect(teacherView.status).toBe(200);
    expect(teacherView.body.some((row: any) => row.id === requested.body.id)).toBe(true);

    const proposal = await auth(teacherToken).patch(`/api/appointments/${requested.body.id}/respond`, {
      action: 'PROPOSE', proposedSlotId: alternative.body.id, note: 'Autre horaire disponible.',
    });
    expect(proposal.status).toBe(200);
    const parentProposalNotifications = await db.select().from(notifications).where(eq(notifications.userId, parentId));
    expect(parentProposalNotifications.some((item) => item.title === 'Nouvel horaire proposé' && item.link.includes(requested.body.id))).toBe(true);

    const accepted = await auth(parentToken).post(`/api/appointments/${requested.body.id}/accept-proposal`, {});
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('CONFIRMED');
    const acceptedNotifications = await db.select().from(notifications).where(eq(notifications.userId, teacherId));
    expect(acceptedNotifications.some((item) => item.title === 'Proposition de rendez-vous acceptée' && item.link.includes(requested.body.id))).toBe(true);
    const completed = await auth(teacherToken).patch(`/api/appointments/${requested.body.id}/respond`, { action: 'COMPLETE', note: 'Rencontre terminée.' });
    expect(completed.status).toBe(200);
    const completedNotifications = await db.select().from(notifications).where(eq(notifications.userId, parentId));
    expect(completedNotifications.some((item) => item.title === 'Rendez-vous terminé' && item.link.includes(requested.body.id))).toBe(true);

    const history = await db.select().from(appointmentEvents).where(eq(appointmentEvents.appointmentId, requested.body.id));
    expect(history.map((event) => event.eventType)).toEqual(expect.arrayContaining(['REQUESTED', 'ALTERNATIVE_PROPOSED', 'ALTERNATIVE_ACCEPTED', 'COMPLETED']));
    const historyResponse = await auth(parentToken).get(`/api/appointments/${requested.body.id}/events`);
    expect(historyResponse.status).toBe(200);
    expect(historyResponse.body).toHaveLength(4);
  });

  it('notifies both participants about confirmations, refusals and cancellations', async () => {
    const base = Date.now() + 132 * 60 * 60 * 1000;
    const createSlot = async (hours: number) => {
      const start = new Date(base + hours * 60 * 60 * 1000);
      start.setUTCMinutes(0, 0, 0);
      const end = new Date(start.getTime() + 30 * 60 * 1000);
      const result = await auth(teacherToken).post('/api/appointments/slots', {
        startsAt: start.toISOString(), endsAt: end.toISOString(),
      });
      expect(result.status).toBe(201);
      return result.body.id as string;
    };
    const confirmSlot = await createSlot(0);
    const cancelSlot = await createSlot(2);
    const declineSlot = await createSlot(4);
    const requestAppointment = async (slotId: string, subject: string) => {
      const result = await auth(parentToken).post('/api/appointments', { slotId, studentId, subject });
      expect(result.status).toBe(201);
      return result.body.id as string;
    };

    const confirmId = await requestAppointment(confirmSlot, 'Confirmation de rendez-vous');
    const confirmed = await auth(teacherToken).patch(`/api/appointments/${confirmId}/respond`, { action: 'CONFIRM' });
    expect(confirmed.status).toBe(200);

    const cancelId = await requestAppointment(cancelSlot, 'Annulation de rendez-vous');
    const cancelled = await auth(parentToken).post(`/api/appointments/${cancelId}/cancel`, {});
    expect(cancelled.status).toBe(200);

    const declineId = await requestAppointment(declineSlot, 'Refus de rendez-vous');
    const declined = await auth(teacherToken).patch(`/api/appointments/${declineId}/respond`, { action: 'DECLINE', note: 'Indisponible.' });
    expect(declined.status).toBe(200);

    const parentNotifications = await db.select().from(notifications).where(eq(notifications.userId, parentId));
    const teacherNotifications = await db.select().from(notifications).where(eq(notifications.userId, teacherId));
    expect(parentNotifications.some((item) => item.title === 'Rendez-vous confirmé' && item.link.includes(confirmId))).toBe(true);
    expect(parentNotifications.some((item) => item.title === 'Demande de rendez-vous refusée' && item.link.includes(declineId))).toBe(true);
    expect(teacherNotifications.some((item) => item.title === 'Rendez-vous annulé' && item.link.includes(cancelId))).toBe(true);
  });

  it('prevents two simultaneous requests from booking the same slot', async () => {
    const start = new Date(Date.now() + 96 * 60 * 60 * 1000);
    start.setUTCMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const slot = await auth(teacherToken).post('/api/appointments/slots', {
      startsAt: start.toISOString(), endsAt: end.toISOString(),
    });
    expect(slot.status).toBe(201);
    const attempts = await Promise.all([
      auth(parentToken).post('/api/appointments', { slotId: slot.body.id, studentId, subject: 'Demande concurrente A' }),
      auth(parentToken).post('/api/appointments', { slotId: slot.body.id, studentId, subject: 'Demande concurrente B' }),
    ]);
    expect(attempts.filter((result) => result.status === 201)).toHaveLength(1);
    expect(attempts.filter((result) => result.status === 400)).toHaveLength(1);
  });

  it('respects a staff member’s disabled appointment notification preference', async () => {
    const start = new Date(Date.now() + 120 * 60 * 60 * 1000);
    start.setUTCMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 30 * 60 * 1000);
    const slot = await auth(teacherToken).post('/api/appointments/slots', {
      startsAt: start.toISOString(), endsAt: end.toISOString(),
    });
    expect(slot.status).toBe(201);
    await db.insert(notificationPreferences).values({
      id: 'pref_appointments_p9_disabled', organizationId: org, userId: teacherId,
      type: 'APPOINTMENT', enabled: false,
    }).onConflictDoNothing();
    const before = (await db.select().from(notifications).where(eq(notifications.userId, teacherId)))
      .filter((item) => item.link.includes('/appointments?id='));
    const requested = await auth(parentToken).post('/api/appointments', {
      slotId: slot.body.id, studentId, subject: 'Demande avec notification désactivée',
    });
    expect(requested.status).toBe(201);
    const after = (await db.select().from(notifications).where(eq(notifications.userId, teacherId)))
      .filter((item) => item.link.includes('/appointments?id='));
    expect(after).toHaveLength(before.length);
  });

  it('does not expose another requester’s appointments', async () => {
    const rows = await auth(parentToken).get('/api/appointments');
    expect(rows.status).toBe(200);
    expect(rows.body.every((row: any) => row.requesterUserId === parentId)).toBe(true);
  });
});
