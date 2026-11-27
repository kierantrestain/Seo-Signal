import crypto from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import {
  and,
  approvals,
  auditLogs,
  contentDocuments,
  desc,
  encryptedSecrets,
  decryptSecret,
  encryptSecret,
  eq,
  experiments,
  exportTenantBackup,
  jobs,
  keywords,
  opportunities,
  pageAudits,
  projects,
  restoreTenantBackup,
  revenueEvents,
  strategyMemory,
  tenants,
  visibilityObservations,
  type SignalDb,
} from '@signal/db';
import {
  assertSafeOutboundUrl,
  checkProjectBudget,
  type EngineId,
  type TenantContext,
} from '@signal/contracts';
import { DurableJobQueue } from '@signal/jobs';
import { httpError, registerAuth, requirePermission } from './auth.js';
import {
  analyzeServerLogs,
  auditHtmlDocument,
  classifyKeywordIntent,
  clusterKeywordsDeterministically,
  crawlLiveUrl,
} from '@signal/search-infra';
import {
  ENGINE_CAPABILITIES,
  executeVisibilityProbe,
  summarizeVisibilityObservations,
} from '@signal/ai-visibility';
import {
  aggregateAnonymisedBenchmarks,
  buildProjectKnowledgeGraph,
  diagnoseCitationFailure,
  evaluateFactualFidelity,
  learnFromVerifiedOutcome,
  runPreApprovalOptimisationLoop,
  type StrategyRecord,
} from '@signal/intelligence';
import {
  auditAgentCommerceReadiness,
  computeLineDiff,
  generateEvidenceLedBrief,
  normalizeOvelioEvent,
  SIGNAL_WORKFORCE_AGENTS,
} from '@signal/content-execution';

declare module 'fastify' {
  interface FastifyRequest {
    rawBody?: string;
  }
}

export interface ApiServerOptions {
  db: SignalDb;
  /** AES-256-GCM key material for the credential vault. Required: there is no default. */
  masterKey: string;
  enableLogger?: boolean;
  /** Exact origins allowed to call the API with credentials. Same-origin (proxied) needs none. */
  allowedOrigins?: string[];
  secureCookies?: boolean;
  bootstrapToken?: string;
  onBootstrap?: (userId: string) => Promise<void>;
}

const WEBHOOK_TOLERANCE_MS = 5 * 60 * 1000;

export async function buildApiServer(options: ApiServerOptions): Promise<FastifyInstance> {
  const { db } = options;
  const masterKey = options.masterKey;
  if (!masterKey || masterKey.length < 32) {
    throw new Error('SIGNAL_MASTER_KEY must be provided and at least 32 characters');
  }
  const queue = new DurableJobQueue(db);

  const app = Fastify({
    logger: options.enableLogger ?? false,
    bodyLimit: 2 * 1024 * 1024,
  });

  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || (options.allowedOrigins ?? []).includes(origin)),
    credentials: true,
  });

  // Keep the exact request bytes so webhook signatures can be verified.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    req.rawBody = text;
    if (!text) return done(null, {});
    try {
      done(null, JSON.parse(text));
    } catch {
      done(httpError(400, 'Malformed JSON body'), undefined);
    }
  });
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' });

  await registerAuth(app, {
    db,
    secureCookies: options.secureCookies ?? false,
    bootstrapToken: options.bootstrapToken,
    onBootstrap: options.onBootstrap,
  });

  async function recordAudit(
    ctx: TenantContext,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata?: Record<string, unknown>,
  ) {
    await db.insert(auditLogs).values({
      id: `aud_${crypto.randomUUID().slice(0, 12)}`,
      tenantId: ctx.tenantId,
      actorId: ctx.userId,
      action,
      resourceType,
      resourceId,
      metadata: metadata ?? {},
    });
  }

  // Health & Licensing status
  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'signal-api',
    timestamp: new Date().toISOString(),
  }));

  app.get('/api/tenant', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, req.tenantCtx.tenantId));
    if (!tenant) return reply.code(404).send({ error: 'Tenant not found' });
    return {
      tenant: {
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        licenseTier: tenant.licenseTier,
        licenseKeyMasked: `${tenant.licenseKey.slice(0, 8)}••••${tenant.licenseKey.slice(-4)}`,
        whiteLabelBrand: tenant.whiteLabelBrand,
      },
      actor: req.tenantCtx,
    };
  });

  // 1. Projects (Agency Workspace + Onboarding)
  app.get('/api/projects', async (req) => {
    requirePermission(req, 'workspace:read');
    const rows = await db
      .select()
      .from(projects)
      .where(eq(projects.tenantId, req.tenantCtx.tenantId))
      .orderBy(desc(projects.createdAt));
    return { projects: rows };
  });

  app.post('/api/projects', async (req, reply) => {
    requirePermission(req, 'projects:manage');
    const body = req.body as {
      name?: string;
      primaryDomain?: string;
      brandAliases?: string[];
      competitors?: Array<{ name: string; domain: string }>;
      market?: string;
      language?: string;
      monthlyBudgetCents?: number;
      benchmarkOptIn?: boolean;
    };
    if (!body?.name || !body?.primaryDomain) {
      return reply.code(400).send({ error: 'name and primaryDomain are required' });
    }
    const id = `proj_${crypto.randomUUID().slice(0, 10)}`;
    const slug = body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + id.slice(-4);
    const [created] = await db
      .insert(projects)
      .values({
        id,
        tenantId: req.tenantCtx.tenantId,
        slug,
        name: body.name.trim(),
        primaryDomain: body.primaryDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''),
        brandAliases: body.brandAliases ?? [body.name.trim()],
        competitors: body.competitors ?? [],
        market: body.market ?? 'UK',
        language: body.language ?? 'en-GB',
        monthlyBudgetCents: body.monthlyBudgetCents ?? 40000,
        benchmarkOptIn: Boolean(body.benchmarkOptIn),
        dataOrigin: 'live_observed',
      })
      .returning();

    await recordAudit(req.tenantCtx, 'project.created', 'project', id, { domain: created?.primaryDomain });
    return reply.code(201).send({ project: created });
  });

  // Helper to verify project belongs to calling tenant
  async function getScopedProject(tenantId: string, projectId: string) {
    const [proj] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.tenantId, tenantId)));
    return proj ?? null;
  }

  // 2. Command Centre unified overview
  app.get('/api/projects/:projectId/overview', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const [kwRows, obsRows, auditRows, oppRows, expRows, apprRows, revRows, stratRows, jobRows] = await Promise.all([
      db.select().from(keywords).where(and(eq(keywords.tenantId, req.tenantCtx.tenantId), eq(keywords.projectId, projectId))),
      db
        .select()
        .from(visibilityObservations)
        .where(and(eq(visibilityObservations.tenantId, req.tenantCtx.tenantId), eq(visibilityObservations.projectId, projectId)))
        .orderBy(desc(visibilityObservations.observedAt)),
      db
        .select()
        .from(pageAudits)
        .where(and(eq(pageAudits.tenantId, req.tenantCtx.tenantId), eq(pageAudits.projectId, projectId)))
        .orderBy(desc(pageAudits.fetchedAt)),
      db
        .select()
        .from(opportunities)
        .where(and(eq(opportunities.tenantId, req.tenantCtx.tenantId), eq(opportunities.projectId, projectId)))
        .orderBy(desc(opportunities.priorityScore)),
      db.select().from(experiments).where(and(eq(experiments.tenantId, req.tenantCtx.tenantId), eq(experiments.projectId, projectId))),
      db.select().from(approvals).where(and(eq(approvals.tenantId, req.tenantCtx.tenantId), eq(approvals.projectId, projectId))),
      db.select().from(revenueEvents).where(and(eq(revenueEvents.tenantId, req.tenantCtx.tenantId), eq(revenueEvents.projectId, projectId))),
      db.select().from(strategyMemory).where(eq(strategyMemory.tenantId, req.tenantCtx.tenantId)),
      db.select().from(jobs).where(and(eq(jobs.tenantId, req.tenantCtx.tenantId), eq(jobs.projectId, projectId))),
    ]);

    const visibilitySummary = summarizeVisibilityObservations(
      obsRows.map((o) => ({
        engine: o.engine,
        mentioned: o.mentioned,
        cited: o.cited,
        recommended: o.recommended,
        sentimentScore: o.sentimentScore,
        costCents: o.costCents,
        citations: (o.citations as Array<{ normalizedDomain: string; belongsToBrand: boolean }>) ?? [],
      })),
    );

    const knowledgeGraph = buildProjectKnowledgeGraph({
      project: {
        id: project.id,
        name: project.name,
        primaryDomain: project.primaryDomain,
        competitors: project.competitors,
      },
      keywords: kwRows,
      observations: obsRows.map((o) => ({
        query: o.query,
        engine: o.engine,
        cited: o.cited,
        citations: (o.citations as Array<{ normalizedDomain: string; belongsToBrand: boolean; belongsToCompetitor: string | null }>) ?? [],
      })),
      revenueEvents: revRows,
    });

    const totalRevenueCents = revRows.reduce((s, r) => s + r.valueCents, 0);
    const avgReadiness =
      auditRows.length > 0 ? Math.round(auditRows.reduce((s, a) => s + a.readinessScore, 0) / auditRows.length) : 0;

    return {
      project,
      kpis: {
        mentionRatePct: Math.round(visibilitySummary.mentionRate.rate * 1000) / 10,
        citationRatePct: Math.round(visibilitySummary.citationRate.rate * 1000) / 10,
        mentionCI: visibilitySummary.mentionRate,
        citationCI: visibilitySummary.citationRate,
        avgReadinessScore: avgReadiness,
        openOpportunities: oppRows.filter((o) => o.status === 'open').length,
        pendingApprovals: apprRows.filter((a) => a.status === 'pending_approval').length,
        activeExperiments: expRows.length,
        attributedRevenueCents: totalRevenueCents,
        monthlySpendCents: project.monthlySpendCents,
        monthlyBudgetCents: project.monthlyBudgetCents,
      },
      visibilitySummary,
      keywordClusters: clusterKeywordsDeterministically(kwRows),
      keywords: kwRows,
      observations: obsRows,
      audits: auditRows,
      opportunities: oppRows,
      experiments: expRows,
      approvals: apprRows,
      revenueEvents: revRows,
      strategies: stratRows,
      jobs: jobRows,
      knowledgeGraph,
      workforce: SIGNAL_WORKFORCE_AGENTS,
      engines: Object.values(ENGINE_CAPABILITIES),
    };
  });

  // 3. SEO Intelligence: add keyword
  app.post('/api/projects/:projectId/keywords', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as {
      term?: string;
      cluster?: string;
      monthlyVolume?: number;
      difficulty?: number;
      currentRank?: number | null;
      targetUrl?: string;
    };
    if (!body?.term) return reply.code(400).send({ error: 'term is required' });

    const intent = classifyKeywordIntent(body.term, project.brandAliases);
    const id = `kw_${crypto.randomUUID().slice(0, 10)}`;
    const [created] = await db
      .insert(keywords)
      .values({
        id,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        term: body.term.trim(),
        cluster: body.cluster?.trim() || 'Uncategorized',
        intent,
        market: project.market,
        monthlyVolume: body.monthlyVolume ?? 250,
        difficulty: body.difficulty ?? 40,
        currentRank: body.currentRank ?? null,
        targetUrl: body.targetUrl ?? `https://${project.primaryDomain}/`,
        aiOverviewPresent: false,
        dataOrigin: 'live_observed',
      })
      .returning();

    return reply.code(201).send({ keyword: created });
  });

  // 4. Website Intelligence: Live URL Crawl or HTML Paste Audit (SSRF-protected)
  app.post('/api/projects/:projectId/audits', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { url?: string; html?: string };
    if (!body?.url) return reply.code(400).send({ error: 'url is required' });

    let safeUrl: string;
    try {
      safeUrl = assertSafeOutboundUrl(body.url);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : 'Unsafe URL' });
    }

    const result = body.html
      ? auditHtmlDocument({
          url: safeUrl,
          statusCode: 200,
          html: body.html,
          responseTimeMs: 120,
          dataOrigin: 'live_observed',
        })
      : await crawlLiveUrl(safeUrl);

    const id = `audit_${crypto.randomUUID().slice(0, 10)}`;
    const [saved] = await db
      .insert(pageAudits)
      .values({
        id,
        tenantId: req.tenantCtx.tenantId,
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
        dataOrigin: result.dataOrigin,
      })
      .returning();

    const commerce = body.html ? auditAgentCommerceReadiness(safeUrl, body.html) : null;
    await recordAudit(req.tenantCtx, 'audit.executed', 'page_audit', id, {
      url: safeUrl,
      readinessScore: result.readinessScore,
      defectCount: result.defects.length,
    });

    return reply.code(201).send({ audit: saved, agentCommerce: commerce });
  });

  // 5. Crawler Log Intelligence
  app.post('/api/projects/:projectId/crawler-logs/analyze', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { rawLogs?: string };
    if (!body?.rawLogs) return reply.code(400).send({ error: 'rawLogs is required' });
    const summary = analyzeServerLogs(body.rawLogs);
    return { summary };
  });

  // 6. AI Visibility Probe (Budget-checked + Deduplicated + Honest Provenance)
  app.post('/api/projects/:projectId/visibility/probe', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as {
      query?: string;
      engine?: EngineId;
      replayText?: string;
      idempotencyKey?: string;
    };
    if (!body?.query || !body?.engine) {
      return reply.code(400).send({ error: 'query and engine are required' });
    }

    const budget = checkProjectBudget({
      monthlyBudgetCents: project.monthlyBudgetCents,
      currentSpendCents: project.monthlySpendCents,
      estimatedOperationCents: 4,
    });
    if (!budget.allowed) {
      return reply.code(402).send({ error: `BUDGET_EXCEEDED: ${budget.reason}` });
    }

    const idemKey = body.idempotencyKey ?? `probe:${projectId}:${body.engine}:${body.query.toLowerCase()}:${new Date().toISOString().slice(0, 13)}`;
    const enq = await queue.enqueue({
      tenantId: req.tenantCtx.tenantId,
      projectId,
      type: 'ai_visibility_probe',
      idempotencyKey: idemKey,
      payload: { query: body.query, engine: body.engine },
      estimatedCostCents: 0,
    });

    const obs = await executeVisibilityProbe({
      projectId,
      query: body.query,
      engine: body.engine,
      market: project.market,
      language: project.language,
      brandName: project.name,
      brandAliases: project.brandAliases,
      brandDomains: [project.primaryDomain, ...project.additionalDomains],
      competitors: project.competitors,
      replayResponse: body.replayText ? { text: body.replayText, dataOrigin: 'live_observed' } : undefined,
    });

    const [saved] = await db
      .insert(visibilityObservations)
      .values({
        id: obs.id,
        tenantId: req.tenantCtx.tenantId,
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

    await queue.complete(enq.job.id, { observationId: obs.id }, obs.costCents);
    return reply.code(201).send({ observation: saved, deduplicated: enq.deduplicated });
  });

  // 7. Proprietary SIGNAL 10-Stage Optimisation Loop (Observe -> Diagnose -> Select -> Generate -> Simulate -> Validate -> Approve)
  app.post('/api/projects/:projectId/intelligence/run-loop', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as {
      query?: string;
      engine?: EngineId;
      intent?: string;
      targetUrl?: string;
      baselineText?: string;
      candidateText?: string;
      sourceEvidenceText?: string;
    };
    if (!body?.query || !body?.engine || !body?.candidateText) {
      return reply.code(400).send({ error: 'query, engine, and candidateText are required' });
    }

    const [obsRows, auditRows, stratRows] = await Promise.all([
      db.select().from(visibilityObservations).where(and(eq(visibilityObservations.tenantId, req.tenantCtx.tenantId), eq(visibilityObservations.projectId, projectId))),
      db.select().from(pageAudits).where(and(eq(pageAudits.tenantId, req.tenantCtx.tenantId), eq(pageAudits.projectId, projectId))),
      db.select().from(strategyMemory).where(eq(strategyMemory.tenantId, req.tenantCtx.tenantId)),
    ]);

    const mappedObs = obsRows.map((o) => ({
      id: o.id,
      projectId: o.projectId,
      query: o.query,
      engine: o.engine as EngineId,
      collectionMethod: o.collectionMethod as 'api_grounded',
      providerVersion: o.providerVersion,
      market: o.market,
      language: o.language,
      dataOrigin: o.dataOrigin as 'live_observed',
      observedAt: o.observedAt.toISOString(),
      rawResponseText: o.rawResponseText,
      brandDetection: o.brandDetection as never,
      citations: o.citations as never,
      costCents: o.costCents,
      tokensIn: o.tokensIn,
      tokensOut: o.tokensOut,
    }));

    const matchingAudit = auditRows.find((a) => !body.targetUrl || a.url === body.targetUrl);
    const diagnosis = diagnoseCitationFailure({
      query: body.query,
      engine: body.engine,
      observations: mappedObs,
      pageAudit: matchingAudit
        ? {
            url: matchingAudit.url,
            finalUrl: matchingAudit.finalUrl,
            statusCode: matchingAudit.statusCode,
            contentHash: matchingAudit.contentHash,
            fetchedAt: matchingAudit.fetchedAt.toISOString(),
            responseTimeMs: matchingAudit.responseTimeMs,
            dataOrigin: matchingAudit.dataOrigin as 'live_observed',
            title: matchingAudit.title,
            metaDescription: matchingAudit.metaDescription,
            canonicalUrl: matchingAudit.canonicalUrl,
            metaRobots: matchingAudit.metaRobots,
            h1s: [],
            wordCount: matchingAudit.wordCount,
            internalLinksCount: 0,
            externalLinksCount: 0,
            imagesWithoutAlt: 0,
            structuredDataTypes: matchingAudit.structuredDataTypes,
            defects: matchingAudit.defects as never,
            readinessScore: matchingAudit.readinessScore,
          }
        : null,
    });

    const strategies: StrategyRecord[] = stratRows.map((s) => ({
      id: s.id,
      strategyKey: s.strategyKey,
      version: s.version,
      name: s.name,
      description: s.description,
      applicableEngines: s.applicableEngines,
      applicableIntents: s.applicableIntents,
      successes: s.successes,
      failures: s.failures,
      avgLift: s.avgLift,
      avgCostCents: s.avgCostCents,
      confidence: s.confidence,
      limitations: s.limitations,
      status: s.status as StrategyRecord['status'],
      expiresAt: s.expiresAt ? s.expiresAt.toISOString() : null,
    }));

    const loopId = `loop_${crypto.randomUUID().slice(0, 10)}`;
    const trace = runPreApprovalOptimisationLoop({
      loopId,
      query: body.query,
      engine: body.engine,
      intent: body.intent ?? 'commercial',
      brandName: project.name,
      diagnosis,
      strategies,
      baselineDoc: {
        id: 'baseline',
        domain: project.primaryDomain,
        isBrand: true,
        title: body.query,
        bodyText: body.baselineText ?? `Contact ${project.name} for information.`,
      },
      candidateDoc: {
        id: 'candidate',
        domain: project.primaryDomain,
        isBrand: true,
        title: body.query,
        bodyText: body.candidateText,
      },
      competitorDocs: project.competitors.map((c, i) => ({
        id: `comp_${i}`,
        domain: c.domain,
        isBrand: false,
        title: `${c.name} ${body.query}`,
        bodyText: `${c.name} provides guidance on ${body.query} for ${project.market} customers.`,
      })),
      sourceEvidenceText: body.sourceEvidenceText ?? body.candidateText,
    });

    let approvalId: string | null = null;
    if (trace.readyForApproval) {
      approvalId = `appr_${crypto.randomUUID().slice(0, 10)}`;
      await db.insert(approvals).values({
        id: approvalId,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        entityType: 'experiment_launch',
        entityId: loopId,
        title: `Execute "${trace.selectedStrategy.selected.name}" for "${body.query}"`,
        summary: `Simulated lift ${(trace.simulation.predictedRelativeLift * 100).toFixed(1)}% (dataOrigin=simulated); Factual Fidelity Gate ${trace.factualGate.score}/100.`,
        beforeSnapshot: { baselineText: body.baselineText ?? '' },
        afterSnapshot: { candidateText: body.candidateText, strategyKey: trace.selectedStrategy.selected.strategyKey },
        status: 'pending_approval',
        requestedBy: `user:${req.tenantCtx.userId}`,
      });
    }

    return reply.code(201).send({ trace, approvalId });
  });

  // 8. Content Studio Documents + Diff + Brief + Factual Gate
  app.get('/api/projects/:projectId/content', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const docs = await db
      .select()
      .from(contentDocuments)
      .where(and(eq(contentDocuments.tenantId, req.tenantCtx.tenantId), eq(contentDocuments.projectId, projectId)))
      .orderBy(desc(contentDocuments.updatedAt));

    return {
      documents: docs.map((d) => ({
        ...d,
        diff: d.previousBodyMarkdown ? computeLineDiff(d.previousBodyMarkdown, d.bodyMarkdown) : [],
      })),
    };
  });

  app.post('/api/projects/:projectId/content', async (req, reply) => {
    requirePermission(req, 'content:write');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as {
      title?: string;
      targetUrl?: string;
      targetQuery?: string;
      bodyMarkdown?: string;
      sourceEvidenceText?: string;
    };
    if (!body?.title || !body?.targetQuery || !body?.bodyMarkdown) {
      return reply.code(400).send({ error: 'title, targetQuery, and bodyMarkdown are required' });
    }

    const factualGate = evaluateFactualFidelity({
      candidateText: body.bodyMarkdown,
      sourceEvidenceText: body.sourceEvidenceText ?? body.bodyMarkdown,
      brandName: project.name,
    });
    const brief = generateEvidenceLedBrief({
      targetQuery: body.targetQuery,
      targetUrl: body.targetUrl ?? `https://${project.primaryDomain}/`,
      intent: classifyKeywordIntent(body.targetQuery, project.brandAliases),
      brandName: project.name,
      competitorDomains: project.competitors.map((c) => c.domain),
    });

    const id = `doc_${crypto.randomUUID().slice(0, 10)}`;
    const [created] = await db
      .insert(contentDocuments)
      .values({
        id,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        title: body.title,
        targetUrl: body.targetUrl ?? `https://${project.primaryDomain}/`,
        targetQuery: body.targetQuery,
        bodyMarkdown: body.bodyMarkdown,
        briefJson: brief as unknown as Record<string, unknown>,
        factualGateReport: factualGate as unknown as Record<string, unknown>,
        status: factualGate.passed ? 'pending_approval' : 'draft',
      })
      .returning();

    return reply.code(201).send({ document: created, factualGate, brief });
  });

  // 9. Approvals & Controlled Rollback + Strategy Learning (Stages 7-10)
  app.post('/api/approvals/:approvalId/decide', async (req, reply) => {
    requirePermission(req, 'content:approve');
    const { approvalId } = req.params as { approvalId: string };
    const body = req.body as { decision?: 'approved' | 'rejected' | 'rolled_back'; notes?: string };
    if (!body?.decision) return reply.code(400).send({ error: 'decision is required' });

    const [existing] = await db
      .select()
      .from(approvals)
      .where(and(eq(approvals.id, approvalId), eq(approvals.tenantId, req.tenantCtx.tenantId)));
    if (!existing) return reply.code(404).send({ error: 'Approval not found' });

    // Approval is bound to the exact version that was reviewed. Without a configured publishing
    // connector nothing is executed, and the response says so rather than claiming publication.
    let publishResult: { published: false; executionStatus: 'awaiting_connector'; message: string } | null = null;
    if (body.decision === 'approved' && existing.entityType === 'content_publish') {
      const [doc] = await db
        .select()
        .from(contentDocuments)
        .where(and(eq(contentDocuments.id, existing.entityId), eq(contentDocuments.tenantId, req.tenantCtx.tenantId)));
      if (doc) {
        await db
          .update(contentDocuments)
          .set({ status: 'approved', updatedAt: new Date() })
          .where(eq(contentDocuments.id, doc.id));
        publishResult = {
          published: false,
          executionStatus: 'awaiting_connector',
          message: `Approved version ${doc.version}. Connect WordPress, GitHub or a signed webhook in Integrations to publish it.`,
        };
      }
    }

    if (body.decision === 'rolled_back' && existing.entityType === 'content_publish') {
      const [doc] = await db
        .select()
        .from(contentDocuments)
        .where(and(eq(contentDocuments.id, existing.entityId), eq(contentDocuments.tenantId, req.tenantCtx.tenantId)));
      if (doc && doc.previousBodyMarkdown) {
        await db
          .update(contentDocuments)
          .set({
            bodyMarkdown: doc.previousBodyMarkdown,
            status: 'rolled_back',
            version: doc.version + 1,
            updatedAt: new Date(),
          })
          .where(eq(contentDocuments.id, doc.id));
      }
    }

    const [updated] = await db
      .update(approvals)
      .set({
        status: body.decision,
        decidedBy: req.tenantCtx.userId,
        decisionNotes: body.notes ?? '',
        decidedAt: new Date(),
      })
      .where(eq(approvals.id, approvalId))
      .returning();

    await recordAudit(req.tenantCtx, `approval.${body.decision}`, 'approval', approvalId, { notes: body.notes });
    return { approval: updated, publishResult };
  });

  // Record verified live outcome into Strategy Memory (Stage 10: Learn)
  app.post('/api/strategies/:strategyId/learn', async (req, reply) => {
    requirePermission(req, 'content:approve');
    const { strategyId } = req.params as { strategyId: string };
    const body = req.body as { verifiedLiveLift: number; actualCostCents: number; succeeded: boolean };

    const [row] = await db
      .select()
      .from(strategyMemory)
      .where(and(eq(strategyMemory.id, strategyId), eq(strategyMemory.tenantId, req.tenantCtx.tenantId)));
    if (!row) return reply.code(404).send({ error: 'Strategy not found' });

    const next = learnFromVerifiedOutcome(
      {
        ...row,
        status: row.status as StrategyRecord['status'],
        expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
      },
      body,
    );

    const [updated] = await db
      .update(strategyMemory)
      .set({
        version: next.version,
        successes: next.successes,
        failures: next.failures,
        avgLift: next.avgLift,
        avgCostCents: next.avgCostCents,
        confidence: next.confidence,
        updatedAt: new Date(),
      })
      .where(eq(strategyMemory.id, strategyId))
      .returning();

    await recordAudit(req.tenantCtx, 'strategy.learned', 'strategy_memory', strategyId, {
      version: next.version,
      verifiedLiveLift: body.verifiedLiveLift,
    });
    return { strategy: updated };
  });

  // Opt-in Benchmarking Network endpoint
  app.get('/api/benchmarks/network', async (req) => {
    requirePermission(req, 'workspace:read');
    const allProjects = await db.select().from(projects);
    const optInTenants = new Set(allProjects.filter((p) => p.benchmarkOptIn).map((p) => p.tenantId));
    const allStrategies = await db.select().from(strategyMemory);

    const priors = aggregateAnonymisedBenchmarks(
      allStrategies.map((s) => ({
        tenantId: s.tenantId,
        benchmarkOptIn: optInTenants.has(s.tenantId),
        strategyKey: s.strategyKey,
        successes: s.successes,
        failures: s.failures,
        avgLift: s.avgLift,
        avgCostCents: s.avgCostCents,
      })),
      5,
    );
    return {
      minKThreshold: 5,
      optedInTenantCount: optInTenants.size,
      priors,
      privacyGuarantee: 'No domain, brand, URL, or query identifiers are shared. Priors emit only when k >= 5 opted-in tenants contribute.',
    };
  });

  // 10. OVELIO CRM Revenue Webhook Adapter
  type OvelioEventBody = {
    externalRef: string;
    eventType: 'referral' | 'enquiry' | 'qualified_lead' | 'conversion';
    referrer?: string;
    landingUrl: string;
    valuePence: number;
  };
  const OVELIO_EVENT_TYPES = new Set(['referral', 'enquiry', 'qualified_lead', 'conversion']);

  /** Validates, normalises and idempotently stores one OVELIO revenue event (dedup on externalRef). */
  async function ingestOvelioEvent(tenantId: string, projectId: string, raw: unknown) {
    const body = (raw ?? {}) as Partial<OvelioEventBody>;
    if (
      typeof body.externalRef !== 'string' || !body.externalRef ||
      !OVELIO_EVENT_TYPES.has(String(body.eventType)) ||
      typeof body.landingUrl !== 'string' ||
      !Number.isFinite(body.valuePence) || (body.valuePence as number) < 0
    ) {
      throw httpError(400, 'externalRef, eventType, landingUrl and a non-negative valuePence are required');
    }
    const [dupe] = await db
      .select()
      .from(revenueEvents)
      .where(and(eq(revenueEvents.tenantId, tenantId), eq(revenueEvents.projectId, projectId), eq(revenueEvents.externalRef, body.externalRef)));
    if (dupe) return { revenueEvent: dupe, duplicate: true };
    const norm = normalizeOvelioEvent(body as OvelioEventBody);
    const [created] = await db
      .insert(revenueEvents)
      .values({
        id: `rev_${crypto.randomUUID().slice(0, 10)}`,
        tenantId,
        projectId,
        sourceChannel: norm.sourceChannel,
        crmAdapter: norm.crmAdapter,
        externalRef: norm.externalRef,
        landingUrl: norm.landingUrl,
        eventType: norm.eventType,
        valueCents: norm.valueCents,
        dataOrigin: 'live_observed',
        occurredAt: norm.occurredAt,
      })
      .returning();
    return { revenueEvent: created, duplicate: false };
  }

  const ovelioSecretName = (projectId: string) => `webhook_signing_secret:${projectId}`;

  // Authenticated manual import (admins), e.g. backfills.
  app.post('/api/projects/:projectId/integrations/ovelio/events', async (req, reply) => {
    requirePermission(req, 'integrations:manage');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const result = await ingestOvelioEvent(req.tenantCtx.tenantId, projectId, req.body);
    return reply.code(result.duplicate ? 200 : 201).send(result);
  });

  // Rotates the per-project webhook signing secret. Returned once; stored encrypted.
  app.post('/api/projects/:projectId/integrations/ovelio/webhook-secret', async (req, reply) => {
    requirePermission(req, 'integrations:manage');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const secret = `whsec_${crypto.randomBytes(32).toString('base64url')}`;
    const enc = encryptSecret(secret, masterKey);
    await db
      .insert(encryptedSecrets)
      .values({
        id: `sec_${crypto.randomUUID().slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        provider: 'ovelio',
        keyName: ovelioSecretName(projectId),
        ...enc,
      })
      .onConflictDoUpdate({
        target: [encryptedSecrets.tenantId, encryptedSecrets.provider, encryptedSecrets.keyName],
        set: { ...enc, updatedAt: new Date() },
      });
    await recordAudit(req.tenantCtx, 'webhook_secret.rotated', 'project', projectId, { provider: 'ovelio' });
    return reply.code(201).send({
      signingSecret: secret,
      endpoint: `/api/webhooks/ovelio/${projectId}`,
      signature: 'x-signal-signature: sha256=HMAC_SHA256(secret, `${x-signal-timestamp}.${rawBody}`) (hex); timestamp in unix ms, ±5 min',
      notice: 'Store this secret now. It will not be shown again.',
    });
  });

  // Public, signature-authenticated webhook. Tenant is derived from the project, never the caller.
  app.post('/api/webhooks/ovelio/:projectId', { config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const { projectId } = req.params as { projectId: string };
    const reject = () => reply.code(401).send({ error: 'Invalid webhook signature' });
    const ts = Number(req.headers['x-signal-timestamp']);
    const sig = String(req.headers['x-signal-signature'] ?? '');
    if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > WEBHOOK_TOLERANCE_MS || !sig.startsWith('sha256=')) return reject();
    const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
    if (!project) return reject();
    const [stored] = await db
      .select()
      .from(encryptedSecrets)
      .where(and(eq(encryptedSecrets.tenantId, project.tenantId), eq(encryptedSecrets.provider, 'ovelio'), eq(encryptedSecrets.keyName, ovelioSecretName(projectId))));
    if (!stored) return reject();
    const secret = decryptSecret(stored, masterKey);
    const expected = crypto.createHmac('sha256', secret).update(`${ts}.${req.rawBody ?? ''}`).digest();
    const provided = Buffer.from(sig.slice(7), 'hex');
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) return reject();
    const result = await ingestOvelioEvent(project.tenantId, projectId, req.body);
    return reply.code(result.duplicate ? 200 : 201).send({ accepted: true, duplicate: result.duplicate, id: result.revenueEvent?.id });
  });

  // 11. Encrypted Credentials Vault (never returns plaintext)
  app.post('/api/secrets', async (req, reply) => {
    requirePermission(req, 'integrations:manage');
    const body = req.body as { provider?: string; keyName?: string; value?: string; projectId?: string };
    if (!body?.provider || !body?.keyName || !body?.value) {
      return reply.code(400).send({ error: 'provider, keyName, and value are required' });
    }
    if (body.projectId && !(await getScopedProject(req.tenantCtx.tenantId, body.projectId))) {
      return reply.code(404).send({ error: 'Project not found' });
    }
    const enc = encryptSecret(body.value, masterKey);
    const id = `sec_${crypto.randomUUID().slice(0, 10)}`;
    await db
      .insert(encryptedSecrets)
      .values({
        id,
        tenantId: req.tenantCtx.tenantId,
        projectId: body.projectId ?? null,
        provider: body.provider,
        keyName: body.keyName,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        authTag: enc.authTag,
      })
      .onConflictDoUpdate({
        target: [encryptedSecrets.tenantId, encryptedSecrets.provider, encryptedSecrets.keyName],
        set: { ciphertext: enc.ciphertext, iv: enc.iv, authTag: enc.authTag, updatedAt: new Date() },
      });

    await recordAudit(req.tenantCtx, 'secret.stored', 'encrypted_secret', `${body.provider}:${body.keyName}`);
    return reply.code(201).send({ stored: true, provider: body.provider, keyName: body.keyName });
  });

  app.get('/api/secrets', async (req) => {
    requirePermission(req, 'integrations:manage');
    const rows = await db
      .select({
        id: encryptedSecrets.id,
        provider: encryptedSecrets.provider,
        keyName: encryptedSecrets.keyName,
        updatedAt: encryptedSecrets.updatedAt,
      })
      .from(encryptedSecrets)
      .where(eq(encryptedSecrets.tenantId, req.tenantCtx.tenantId));
    return { secrets: rows };
  });

  // 12. Tenant Backup & Restore
  app.get('/api/admin/backup', async (req) => {
    requirePermission(req, 'tenant:admin');
    const bundle = await exportTenantBackup(db, req.tenantCtx.tenantId);
    return bundle;
  });

  app.post('/api/admin/restore', async (req, reply) => {
    requirePermission(req, 'tenant:admin');
    const bundle = req.body as Parameters<typeof restoreTenantBackup>[1];
    try {
      await restoreTenantBackup(db, bundle, req.tenantCtx.tenantId);
      await recordAudit(req.tenantCtx, 'tenant.restored', 'tenant', req.tenantCtx.tenantId);
      return { restored: true, tenantId: req.tenantCtx.tenantId };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : 'Restore failed' });
    }
  });

  // 13. Audit Trail
  app.get('/api/audit-logs', async (req) => {
    requirePermission(req, 'members:manage');
    const rows = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.tenantId, req.tenantCtx.tenantId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);
    return { auditLogs: rows };
  });

  return app;
}
