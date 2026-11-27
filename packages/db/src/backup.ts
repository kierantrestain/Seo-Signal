import crypto from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { SignalDb } from './client.js';
import * as schema from './schema.js';

export interface TenantBackupBundle {
  schemaVersion: string;
  exportedAt: string;
  tenantId: string;
  sha256: string;
  data: {
    tenant: typeof schema.tenants.$inferSelect;
    projects: Array<typeof schema.projects.$inferSelect>;
    keywords: Array<typeof schema.keywords.$inferSelect>;
    pageAudits: Array<typeof schema.pageAudits.$inferSelect>;
    visibilityObservations: Array<typeof schema.visibilityObservations.$inferSelect>;
    opportunities: Array<typeof schema.opportunities.$inferSelect>;
    contentDocuments: Array<typeof schema.contentDocuments.$inferSelect>;
    experiments: Array<typeof schema.experiments.$inferSelect>;
    strategyMemory: Array<typeof schema.strategyMemory.$inferSelect>;
    approvals: Array<typeof schema.approvals.$inferSelect>;
    revenueEvents: Array<typeof schema.revenueEvents.$inferSelect>;
  };
}

function computeChecksum(data: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

export async function exportTenantBackup(db: SignalDb, tenantId: string): Promise<TenantBackupBundle> {
  const [tenant] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId));
  if (!tenant) {
    throw new Error(`Tenant not found: ${tenantId}`);
  }

  const [
    projects,
    keywords,
    pageAudits,
    visibilityObservations,
    opportunities,
    contentDocuments,
    experiments,
    strategyMemory,
    approvals,
    revenueEvents,
  ] = await Promise.all([
    db.select().from(schema.projects).where(eq(schema.projects.tenantId, tenantId)),
    db.select().from(schema.keywords).where(eq(schema.keywords.tenantId, tenantId)),
    db.select().from(schema.pageAudits).where(eq(schema.pageAudits.tenantId, tenantId)),
    db.select().from(schema.visibilityObservations).where(eq(schema.visibilityObservations.tenantId, tenantId)),
    db.select().from(schema.opportunities).where(eq(schema.opportunities.tenantId, tenantId)),
    db.select().from(schema.contentDocuments).where(eq(schema.contentDocuments.tenantId, tenantId)),
    db.select().from(schema.experiments).where(eq(schema.experiments.tenantId, tenantId)),
    db.select().from(schema.strategyMemory).where(eq(schema.strategyMemory.tenantId, tenantId)),
    db.select().from(schema.approvals).where(eq(schema.approvals.tenantId, tenantId)),
    db.select().from(schema.revenueEvents).where(eq(schema.revenueEvents.tenantId, tenantId)),
  ]);

  const data = {
    tenant,
    projects,
    keywords,
    pageAudits,
    visibilityObservations,
    opportunities,
    contentDocuments,
    experiments,
    strategyMemory,
    approvals,
    revenueEvents,
  };

  return {
    schemaVersion: '1.0.0',
    exportedAt: new Date().toISOString(),
    tenantId,
    sha256: computeChecksum(data),
    data,
  };
}

function reviveDates<T extends Record<string, unknown>>(row: T, dateFields: string[]): T {
  const copy: Record<string, unknown> = { ...row };
  for (const field of dateFields) {
    const val = copy[field];
    if (typeof val === 'string') {
      copy[field] = new Date(val);
    }
  }
  return copy as T;
}

/**
 * Restores a bundle into `expectedTenantId` only. Every row must belong to that tenant, so a
 * crafted bundle can never write into (or create) another tenant.
 */
export async function restoreTenantBackup(
  db: SignalDb,
  bundle: TenantBackupBundle,
  expectedTenantId: string,
): Promise<void> {
  if (!bundle || typeof bundle !== 'object' || !bundle.data || typeof bundle.sha256 !== 'string') {
    throw new Error('BACKUP_FORMAT_ERROR: Not a SIGNAL backup bundle');
  }
  const expected = computeChecksum(bundle.data);
  if (expected !== bundle.sha256) {
    throw new Error('BACKUP_INTEGRITY_ERROR: SHA-256 checksum mismatch');
  }
  const tenantRowId = (bundle.data.tenant as { id?: unknown } | undefined)?.id;
  if (bundle.tenantId !== expectedTenantId || tenantRowId !== expectedTenantId) {
    throw new Error('BACKUP_TENANT_MISMATCH: Bundle belongs to a different workspace');
  }
  for (const [table, rows] of Object.entries(bundle.data)) {
    if (table === 'tenant' || !Array.isArray(rows)) continue;
    if (rows.some((r) => (r as { tenantId?: unknown }).tenantId !== expectedTenantId)) {
      throw new Error(`BACKUP_TENANT_MISMATCH: ${table} contains rows from another workspace`);
    }
  }

  const tenantRow = reviveDates(bundle.data.tenant as Record<string, unknown>, ['createdAt']) as typeof schema.tenants.$inferInsert;

  await db.insert(schema.tenants).values(tenantRow).onConflictDoNothing();

  for (const p of bundle.data.projects) {
    await db.insert(schema.projects).values(reviveDates(p as Record<string, unknown>, ['createdAt']) as typeof schema.projects.$inferInsert).onConflictDoNothing();
  }
  for (const k of bundle.data.keywords) {
    await db.insert(schema.keywords).values(reviveDates(k as Record<string, unknown>, ['updatedAt']) as typeof schema.keywords.$inferInsert).onConflictDoNothing();
  }
  for (const a of bundle.data.pageAudits) {
    await db.insert(schema.pageAudits).values(reviveDates(a as Record<string, unknown>, ['fetchedAt']) as typeof schema.pageAudits.$inferInsert).onConflictDoNothing();
  }
  for (const o of bundle.data.visibilityObservations) {
    await db.insert(schema.visibilityObservations).values(reviveDates(o as Record<string, unknown>, ['observedAt']) as typeof schema.visibilityObservations.$inferInsert).onConflictDoNothing();
  }
  for (const op of bundle.data.opportunities) {
    await db.insert(schema.opportunities).values(reviveDates(op as Record<string, unknown>, ['createdAt']) as typeof schema.opportunities.$inferInsert).onConflictDoNothing();
  }
  for (const doc of bundle.data.contentDocuments) {
    await db.insert(schema.contentDocuments).values(reviveDates(doc as Record<string, unknown>, ['publishedAt', 'updatedAt']) as typeof schema.contentDocuments.$inferInsert).onConflictDoNothing();
  }
  for (const exp of bundle.data.experiments) {
    await db.insert(schema.experiments).values(reviveDates(exp as Record<string, unknown>, ['createdAt']) as typeof schema.experiments.$inferInsert).onConflictDoNothing();
  }
  for (const sm of bundle.data.strategyMemory) {
    await db.insert(schema.strategyMemory).values(reviveDates(sm as Record<string, unknown>, ['expiresAt', 'updatedAt']) as typeof schema.strategyMemory.$inferInsert).onConflictDoNothing();
  }
  for (const ap of bundle.data.approvals) {
    await db.insert(schema.approvals).values(reviveDates(ap as Record<string, unknown>, ['createdAt', 'decidedAt']) as typeof schema.approvals.$inferInsert).onConflictDoNothing();
  }
  for (const rev of bundle.data.revenueEvents) {
    await db.insert(schema.revenueEvents).values(reviveDates(rev as Record<string, unknown>, ['occurredAt']) as typeof schema.revenueEvents.$inferInsert).onConflictDoNothing();
  }
}
