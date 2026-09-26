import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';
import crypto from 'crypto';

function sanitizeAuditDetails(details?: string): string {
  if (!details) return '';
  return details
    .replace(/(password|pwd|secret|token|bearer|key|credential)[=:\s]+[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 1000);
}

export async function logAudit(params: {
  organizationId: string | null;
  userId: string;
  action: string;
  entity: string;
  entityId: string;
  details?: string;
  ip?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      id: 'audit_' + crypto.randomUUID(),
      organizationId: params.organizationId,
      userId: params.userId,
      action: params.action,
      entity: params.entity,
      entityId: params.entityId,
      details: sanitizeAuditDetails(params.details),
      ip: params.ip || '127.0.0.1',
    });
  } catch (err) {
    console.error('Failed to write audit log', err);
  }
}
