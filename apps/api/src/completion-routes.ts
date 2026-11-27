import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  and,
  approvals,
  automationTasks,
  backlinks,
  contentDocuments,
  crawlerLogEvents,
  crawlRuns,
  decryptSecret,
  desc,
  encryptedSecrets,
  eq,
  experiments,
  generatedReports,
  keywords,
  opportunities,
  pageAudits,
  projects,
  prompts,
  publishConnectors,
  rankSnapshots,
  revenueEvents,
  savedViews,
  tenants,
  visibilityObservations,
  type SignalDb,
} from '@signal/db';
import {
  assertSafeOutboundUrl,
  type EngineId,
  type PageAuditResult,
  type TenantContext,
  type VisibilityObservation,
} from '@signal/contracts';
import {
  analyzeServerLogs,
  auditHtmlDocument,
  classifyKeywordIntent,
  computeContentGaps,
  crawlLiveUrl,
  DataForSeoClient,
  fetchBingWebmasterQueries,
  fetchGa4SearchTraffic,
  fetchGoogleBusinessProfileMetrics,
  fetchGoogleSearchConsoleQueries,
  fetchLighthouseMetrics,
  importBacklinksFromCsv,
  importKeywordsFromCsv,
  runMultiPageSiteCrawl,
  SearchProviderUnavailableError,
} from '@signal/search-infra';
import {
  generateOpportunitiesFromEvidence,
  runAdaptiveVsFixedBenchmark,
  evaluateFactualFidelity,
} from '@signal/intelligence';
import {
  buildCsvExport,
  buildWhiteLabelHtmlReport,
  EXECUTABLE_WORKFORCE,
  executeSpecialistTask,
  publishViaConnector,
  rollbackViaConnector,
  type ConnectorKind,
  type PublishConnectorConfig,
  type SpecialistAgentId,
} from '@signal/content-execution';
import { requirePermission } from './auth.js';
import { persistAudit, resolveProviderKeys } from './job-runtime.js';

export interface CompletionRouteDeps {
  db: SignalDb;
  masterKey: string;
  recordAudit: (
    ctx: TenantContext,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata?: Record<string, unknown>,
  ) => Promise<void>;
}

const ALL_INTEGRATIONS = [
  { provider: 'openai', name: 'OpenAI (ChatGPT Search)', category: 'ai_visibility', keyName: 'api_key', howTo: 'Paste your OpenAI API key (sk-...) for grounded ChatGPT Search monitoring.' },
  { provider: 'perplexity', name: 'Perplexity Sonar', category: 'ai_visibility', keyName: 'api_key', howTo: 'Paste your Perplexity Sonar API key (pplx-...).' },
  { provider: 'google', name: 'Google Gemini & PageSpeed', category: 'ai_visibility', keyName: 'api_key', howTo: 'Paste your Google AI Studio / PageSpeed API key for Gemini Search Grounding & Lighthouse.' },
  { provider: 'anthropic', name: 'Anthropic Claude', category: 'ai_visibility', keyName: 'api_key', howTo: 'Paste your Anthropic API key (sk-ant-...) for Claude Web Search monitoring.' },
  { provider: 'xai', name: 'xAI Grok Search', category: 'ai_visibility', keyName: 'api_key', howTo: 'Paste your xAI API key for Grok live search visibility.' },
  { provider: 'dataforseo', name: 'DataForSEO (Keywords, SERP, AI Overviews, Backlinks)', category: 'search_intelligence', keyName: 'api_key', howTo: 'Store "login:password" for DataForSEO v3 keyword volumes, SERP rank tracking, AI Overviews, AI Mode, Copilot, and backlinks.' },
  { provider: 'gsc', name: 'Google Search Console', category: 'first_party', keyName: 'oauth_token', howTo: 'Store a Search Console OAuth bearer token (or import GSC CSV exports).' },
  { provider: 'ga4', name: 'Google Analytics 4', category: 'first_party', keyName: 'oauth_token', howTo: 'Store a GA4 Data API OAuth bearer token for organic & AI referral conversion sync.' },
  { provider: 'bing_webmaster', name: 'Bing Webmaster Tools', category: 'first_party', keyName: 'api_key', howTo: 'Store your Bing Webmaster API key for Bing query & crawl telemetry.' },
  { provider: 'gbp', name: 'Google Business Profile', category: 'first_party', keyName: 'oauth_token', howTo: 'Store a GBP Performance API OAuth token for local search impressions & calls.' },
  { provider: 'wordpress', name: 'WordPress REST Publishing', category: 'publishing', keyName: 'api_key', howTo: 'Store "username:application_password" for verified WordPress publish & rollback.' },
  { provider: 'github', name: 'GitHub Pull Request Publishing', category: 'publishing', keyName: 'api_key', howTo: 'Store a fine-grained GitHub PAT with contents & pull_requests write access.' },
  { provider: 'webhook', name: 'Authenticated CMS Webhook', category: 'publishing', keyName: 'signing_secret', howTo: 'Store a shared HMAC-SHA256 signing secret for verified CMS webhook publishing.' },
] as const;

export function registerCompletionRoutes(app: FastifyInstance, deps: CompletionRouteDeps): void {
  const { db, masterKey, recordAudit } = deps;

  async function getScopedProject(tenantId: string, projectId: string) {
    const [proj] = await db
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.tenantId, tenantId)));
    return proj ?? null;
  }

  async function resolveSecretValue(tenantId: string, provider: string, keyName = 'api_key'): Promise<string | undefined> {
    const [row] = await db
      .select()
      .from(encryptedSecrets)
      .where(
        and(
          eq(encryptedSecrets.tenantId, tenantId),
          eq(encryptedSecrets.provider, provider),
          eq(encryptedSecrets.keyName, keyName),
        ),
      );
    if (!row) return undefined;
    try {
      return decryptSecret(row, masterKey);
    } catch {
      return undefined;
    }
  }

  // 1. Integration Centre status across all 13 providers
  app.get('/api/integrations/status', async (req) => {
    requirePermission(req, 'workspace:read');
    const stored = await db
      .select({
        provider: encryptedSecrets.provider,
        keyName: encryptedSecrets.keyName,
        updatedAt: encryptedSecrets.updatedAt,
      })
      .from(encryptedSecrets)
      .where(eq(encryptedSecrets.tenantId, req.tenantCtx.tenantId));

    const storedMap = new Map(stored.map((s) => [`${s.provider}:${s.keyName}`, s.updatedAt]));
    return {
      integrations: ALL_INTEGRATIONS.map((item) => {
        const updatedAt =
          storedMap.get(`${item.provider}:${item.keyName}`) ?? storedMap.get(`${item.provider}:api_key`) ?? null;
        return {
          ...item,
          configured: Boolean(updatedAt),
          updatedAt,
        };
      }),
    };
  });

  // 2. Search Intelligence: DataForSEO Keyword Explorer, SERP, Domain Explorer, Backlinks & Content Gaps
  app.post('/api/projects/:projectId/research/keywords', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { seed?: string; limit?: number };
    if (!body?.seed?.trim()) return reply.code(400).send({ error: 'seed keyword is required' });

    const keys = await resolveProviderKeys(db, masterKey, req.tenantCtx.tenantId);
    try {
      const client = new DataForSeoClient(keys.dataforseo);
      const res = await client.exploreKeywords({
        seeds: [body.seed.trim()],
        market: project.market,
        language: project.language,
        brandAliases: project.brandAliases,
        limit: body.limit ?? 25,
      });

      let inserted = 0;
      for (const kw of res.keywords) {
        const id = `kw_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
        const r = await db
          .insert(keywords)
          .values({
            id,
            tenantId: req.tenantCtx.tenantId,
            projectId,
            term: kw.term,
            cluster: body.seed.trim(),
            intent: kw.intent,
            market: project.market,
            monthlyVolume: kw.monthlyVolume,
            difficulty: kw.difficulty,
            cpcPence: kw.cpcPence,
            source: 'dataforseo',
            dataOrigin: 'live_observed',
          })
          .onConflictDoNothing()
          .returning();
        if (r.length > 0) inserted += 1;
      }

      await recordAudit(req.tenantCtx, 'research.keywords', 'project', projectId, {
        seed: body.seed,
        found: res.keywords.length,
        inserted,
        costCents: res.costCents,
      });
      return { keywords: res.keywords, inserted, costCents: res.costCents };
    } catch (err) {
      if (err instanceof SearchProviderUnavailableError) {
        return reply.code(424).send({ code: err.code, error: err.message, remediation: err.remediation });
      }
      throw err;
    }
  });

  app.post('/api/projects/:projectId/research/serp', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { term?: string; engine?: 'google' | 'bing' };
    if (!body?.term?.trim()) return reply.code(400).send({ error: 'term is required' });

    const keys = await resolveProviderKeys(db, masterKey, req.tenantCtx.tenantId);
    try {
      const client = new DataForSeoClient(keys.dataforseo);
      const serp = await client.analyzeSerp({
        term: body.term.trim(),
        market: project.market,
        language: project.language,
        brandDomains: [project.primaryDomain, ...project.additionalDomains],
        engine: body.engine ?? 'google',
      });

      const snapId = `rs_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      await db.insert(rankSnapshots).values({
        id: snapId,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        term: serp.term,
        engine: body.engine === 'bing' ? 'bing_organic' : 'google_organic',
        market: serp.market,
        rank: serp.brandRank,
        rankedUrl: serp.brandUrl,
        aiOverviewPresent: serp.aiOverviewPresent,
        serpFeatures: serp.serpFeatures,
        topResults: serp.organicResults as unknown as Array<Record<string, unknown>>,
        dataOrigin: 'live_observed',
      });

      return { snapshotId: snapId, serp };
    } catch (err) {
      if (err instanceof SearchProviderUnavailableError) {
        return reply.code(424).send({ code: err.code, error: err.message, remediation: err.remediation });
      }
      throw err;
    }
  });

  app.post('/api/projects/:projectId/research/domain', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { domain?: string };
    const targetDomain = body?.domain?.trim() || project.primaryDomain;
    const keys = await resolveProviderKeys(db, masterKey, req.tenantCtx.tenantId);
    try {
      const client = new DataForSeoClient(keys.dataforseo);
      const result = await client.exploreDomain({
        domain: targetDomain,
        market: project.market,
        language: project.language,
      });
      return { domainExplorer: result };
    } catch (err) {
      if (err instanceof SearchProviderUnavailableError) {
        return reply.code(424).send({ code: err.code, error: err.message, remediation: err.remediation });
      }
      throw err;
    }
  });

  app.post('/api/projects/:projectId/research/backlinks', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { domain?: string; limit?: number };
    const targetDomain = body?.domain?.trim() || project.primaryDomain;
    const keys = await resolveProviderKeys(db, masterKey, req.tenantCtx.tenantId);
    try {
      const client = new DataForSeoClient(keys.dataforseo);
      const res = await client.fetchBacklinks({ domain: targetDomain, limit: body?.limit ?? 30 });
      for (const b of res.backlinks) {
        await db.insert(backlinks).values({
          id: `bl_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
          tenantId: req.tenantCtx.tenantId,
          projectId,
          sourceDomain: b.sourceDomain,
          sourceUrl: b.sourceUrl,
          targetUrl: b.targetUrl,
          anchorText: b.anchorText,
          domainRank: b.domainRank,
          isDofollow: b.isDofollow,
          isLost: b.isLost,
          dataOrigin: 'live_observed',
        });
      }
      return { backlinks: res.backlinks, costCents: res.costCents };
    } catch (err) {
      if (err instanceof SearchProviderUnavailableError) {
        return reply.code(424).send({ code: err.code, error: err.message, remediation: err.remediation });
      }
      throw err;
    }
  });

  app.get('/api/projects/:projectId/research/summary', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const [snaps, blRows, kwRows] = await Promise.all([
      db.select().from(rankSnapshots).where(and(eq(rankSnapshots.tenantId, req.tenantCtx.tenantId), eq(rankSnapshots.projectId, projectId))).orderBy(desc(rankSnapshots.observedAt)).limit(100),
      db.select().from(backlinks).where(and(eq(backlinks.tenantId, req.tenantCtx.tenantId), eq(backlinks.projectId, projectId))).limit(100),
      db.select().from(keywords).where(and(eq(keywords.tenantId, req.tenantCtx.tenantId), eq(keywords.projectId, projectId))),
    ]);

    const kwMap = new Map(kwRows.map((k) => [k.term.toLowerCase(), k]));
    const contentGaps = computeContentGaps({
      brandDomains: [project.primaryDomain, ...project.additionalDomains],
      competitorDomains: project.competitors.map((c) => c.domain),
      serpSnapshots: snaps.map((s) => {
        const kw = kwMap.get(s.term.toLowerCase());
        return {
          term: s.term,
          monthlyVolume: kw?.monthlyVolume ?? null,
          difficulty: kw?.difficulty ?? null,
          brandRank: s.rank,
          topResults: (s.topResults as Array<{ domain?: string; rank?: number }>).map((r, i) => ({
            domain: String(r.domain ?? ''),
            rank: Number(r.rank ?? i + 1),
          })),
        };
      }),
    });

    return { rankSnapshots: snaps, backlinks: blRows, contentGaps };
  });

  // 3. RFC-4180 CSV Import (Keywords or Backlinks — keeps unknowns strictly NULL)
  app.post('/api/projects/:projectId/import/csv', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { kind?: 'keywords' | 'backlinks'; csv?: string };
    if (!body?.csv?.trim() || (body.kind !== 'keywords' && body.kind !== 'backlinks')) {
      return reply.code(400).send({ error: 'kind ("keywords" | "backlinks") and csv are required' });
    }

    if (body.kind === 'keywords') {
      const parsed = importKeywordsFromCsv(body.csv, project.brandAliases);
      let imported = 0;
      for (const k of parsed) {
        const r = await db
          .insert(keywords)
          .values({
            id: `kw_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
            tenantId: req.tenantCtx.tenantId,
            projectId,
            term: k.term,
            cluster: k.cluster,
            intent: k.intent,
            market: project.market,
            monthlyVolume: k.monthlyVolume,
            difficulty: k.difficulty,
            currentRank: k.currentRank,
            cpcPence: k.cpcPence,
            targetUrl: k.targetUrl,
            source: 'csv_import',
            dataOrigin: 'imported',
          })
          .onConflictDoNothing()
          .returning();
        if (r.length > 0) imported += 1;
      }
      await recordAudit(req.tenantCtx, 'csv.import_keywords', 'project', projectId, { rows: parsed.length, imported });
      return reply.code(201).send({ kind: 'keywords', parsed: parsed.length, imported });
    }

    const parsedBl = importBacklinksFromCsv(body.csv);
    for (const b of parsedBl) {
      await db.insert(backlinks).values({
        id: `bl_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        sourceDomain: b.sourceDomain,
        sourceUrl: b.sourceUrl,
        targetUrl: b.targetUrl,
        anchorText: b.anchorText,
        domainRank: b.domainRank,
        isDofollow: b.isDofollow,
        dataOrigin: 'imported',
      });
    }
    await recordAudit(req.tenantCtx, 'csv.import_backlinks', 'project', projectId, { imported: parsedBl.length });
    return reply.code(201).send({ kind: 'backlinks', parsed: parsedBl.length, imported: parsedBl.length });
  });

  // 4. First-Party Search & Analytics Sync (GSC, GA4, Bing Webmaster, GBP)
  app.post('/api/projects/:projectId/integrations/first-party/sync', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as {
      provider?: 'gsc' | 'ga4' | 'bing_webmaster' | 'gbp';
      siteUrl?: string;
      propertyId?: string;
      locationId?: string;
      startDate?: string;
      endDate?: string;
    };
    const siteUrl = body?.siteUrl || `https://${project.primaryDomain}/`;
    const endDate = body?.endDate || new Date().toISOString().slice(0, 10);
    const startDate = body?.startDate || new Date(Date.now() - 28 * 86_400_000).toISOString().slice(0, 10);

    try {
      if (body?.provider === 'gsc') {
        const token = (await resolveSecretValue(req.tenantCtx.tenantId, 'gsc', 'oauth_token')) ?? (await resolveSecretValue(req.tenantCtx.tenantId, 'gsc', 'api_key'));
        const rows = await fetchGoogleSearchConsoleQueries({ accessToken: token, siteUrl, startDate, endDate });
        return { provider: 'gsc', rows };
      }
      if (body?.provider === 'ga4') {
        const token = (await resolveSecretValue(req.tenantCtx.tenantId, 'ga4', 'oauth_token')) ?? (await resolveSecretValue(req.tenantCtx.tenantId, 'ga4', 'api_key'));
        const rows = await fetchGa4SearchTraffic({ accessToken: token, propertyId: body.propertyId ?? '', startDate, endDate });
        return { provider: 'ga4', rows };
      }
      if (body?.provider === 'bing_webmaster') {
        const apiKey = await resolveSecretValue(req.tenantCtx.tenantId, 'bing_webmaster', 'api_key');
        const rows = await fetchBingWebmasterQueries({ apiKey, siteUrl });
        return { provider: 'bing_webmaster', rows };
      }
      if (body?.provider === 'gbp') {
        const token = (await resolveSecretValue(req.tenantCtx.tenantId, 'gbp', 'oauth_token')) ?? (await resolveSecretValue(req.tenantCtx.tenantId, 'gbp', 'api_key'));
        const metrics = await fetchGoogleBusinessProfileMetrics({ accessToken: token, locationId: body.locationId ?? '' });
        return { provider: 'gbp', metrics };
      }
      return reply.code(400).send({ error: 'provider must be gsc, ga4, bing_webmaster, or gbp' });
    } catch (err) {
      if (err instanceof SearchProviderUnavailableError) {
        return reply.code(424).send({ code: err.code, error: err.message, remediation: err.remediation });
      }
      throw err;
    }
  });

  // 5. Website Intelligence: Multi-Page Crawl Runs, Lighthouse, Continuous Crawler Log Ingestion
  app.get('/api/projects/:projectId/crawls', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const runs = await db
      .select()
      .from(crawlRuns)
      .where(and(eq(crawlRuns.tenantId, req.tenantCtx.tenantId), eq(crawlRuns.projectId, projectId)))
      .orderBy(desc(crawlRuns.startedAt))
      .limit(20);
    return { crawls: runs };
  });

  app.post('/api/projects/:projectId/crawls', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { seedUrl?: string; maxPages?: number };
    const seedUrl = assertSafeOutboundUrl(body?.seedUrl?.trim() || `https://${project.primaryDomain}/`);
    const maxPages = Math.max(1, Math.min(30, Number(body?.maxPages ?? 12)));

    // Load previous content hashes for incremental change detection
    const priorAudits = await db
      .select({ url: pageAudits.url, contentHash: pageAudits.contentHash })
      .from(pageAudits)
      .where(and(eq(pageAudits.tenantId, req.tenantCtx.tenantId), eq(pageAudits.projectId, projectId)));
    const previousHashes = new Map(priorAudits.map((a) => [a.url, a.contentHash]));

    const runId = `crawl_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const crawl = await runMultiPageSiteCrawl({ seedUrl, maxPages, previousHashes });

    const [savedRun] = await db
      .insert(crawlRuns)
      .values({
        id: runId,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        seedUrl,
        status: 'completed',
        maxPages,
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
      })
      .returning();

    for (const p of crawl.pages) {
      await persistAudit(db, req.tenantCtx.tenantId, projectId, p, {
        crawlRunId: runId,
        internalLinks: p.internalLinks,
      });
    }

    await recordAudit(req.tenantCtx, 'crawl.completed', 'crawl_run', runId, {
      pagesCrawled: crawl.pagesCrawled,
      groupedIssues: crawl.groupedIssues.length,
    });
    return reply.code(201).send({ crawl: savedRun, pages: crawl.pages.length });
  });

  app.post('/api/projects/:projectId/audits/lighthouse', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { url?: string; strategy?: 'mobile' | 'desktop' };
    const safeUrl = assertSafeOutboundUrl(body?.url?.trim() || `https://${project.primaryDomain}/`);
    const googleKey = await resolveSecretValue(req.tenantCtx.tenantId, 'google', 'api_key');
    try {
      const lighthouse = await fetchLighthouseMetrics({ url: safeUrl, apiKey: googleKey, strategy: body?.strategy ?? 'mobile' });
      return { lighthouse };
    } catch (err) {
      if (err instanceof SearchProviderUnavailableError) {
        return reply.code(424).send({ code: err.code, error: err.message, remediation: err.remediation });
      }
      throw err;
    }
  });

  app.post('/api/projects/:projectId/crawler-logs/ingest', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { rawLogs?: string };
    if (!body?.rawLogs?.trim()) return reply.code(400).send({ error: 'rawLogs is required' });
    const summary = analyzeServerLogs(body.rawLogs);

    // Persist aggregated bot & referral events for historical monitoring
    for (const [botName, info] of Object.entries(summary.byBot)) {
      await db.insert(crawlerLogEvents).values({
        id: `clog_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        botName,
        vendor: info.vendor,
        botClass: info.botClass,
        path: '*',
        statusCode: info.errors > 0 ? 403 : 200,
        hits: info.hits,
        dataOrigin: 'live_observed',
      });
    }
    for (const [ref, hits] of Object.entries(summary.aiReferrals)) {
      await db.insert(crawlerLogEvents).values({
        id: `clog_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        botName: null,
        vendor: ref,
        botClass: 'human_ai_referral',
        aiReferrer: ref,
        path: '*',
        statusCode: 200,
        hits,
        dataOrigin: 'live_observed',
      });
    }

    return reply.code(201).send({ summary });
  });

  app.get('/api/projects/:projectId/crawler-logs', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const events = await db
      .select()
      .from(crawlerLogEvents)
      .where(and(eq(crawlerLogEvents.tenantId, req.tenantCtx.tenantId), eq(crawlerLogEvents.projectId, projectId)))
      .orderBy(desc(crawlerLogEvents.ingestedAt))
      .limit(100);
    return { events };
  });

  // 6. Prompt Portfolio Management
  app.get('/api/projects/:projectId/prompts', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const rows = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.tenantId, req.tenantCtx.tenantId), eq(prompts.projectId, projectId)))
      .orderBy(desc(prompts.createdAt));
    return { prompts: rows };
  });

  app.post('/api/projects/:projectId/prompts', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const body = req.body as { text?: string; source?: string };
    if (!body?.text?.trim()) return reply.code(400).send({ error: 'text is required' });

    const [created] = await db
      .insert(prompts)
      .values({
        id: `prm_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        text: body.text.trim(),
        source: body.source ?? 'user',
        dataOrigin: 'live_observed',
      })
      .onConflictDoNothing()
      .returning();
    return reply.code(201).send({ prompt: created ?? null });
  });

  app.delete('/api/projects/:projectId/prompts/:promptId', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId, promptId } = req.params as { projectId: string; promptId: string };
    await db
      .delete(prompts)
      .where(and(eq(prompts.id, promptId), eq(prompts.projectId, projectId), eq(prompts.tenantId, req.tenantCtx.tenantId)));
    return { deleted: true };
  });

  // 7. Automatic Opportunity Generation from real project evidence
  app.post('/api/projects/:projectId/opportunities/generate', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const [auditRows, crawlRows, kwRows, obsRows] = await Promise.all([
      db.select().from(pageAudits).where(and(eq(pageAudits.tenantId, req.tenantCtx.tenantId), eq(pageAudits.projectId, projectId))).orderBy(desc(pageAudits.fetchedAt)).limit(30),
      db.select().from(crawlRuns).where(and(eq(crawlRuns.tenantId, req.tenantCtx.tenantId), eq(crawlRuns.projectId, projectId))).orderBy(desc(crawlRuns.startedAt)).limit(1),
      db.select().from(keywords).where(and(eq(keywords.tenantId, req.tenantCtx.tenantId), eq(keywords.projectId, projectId))),
      db.select().from(visibilityObservations).where(and(eq(visibilityObservations.tenantId, req.tenantCtx.tenantId), eq(visibilityObservations.projectId, projectId))).orderBy(desc(visibilityObservations.observedAt)).limit(60),
    ]);

    const mappedAudits: PageAuditResult[] = auditRows.map((a) => ({
      url: a.url,
      finalUrl: a.finalUrl,
      statusCode: a.statusCode,
      contentHash: a.contentHash,
      fetchedAt: a.fetchedAt.toISOString(),
      responseTimeMs: a.responseTimeMs,
      dataOrigin: a.dataOrigin as PageAuditResult['dataOrigin'],
      title: a.title,
      metaDescription: a.metaDescription,
      canonicalUrl: a.canonicalUrl,
      metaRobots: a.metaRobots,
      h1s: [],
      wordCount: a.wordCount,
      internalLinksCount: a.internalLinksJson.length,
      externalLinksCount: 0,
      imagesWithoutAlt: a.imagesWithoutAlt,
      structuredDataTypes: a.structuredDataTypes,
      defects: a.defects as unknown as PageAuditResult['defects'],
      readinessScore: a.readinessScore,
    }));

    const mappedObs: VisibilityObservation[] = obsRows.map((o) => ({
      id: o.id,
      projectId: o.projectId,
      query: o.query,
      engine: o.engine as EngineId,
      collectionMethod: o.collectionMethod as VisibilityObservation['collectionMethod'],
      providerVersion: o.providerVersion,
      market: o.market,
      language: o.language,
      dataOrigin: o.dataOrigin as VisibilityObservation['dataOrigin'],
      observedAt: o.observedAt.toISOString(),
      rawResponseText: o.rawResponseText,
      brandDetection: o.brandDetection as unknown as VisibilityObservation['brandDetection'],
      citations: o.citations as unknown as VisibilityObservation['citations'],
      costCents: o.costCents,
      tokensIn: o.tokensIn,
      tokensOut: o.tokensOut,
    }));

    const latestCrawl = crawlRows[0];
    const generated = generateOpportunitiesFromEvidence({
      projectId,
      primaryDomain: project.primaryDomain,
      audits: mappedAudits,
      latestCrawl: latestCrawl
        ? {
            robots: latestCrawl.robotsSummary as never,
            groupedIssues: latestCrawl.groupedIssues as never,
            orphanUrls: latestCrawl.orphanUrls,
          }
        : null,
      keywords: kwRows.map((k) => ({
        term: k.term,
        monthlyVolume: k.monthlyVolume,
        currentRank: k.currentRank,
        targetUrl: k.targetUrl,
        aiOverviewPresent: k.aiOverviewPresent,
      })),
      observations: mappedObs,
    });

    const saved = [];
    for (const op of generated) {
      const [row] = await db
        .insert(opportunities)
        .values({
          id: op.id,
          tenantId: req.tenantCtx.tenantId,
          projectId,
          title: op.title,
          summary: op.summary,
          category: op.category,
          priorityScore: op.priorityScore,
          estimatedMonthlyValueCents: op.estimatedMonthlyValueCents,
          evidenceStrength: op.evidenceStrength,
          confidence: op.confidence,
          estimatedCostCents: op.estimatedCostCents,
          effortLevel: op.effortLevel,
          riskLevel: op.riskLevel,
          targetUrl: op.targetUrl,
          targetQuery: op.targetQuery,
          linkedDiagnosisStage: op.linkedDiagnosisStage,
          affectedPages: op.affectedPages,
          proposedSolution: op.proposedSolution,
          successCriteria: op.successCriteria,
          evidenceRefs: op.evidenceRefs,
          status: 'open',
          dataOrigin: op.dataOrigin,
        })
        .returning();
      if (row) saved.push(row);
    }

    await recordAudit(req.tenantCtx, 'opportunities.generated', 'project', projectId, { count: saved.length });
    return reply.code(201).send({ generated: saved });
  });

  // 8. Content Studio Update (version bump + Factual Fidelity Gate + version-bound approval)
  app.patch('/api/projects/:projectId/content/:documentId', async (req, reply) => {
    requirePermission(req, 'content:write');
    const { projectId, documentId } = req.params as { projectId: string; documentId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const [doc] = await db
      .select()
      .from(contentDocuments)
      .where(and(eq(contentDocuments.id, documentId), eq(contentDocuments.projectId, projectId), eq(contentDocuments.tenantId, req.tenantCtx.tenantId)));
    if (!doc) return reply.code(404).send({ error: 'Document not found' });

    const body = req.body as { title?: string; bodyMarkdown?: string; sourceEvidenceText?: string; submitForApproval?: boolean; connectorId?: string };
    const nextBody = body.bodyMarkdown ?? doc.bodyMarkdown;
    const factualGate = evaluateFactualFidelity({
      candidateText: nextBody,
      sourceEvidenceText: body.sourceEvidenceText?.trim() || '',
      brandName: project.name,
    });
    const nextVersion = doc.version + 1;

    const [updated] = await db
      .update(contentDocuments)
      .set({
        title: body.title ?? doc.title,
        previousBodyMarkdown: doc.bodyMarkdown,
        bodyMarkdown: nextBody,
        version: nextVersion,
        factualGateReport: factualGate as unknown as Record<string, unknown>,
        status: body.submitForApproval && factualGate.passed ? 'pending_approval' : 'draft',
        updatedAt: new Date(),
      })
      .where(eq(contentDocuments.id, documentId))
      .returning();

    let approval = null;
    if (body.submitForApproval && factualGate.passed) {
      const [createdAppr] = await db
        .insert(approvals)
        .values({
          id: `appr_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
          tenantId: req.tenantCtx.tenantId,
          projectId,
          entityType: 'content_publish',
          entityId: documentId,
          title: `Publish "${updated!.title}" (v${nextVersion})`,
          summary: `Version-bound publish approval for v${nextVersion}. Factual Fidelity Gate: ${factualGate.score}/100.`,
          beforeSnapshot: { version: doc.version, bodyMarkdown: doc.bodyMarkdown },
          afterSnapshot: { version: nextVersion, bodyMarkdown: nextBody, sourceEvidenceText: body.sourceEvidenceText ?? '' },
          contentVersion: nextVersion,
          connectorId: body.connectorId ?? null,
          status: 'pending_approval',
          requestedBy: `user:${req.tenantCtx.userId}`,
        })
        .returning();
      approval = createdAppr ?? null;
    }

    return { document: updated, factualGate, approval };
  });

  // 9. Publishing Connectors (WordPress, GitHub PR, Authenticated Webhook) & Version-Bound External Execution
  app.get('/api/projects/:projectId/connectors', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });
    const rows = await db
      .select()
      .from(publishConnectors)
      .where(and(eq(publishConnectors.tenantId, req.tenantCtx.tenantId), eq(publishConnectors.projectId, projectId)));
    return { connectors: rows };
  });

  app.post('/api/projects/:projectId/connectors', async (req, reply) => {
    requirePermission(req, 'integrations:manage');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { kind?: ConnectorKind; name?: string; config?: Record<string, unknown> };
    if (!body?.kind || !['wordpress', 'github_pr', 'webhook'].includes(body.kind) || !body?.name?.trim()) {
      return reply.code(400).send({ error: 'kind (wordpress|github_pr|webhook) and name are required' });
    }
    if (body.kind === 'wordpress' && body.config?.siteUrl) {
      assertSafeOutboundUrl(String(body.config.siteUrl));
    }
    if (body.kind === 'webhook' && body.config?.endpointUrl) {
      assertSafeOutboundUrl(String(body.config.endpointUrl));
    }

    const [created] = await db
      .insert(publishConnectors)
      .values({
        id: `conn_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        kind: body.kind,
        name: body.name.trim(),
        config: body.config ?? {},
      })
      .returning();
    await recordAudit(req.tenantCtx, 'connector.created', 'publish_connector', created!.id, { kind: body.kind });
    return reply.code(201).send({ connector: created });
  });

  app.post('/api/approvals/:approvalId/publish', async (req, reply) => {
    requirePermission(req, 'content:approve');
    const { approvalId } = req.params as { approvalId: string };
    const body = req.body as { connectorId?: string; sourceEvidenceText?: string };

    const [appr] = await db
      .select()
      .from(approvals)
      .where(and(eq(approvals.id, approvalId), eq(approvals.tenantId, req.tenantCtx.tenantId)));
    if (!appr) return reply.code(404).send({ error: 'Approval not found' });

    const connectorId = body?.connectorId ?? appr.connectorId;
    if (!connectorId) {
      return reply.code(400).send({ error: 'connectorId is required to execute external publish' });
    }
    const [conn] = await db
      .select()
      .from(publishConnectors)
      .where(and(eq(publishConnectors.id, connectorId), eq(publishConnectors.tenantId, req.tenantCtx.tenantId)));
    if (!conn) return reply.code(404).send({ error: 'Publish connector not found' });

    const [doc] = await db
      .select()
      .from(contentDocuments)
      .where(and(eq(contentDocuments.id, appr.entityId), eq(contentDocuments.tenantId, req.tenantCtx.tenantId)));
    if (!doc) return reply.code(404).send({ error: 'Content document not found' });

    const [project] = await db.select().from(projects).where(eq(projects.id, doc.projectId));
    const secretProvider = conn.kind === 'github_pr' ? 'github' : conn.kind;
    const secretKeyName = conn.kind === 'webhook' ? 'signing_secret' : 'api_key';
    const credential =
      (await resolveSecretValue(req.tenantCtx.tenantId, secretProvider, secretKeyName)) ??
      (await resolveSecretValue(req.tenantCtx.tenantId, secretProvider, 'api_key'));

    try {
      const receipt = await publishViaConnector({
        connector: { kind: conn.kind as ConnectorKind, ...(conn.config as Omit<PublishConnectorConfig, 'kind'>) },
        credential,
        title: doc.title,
        markdownBody: doc.bodyMarkdown,
        sourceEvidenceText:
          body?.sourceEvidenceText?.trim() || String((appr.afterSnapshot as Record<string, unknown> | null)?.sourceEvidenceText ?? ''),
        brandName: project?.name ?? 'Brand',
        documentVersion: doc.version,
        approvedContentVersion: appr.contentVersion,
        approvalStatus: appr.status === 'approved' || appr.status === 'executed' ? 'approved' : appr.status,
      });

      await db
        .update(approvals)
        .set({
          status: 'executed',
          connectorId: conn.id,
          externalVerification: receipt as unknown as Record<string, unknown>,
          decidedAt: new Date(),
        })
        .where(eq(approvals.id, approvalId));

      await db
        .update(contentDocuments)
        .set({ status: 'published', publishedAt: new Date(), updatedAt: new Date() })
        .where(eq(contentDocuments.id, doc.id));

      await recordAudit(req.tenantCtx, 'content.published_external', 'content_document', doc.id, {
        connector: conn.kind,
        externalUrl: receipt.externalUrl,
      });
      return { receipt };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : 'External publish failed' });
    }
  });

  app.post('/api/approvals/:approvalId/rollback-external', async (req, reply) => {
    requirePermission(req, 'content:approve');
    const { approvalId } = req.params as { approvalId: string };
    const [appr] = await db
      .select()
      .from(approvals)
      .where(and(eq(approvals.id, approvalId), eq(approvals.tenantId, req.tenantCtx.tenantId)));
    if (!appr) return reply.code(404).send({ error: 'Approval not found' });

    const ext = appr.externalVerification as { connectorKind?: ConnectorKind; rollbackMetadata?: Record<string, unknown> } | null;
    if (!ext?.connectorKind || !ext?.rollbackMetadata) {
      return reply.code(400).send({ error: 'No external publish receipt available to roll back' });
    }
    const [doc] = await db
      .select()
      .from(contentDocuments)
      .where(and(eq(contentDocuments.id, appr.entityId), eq(contentDocuments.tenantId, req.tenantCtx.tenantId)));

    const secretProvider = ext.connectorKind === 'github_pr' ? 'github' : ext.connectorKind;
    const secretKeyName = ext.connectorKind === 'webhook' ? 'signing_secret' : 'api_key';
    const credential =
      (await resolveSecretValue(req.tenantCtx.tenantId, secretProvider, secretKeyName)) ??
      (await resolveSecretValue(req.tenantCtx.tenantId, secretProvider, 'api_key'));

    try {
      const rb = await rollbackViaConnector({
        connectorKind: ext.connectorKind,
        credential,
        rollbackMetadata: ext.rollbackMetadata,
        previousMarkdown: doc?.previousBodyMarkdown ?? '',
      });

      await db.update(approvals).set({ status: 'rolled_back', decidedAt: new Date() }).where(eq(approvals.id, approvalId));
      if (doc && doc.previousBodyMarkdown) {
        await db
          .update(contentDocuments)
          .set({ bodyMarkdown: doc.previousBodyMarkdown, status: 'rolled_back', version: doc.version + 1, updatedAt: new Date() })
          .where(eq(contentDocuments.id, doc.id));
      }
      await recordAudit(req.tenantCtx, 'content.rolled_back_external', 'approval', approvalId, { details: rb.details });
      return { rollback: rb };
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : 'External rollback failed' });
    }
  });

  // 10. Executable AI Workforce (Central Assistant + 6 Specialists) & Adaptive Benchmark
  app.get('/api/projects/:projectId/automation/tasks', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const tasks = await db
      .select()
      .from(automationTasks)
      .where(and(eq(automationTasks.tenantId, req.tenantCtx.tenantId), eq(automationTasks.projectId, projectId)))
      .orderBy(desc(automationTasks.createdAt))
      .limit(40);
    return { agents: EXECUTABLE_WORKFORCE, tasks };
  });

  app.post('/api/projects/:projectId/automation/tasks', async (req, reply) => {
    requirePermission(req, 'research:run');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { agentId?: SpecialistAgentId; prompt?: string; title?: string };
    if (!body?.agentId || !body?.prompt?.trim()) {
      return reply.code(400).send({ error: 'agentId and prompt are required' });
    }

    const [kwRows, auditRows, crawlRows, obsRows, oppRows, revRows] = await Promise.all([
      db.select().from(keywords).where(and(eq(keywords.tenantId, req.tenantCtx.tenantId), eq(keywords.projectId, projectId))),
      db.select().from(pageAudits).where(and(eq(pageAudits.tenantId, req.tenantCtx.tenantId), eq(pageAudits.projectId, projectId))),
      db.select().from(crawlRuns).where(and(eq(crawlRuns.tenantId, req.tenantCtx.tenantId), eq(crawlRuns.projectId, projectId))).orderBy(desc(crawlRuns.startedAt)).limit(1),
      db.select().from(visibilityObservations).where(and(eq(visibilityObservations.tenantId, req.tenantCtx.tenantId), eq(visibilityObservations.projectId, projectId))),
      db.select().from(opportunities).where(and(eq(opportunities.tenantId, req.tenantCtx.tenantId), eq(opportunities.projectId, projectId))).orderBy(desc(opportunities.priorityScore)),
      db.select().from(revenueEvents).where(and(eq(revenueEvents.tenantId, req.tenantCtx.tenantId), eq(revenueEvents.projectId, projectId))),
    ]);

    const citedCount = obsRows.filter((o) => o.cited).length;
    const displacing = new Set<string>();
    const missingQueries: string[] = [];
    for (const o of obsRows) {
      if (!o.cited) missingQueries.push(o.query);
      for (const c of (o.citations as Array<{ normalizedDomain?: string; belongsToBrand?: boolean }>) ?? []) {
        if (!c.belongsToBrand && c.normalizedDomain) displacing.add(c.normalizedDomain);
      }
    }

    const latestCrawl = crawlRows[0];
    const robotsSummary = latestCrawl?.robotsSummary as { blockedAiCrawlers?: string[] } | null;
    const defectCodes = Array.from(
      new Set(
        auditRows.flatMap((a) => ((a.defects as Array<{ code?: string }>) ?? []).map((d) => String(d.code ?? '')).filter(Boolean)),
      ),
    );

    const exec = executeSpecialistTask({
      agentId: body.agentId,
      prompt: body.prompt.trim(),
      context: {
        projectName: project.name,
        primaryDomain: project.primaryDomain,
        keywordCount: kwRows.length,
        strikingDistanceTerms: kwRows.filter((k) => k.currentRank !== null && k.currentRank >= 4 && k.currentRank <= 20).map((k) => k.term),
        auditCount: auditRows.length,
        avgReadinessScore: auditRows.length ? Math.round(auditRows.reduce((s, a) => s + a.readinessScore, 0) / auditRows.length) : 0,
        topDefectCodes: defectCodes.slice(0, 6),
        blockedAiCrawlers: robotsSummary?.blockedAiCrawlers ?? [],
        observationCount: obsRows.length,
        citationRatePct: obsRows.length ? Math.round((citedCount / obsRows.length) * 100) : 0,
        missingCitationQueries: Array.from(new Set(missingQueries)).slice(0, 5),
        topDisplacingDomains: Array.from(displacing).slice(0, 6),
        opportunityCount: oppRows.length,
        topOpportunityTitle: oppRows[0]?.title ?? null,
        revenueTotalCents: revRows.reduce((s, r) => s + r.valueCents, 0),
        monthlySpendCents: project.monthlySpendCents,
      },
    });

    let approvalId: string | null = null;
    if (exec.proposedApproval) {
      approvalId = `appr_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
      await db.insert(approvals).values({
        id: approvalId,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        entityType: exec.proposedApproval.entityType,
        entityId: projectId,
        title: exec.proposedApproval.title,
        summary: exec.proposedApproval.summary,
        status: 'pending_approval',
        requestedBy: `agent:${exec.delegatedTo ?? exec.agentId}`,
      });
    }

    const spec = EXECUTABLE_WORKFORCE.find((a) => a.id === body.agentId);
    const [task] = await db
      .insert(automationTasks)
      .values({
        id: `task_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        agentId: exec.delegatedTo ?? exec.agentId,
        title: body.title?.trim() || body.prompt.trim().slice(0, 80),
        prompt: body.prompt.trim(),
        status: exec.status,
        allowedTools: [...(spec?.allowedTools ?? [])],
        steps: exec.steps as unknown as Array<Record<string, unknown>>,
        summary: exec.summary,
        evidence: exec.evidence as unknown as Array<Record<string, unknown>>,
        approvalId,
        costCents: exec.costCents,
        requestedBy: req.tenantCtx.userId,
        finishedAt: new Date(),
      })
      .returning();

    await recordAudit(req.tenantCtx, 'automation.task_executed', 'automation_task', task!.id, {
      agentId: task!.agentId,
      approvalId,
    });
    return reply.code(201).send({ task, execution: exec });
  });

  app.get('/api/intelligence/adaptive-benchmark', async (req) => {
    requirePermission(req, 'workspace:read');
    return { benchmark: runAdaptiveVsFixedBenchmark(40) };
  });

  // 11. White-Label Reports (HTML/PDF & CSV) & Prospect Audits
  app.get('/api/projects/:projectId/reports', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const rows = await db
      .select({
        id: generatedReports.id,
        reportType: generatedReports.reportType,
        format: generatedReports.format,
        title: generatedReports.title,
        targetUrl: generatedReports.targetUrl,
        createdAt: generatedReports.createdAt,
      })
      .from(generatedReports)
      .where(and(eq(generatedReports.tenantId, req.tenantCtx.tenantId), eq(generatedReports.projectId, projectId)))
      .orderBy(desc(generatedReports.createdAt))
      .limit(30);
    return { reports: rows };
  });

  app.get('/api/reports/:reportId/download', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { reportId } = req.params as { reportId: string };
    const [rep] = await db
      .select()
      .from(generatedReports)
      .where(and(eq(generatedReports.id, reportId), eq(generatedReports.tenantId, req.tenantCtx.tenantId)));
    if (!rep) return reply.code(404).send({ error: 'Report not found' });

    const ct = rep.format === 'csv' ? 'text/csv; charset=utf-8' : rep.format === 'html' ? 'text/html; charset=utf-8' : 'application/json';
    return reply
      .header('Content-Type', ct)
      .header('Content-Disposition', `attachment; filename="${rep.id}.${rep.format}"`)
      .send(rep.payloadText);
  });

  app.post('/api/projects/:projectId/reports/generate', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const { projectId } = req.params as { projectId: string };
    const project = await getScopedProject(req.tenantCtx.tenantId, projectId);
    if (!project) return reply.code(404).send({ error: 'Project not found' });

    const body = req.body as { format?: 'html' | 'csv'; dataset?: 'executive' | 'keywords' | 'audits' | 'visibility' | 'opportunities' | 'revenue' };
    const format = body?.format === 'csv' ? 'csv' : 'html';
    const dataset = body?.dataset ?? 'executive';

    const [tenantRow] = await db.select().from(tenants).where(eq(tenants.id, req.tenantCtx.tenantId));
    const [kwRows, auditRows, crawlRows, obsRows, oppRows, revRows] = await Promise.all([
      db.select().from(keywords).where(and(eq(keywords.tenantId, req.tenantCtx.tenantId), eq(keywords.projectId, projectId))),
      db.select().from(pageAudits).where(and(eq(pageAudits.tenantId, req.tenantCtx.tenantId), eq(pageAudits.projectId, projectId))),
      db.select().from(crawlRuns).where(and(eq(crawlRuns.tenantId, req.tenantCtx.tenantId), eq(crawlRuns.projectId, projectId))).orderBy(desc(crawlRuns.startedAt)).limit(1),
      db.select().from(visibilityObservations).where(and(eq(visibilityObservations.tenantId, req.tenantCtx.tenantId), eq(visibilityObservations.projectId, projectId))),
      db.select().from(opportunities).where(and(eq(opportunities.tenantId, req.tenantCtx.tenantId), eq(opportunities.projectId, projectId))).orderBy(desc(opportunities.priorityScore)),
      db.select().from(revenueEvents).where(and(eq(revenueEvents.tenantId, req.tenantCtx.tenantId), eq(revenueEvents.projectId, projectId))),
    ]);

    let payloadText = '';
    let title = `${project.name} — ${dataset} report`;

    if (format === 'csv') {
      if (dataset === 'keywords') {
        payloadText = buildCsvExport(
          ['Term', 'Cluster', 'Intent', 'Volume', 'Difficulty', 'Rank', 'CPC (pence)', 'AI Overview', 'Origin'],
          kwRows.map((k) => [k.term, k.cluster, k.intent, k.monthlyVolume, k.difficulty, k.currentRank, k.cpcPence, k.aiOverviewPresent, k.dataOrigin]),
        );
      } else if (dataset === 'audits') {
        payloadText = buildCsvExport(
          ['URL', 'HTTP Status', 'Readiness', 'Word Count', 'Defects', 'Schema Types', 'Origin'],
          auditRows.map((a) => [a.url, a.statusCode, a.readinessScore, a.wordCount, a.defects.length, a.structuredDataTypes.join('; '), a.dataOrigin]),
        );
      } else if (dataset === 'visibility') {
        payloadText = buildCsvExport(
          ['Prompt', 'Engine', 'Mentioned', 'Recommended', 'Cited', 'Sentiment', 'Cost (cents)', 'Origin', 'Observed At'],
          obsRows.map((o) => [o.query, o.engine, o.mentioned, o.recommended, o.cited, o.sentiment, o.costCents, o.dataOrigin, o.observedAt.toISOString()]),
        );
      } else if (dataset === 'revenue') {
        payloadText = buildCsvExport(
          ['External Ref', 'Channel', 'Event', 'Landing URL', 'Value (GBP)', 'Origin', 'Occurred At'],
          revRows.map((r) => [r.externalRef, r.sourceChannel, r.eventType, r.landingUrl, (r.valueCents / 100).toFixed(2), r.dataOrigin, r.occurredAt.toISOString()]),
        );
      } else {
        payloadText = buildCsvExport(
          ['Priority', 'Title', 'Category', 'Est Value (GBP/mo)', 'Effort', 'Status', 'Proposed Solution', 'Success Criteria'],
          oppRows.map((o) => [o.priorityScore, o.title, o.category, (o.estimatedMonthlyValueCents / 100).toFixed(0), o.effortLevel, o.status, o.proposedSolution, o.successCriteria]),
        );
      }
    } else {
      const citedCount = obsRows.filter((o) => o.cited).length;
      const latestCrawl = crawlRows[0];
      title = `${project.name} — White-Label Executive Report`;
      payloadText = buildWhiteLabelHtmlReport({
        brand: tenantRow?.whiteLabelBrand ?? null,
        projectName: project.name,
        primaryDomain: project.primaryDomain,
        market: project.market,
        kpis: {
          citationRatePct: obsRows.length ? Math.round((citedCount / obsRows.length) * 100) : 0,
          citationSampleSize: obsRows.length,
          avgReadinessScore: auditRows.length ? Math.round(auditRows.reduce((s, a) => s + a.readinessScore, 0) / auditRows.length) : 0,
          auditedPages: auditRows.length,
          openOpportunities: oppRows.filter((o) => o.status === 'open').length,
          attributedRevenueCents: revRows.reduce((s, r) => s + r.valueCents, 0),
          monthlySpendCents: project.monthlySpendCents,
        },
        topOpportunities: oppRows.slice(0, 10),
        groupedIssues: ((latestCrawl?.groupedIssues as Array<{ code: string; severity: string; affectedCount: number; recommendation: string }>) ?? []).slice(0, 12),
      });
    }

    const id = `rep_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    const [saved] = await db
      .insert(generatedReports)
      .values({
        id,
        tenantId: req.tenantCtx.tenantId,
        projectId,
        reportType: dataset,
        format,
        title,
        payloadText,
        createdBy: req.tenantCtx.userId,
      })
      .returning();

    return reply.code(201).send({
      report: { id: saved!.id, title: saved!.title, format: saved!.format, reportType: saved!.reportType, createdAt: saved!.createdAt },
      payloadText,
    });
  });

  app.post('/api/reports/prospect-audit', async (req, reply) => {
    requirePermission(req, 'research:run');
    const body = req.body as { url?: string; prospectName?: string; html?: string };
    if (!body?.url?.trim()) return reply.code(400).send({ error: 'url is required' });
    const safeUrl = assertSafeOutboundUrl(body.url.trim());
    const [tenantRow] = await db.select().from(tenants).where(eq(tenants.id, req.tenantCtx.tenantId));

    const audit = body.html
      ? auditHtmlDocument({ url: safeUrl, statusCode: 200, html: body.html, responseTimeMs: 110, dataOrigin: 'live_observed' })
      : await crawlLiveUrl(safeUrl);

    const html = buildWhiteLabelHtmlReport({
      brand: tenantRow?.whiteLabelBrand ?? null,
      projectName: body.prospectName?.trim() || new URL(safeUrl).hostname,
      primaryDomain: new URL(safeUrl).hostname,
      market: 'UK',
      kpis: {
        citationRatePct: 0,
        citationSampleSize: 0,
        avgReadinessScore: audit.readinessScore,
        auditedPages: 1,
        openOpportunities: audit.defects.length,
        attributedRevenueCents: 0,
        monthlySpendCents: 0,
      },
      topOpportunities: audit.defects.slice(0, 8).map((d, i) => ({
        title: d.message,
        priorityScore: Math.max(50, 95 - i * 6),
        category: d.category,
        proposedSolution: d.recommendation,
        successCriteria: `Resolve ${d.code} on ${safeUrl}`,
        dataOrigin: 'live_observed',
      })),
      groupedIssues: audit.defects.map((d) => ({
        code: d.code,
        severity: d.severity,
        affectedCount: 1,
        recommendation: d.recommendation,
      })),
    });

    const id = `rep_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
    await db.insert(generatedReports).values({
      id,
      tenantId: req.tenantCtx.tenantId,
      projectId: null,
      reportType: 'prospect_audit',
      format: 'html',
      title: `Prospect Audit — ${body.prospectName?.trim() || new URL(safeUrl).hostname}`,
      targetUrl: safeUrl,
      payloadText: html,
      createdBy: req.tenantCtx.userId,
    });

    return reply.code(201).send({ reportId: id, audit, html });
  });

  // 12. Saved Views & Tenant White-Label Settings
  app.get('/api/saved-views', async (req) => {
    requirePermission(req, 'workspace:read');
    const rows = await db
      .select()
      .from(savedViews)
      .where(and(eq(savedViews.tenantId, req.tenantCtx.tenantId), eq(savedViews.userId, req.tenantCtx.userId)))
      .orderBy(desc(savedViews.createdAt));
    return { savedViews: rows };
  });

  app.post('/api/saved-views', async (req, reply) => {
    requirePermission(req, 'workspace:read');
    const body = req.body as { projectId?: string; section?: string; name?: string; filters?: Record<string, unknown> };
    if (!body?.section?.trim() || !body?.name?.trim()) {
      return reply.code(400).send({ error: 'section and name are required' });
    }
    const [created] = await db
      .insert(savedViews)
      .values({
        id: `view_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
        tenantId: req.tenantCtx.tenantId,
        projectId: body.projectId ?? null,
        userId: req.tenantCtx.userId,
        section: body.section.trim(),
        name: body.name.trim(),
        filters: body.filters ?? {},
      })
      .returning();
    return reply.code(201).send({ savedView: created });
  });

  app.delete('/api/saved-views/:viewId', async (req) => {
    requirePermission(req, 'workspace:read');
    const { viewId } = req.params as { viewId: string };
    await db
      .delete(savedViews)
      .where(and(eq(savedViews.id, viewId), eq(savedViews.tenantId, req.tenantCtx.tenantId), eq(savedViews.userId, req.tenantCtx.userId)));
    return { deleted: true };
  });

  app.patch('/api/tenant/branding', async (req, reply) => {
    requirePermission(req, 'tenant:admin');
    const body = req.body as { brandName?: string; accentHex?: string; reportFooter?: string };
    const [updated] = await db
      .update(tenants)
      .set({
        whiteLabelBrand: {
          brandName: body.brandName?.trim() || 'SIGNAL Search Intelligence',
          accentHex: body.accentHex?.trim() || '#9a672e',
          reportFooter: body.reportFooter?.trim() || 'Generated by SIGNAL · Evidence-led Search Intelligence',
        },
      })
      .where(eq(tenants.id, req.tenantCtx.tenantId))
      .returning();
    return { tenant: updated };
  });
}
