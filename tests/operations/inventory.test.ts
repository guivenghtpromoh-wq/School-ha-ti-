import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { db, initDatabase } from '../../src/db/index.ts';
import {
  organizations, users, personnel, personnelPermissions, sessions, auditLogs, inventoryItems, inventoryTransactions,
} from '../../src/db/schema.ts';
import { createSession } from '../../src/server/auth.ts';
import { seedDirectionPersonnelPermissions } from '../helpers/seedDirectionPersonnelPermissions.ts';

describe('School inventory ledger (Phase 5 N03)', () => {
  let app: any;
  let token: string;
  const orgA = 'org_inventory_p5_a';
  const orgB = 'org_inventory_p5_b';
  const directionId = 'usr_inventory_p5_dir';
  const foreignItemId = 'item_inventory_p5_foreign';
  const csrf = 'csrf_inventory_p5_test';
  const auth = () => {
    const apply = (test: any) => test
      .set('Cookie', [`sh_session=${token}`, `sh_csrf=${csrf}`])
      .set('x-csrf-token', csrf);
    return {
      get: (path: string) => apply(request(app).get(path)),
      post: (path: string, body: any) => apply(request(app).post(path).send(body)),
    };
  };

  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await db.insert(organizations).values([
      { id: orgA, name: 'Inventaire A', code: 'INVA', status: 'ACTIVE' },
      { id: orgB, name: 'Inventaire B', code: 'INVB', status: 'ACTIVE' },
    ]).onConflictDoNothing();
    await db.insert(users).values({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-INVA',
      email: 'direction.inventory.p5@test.ht', passwordHash: 'test', role: 'DIRECTION',
      fullName: 'Direction inventaire A', isActive: true,
    }).onConflictDoNothing();
    await seedDirectionPersonnelPermissions(orgA, directionId, ['inventory.read', 'inventory.manage']);
    await db.insert(inventoryItems).values({
      id: foreignItemId, organizationId: orgB, code: 'FOREIGN-001',
      name: 'Article autre établissement', category: 'Test', quantity: 20,
      unit: 'UNITÉ', minThreshold: 5, unitValue: '10.00',
    }).onConflictDoNothing();
    token = await createSession({
      id: directionId, organizationId: orgA, institutionalId: 'DIR-INVA',
      email: 'direction.inventory.p5@test.ht', role: 'DIRECTION',
      fullName: 'Direction inventaire A', phone: '', avatarUrl: '',
      isActive: true, createdAt: new Date().toISOString(),
    } as any);
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, directionId));
    await db.delete(auditLogs).where(eq(auditLogs.userId, directionId));
    await db.delete(inventoryTransactions).where(eq(inventoryTransactions.organizationId, orgA));
    await db.delete(inventoryItems).where(eq(inventoryItems.organizationId, orgA));
    await db.delete(inventoryItems).where(eq(inventoryItems.id, foreignItemId));
    await db.delete(personnelPermissions).where(eq(personnelPermissions.organizationId, orgA));
    await db.delete(personnel).where(eq(personnel.organizationId, orgA));
    await db.delete(users).where(eq(users.id, directionId));
    await db.delete(organizations).where(eq(organizations.id, orgA));
    await db.delete(organizations).where(eq(organizations.id, orgB));
  });

  it('creates an item with a traceable opening balance and validates its fields', async () => {
    const invalid = await auth().post('/api/operations/inventory/items', {
      code: 'BAD-001', name: 'Article invalide', category: 'Fournitures',
      quantity: -1, minThreshold: 2, unitValue: 1,
    });
    expect(invalid.status).toBe(400);

    const created = await auth().post('/api/operations/inventory/items', {
      code: 'paper-001', name: 'Papier A4', category: 'Fournitures',
      quantity: 12, unit: 'RAMETTE', minThreshold: 3, unitValue: 250.5,
    });
    expect(created.status).toBe(201);
    expect(created.body.code).toBe('PAPER-001');
    expect(created.body.quantity).toBe(12);
    expect(created.body.lowStock).toBe(false);

    const opening = await auth().get('/api/operations/inventory/transactions');
    expect(opening.status).toBe(200);
    expect(opening.body.some((row: any) =>
      row.itemId === created.body.id && row.transactionType === 'ENTRY'
      && row.quantity === 12 && row.reference === 'STOCK_INITIAL',
    )).toBe(true);
  });

  it('applies entries, exits and zero-balance adjustments atomically', async () => {
    const created = await auth().post('/api/operations/inventory/items', {
      code: 'INK-001', name: 'Encre imprimante', category: 'Consommables',
      quantity: 10, minThreshold: 2,
    });
    expect(created.status).toBe(201);

    const entry = await auth().post('/api/operations/inventory/transactions', {
      itemId: created.body.id, transactionType: 'ENTRY', quantity: 5,
      date: '2099-01-02', reference: 'FACT-001',
    });
    expect(entry.status).toBe(201);
    expect(entry.body.previousQuantity).toBe(10);
    expect(entry.body.resultingQuantity).toBe(15);

    const exit = await auth().post('/api/operations/inventory/transactions', {
      itemId: created.body.id, transactionType: 'EXIT', quantity: 4,
      date: '2099-01-03', reference: 'SORTIE-001',
    });
    expect(exit.status).toBe(201);
    expect(exit.body.resultingQuantity).toBe(11);

    const adjustment = await auth().post('/api/operations/inventory/transactions', {
      itemId: created.body.id, transactionType: 'ADJUSTMENT', quantity: 0,
      date: '2099-01-04', notes: 'Inventaire physique : stock nul',
    });
    expect(adjustment.status).toBe(201);
    expect(adjustment.body.resultingQuantity).toBe(0);

    const insufficient = await auth().post('/api/operations/inventory/transactions', {
      itemId: created.body.id, transactionType: 'EXIT', quantity: 1,
    });
    expect(insufficient.status).toBe(400);

    const items = await auth().get('/api/operations/inventory/items');
    const updated = items.body.find((item: any) => item.id === created.body.id);
    expect(updated.quantity).toBe(0);
    expect(updated.lowStock).toBe(true);
  });

  it('serializes simultaneous exits so stock cannot become negative', async () => {
    const created = await auth().post('/api/operations/inventory/items', {
      code: 'RACE-001', name: 'Papier pour test concurrent', category: 'Fournitures',
      quantity: 10, minThreshold: 1,
    });
    expect(created.status).toBe(201);

    const outcomes = await Promise.all([
      auth().post('/api/operations/inventory/transactions', {
        itemId: created.body.id, transactionType: 'EXIT', quantity: 7,
      }),
      auth().post('/api/operations/inventory/transactions', {
        itemId: created.body.id, transactionType: 'EXIT', quantity: 7,
      }),
    ]);
    expect(outcomes.filter((result: any) => result.status === 201)).toHaveLength(1);
    expect(outcomes.filter((result: any) => result.status === 400)).toHaveLength(1);

    const items = await auth().get('/api/operations/inventory/items');
    const current = items.body.find((item: any) => item.id === created.body.id);
    expect(current.quantity).toBe(3);
    expect(current.quantity).toBeGreaterThanOrEqual(0);
  });

  it('rejects cross-school item access and invalid movement quantities', async () => {
    const crossTenant = await auth().post('/api/operations/inventory/transactions', {
      itemId: foreignItemId, transactionType: 'EXIT', quantity: 1,
    });
    expect(crossTenant.status).toBe(400);
    expect(crossTenant.body.error).toContain('introuvable');

    const invalidType = await auth().post('/api/operations/inventory/transactions', {
      itemId: foreignItemId, transactionType: 'TRANSFER', quantity: 1,
    });
    expect(invalidType.status).toBe(400);

    const invalidDate = await auth().post('/api/operations/inventory/transactions', {
      itemId: foreignItemId, transactionType: 'ENTRY', quantity: 1, date: '2099-02-31',
    });
    expect(invalidDate.status).toBe(400);

    const items = await auth().get('/api/operations/inventory/items');
    expect(items.body.some((item: any) => item.id === foreignItemId)).toBe(false);
    const transactions = await auth().get('/api/operations/inventory/transactions');
    expect(transactions.body.some((row: any) => row.itemId === foreignItemId)).toBe(false);
  });
});
