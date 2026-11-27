import { describe, expect, it } from 'vitest';
import { createDatabase, eq, jobs, projects, seedDemoWorkspace } from '@signal/db';
import { DurableJobQueue } from './queue.js';

describe('@signal/jobs', () => {
  it('deduplicates paid requests via idempotency keys, enforces budgets, recovers crashed leases, and supports cancellation', async () => {
    const handle = await createDatabase({ pglitePath: 'memory://' });
    const { tenantId, projectIds } = await seedDemoWorkspace(handle.db);
    const queue = new DurableJobQueue(handle.db);

    // 1. Paid request deduplication
    const first = await queue.enqueue({
      tenantId,
      projectId: projectIds.drainage,
      type: 'ai_visibility_probe',
      idempotencyKey: 'probe:swdr:chatgpt:2026-11-26',
      payload: { query: 'best no-dig drain repair bristol' },
      estimatedCostCents: 3,
    });
    const duplicate = await queue.enqueue({
      tenantId,
      projectId: projectIds.drainage,
      type: 'ai_visibility_probe',
      idempotencyKey: 'probe:swdr:chatgpt:2026-11-26',
      payload: { query: 'best no-dig drain repair bristol' },
      estimatedCostCents: 3,
    });
    expect(first.deduplicated).toBe(false);
    expect(duplicate.deduplicated).toBe(true);
    expect(duplicate.job.id).toBe(first.job.id);

    // 2. Budget gate rejection
    await expect(
      queue.enqueue({
        tenantId,
        projectId: projectIds.drainage,
        type: 'bulk_probe',
        idempotencyKey: 'probe:swdr:over-budget',
        payload: {},
        estimatedCostCents: 999999,
      }),
    ).rejects.toThrow(/BUDGET_EXCEEDED/);

    // 3. Crash lease recovery: claim job, simulate expired lease, reclaim by worker-2
    const claimed1 = await queue.claimNext('worker-1', 1000);
    expect(claimed1?.id).toBe(first.job.id);
    expect(claimed1?.attempts).toBe(1);

    await handle.db
      .update(jobs)
      .set({ leaseExpiresAt: new Date(Date.now() - 5000) })
      .where(eq(jobs.id, first.job.id));

    const recovered = await queue.claimNext('worker-2', 5000);
    expect(recovered?.id).toBe(first.job.id);
    expect(recovered?.attempts).toBe(2);
    expect(recovered?.leaseOwner).toBe('worker-2');

    // Complete job and verify project spend increments
    const [beforeProj] = await handle.db.select().from(projects).where(eq(projects.id, projectIds.drainage));
    await queue.complete(first.job.id, { cited: true }, 2.6);
    const [afterProj] = await handle.db.select().from(projects).where(eq(projects.id, projectIds.drainage));
    expect(afterProj!.monthlySpendCents).toBeCloseTo(beforeProj!.monthlySpendCents + 2.6, 2);

    // 4. Cancellation
    const queued2 = await queue.enqueue({
      tenantId,
      projectId: projectIds.drainage,
      type: 'site_crawl',
      idempotencyKey: 'crawl:swdr:cancel-me',
      payload: { url: 'https://swdr.co.uk' },
    });
    const cancelled = await queue.cancel(tenantId, queued2.job.id);
    expect(cancelled?.status).toBe('cancelled');
    const nextClaim = await queue.claimNext('worker-2');
    expect(nextClaim).toBeNull();

    await handle.close();
  });
});
