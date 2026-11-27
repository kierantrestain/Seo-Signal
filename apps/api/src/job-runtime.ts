import crypto from 'node:crypto';
import {
  and,
  crawlRuns,
  decryptSecret,
  encryptedSecrets,
  eq,
  inArray,
  pageAudits,
  projects,
  visibilityObservations,
  type SignalDb,
} from '@signal/db';
import { estimateOperationCostCents, type EngineId, type PageAuditResult, type VisibilityObservation } from '@signal/contracts';
import { DurableJobQueue, type JobRow } from '@signal/jobs';
import { ENGINE_CAPABILITIES, executeVisibilityProbe, ProviderUnavailableError } from '@signal/ai-visibility';
import { crawlLiveUrl, runMultiPageSiteCrawl } from '@signal/search-infra';

export const PROVIDER_KEY_NAMES = ['openai', 'anthropic', 'google', 'perplexity', 'xai', 'dataforseo'] as const;
export type ProviderKeyName = (typeof PROVIDER_KEY_NAMES)[number];
export type ProviderKeys = Partial<Record<ProviderKeyName, string>>;

/** Decrypts the workspace's BYOK provider keys (keyName `api_key`). Plaintext never leaves the process. */
export async function resolveProviderKeys(db: SignalDb, masterKey: string, tenantId: string): Promise<ProviderKeys> {
  const rows = await db
    .select()
    .from(encryptedSecrets)
    .where(
      and(
        eq(encryptedSecrets.tenantId, tenantId),
        inArray(encryptedSecrets.provider, [...PROVIDER_KEY_NAMES]),
        eq(encryptedSecrets.keyName, 'api_key'),
      ),
    );
  const keys: ProviderKeys = {};
  for (const r of rows) {
    try {
      keys[r.provider as ProviderKeyName] = decryptSecret(r, masterKey);
    } catch {
      // A key encrypted under a different master key is unusable; treat as missing, never crash.
    }
  }
  return keys;
}

/** Upper-bound cost of one grounded probe, used for the budget reservation. */
export function estimateProbeCostCents(engine: EngineId): number {
  const cap = ENGINE_CAPABILITIES[engine];
  return cap ? Math.max(0.5, estimateOperationCostCents({ pricingKey: cap.pricingKey, tokensIn: 400, tokensOut: 1200, searchCalls: 1 })) : 0;
}

export async function persistObservation(db: SignalDb, tenantId: string, projectId: string, obs: VisibilityObservation) {
  const [saved] = await db
    .insert(visibilityObservations)
    .values({
      id: obs.id,
      tenantId,
      projectId,
      query: obs.query,
      engine: obs.engine,
      collectionMethod: obs.collectionMethod,
      providerVersion: obs.providerVersion,
      market: obs.market,
      language: obs.language,
      dataOrigin: obs.dataOrigin,
      rawResponseText: obs.rawResponseText,
      mentioned: obs.brandDetection.mentioned,
      recommended: obs.brandDetection.recommended,
      cited: obs.citations.some((c) => c.belongsToBrand),
      sentiment: obs.brandDetection.sentiment,
      sentimentScore: obs.brandDetection.sentimentScore,
      positionRank: obs.brandDetection.positionRank,
      brandDetection: obs.brandDetection as unknown as Record<string, unknown>,
      citations: obs.citations as unknown as Array<Record<string, unknown>>,
      costCents: obs.costCents,
      tokensIn: obs.tokensIn,
      tokensOut: obs.tokensOut,
    })
    .returning();
  return saved!;
}

export async function persistAudit(
  db: SignalDb,
  tenantId: string,
  projectId: string,
  result: PageAuditResult,
  extra?: { crawlRunId?: string; internalLinks?: string[] },
) {
  const [saved] = await db
    .insert(pageAudits)
    .values({
      id: `audit_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      tenantId,
      projectId,
      url: result.url,
      finalUrl: result.finalUrl,
      statusCode: result.statusCode,
      contentHash: result.contentHash,
      responseTimeMs: result.responseTimeMs,
      title: result.title,
      metaDescription: result.metaDescription,
      canonicalUrl: result.canonicalUrl,
      metaRobots: result.metaRobots,
      wordCount: result.wordCount,
      readinessScore: result.readinessScore,
      structuredDataTypes: result.structuredDataTypes,
      defects: result.defects as Array<Record<string, unknown>>,
      crawlRunId: extra?.crawlRunId ?? null,
      internalLinksJson: extra?.internalLinks ?? [],
      h1Count: result.h1s.length,
      imagesWithoutAlt: result.imagesWithoutAlt,
      dataOrigin: result.dataOrigin,
    })
    .returning();
  return saved!;
}

/** Failures that will not succeed on retry (and must not keep spending). */
class PermanentJobError extends Error {}

interface HandlerContext {
  db: SignalDb;
  masterKey: string;
  job: JobRow;
}
type Handler = (ctx: HandlerContext) => Promise<{ result: Record<string, unknown>; actualCostCents: number }>;

async function loadProject(db: SignalDb, job: JobRow) {
  // Tenant comes from the job row, which was written by an authorised request; never from payload.
  const [project] = await db.select().from(projects).where(and(eq(projects.id, job.projectId), eq(projects.tenantId, job.tenantId)));
  if (!project) throw new PermanentJobError('Project no longer exists');
  return project;
}

export const JOB_HANDLERS: Record<string, Handler> = {
  async ai_visibility_probe({ db, masterKey, job }) {
    const project = await loadProject(db, job);
    const { query, engine } = job.payload as { query?: string; engine?: EngineId };
    if (!query || !engine || !ENGINE_CAPABILITIES[engine]) throw new PermanentJobError('Invalid probe payload');
    const obs = await executeVisibilityProbe({
      projectId: project.id,
      query,
      engine,
      market: project.market,
      language: project.language,
      brandName: project.name,
      brandAliases: project.brandAliases,
      brandDomains: [project.primaryDomain, ...project.additionalDomains],
      competitors: project.competitors,
      apiKeys: await resolveProviderKeys(db, masterKey, job.tenantId),
    });
    const saved = await persistObservation(db, job.tenantId, project.id, obs);
    return { result: { observationId: saved.id }, actualCostCents: obs.costCents };
  },

  async site_audit({ db, job }) {
    const project = await loadProject(db, job);
    const { url } = job.payload as { url?: string };
    if (!url) throw new PermanentJobError('Invalid audit payload');
    const result = await crawlLiveUrl(url);
    const saved = await persistAudit(db, job.tenantId, project.id, result);
    return { result: { auditId: saved.id, readinessScore: saved.readinessScore }, actualCostCents: 0 };
  },

  async site_crawl({ db, job }) {
    const project = await loadProject(db, job);
    const { seedUrl, maxPages } = job.payload as { seedUrl?: string; maxPages?: number };
    const target = seedUrl || `https://${project.primaryDomain}/`;
    const prior = await db
      .select({ url: pageAudits.url, contentHash: pageAudits.contentHash })
      .from(pageAudits)
      .where(and(eq(pageAudits.tenantId, job.tenantId), eq(pageAudits.projectId, project.id)));
    const crawl = await runMultiPageSiteCrawl({
      seedUrl: target,
      maxPages: Math.min(25, maxPages ?? 12),
      previousHashes: new Map(prior.map((p) => [p.url, p.contentHash])),
    });
    const runId = `crawl_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    await db.insert(crawlRuns).values({
      id: runId,
      tenantId: job.tenantId,
      projectId: project.id,
      seedUrl: target,
      status: 'completed',
      maxPages: Math.min(25, maxPages ?? 12),
      pagesDiscovered: crawl.pagesDiscovered,
      pagesCrawled: crawl.pagesCrawled,
      pagesUnchanged: crawl.pagesUnchanged,
      totalDefects: crawl.groupedIssues.reduce((s, i) => s + i.affectedCount, 0),
      orphanUrls: crawl.orphanUrls,
      robotsSummary: crawl.robots as unknown as Record<string, unknown>,
      groupedIssues: crawl.groupedIssues as unknown as Array<Record<string, unknown>>,
      avgReadinessScore: crawl.avgReadinessScore,
      dataOrigin: 'live_observed',
      finishedAt: new Date(),
    });
    for (const p of crawl.pages) {
      await persistAudit(db, job.tenantId, project.id, p, { crawlRunId: runId, internalLinks: p.internalLinks });
    }
    return { result: { crawlRunId: runId, pagesCrawled: crawl.pagesCrawled, groupedIssues: crawl.groupedIssues.length }, actualCostCents: 0 };
  },
};

export const JOB_TYPES = Object.keys(JOB_HANDLERS);

function isPermanent(err: unknown): boolean {
  if (err instanceof PermanentJobError || err instanceof ProviderUnavailableError) return true;
  const msg = err instanceof Error ? err.message : '';
  return /SSRF_BLOCKED|HTTP 40[0134]/.test(msg);
}

/** Runs a job this worker has already claimed, then settles it exactly once. */
export async function runClaimedJob(db: SignalDb, queue: DurableJobQueue, masterKey: string, job: JobRow, workerId: string): Promise<JobRow | null> {
  const handler = JOB_HANDLERS[job.type];
  if (!handler) return queue.fail(job.id, `No handler for job type ${job.type}`, { workerId, retryable: false });
  try {
    const { result, actualCostCents } = await handler({ db, masterKey, job });
    return await queue.complete(job.id, result, actualCostCents, workerId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return queue.fail(job.id, message, { workerId, retryable: !isPermanent(err) });
  }
}

/**
 * Bounded drain: enqueues due schedules, then processes jobs until the deadline or limit.
 * Safe to run concurrently from many workers / cron invocations.
 */
export async function drainQueue(opts: {
  db: SignalDb;
  masterKey: string;
  workerId: string;
  deadlineMs: number;
  maxJobs?: number;
}): Promise<{ schedulesEnqueued: number; processed: number; completed: number; failed: number }> {
  const queue = new DurableJobQueue(opts.db);
  const started = Date.now();
  const { enqueued } = await queue.enqueueDueSchedules();
  let processed = 0;
  let completed = 0;
  let failed = 0;
  while (Date.now() - started < opts.deadlineMs && processed < (opts.maxJobs ?? 25)) {
    const job = await queue.claimNext(opts.workerId, 120_000, JOB_TYPES);
    if (!job) break;
    const done = await runClaimedJob(opts.db, queue, opts.masterKey, job, opts.workerId);
    processed += 1;
    if (done?.status === 'completed') completed += 1;
    else if (done?.status === 'failed') failed += 1;
  }
  return { schedulesEnqueued: enqueued, processed, completed, failed };
}
