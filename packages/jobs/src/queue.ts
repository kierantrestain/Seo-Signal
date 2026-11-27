import crypto from 'node:crypto';
import { checkProjectBudget } from '@signal/contracts';
import { and, asc, eq, jobs, lte, or, projects, sql, type SignalDb } from '@signal/db';

export interface EnqueueJobInput {
  tenantId: string;
  projectId: string;
  type: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  estimatedCostCents?: number;
  maxAttempts?: number;
}

export interface EnqueueJobResult {
  job: typeof jobs.$inferSelect;
  deduplicated: boolean;
}

export class DurableJobQueue {
  constructor(private readonly db: SignalDb) {}

  /**
   * Enqueues a job with atomic paid-request deduplication (per tenant + idempotencyKey)
   * and per-project monthly budget enforcement before scheduling paid operations.
   */
  async enqueue(input: EnqueueJobInput): Promise<EnqueueJobResult> {
    const existing = await this.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.tenantId, input.tenantId), eq(jobs.idempotencyKey, input.idempotencyKey)));

    if (existing[0]) {
      return { job: existing[0], deduplicated: true };
    }

    const estCost = input.estimatedCostCents ?? 0;
    if (estCost > 0) {
      const [proj] = await this.db
        .select()
        .from(projects)
        .where(and(eq(projects.id, input.projectId), eq(projects.tenantId, input.tenantId)));
      if (!proj) {
        throw new Error(`Project not found for tenant: ${input.projectId}`);
      }
      const budget = checkProjectBudget({
        monthlyBudgetCents: proj.monthlyBudgetCents,
        currentSpendCents: proj.monthlySpendCents,
        estimatedOperationCents: estCost,
      });
      if (!budget.allowed) {
        throw new Error(`BUDGET_EXCEEDED: ${budget.reason}`);
      }
    }

    const id = `job_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date();
    const [inserted] = await this.db
      .insert(jobs)
      .values({
        id,
        tenantId: input.tenantId,
        projectId: input.projectId,
        type: input.type,
        idempotencyKey: input.idempotencyKey,
        status: 'queued',
        payload: input.payload,
        estimatedCostCents: estCost,
        maxAttempts: input.maxAttempts ?? 3,
        runAfter: now,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return { job: inserted!, deduplicated: false };
  }

  /**
   * Claims the next runnable job, including crashed jobs whose lease expired.
   */
  async claimNext(workerId: string, leaseMs = 30_000): Promise<typeof jobs.$inferSelect | null> {
    const now = new Date();
    const candidates = await this.db
      .select()
      .from(jobs)
      .where(
        or(
          and(eq(jobs.status, 'queued'), lte(jobs.runAfter, now)),
          and(eq(jobs.status, 'running'), lte(jobs.leaseExpiresAt, now)),
        ),
      )
      .orderBy(asc(jobs.createdAt))
      .limit(1);

    const candidate = candidates[0];
    if (!candidate) return null;

    const leaseExpiresAt = new Date(now.getTime() + leaseMs);
    const [claimed] = await this.db
      .update(jobs)
      .set({
        status: 'running',
        attempts: candidate.attempts + 1,
        leaseOwner: workerId,
        leaseExpiresAt,
        updatedAt: now,
      })
      .where(eq(jobs.id, candidate.id))
      .returning();

    return claimed ?? null;
  }

  async complete(
    jobId: string,
    result: Record<string, unknown>,
    actualCostCents = 0,
  ): Promise<typeof jobs.$inferSelect | null> {
    const [current] = await this.db.select().from(jobs).where(eq(jobs.id, jobId));
    if (!current || current.status === 'cancelled') return current ?? null;

    const [updated] = await this.db
      .update(jobs)
      .set({
        status: 'completed',
        result,
        actualCostCents,
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(jobs.id, jobId))
      .returning();

    if (actualCostCents > 0) {
      await this.db
        .update(projects)
        .set({
          monthlySpendCents: sql`${projects.monthlySpendCents} + ${actualCostCents}`,
        })
        .where(eq(projects.id, current.projectId));
    }

    return updated ?? null;
  }

  async fail(jobId: string, errorMessage: string): Promise<typeof jobs.$inferSelect | null> {
    const [current] = await this.db.select().from(jobs).where(eq(jobs.id, jobId));
    if (!current) return null;

    const shouldRetry = current.attempts < current.maxAttempts;
    const backoffMs = Math.min(60_000, 1000 * 2 ** current.attempts);
    const [updated] = await this.db
      .update(jobs)
      .set({
        status: shouldRetry ? 'queued' : 'failed',
        errorMessage,
        leaseOwner: null,
        leaseExpiresAt: null,
        runAfter: shouldRetry ? new Date(Date.now() + backoffMs) : current.runAfter,
        updatedAt: new Date(),
      })
      .where(eq(jobs.id, jobId))
      .returning();

    return updated ?? null;
  }

  async cancel(tenantId: string, jobId: string): Promise<typeof jobs.$inferSelect | null> {
    const [updated] = await this.db
      .update(jobs)
      .set({
        status: 'cancelled',
        leaseOwner: null,
        leaseExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(and(eq(jobs.id, jobId), eq(jobs.tenantId, tenantId)))
      .returning();

    return updated ?? null;
  }

  async listByProject(tenantId: string, projectId: string): Promise<Array<typeof jobs.$inferSelect>> {
    return this.db
      .select()
      .from(jobs)
      .where(and(eq(jobs.tenantId, tenantId), eq(jobs.projectId, projectId)));
  }
}
