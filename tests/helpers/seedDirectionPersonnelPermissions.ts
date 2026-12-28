import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { personnel, personnelPermissions } from '../../src/db/schema.ts';

export async function seedDirectionPersonnelPermissions(
  organizationId: string,
  userId: string,
  permissions: string[],
): Promise<string> {
  const existingProfiles = await db.select({ id: personnel.id }).from(personnel).where(and(
    eq(personnel.organizationId, organizationId),
    eq(personnel.userId, userId),
    eq(personnel.status, 'ACTIVE'),
  )).limit(2);
  if (existingProfiles.length > 1) {
    throw new Error('La fixture Direction possède plusieurs profils actifs pour le même compte.');
  }

  const personnelId = existingProfiles[0]?.id || 'per_dir_' + crypto.randomUUID();
  if (existingProfiles.length === 0) {
    await db.insert(personnel).values({
      id: personnelId,
      organizationId,
      userId,
      matricule: 'DIR-' + crypto.randomUUID().slice(0, 10).toUpperCase(),
      firstName: 'Direction',
      lastName: 'Test',
      gender: 'N',
      functionTitle: 'Directeur',
      departmentName: 'Direction',
      contractType: 'CDI',
      status: 'ACTIVE',
    });
  }
  for (const permission of permissions) {
    await db.insert(personnelPermissions).values({
      id: 'ppm_' + crypto.randomUUID(),
      organizationId,
      personnelId,
      permission,
      grantedByUserId: userId,
      grantReason: 'Habilitation de fixture pour test d’intégration.',
    });
  }
  return personnelId;
}
