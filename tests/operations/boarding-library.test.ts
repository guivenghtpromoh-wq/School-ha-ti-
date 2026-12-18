import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, students, sessions, auditLogs,
  boardingRooms, boardingAssignments, libraryBooks, libraryLoans,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';

describe('Boarding and library operations (Phase 6)', () => {
  let app: any;
  let token: string;
  const orgA = 'org_boarding_library_a';
  const orgB = 'org_boarding_library_b';
  const directionId = 'usr_boarding_library_direction';
  const borrowerId = 'usr_boarding_library_borrower';
  const borrowerBId = 'usr_boarding_library_borrower_b';
  const studentA1 = 'stu_boarding_library_a1';
  const studentA2 = 'stu_boarding_library_a2';
  const studentA3 = 'stu_boarding_library_a3';
  const studentA4 = 'stu_boarding_library_a4';
  const studentB = 'stu_boarding_library_b1';
  const csrf = 'csrf_boarding_library_test';

  const auth = () => {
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
    await db.insert(organizations).values([
      { id: orgA, name: 'Boarding and Library A', code: 'BLA', status: 'ACTIVE' },
      { id: orgB, name: 'Boarding and Library B', code: 'BLB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values([
      { id: directionId, organizationId: orgA, institutionalId: 'DIR-BLA', email: 'direction.boarding.library@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Direction BLA', isActive: true },
      { id: borrowerId, organizationId: orgA, institutionalId: 'BOR-BLA', email: 'borrower.boarding.library@test.ht', passwordHash: 'test', role: 'ELEVE', fullName: 'Emprunteur BLA', isActive: true },
      { id: borrowerBId, organizationId: orgB, institutionalId: 'BOR-BLB', email: 'borrower.boarding.library.b@test.ht', passwordHash: 'test', role: 'ELEVE', fullName: 'Emprunteur BLB', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(students).values([
      { id: studentA1, organizationId: orgA, matricule: 'BLA-001', firstName: 'Jean', lastName: 'Un', gender: 'M', birthDate: '2012-01-01', status: 'ENROLLED' },
      { id: studentA2, organizationId: orgA, matricule: 'BLA-002', firstName: 'Jean', lastName: 'Deux', gender: 'M', birthDate: '2012-02-01', status: 'ENROLLED' },
      { id: studentA3, organizationId: orgA, matricule: 'BLA-003', firstName: 'Marie', lastName: 'Trois', gender: 'F', birthDate: '2012-03-01', status: 'ENROLLED' },
      { id: studentA4, organizationId: orgA, matricule: 'BLA-004', firstName: 'Paul', lastName: 'Quatre', gender: 'M', birthDate: '2012-04-01', status: 'ENROLLED' },
      { id: studentB, organizationId: orgB, matricule: 'BLB-001', firstName: 'Autre', lastName: 'Élève', gender: 'M', birthDate: '2012-04-01', status: 'ENROLLED' },
    ]).onConflictDoNothing();
    token = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-BLA',
      email: 'direction.boarding.library@test.ht', role: 'DIRECTION',
      fullName: 'Direction BLA', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(libraryLoans).where(eq(libraryLoans.organizationId, orgA));
    await db.delete(libraryBooks).where(eq(libraryBooks.organizationId, orgA));
    await db.delete(libraryBooks).where(eq(libraryBooks.organizationId, orgB));
    await db.delete(boardingAssignments).where(eq(boardingAssignments.organizationId, orgA));
    await db.delete(boardingRooms).where(eq(boardingRooms.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgA));
    await db.delete(students).where(eq(students.organizationId, orgB));
    await db.delete(users).where(eq(users.organizationId, orgA));
    await db.delete(users).where(eq(users.organizationId, orgB));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  it('enforces boarding gender policy, room capacity, tenant isolation and lifecycle', async () => {
    const room = await auth().post('/api/operations/boarding/rooms', {
      code: 'BLA-R01', name: 'Dortoir garçons', capacity: 1, genderPolicy: 'BOYS',
    });
    expect(room.status).toBe(201);

    const wrongGender = await auth().post('/api/operations/boarding/assignments', {
      roomId: room.body.id, studentId: studentA3, startDate: '2026-09-01',
    });
    expect(wrongGender.status).toBe(400);

    const assigned = await auth().post('/api/operations/boarding/assignments', {
      roomId: room.body.id, studentId: studentA1, startDate: '2026-09-01', bedLabel: 'A-1',
    });
    expect(assigned.status).toBe(201);

    const duplicateStudent = await auth().post('/api/operations/boarding/assignments', {
      roomId: room.body.id, studentId: studentA1, startDate: '2026-09-02',
    });
    expect(duplicateStudent.status).toBe(400);

    const fullRoom = await auth().post('/api/operations/boarding/assignments', {
      roomId: room.body.id, studentId: studentA2, startDate: '2026-09-02',
    });
    expect(fullRoom.status).toBe(400);
    expect(fullRoom.body.error).toContain('capacité');

    const foreignStudent = await auth().post('/api/operations/boarding/assignments', {
      roomId: room.body.id, studentId: studentB, startDate: '2026-09-02',
    });
    expect(foreignStudent.status).toBe(400);

    const invalidClosure = await auth().patch(`/api/operations/boarding/assignments/${assigned.body.id}/status`, {
      status: 'COMPLETED', endDate: '2026-08-31',
    });
    expect(invalidClosure.status).toBe(400);
    const closed = await auth().patch(`/api/operations/boarding/assignments/${assigned.body.id}/status`, {
      status: 'COMPLETED', endDate: '2026-09-10',
    });
    expect(closed.status).toBe(200);

    const sharedRoom = await auth().post('/api/operations/boarding/rooms', {
      code: 'BLA-R02', name: 'Dortoir mixte', capacity: 1, genderPolicy: 'MIXED',
    });
    expect(sharedRoom.status).toBe(201);
    const concurrent = await Promise.all([
      auth().post('/api/operations/boarding/assignments', { roomId: sharedRoom.body.id, studentId: studentA3, startDate: '2026-09-11' }),
      auth().post('/api/operations/boarding/assignments', { roomId: sharedRoom.body.id, studentId: studentA4, startDate: '2026-09-11' }),
    ]);
    expect(concurrent.filter(result => result.status === 201)).toHaveLength(1);
    expect(concurrent.filter(result => result.status !== 201)).toHaveLength(1);

    const reassigned = await auth().post('/api/operations/boarding/assignments', {
      roomId: room.body.id, studentId: studentA2, startDate: '2026-09-11', bedLabel: 'A-1',
    });
    expect(reassigned.status).toBe(201);
  });

  it('keeps library copy counts consistent and prevents cross-tenant loans', async () => {
    const book = await auth().post('/api/operations/library/books', {
      title: 'Mathématiques 7e', author: 'Auteur Test', category: 'Mathématiques', totalCopies: 1,
    });
    expect(book.status).toBe(201);
    const foreignBook = await db.insert(libraryBooks).values({
      id: 'book_foreign_library', organizationId: orgB, title: 'Livre étranger',
      author: 'Auteur B', category: 'Sciences', totalCopies: 1, availableCopies: 1,
    }).returning();

    const invalidDates = await auth().post('/api/operations/library/loans', {
      bookId: book.body.id, borrowerUserId: borrowerId, borrowDate: '2026-09-10', dueDate: '2026-09-09',
    });
    expect(invalidDates.status).toBe(400);

    const foreignBorrower = await auth().post('/api/operations/library/loans', {
      bookId: book.body.id, borrowerUserId: borrowerBId, borrowDate: '2026-09-10', dueDate: '2026-09-20',
    });
    expect(foreignBorrower.status).toBe(400);

    const foreignBookLoan = await auth().post('/api/operations/library/loans', {
      bookId: foreignBook[0].id, borrowerUserId: borrowerId, borrowDate: '2026-09-10', dueDate: '2026-09-20',
    });
    expect(foreignBookLoan.status).toBe(400);

    const loan = await auth().post('/api/operations/library/loans', {
      bookId: book.body.id, borrowerUserId: borrowerId, borrowDate: '2026-09-10', dueDate: '2026-09-20',
    });
    expect(loan.status).toBe(201);
    const unavailable = await auth().post('/api/operations/library/loans', {
      bookId: book.body.id, borrowerUserId: borrowerId, borrowDate: '2026-09-11', dueDate: '2026-09-21',
    });
    expect(unavailable.status).toBe(400);

    const returned = await auth().post(`/api/operations/library/loans/${loan.body.id}/return`, { returnDate: '2026-09-18' });
    expect(returned.status).toBe(200);
    expect(returned.body.status).toBe('RETURNED');
    const [restocked] = await db.select({ availableCopies: libraryBooks.availableCopies })
      .from(libraryBooks).where(eq(libraryBooks.id, book.body.id));
    expect(restocked.availableCopies).toBe(1);

    const duplicateReturn = await auth().post(`/api/operations/library/loans/${loan.body.id}/return`, { returnDate: '2026-09-18' });
    expect(duplicateReturn.status).toBe(200);
    const [stillOneCopy] = await db.select({ availableCopies: libraryBooks.availableCopies })
      .from(libraryBooks).where(eq(libraryBooks.id, book.body.id));
    expect(stillOneCopy.availableCopies).toBe(1);

    const concurrentLoans = await Promise.all([
      auth().post('/api/operations/library/loans', {
        bookId: book.body.id, borrowerUserId: borrowerId, borrowDate: '2026-09-19', dueDate: '2026-09-29',
      }),
      auth().post('/api/operations/library/loans', {
        bookId: book.body.id, borrowerUserId: borrowerId, borrowDate: '2026-09-19', dueDate: '2026-09-29',
      }),
    ]);
    expect(concurrentLoans.filter(result => result.status === 201)).toHaveLength(1);
    expect(concurrentLoans.filter(result => result.status !== 201)).toHaveLength(1);
    const successfulLoan = concurrentLoans.find(result => result.status === 201)!;
    const finalReturn = await auth().post(`/api/operations/library/loans/${successfulLoan.body.id}/return`, { returnDate: '2026-09-25' });
    expect(finalReturn.status).toBe(200);
  });
});
