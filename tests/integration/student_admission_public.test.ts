import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import crypto from 'crypto';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { organizations, classes, students, studentAdmissionRequests } from '../../src/db/schema.ts';
import { eq } from 'drizzle-orm';

describe('Public student admission portal', () => {
  let app: any;
  let agent: any;
  let csrfToken = '';
  const organizationId = 'org_admission_' + crypto.randomUUID();
  const classId = 'class_admission_' + crypto.randomUUID();

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    agent = request.agent(app);
    const csrfResponse = await agent.get('/health/live');
    const csrfCookies = (csrfResponse.headers['set-cookie'] || []) as string[];
    const csrfCookie = csrfCookies.find((cookie) => cookie.startsWith('sh_csrf='));
    if (!csrfCookie) throw new Error('CSRF cookie was not issued by the test server.');
    csrfToken = decodeURIComponent(csrfCookie.split(';')[0].slice('sh_csrf='.length));
    await db.insert(organizations).values({
      id: organizationId,
      name: 'Établissement admission test',
      code: 'ADM-' + crypto.randomUUID().slice(0, 8),
      status: 'ACTIVE',
      currency: 'HTG',
    });
    await db.insert(classes).values({
      id: classId,
      organizationId,
      name: '7e année fondamentale',
      level: 'Fondamental',
      capacity: 25,
    });
  });

  it('lists only active schools and returns classes scoped to the selected school', async () => {
    const schools = await agent.get('/api/public/enrollment-schools');
    expect(schools.status).toBe(200);
    expect(schools.body.some((school: any) => school.id === organizationId)).toBe(true);

    const classList = await agent.get(`/api/public/enrollment-schools/${organizationId}/classes`);
    expect(classList.status).toBe(200);
    expect(classList.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: classId, name: '7e année fondamentale', availablePlaces: 25 }),
    ]));
  });

  it('stores a pre-enrollment request, returns a tracking code and does not create a student account', async () => {
    const submitted = await agent.post('/api/public/student-admission-requests').set('X-CSRF-Token', csrfToken).send({
      organizationId,
      classId,
      studentFirstName: 'Marie',
      studentLastName: 'Pierre',
      birthDate: '2013-05-12',
      gender: 'F',
      guardianName: 'Jean Pierre',
      guardianPhone: '+50937000000',
      guardianEmail: 'parent@example.ht',
      address: 'Rue du Centre, Port-au-Prince',
      notes: '',
    });

    expect(submitted.status).toBe(201);
    expect(submitted.body.trackingCode).toMatch(/^SH-[A-F0-9]{24}$/);

    const hash = crypto.createHash('sha256').update(submitted.body.trackingCode).digest('hex');
    const stored = await db.select().from(studentAdmissionRequests)
      .where(eq(studentAdmissionRequests.trackingCodeHash, hash)).limit(1);
    expect(stored).toHaveLength(1);
    expect(stored[0].status).toBe('PENDING');

    const refreshedClasses = await agent.get(`/api/public/enrollment-schools/${organizationId}/classes`);
    expect(refreshedClasses.body).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: classId, availablePlaces: 24 }),
    ]));

    const studentRows = await db.select().from(students).where(eq(students.organizationId, organizationId));
    expect(studentRows).toHaveLength(0);

    const tracking = await request(app)
      .get('/api/public/student-admission-requests/' + encodeURIComponent(submitted.body.trackingCode));
    expect(tracking.status).toBe(200);
    expect(tracking.body.status).toBe('PENDING');
    expect(tracking.body.schoolName).toBe('Établissement admission test');
    expect(tracking.body).not.toHaveProperty('reviewNotes');
  });

  it('rejects a class belonging to another establishment and invalid birth dates', async () => {
    const otherOrgId = 'org_other_' + crypto.randomUUID();
    await db.insert(organizations).values({
      id: otherOrgId,
      name: 'Autre établissement',
      code: 'OTH-' + crypto.randomUUID().slice(0, 8),
      status: 'ACTIVE',
      currency: 'HTG',
    });

    const wrongSchoolClass = await agent.post('/api/public/student-admission-requests').set('X-CSRF-Token', csrfToken).send({
      organizationId: otherOrgId,
      classId,
      studentFirstName: 'Paul',
      studentLastName: 'Jean',
      birthDate: '2012-04-10',
      gender: 'M',
      guardianName: 'Marie Jean',
      guardianPhone: '+50937000001',
      guardianEmail: '',
      address: 'Rue 1',
      notes: '',
    });
    expect(wrongSchoolClass.status).toBe(400);

    const invalidDate = await agent.post('/api/public/student-admission-requests').set('X-CSRF-Token', csrfToken).send({
      organizationId,
      classId,
      studentFirstName: 'Paul',
      studentLastName: 'Jean',
      birthDate: '2099-14-40',
      gender: 'M',
      guardianName: 'Marie Jean',
      guardianPhone: '+50937000001',
      guardianEmail: '',
      address: 'Rue 1',
      notes: '',
    });
    expect(invalidDate.status).toBe(400);
  });
});
