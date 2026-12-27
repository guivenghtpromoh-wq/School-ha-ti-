import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import {
  organizations,
  academicYears,
  classes,
  feeInstallments,
  studentFeeInstallments,
  activationCodes,
  users,
  personnel,
  personnelPermissions,
  students,
  studentEnrollments,
  studentClassHistory,
  invoices,
  payments,
  paymentRefunds,
  receipts,
  cashRegisters,
  cashSessions,
  accounts,
  journalEntries,
  journalLines,
  idempotencyKeys,
  documentSequences,
  sessions,
  auditLogs,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';
import { eq, inArray } from 'drizzle-orm';
import crypto from 'crypto';

describe('Payment Idempotency & Concurrency Security', () => {
  let app: any;
  const orgA = 'org_finance_test';
  const orgB = 'org_finance_cross';

  let dirSessionToken: string;
  const csrfToken = 'test_csrf_token_finance_999';

  let testStudentId: string;
  let testInvoiceId: string;
  let crossInvoiceId: string;
  let testCashSessionId: string;
  let refundedPaymentId: string;

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();

    // Seed organizations
    await db.insert(organizations).values([
      { id: orgA, name: 'Lycée Finance A', code: 'LFA', status: 'ACTIVE' },
      { id: orgB, name: 'Lycée Finance B', code: 'LFB', status: 'ACTIVE' },
    ]).onConflictDoNothing();

    // Direction User in Org A
    const dirUser = {
      id: 'usr_dir_finance_1',
      organizationId: orgA,
      institutionalId: 'DIR-FIN-1',
      email: 'dir_finance@test.ht',
      role: 'DIRECTION' as const,
      fullName: 'Directeur Finance',
      phone: '',
      avatarUrl: '',
      isActive: true,
      createdAt: new Date().toISOString(),
    };

    await db.insert(users).values({
      id: dirUser.id,
      organizationId: orgA,
      institutionalId: dirUser.institutionalId,
      email: dirUser.email,
      passwordHash: 'hashed_dummy_password',
      role: 'DIRECTION',
      fullName: dirUser.fullName,
      phone: '',
      isActive: true,
    }).onConflictDoNothing();

    await seedDirectionPersonnelPermissions(orgA, dirUser.id, [
      'finance.cash.read',
      'finance.cash.manage',
      'finance.invoices.read',
      'finance.invoices.manage',
      'finance.payments.manage',
      'finance.accounting.read',
      'students.manage',
    ]);

    dirSessionToken = await createSession(dirUser);

    // Student in Org A
    testStudentId = 'std_fin_' + crypto.randomUUID();
    await db.insert(students).values({
      id: testStudentId,
      organizationId: orgA,
      matricule: 'ELV-FIN-' + crypto.randomInt(10000, 99999),
      firstName: 'Jean',
      lastName: 'Finance',
      gender: 'M',
      birthDate: '2010-05-12',
      status: 'ENROLLED',
    });

    // Invoice for Student in Org A (Balance: 5000.00 HTG)
    testInvoiceId = 'inv_fin_' + crypto.randomUUID();
    await db.insert(invoices).values({
      id: testInvoiceId,
      organizationId: orgA,
      studentId: testStudentId,
      title: 'Frais de scolarité Octobre',
      amount: '5000.00',
      balance: '5000.00',
      dueDate: '2026-10-31',
      status: 'PENDING',
    });

    // Student in Org B
    const crossStudentId = 'std_cross_' + crypto.randomUUID();
    await db.insert(students).values({
      id: crossStudentId,
      organizationId: orgB,
      matricule: 'ELV-CROSS-' + crypto.randomInt(10000, 99999),
      firstName: 'Cross',
      lastName: 'Student',
      gender: 'F',
      birthDate: '2011-01-01',
      status: 'ENROLLED',
    });

    // Cash register/session and original journal accounts used by the refund integration test.
    const registerId = 'cash_reg_fin_' + crypto.randomUUID();
    testCashSessionId = 'cash_session_fin_' + crypto.randomUUID();
    await db.insert(cashRegisters).values({
      id: registerId, organizationId: orgA, name: 'Caisse test', currentBalance: '10000.00', isOpen: true,
    });
    await db.insert(cashSessions).values({
      id: testCashSessionId, cashRegisterId: registerId, cashierId: dirUser.id,
      openingBalance: '10000.00', theoreticalBalance: '10000.00', status: 'OPEN',
    });
    await db.insert(accounts).values([
      { id: 'acc_cash_fin_test', organizationId: orgA, code: '531', name: 'Caisse test', type: 'ASSET' },
      { id: 'acc_revenue_fin_test', organizationId: orgA, code: '706', name: 'Produits test', type: 'REVENUE' },
    ]).onConflictDoNothing();

    // Cross-tenant Invoice in Org B
    crossInvoiceId = 'inv_fin_cross_' + crypto.randomUUID();
    await db.insert(invoices).values({
      id: crossInvoiceId,
      organizationId: orgB,
      studentId: crossStudentId,
      title: 'Facture Org B',
      amount: '10000.00',
      balance: '10000.00',
      dueDate: '2026-10-31',
      status: 'PENDING',
    });
  });

  it('should process concurrent payment requests with the same idempotency key exactly once', async () => {
    const idempotencyKey = 'idem_key_' + crypto.randomUUID();

    const paymentPayload = {
      invoiceId: testInvoiceId,
        payerName: 'Jean Baptiste',
      amountReceived: 2000.0,
      cashSessionId: testCashSessionId,
      paymentMethod: 'CASH',
    };

    // Fire two identical payment requests with the SAME Idempotency-Key in parallel
    const req1 = request(app)
      .post('/api/finance/payments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .set('Idempotency-Key', idempotencyKey)
      .send(paymentPayload);

    const req2 = request(app)
      .post('/api/finance/payments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .set('Idempotency-Key', idempotencyKey)
      .send(paymentPayload);

    const [res1, res2] = await Promise.all([req1, req2]);

    // Both requests must return 201 Created
    expect(res1.status).toBe(201);
    expect(res2.status).toBe(201);

    // Both responses must contain the EXACT same payment details
    expect(res1.body.paymentId).toBe(res2.body.paymentId);
    expect(res1.body.receiptNumber).toBe(res2.body.receiptNumber);
    expect(res1.body.amountReceived).toBe('2000.00');
    refundedPaymentId = res1.body.paymentId;

    // The printable receipt detail endpoint must expose the complete payment identity.
    const receiptDetail = await request(app)
      .get(`/api/finance/receipts/${encodeURIComponent(res1.body.receiptNumber)}`)
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]);
    expect(receiptDetail.status).toBe(200);
    expect(receiptDetail.body.receiptNumber).toBe(res1.body.receiptNumber);
    expect(receiptDetail.body.payerName).toBe('Jean Baptiste');
    expect(receiptDetail.body.studentName).toBe('Jean Finance');
    expect(receiptDetail.body.invoiceTitle).toBe('Frais de scolarité Octobre');
    expect(receiptDetail.body.amount).toBe('2000.00');
    expect(receiptDetail.body.balanceRemaining).toBe('3000.00');
    expect(receiptDetail.body.organizationName).toBe('Lycée Finance A');

    // Verify in database: exactly ONE payment and ONE receipt exists for this paymentId
    const storedPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.id, res1.body.paymentId));
    expect(storedPayments.length).toBe(1);

    const storedReceipts = await db
      .select()
      .from(receipts)
      .where(eq(receipts.paymentId, res1.body.paymentId));
    expect(storedReceipts.length).toBe(1);

    // Verify the invoice balance was deducted only ONCE (5000 - 2000 = 3000)
    const updatedInvoice = await db
      .select()
      .from(invoices)
      .where(eq(invoices.id, testInvoiceId))
      .limit(1);
    expect(parseFloat(updatedInvoice[0].balance)).toBe(3000.0);

    // Verify idempotency key is stored in database
    const storedIdem = await db
      .select()
      .from(idempotencyKeys)
      .where(eq(idempotencyKeys.key, idempotencyKey));
    expect(storedIdem.length).toBe(1);
    expect(storedIdem[0].organizationId).toBe(orgA);

    // Settle the remaining balance and verify the final receipt is printable data.
    const finalPayment = await request(app)
      .post('/api/finance/payments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .set('Idempotency-Key', 'idem_final_' + crypto.randomUUID())
      .send({ invoiceId: testInvoiceId, payerName: 'Jean Baptiste', amountReceived: 3000, cashSessionId: testCashSessionId, paymentMethod: 'CASH' });
    expect(finalPayment.status).toBe(201);
    expect(finalPayment.body.amountReceived).toBe('3000.00');
    const finalReceipt = await request(app)
      .get(`/api/finance/receipts/${encodeURIComponent(finalPayment.body.receiptNumber)}`)
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]);
    expect(finalReceipt.status).toBe(200);
    expect(finalReceipt.body.payerName).toBe('Jean Baptiste');
    expect(finalReceipt.body.invoiceTitle).toBe('Frais de scolarité Octobre');
    expect(finalReceipt.body.amount).toBe('3000.00');
    expect(finalReceipt.body.balanceRemaining).toBe('0.00');
    const fullyPaidInvoice = await db.select().from(invoices).where(eq(invoices.id, testInvoiceId)).limit(1);
    expect(Number(fullyPaidInvoice[0].balance)).toBe(0);
    expect(fullyPaidInvoice[0].status).toBe('PAID');
  });

  it('assigns all three class installments to existing and newly enrolled students, but not future-year invoices', async () => {
    const classId = 'cls_fee_' + crypto.randomUUID();
    const currentYearId = 'ay_fee_current_' + crypto.randomUUID();
    const futureYearId = 'ay_fee_future_' + crypto.randomUUID();
    const existingStudentId = 'std_fee_existing_' + crypto.randomUUID();
    await db.insert(classes).values({ id: classId, organizationId: orgA, name: '6e AF - Versements', level: 'Fondamental', section: 'A', capacity: 30 });
    await db.insert(academicYears).values([
      { id: currentYearId, organizationId: orgA, name: '2026-2027 test', startDate: '2026-09-01', endDate: '2027-06-30', isCurrent: true, status: 'ACTIVE' },
      { id: futureYearId, organizationId: orgA, name: '2027-2028 test', startDate: '2027-09-01', endDate: '2028-06-30', isCurrent: false, status: 'ACTIVE' },
    ]);
    await db.insert(students).values({ id: existingStudentId, organizationId: orgA, matricule: 'ELV-FEE-' + crypto.randomInt(10000, 99999), firstName: 'Élève', lastName: 'Déjà inscrit', gender: 'F', birthDate: '2012-04-10', classId, status: 'ENROLLED' });
    const labels = ['Premier versement', 'Deuxième versement', 'Troisième versement'];
    for (let index = 1; index <= 3; index++) {
      const response = await request(app).post('/api/finance/installments')
        .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]).set('x-csrf-token', csrfToken)
        .send({ academicYearId: currentYearId, classId, installmentNumber: index, amount: index * 1500, currency: 'HTG', dueDate: ['2026-09-15', '2026-10-15', '2026-11-15'][index - 1], requiredForReportCard: true });
      expect(response.status).toBe(201);
      expect(response.body.installmentName).toBe(labels[index - 1]);
      expect(response.body.assignedStudents).toBe(1);
    }
    const existingAssignments = await db.select().from(studentFeeInstallments).where(eq(studentFeeInstallments.studentId, existingStudentId));
    expect(existingAssignments).toHaveLength(3);
    const existingInvoices = await db.select().from(invoices).where(eq(invoices.studentId, existingStudentId));
    expect(existingInvoices.map((invoice) => invoice.title).sort()).toEqual([...labels].sort());
    const futurePlan = await request(app).post('/api/finance/installments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]).set('x-csrf-token', csrfToken)
      .send({ academicYearId: futureYearId, classId, installmentNumber: 1, amount: 9000, currency: 'HTG', dueDate: '2027-10-15', requiredForReportCard: true });
    expect(futurePlan.status).toBe(201);
    expect(futurePlan.body.assignedStudents).toBe(0);
    const newStudent = await request(app).post('/api/students')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]).set('x-csrf-token', csrfToken)
      .send({ firstName: 'Nouvel', lastName: 'Élève', gender: 'M', birthDate: '2013-02-14', matricule: 'ELV-FEE-NEW-' + crypto.randomInt(10000, 99999), classId });
    expect(newStudent.status).toBe(201);
    const newAssignments = await db.select().from(studentFeeInstallments).where(eq(studentFeeInstallments.studentId, newStudent.body.id));
    expect(newAssignments).toHaveLength(3);
    const newInvoices = await db.select().from(invoices).where(eq(invoices.studentId, newStudent.body.id));
    expect(newInvoices).toHaveLength(3);
    expect(newInvoices.map((invoice) => invoice.title).sort()).toEqual([...labels].sort());
    expect(newInvoices.every((invoice) => Number(invoice.balance) === Number(invoice.amount))).toBe(true);
    const firstInstallmentInvoice = newInvoices.find((invoice) => invoice.title === 'Premier versement');
    expect(firstInstallmentInvoice).toBeDefined();
    const partialInstallmentPayment = await request(app).post('/api/finance/payments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]).set('x-csrf-token', csrfToken)
      .set('Idempotency-Key', 'idem_fee_partial_' + crypto.randomUUID())
      .send({ invoiceId: firstInstallmentInvoice!.id, payerName: 'Parent Nouvel Élève', amountReceived: 500, cashSessionId: testCashSessionId, paymentMethod: 'CASH' });
    expect(partialInstallmentPayment.status).toBe(201);
    const partialInstallmentReceipt = await request(app).get('/api/finance/receipts/' + encodeURIComponent(partialInstallmentPayment.body.receiptNumber))
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]);
    expect(partialInstallmentReceipt.status).toBe(200);
    expect(partialInstallmentReceipt.body.invoiceTitle).toBe('Premier versement');
    expect(partialInstallmentReceipt.body.payerName).toBe('Parent Nouvel Élève');
    expect(partialInstallmentReceipt.body.amount).toBe('500.00');
    expect(partialInstallmentReceipt.body.balanceRemaining).toBe('1000.00');

    const finalInstallmentPayment = await request(app).post('/api/finance/payments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]).set('x-csrf-token', csrfToken)
      .set('Idempotency-Key', 'idem_fee_final_' + crypto.randomUUID())
      .send({ invoiceId: firstInstallmentInvoice!.id, payerName: 'Parent Nouvel Élève', amountReceived: 1000, cashSessionId: testCashSessionId, paymentMethod: 'CASH' });
    expect(finalInstallmentPayment.status).toBe(201);
    const finalInstallmentReceipt = await request(app).get('/api/finance/receipts/' + encodeURIComponent(finalInstallmentPayment.body.receiptNumber))
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`]);
    expect(finalInstallmentReceipt.status).toBe(200);
    expect(finalInstallmentReceipt.body.invoiceTitle).toBe('Premier versement');
    expect(finalInstallmentReceipt.body.amount).toBe('1000.00');
    expect(finalInstallmentReceipt.body.balanceRemaining).toBe('0.00');
    const settledInstallmentInvoice = await db.select().from(invoices).where(eq(invoices.id, firstInstallmentInvoice!.id)).limit(1);
    expect(settledInstallmentInvoice[0].status).toBe('PAID');
    expect(Number(settledInstallmentInvoice[0].balance)).toBe(0);

    const futureAssignments = await db.select().from(studentFeeInstallments).where(eq(studentFeeInstallments.feeInstallmentId, futurePlan.body.installmentId));
    expect(futureAssignments).toHaveLength(0);
  });

  it('should reject payment if amount exceeds remaining invoice balance', async () => {
    const res = await request(app)
      .post('/api/finance/payments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .send({
        invoiceId: testInvoiceId,
        payerName: 'Jean Baptiste',
        amountReceived: 99999.0, // The invoice is fully paid; any additional amount exceeds its remaining balance.
        paymentMethod: 'CASH',
      });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('excède le solde');
  });

  it('should record partial cash refunds as balanced reversals and replay idempotently', async () => {
    const idempotencyKey = 'refund_idem_' + crypto.randomUUID();
    const payload = { amount: 500, reason: 'Correction validée par la direction', cashSessionId: testCashSessionId, idempotencyKey };
    const first = await request(app)
      .post(`/api/finance/payments/${refundedPaymentId}/refund`)
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .send(payload);
    expect(first.status).toBe(201);
    expect(first.body.refundNumber).toMatch(/^REM-\d{4}-[A-F0-9]{12}$/);
    expect(first.body.amount).toBe('500.00');

    const replay = await request(app)
      .post(`/api/finance/payments/${refundedPaymentId}/refund`)
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .send(payload);
    expect(replay.status).toBe(200);
    expect(replay.body.id).toBe(first.body.id);

    const storedRefunds = await db.select().from(paymentRefunds).where(eq(paymentRefunds.paymentId, refundedPaymentId));
    expect(storedRefunds).toHaveLength(1);
    const updatedInvoice = await db.select().from(invoices).where(eq(invoices.id, testInvoiceId)).limit(1);
    expect(Number(updatedInvoice[0].balance)).toBe(500);
    const updatedSession = await db.select().from(cashSessions).where(eq(cashSessions.id, testCashSessionId)).limit(1);
    expect(Number(updatedSession[0].theoreticalBalance)).toBe(16000);

    const reversalLines = await db.select().from(journalLines).where(eq(journalLines.journalEntryId, first.body.reversalJournalEntryId));
    expect(reversalLines).toHaveLength(2);
    const debits = reversalLines.reduce((sum, line) => sum + Number(line.debit), 0);
    const credits = reversalLines.reduce((sum, line) => sum + Number(line.credit), 0);
    expect(debits).toBe(500);
    expect(credits).toBe(500);
  });

  it('should reject cross-tenant payment attempts for invoices belonging to another organization', async () => {
    const res = await request(app)
      .post('/api/finance/payments')
      .set('Cookie', [`sh_session=${dirSessionToken}`, `sh_csrf=${csrfToken}`])
      .set('x-csrf-token', csrfToken)
      .send({
        invoiceId: crossInvoiceId,
        payerName: 'Jean Baptiste', // Invoice in org B, user in org A
        amountReceived: 500.0,
        paymentMethod: 'CASH',
      });

    expect(res.status).toBe(404);
    expect(res.body.error).toContain('Facture introuvable');
  });

  afterAll(async () => {
    for (const orgId of [orgA, orgB]) {
      const orgPayments = await db.select({ id: payments.id }).from(payments).where(eq(payments.organizationId, orgId));
      for (const p of orgPayments) {
          await db.delete(paymentRefunds).where(eq(paymentRefunds.paymentId, p.id));
        await db.delete(receipts).where(eq(receipts.paymentId, p.id));
      }
      const orgEntries = await db.select({ id: journalEntries.id }).from(journalEntries).where(eq(journalEntries.organizationId, orgId));
      if (orgEntries.length) await db.delete(journalLines).where(inArray(journalLines.journalEntryId, orgEntries.map((entry) => entry.id)));
      await db.delete(journalEntries).where(eq(journalEntries.organizationId, orgId));
      await db.delete(payments).where(eq(payments.organizationId, orgId));
      await db.delete(cashSessions).where(inArray(cashSessions.cashRegisterId, (await db.select({ id: cashRegisters.id }).from(cashRegisters).where(eq(cashRegisters.organizationId, orgId))).map((register) => register.id)));
      await db.delete(cashRegisters).where(eq(cashRegisters.organizationId, orgId));
      await db.delete(accounts).where(eq(accounts.organizationId, orgId));
      await db.delete(studentFeeInstallments).where(eq(studentFeeInstallments.organizationId, orgId));
      await db.delete(invoices).where(eq(invoices.organizationId, orgId));
      await db.delete(activationCodes).where(eq(activationCodes.organizationId, orgId));
      // Student lifecycle records must be removed before their referenced students.
      await db.delete(studentClassHistory).where(eq(studentClassHistory.organizationId, orgId));
      await db.delete(studentEnrollments).where(eq(studentEnrollments.organizationId, orgId));
      await db.delete(students).where(eq(students.organizationId, orgId));
      await db.delete(feeInstallments).where(eq(feeInstallments.organizationId, orgId));
      await db.delete(classes).where(eq(classes.organizationId, orgId));
      await db.delete(academicYears).where(eq(academicYears.organizationId, orgId));
      const orgUsers = await db.select({ id: users.id }).from(users).where(eq(users.organizationId, orgId));
      for (const user of orgUsers) {
        await db.delete(sessions).where(eq(sessions.userId, user.id));
        await db.delete(auditLogs).where(eq(auditLogs.userId, user.id));
      }
      await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgId));
      await db.delete(personnel).where(eq(personnel.organizationId, orgId));
      await db.delete(users).where(eq(users.organizationId, orgId));
      await db.delete(documentSequences).where(eq(documentSequences.organizationId, orgId));
      await db.delete(idempotencyKeys).where(eq(idempotencyKeys.organizationId, orgId));
      await db.delete(organizations).where(eq(organizations.id, orgId));
    }
  });
});
