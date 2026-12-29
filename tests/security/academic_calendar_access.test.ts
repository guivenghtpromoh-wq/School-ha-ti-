import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { academicCalendarEvents, notifications, organizations, users } from '../../src/db/schema.ts';
import { createSession, hashPassword } from '../../src/server/auth.ts';
import type { User } from '../../src/types/index.ts';

describe('Academic calendar authorization and tenant isolation', () => {
  const suffix = crypto.randomUUID();
  const orgA = 'cal_test_org_a_' + suffix;
  const orgB = 'cal_test_org_b_' + suffix;
  const directionAId = 'cal_test_dir_a_' + suffix;
  const directionBId = 'cal_test_dir_b_' + suffix;
  const studentAId = 'cal_test_student_a_' + suffix;
  const localEventBId = 'cal_test_event_b_' + suffix;
  const menfpEventId = 'cal_test_menfp_' + suffix;
  const localEventTitle = 'Événement privé établissement A ' + suffix;
  let app: any;
  let directionAToken: string;
  let directionBToken: string;
  let studentAToken: string;

  const makeUser = (id: string, organizationId: string, role: string): User => ({
    id,
    organizationId,
    institutionalId: id,
    email: id + '@calendar.test',
    role: role as User['role'],
    fullName: id,
    phone: '',
    avatarUrl: '',
    isActive: true,
    createdAt: new Date().toISOString(),
  });

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    const passwordHash = await hashPassword('CalendarTestPassword2026!');
    await db.insert(organizations).values([
      { id: orgA, name: 'Calendar test A ' + suffix, code: 'CAL-A-' + suffix.slice(0, 8), status: 'ACTIVE' },
      { id: orgB, name: 'Calendar test B ' + suffix, code: 'CAL-B-' + suffix.slice(0, 8), status: 'ACTIVE' },
    ]);

    const accounts = [
      makeUser(directionAId, orgA, 'DIRECTION'),
      makeUser(directionBId, orgB, 'DIRECTION'),
      makeUser(studentAId, orgA, 'ELEVE'),
    ];
    for (const user of accounts) {
      await db.insert(users).values({
        id: user.id,
        organizationId: user.organizationId,
        institutionalId: user.institutionalId,
        email: user.email,
        passwordHash,
        role: user.role,
        fullName: user.fullName,
        phone: '',
        mfaSecret: '',
        mfaEnabled: false,
        isActive: true,
      });
    }
    directionAToken = await createSession(accounts[0]);
    directionBToken = await createSession(accounts[1]);
    studentAToken = await createSession(accounts[2]);

    await db.insert(academicCalendarEvents).values([
      {
        id: localEventBId, scope: 'SCHOOL', organizationId: orgB, academicYear: '2026-2027',
        title: 'Date confidentielle B', description: '', category: 'OTHER',
        startDate: '2027-02-10', endDate: '2027-02-10', sourceReference: '',
      },
      {
        id: menfpEventId, scope: 'MENFP', organizationId: null, academicYear: '2026-2027',
        title: 'Référence MENFP test', description: '', category: 'HOLIDAY',
        startDate: '2027-02-11', endDate: '2027-02-11', sourceReference: 'test',
      },
    ]);
  });

  it('allows a student to read MENFP and their own school calendar only', async () => {
    const response = await request(app)
      .get('/api/academic-calendar/events?year=2026-2027')
      .set('Authorization', `Bearer ${studentAToken}`);
    expect(response.status).toBe(200);
    expect(response.body.events.some((event: any) => event.id === menfpEventId)).toBe(true);
    expect(response.body.events.some((event: any) => event.id === 'menfp-2026-bac-permanent' && event.startDate === '2026-12-14' && event.endDate === '2026-12-17')).toBe(true);
    expect(response.body.events.some((event: any) => event.id === 'menfp-2027-carnival-extra-day' && event.startDate === '2027-02-10')).toBe(true);
    expect(response.body.events.some((event: any) => event.id === localEventBId)).toBe(false);
    expect(response.body.canManage).toBe(false);
  });

  it('rejects local calendar creation by a student', async () => {
    const response = await request(app)
      .post('/api/academic-calendar/events')
      .set('Authorization', `Bearer ${studentAToken}`)
      .send({
        title: 'Tentative élève', category: 'OTHER',
        startDate: '2027-03-01', endDate: '2027-03-01',
      });
    expect(response.status).toBe(403);
  });

  it('allows Direction A to create a local date and notifies only its own active members when requested', async () => {
    const response = await request(app)
      .post('/api/academic-calendar/events')
      .set('Authorization', `Bearer ${directionAToken}`)
      .send({
        title: localEventTitle, category: 'EXAM',
        startDate: '2027-03-10', endDate: '2027-03-12',
        academicYear: '2026-2027', notifyMembers: true,
      });
    expect(response.status).toBe(201);
    expect(response.body.scope).toBe('SCHOOL');
    expect(response.body.organizationId).toBe(orgA);
    expect(response.body.title).toBe(localEventTitle);
    const delivered = await db.select().from(notifications).where(eq(notifications.title, 'Calendrier de l’établissement : ' + localEventTitle));
    expect(delivered.length).toBeGreaterThan(0);
    expect(delivered.every((item) => item.organizationId === orgA)).toBe(true);
    expect(delivered.every((item) => item.userId !== directionBId)).toBe(true);
  });

  it('prevents Direction B from reading, editing, or deleting School A local dates', async () => {
    const [event] = await db.select().from(academicCalendarEvents)
      .where(and(eq(academicCalendarEvents.organizationId, orgA), eq(academicCalendarEvents.title, localEventTitle)));
    expect(event).toBeTruthy();

    const read = await request(app)
      .get('/api/academic-calendar/events?year=2026-2027')
      .set('Authorization', `Bearer ${directionBToken}`);
    expect(read.status).toBe(200);
    expect(read.body.events.some((item: any) => item.id === event.id)).toBe(false);

    const update = await request(app)
      .patch('/api/academic-calendar/events/' + event.id)
      .set('Authorization', `Bearer ${directionBToken}`)
      .send({ title: 'Modification interdite' });
    expect(update.status).toBe(404);

    const remove = await request(app)
      .delete('/api/academic-calendar/events/' + event.id)
      .set('Authorization', `Bearer ${directionBToken}`);
    expect(remove.status).toBe(404);

    const [unchanged] = await db.select().from(academicCalendarEvents)
      .where(eq(academicCalendarEvents.id, event.id));
    expect(unchanged.title).toBe(localEventTitle);
  });

  it('keeps MENFP dates immutable through the API and database trigger', async () => {
    const apiUpdate = await request(app)
      .patch('/api/academic-calendar/events/' + menfpEventId)
      .set('Authorization', `Bearer ${directionAToken}`)
      .send({ title: 'Tentative modification MENFP' });
    expect(apiUpdate.status).toBe(404);

    await expect(
      db.update(academicCalendarEvents)
        .set({ title: 'Modification directe interdite' })
        .where(eq(academicCalendarEvents.id, menfpEventId)),
    ).rejects.toThrow();

    const [unchanged] = await db.select().from(academicCalendarEvents)
      .where(eq(academicCalendarEvents.id, menfpEventId));
    expect(unchanged.title).toBe('Référence MENFP test');
  });

  it('rejects malformed dates and invalid categories', async () => {
    const invalidDate = await request(app)
      .post('/api/academic-calendar/events')
      .set('Authorization', `Bearer ${directionAToken}`)
      .send({ title: 'Date impossible', category: 'OTHER', startDate: '2027-02-30', endDate: '2027-03-01' });
    expect(invalidDate.status).toBe(400);

    const invalidCategory = await request(app)
      .post('/api/academic-calendar/events')
      .set('Authorization', `Bearer ${directionAToken}`)
      .send({ title: 'Catégorie inconnue', category: 'INVENTED', startDate: '2027-03-01', endDate: '2027-03-01' });
    expect(invalidCategory.status).toBe(400);
  });
});
