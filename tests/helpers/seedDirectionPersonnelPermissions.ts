import crypto from 'crypto';
import { db } from '../../src/db/index.ts';
import { personnel, personnelPermissions } from '../../src/db/schema.ts';

export async function seedDirectionPersonnelPermissions(
  organizationId: string,
  userId: string,
  permissions: string[],
): Promise<string> {
  const personnelId = 'per_dir_' + crypto.randomUUID();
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
