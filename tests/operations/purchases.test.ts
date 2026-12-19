import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, sessions, auditLogs, inventoryItems, inventoryTransactions,
  purchaseSequences, purchaseSuppliers, purchaseRequests, purchaseRequestLines,
  purchaseApprovals, purchaseReceipts, purchaseReceiptLines,
  purchaseFinanceEntries, purchasePaymentEvents, accounts, cashRegisters, cashSessions, journalEntries, journalLines,
} from '../../src/db/schema.ts';
import { createSession, createReauthToken } from '../../src/server/auth.ts';

describe('School procurement workflow (Phase 9)', () => {
  let app: any;
  let requesterToken = '';
  let approverToken = '';
  let receiverToken = '';
  const org = 'org_procurement_p9';
  const requesterId = 'usr_procurement_requester';
  const approverId = 'usr_procurement_approver';
  const receiverId = 'usr_procurement_receiver';
  const itemId = 'item_procurement_p9';
  const secondItemId = 'item_procurement_p9_second';
  const cashRegisterId = 'cash_register_procurement_p9';
  const cashSessionId = 'cash_session_procurement_p9';
  const csrf = 'csrf_procurement_p9';

  const auth = (token: string) => {
    const apply = (test: any) => test
      .set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      post: (path: string, body: any, reauth?: string) => {
        const test = apply(request(app).post(path).send(body));
        return reauth ? test.set('x-reauth-token', reauth) : test;
      },
    };
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values({
      id: org, name: 'Procurement test', code: 'PURP9', status: 'ACTIVE',
    }).onConflictDoNothing();
    await db.insert(users).values([
      { id: requesterId, organizationId: org, institutionalId: 'DIR-PUR-REQ', email: 'requester.pur@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Requester Direction', isActive: true },
      { id: approverId, organizationId: org, institutionalId: 'DIR-PUR-APR', email: 'approver.pur@test.ht', passwordHash: 'test', role: 'DIRECTION', fullName: 'Approver Direction', isActive: true },
      { id: receiverId, organizationId: org, institutionalId: 'ADM-PUR-REC', email: 'receiver.pur@test.ht', passwordHash: 'test', role: 'ADMINISTRATION', fullName: 'Receiver Administration', isActive: true },
    ]).onConflictDoNothing();
    await db.insert(inventoryItems).values([
      { id: itemId, organizationId: org, code: 'PUR-P9-001', name: 'Papier A4', category: 'FOURNITURES', quantity: 10, unit: 'paquet', minThreshold: 2, unitValue: '25.50' },
      { id: secondItemId, organizationId: org, code: 'PUR-P9-002', name: 'Stylos bleus', category: 'FOURNITURES', quantity: 5, unit: 'boîte', minThreshold: 1, unitValue: '8.00' },
    ]).onConflictDoNothing();
    await db.insert(accounts).values([
      { id: 'acc_procurement_cash', organizationId: org, code: '531', name: 'Caisse', type: 'ASSET' },
      { id: 'acc_procurement_supplier', organizationId: org, code: '401', name: 'Fournisseurs', type: 'LIABILITY' },
      { id: 'acc_procurement_expense', organizationId: org, code: '601', name: 'Achats', type: 'EXPENSE' },
    ]).onConflictDoNothing();
    await db.insert(cashRegisters).values({
      id: cashRegisterId, organizationId: org, name: 'Caisse achats', currency: 'HTG',
      currentBalance: '1000.00', isOpen: true,
    }).onConflictDoNothing();
    await db.insert(cashSessions).values({
      id: cashSessionId, cashRegisterId, cashierId: approverId,
      openingBalance: '1000.00', theoreticalBalance: '1000.00', status: 'OPEN',
    }).onConflictDoNothing();

    requesterToken = await createSession({
      id: requesterId, organizationId: org, institutionalId: 'DIR-PUR-REQ',
      email: 'requester.pur@test.ht', role: 'DIRECTION', fullName: 'Requester Direction',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    approverToken = await createSession({
      id: approverId, organizationId: org, institutionalId: 'DIR-PUR-APR',
      email: 'approver.pur@test.ht', role: 'DIRECTION', fullName: 'Approver Direction',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
    receiverToken = await createSession({
      id: receiverId, organizationId: org, institutionalId: 'ADM-PUR-REC',
      email: 'receiver.pur@test.ht', role: 'ADMINISTRATION', fullName: 'Receiver Administration',
      phone: '', avatarUrl: '', isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, requesterId));
    await db.delete(sessions).where(eq(sessions.userId, approverId));
    await db.delete(sessions).where(eq(sessions.userId, receiverId));
    await db.delete(auditLogs).where(eq(auditLogs.organizationId, org));
    await db.delete(purchasePaymentEvents).where(eq(purchasePaymentEvents.organizationId, org));
    await db.delete(purchaseFinanceEntries).where(eq(purchaseFinanceEntries.organizationId, org));
    const orgJournalEntries = await db.select({ id: journalEntries.id }).from(journalEntries).where(eq(journalEntries.organizationId, org));
    for (const entry of orgJournalEntries) await db.delete(journalLines).where(eq(journalLines.journalEntryId, entry.id));
    await db.delete(journalEntries).where(eq(journalEntries.organizationId, org));
    await db.delete(cashSessions).where(eq(cashSessions.id, cashSessionId));
    await db.delete(cashRegisters).where(eq(cashRegisters.id, cashRegisterId));
    await db.delete(accounts).where(eq(accounts.organizationId, org));
    await db.delete(purchaseReceiptLines).where(eq(purchaseReceiptLines.organizationId, org));
    await db.delete(purchaseReceipts).where(eq(purchaseReceipts.organizationId, org));
    await db.delete(purchaseApprovals).where(eq(purchaseApprovals.organizationId, org));
    await db.delete(purchaseRequestLines).where(eq(purchaseRequestLines.organizationId, org));
    await db.delete(purchaseRequests).where(eq(purchaseRequests.organizationId, org));
    await db.delete(purchaseSequences).where(eq(purchaseSequences.organizationId, org));
    await db.delete(purchaseSuppliers).where(eq(purchaseSuppliers.organizationId, org));
    await db.delete(inventoryTransactions).where(eq(inventoryTransactions.organizationId, org));
    await db.delete(inventoryItems).where(eq(inventoryItems.organizationId, org));
    await db.delete(users).where(eq(users.organizationId, org));
    await db.delete(organizations).where(eq(organizations.id, org));
  });

  it('enforces independent approval, records partial receipts in stock and reconciles supplier payments', async () => {
    const supplier = await auth(requesterToken).post('/api/operations/purchases/suppliers', {
      name: 'Fournitures scolaires Test', contactName: 'Contact Test', phone: '+50900000000',
    });
    expect(supplier.status).toBe(201);

    const created = await auth(requesterToken).post('/api/operations/purchases', {
      supplierId: supplier.body.id,
      purpose: 'Approvisionnement en papier pour les salles de classe.',
      lines: [
        { itemId, quantityRequested: 5, unitCost: '30.00' },
        { itemId: secondItemId, quantityRequested: 2, unitCost: '10.00' },
      ],
    });
    expect(created.status).toBe(201);
    expect(created.body.requestNumber).toMatch(/^ACH-\d{4}-000001$/);

    const submitted = await auth(requesterToken).post('/api/operations/purchases/' + created.body.id + '/submit', {});
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('SUBMITTED');

    const selfApproval = await auth(requesterToken).post('/api/operations/purchases/' + created.body.id + '/decision', {
      decision: 'APPROVED', note: 'Tentative d’auto-approbation.',
    });
    expect(selfApproval.status).toBe(400);

    const approved = await auth(approverToken).post('/api/operations/purchases/' + created.body.id + '/decision', {
      decision: 'APPROVED', note: 'Budget vérifié et demande approuvée.',
    });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('APPROVED');

    const detail = await auth(requesterToken).get('/api/operations/purchases/' + created.body.id);
    expect(detail.status).toBe(200);
    expect(detail.body.lines).toHaveLength(2);
    const lineId = detail.body.lines.find((line: any) => line.item_id === itemId).id;
    const secondLineId = detail.body.lines.find((line: any) => line.item_id === secondItemId).id;

    const firstReceipt = await auth(receiverToken).post('/api/operations/purchases/' + created.body.id + '/receive', {
      deliveryReference: 'BL-PUR-001', lines: [{ lineId, quantityReceived: 3 }, { lineId: secondLineId, quantityReceived: 1 }],
    });
    expect(firstReceipt.status, JSON.stringify(firstReceipt.body)).toBe(201);
    expect(firstReceipt.body.status).toBe('PARTIALLY_RECEIVED');
    const stockAfterFirst = await db.select().from(inventoryItems).where(eq(inventoryItems.id, itemId)).limit(1);
    const secondStockAfterFirst = await db.select().from(inventoryItems).where(eq(inventoryItems.id, secondItemId)).limit(1);
    expect(stockAfterFirst[0].quantity).toBe(13);
    expect(secondStockAfterFirst[0].quantity).toBe(6);

    const secondReceipt = await auth(receiverToken).post('/api/operations/purchases/' + created.body.id + '/receive', {
      deliveryReference: 'BL-PUR-002', lines: [{ lineId, quantityReceived: 2 }, { lineId: secondLineId, quantityReceived: 1 }],
    });
    expect(secondReceipt.status).toBe(201);
    expect(secondReceipt.body.status).toBe('RECEIVED');
    const stockAfterSecond = await db.select().from(inventoryItems).where(eq(inventoryItems.id, itemId)).limit(1);
    const secondStockAfterSecond = await db.select().from(inventoryItems).where(eq(inventoryItems.id, secondItemId)).limit(1);
    expect(stockAfterSecond[0].quantity).toBe(15);
    expect(Number(stockAfterSecond[0].unitValue)).toBeCloseTo(27, 2);
    expect(secondStockAfterSecond[0].quantity).toBe(7);

    const invoice = await auth(approverToken).post('/api/operations/purchases/' + created.body.id + '/invoices', {
      invoiceNumber: 'FACT-PUR-001', invoiceDate: '2026-12-18', amount: '170.00',
    });
    expect(invoice.status).toBe(201);
    expect(invoice.body.status).toBe('UNPAID');
    expect(invoice.body.journal_entry_id).toBeTruthy();
    const invoiceLines = await db.select().from(journalLines).where(eq(journalLines.journalEntryId, invoice.body.journal_entry_id));
    expect(invoiceLines).toHaveLength(2);
    expect(invoiceLines.reduce((sum, line) => sum + Math.round(Number(line.debit) * 100), 0)).toBe(17000);
    expect(invoiceLines.reduce((sum, line) => sum + Math.round(Number(line.credit) * 100), 0)).toBe(17000);

    const wrongCashier = await auth(requesterToken).post('/api/operations/purchases/finance/' + invoice.body.id + '/payments', {
      amount: '10.00', paymentReference: 'CAISSE-PUR-WRONG-OWNER', cashSessionId,
    }, createReauthToken(requesterId));
    expect(wrongCashier.status).toBe(400);

    const missingReauth = await auth(approverToken).post('/api/operations/purchases/finance/' + invoice.body.id + '/payments', {
      amount: '50.00', paymentReference: 'VIR-PUR-001',
    });
    expect(missingReauth.status).toBe(428);

    const partialPayment = await auth(approverToken).post('/api/operations/purchases/finance/' + invoice.body.id + '/payments', {
      amount: '50.00', paymentReference: 'CAISSE-PUR-001', cashSessionId,
    }, createReauthToken(approverId));
    expect(partialPayment.status).toBe(200);
    expect(partialPayment.body.status).toBe('PARTIALLY_PAID');

    const finalPayment = await auth(approverToken).post('/api/operations/purchases/finance/' + invoice.body.id + '/payments', {
      amount: '120.00', paymentReference: 'CAISSE-PUR-002', cashSessionId,
    }, createReauthToken(approverId));
    expect(finalPayment.status).toBe(200);
    expect(finalPayment.body.status).toBe('PAID');

    const financeRows = await auth(approverToken).get('/api/operations/purchases-finance');
    expect(financeRows.status).toBe(200);
    expect(financeRows.body.some((row: any) => row.id === invoice.body.id)).toBe(true);

    const movementRows = await db.select().from(inventoryTransactions).where(eq(inventoryTransactions.organizationId, org));
    expect(movementRows).toHaveLength(4);

    const paymentEvents = await db.select().from(purchasePaymentEvents).where(eq(purchasePaymentEvents.organizationId, org));
    expect(paymentEvents).toHaveLength(2);
    expect(paymentEvents.every((event) => event.cashSessionId === cashSessionId && Boolean(event.journalEntryId))).toBe(true);
    const paymentJournalLines = await Promise.all(paymentEvents.map((event) =>
      db.select().from(journalLines).where(eq(journalLines.journalEntryId, event.journalEntryId!))
    ));
    for (const lines of paymentJournalLines) {
      expect(lines).toHaveLength(2);
      expect(lines.reduce((sum, line) => sum + Math.round(Number(line.debit) * 100), 0))
        .toBe(lines.reduce((sum, line) => sum + Math.round(Number(line.credit) * 100), 0));
    }
    const [updatedSession] = await db.select().from(cashSessions).where(eq(cashSessions.id, cashSessionId));
    const [updatedRegister] = await db.select().from(cashRegisters).where(eq(cashRegisters.id, cashRegisterId));
    expect(Number(updatedSession.theoreticalBalance)).toBeCloseTo(830, 2);
    expect(Number(updatedRegister.currentBalance)).toBeCloseTo(830, 2);
  });
});
