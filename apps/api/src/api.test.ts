import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createDatabase, seedPilotWorkspaces, type DatabaseHandle } from '@signal/db';
import { buildApiServer } from './app.js';

describe('@signal/api integration & security', () => {
  let dbHandle: DatabaseHandle;
  let app: FastifyInstance;
  let tenantId: string;
  let swdrId: string;

  beforeAll(async () => {
    dbHandle = await createDatabase({ pglitePath: 'memory://' });
    const seeded = await seedPilotWorkspaces(dbHandle.db);
    tenantId = seeded.tenantId;
    swdrId = seeded.projectIds.swdr;
    app = await buildApiServer({ db: dbHandle.db });
  });

  afterAll(async () => {
    await app.close();
    await dbHandle.close();
  });

  it('serves overview, enforces tenant isolation & viewer RBAC, and blocks SSRF audits', async () => {
    const overviewRes = await app.inject({
      method: 'GET',
      url: `/api/projects/${swdrId}/overview`,
      headers: { 'x-signal-tenant': tenantId },
    });
    expect(overviewRes.statusCode).toBe(200);
    const body = overviewRes.json();
    expect(body.project.slug).toBe('swdr');
    expect(body.knowledgeGraph.stats.nodeCount).toBeGreaterThan(5);

    // Cross-tenant isolation check
    const crossTenant = await app.inject({
      method: 'GET',
      url: `/api/projects/${swdrId}/overview`,
      headers: { 'x-signal-tenant': 'tenant_attacker' },
    });
    expect(crossTenant.statusCode).toBe(404);

    // RBAC viewer cannot mutate
    const viewerWrite = await app.inject({
      method: 'POST',
      url: '/api/projects',
      headers: { 'x-signal-tenant': tenantId, 'x-signal-role': 'viewer' },
      payload: { name: 'Blocked', primaryDomain: 'blocked.example' },
    });
    expect(viewerWrite.statusCode).toBe(403);

    // SSRF protection on audit endpoint
    const ssrfRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${swdrId}/audits`,
      headers: { 'x-signal-tenant': tenantId },
      payload: { url: 'http://169.254.169.254/latest/meta-data/' },
    });
    expect(ssrfRes.statusCode).toBe(400);
    expect(ssrfRes.json().error).toContain('SSRF_BLOCKED');
  });

  it('executes complete onboarding -> audit -> loop -> approval -> publish -> rollback -> vault -> OVELIO workflow', async () => {
    // 1. HTML audit
    const auditRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${swdrId}/audits`,
      headers: { 'x-signal-tenant': tenantId },
      payload: {
        url: 'https://swdr.co.uk/test-page',
        html: '<html lang="en-GB"><head><meta name="viewport" content="width=device-width"><title>Test Drain Page SWDR</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Service","offers":{"@type":"Offer","price":"180"}}</script></head><body><h1>Drain Service</h1><p>From £180.</p><a href="/quote">Get Quote</a></body></html>',
      },
    });
    expect(auditRes.statusCode).toBe(201);
    expect(auditRes.json().agentCommerce.score).toBeGreaterThanOrEqual(60);

    // 2. Run 10-stage optimisation loop (stages 1-7)
    const loopRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${swdrId}/intelligence/run-loop`,
      headers: { 'x-signal-tenant': tenantId },
      payload: {
        query: 'how much does a CCTV drain survey cost in the UK',
        engine: 'perplexity',
        intent: 'commercial',
        baselineText: 'Call SWDR for a drain quote.',
        candidateText:
          '# CCTV Drain Survey Cost UK\n\nDomestic UK CCTV drain surveys cost £150 to £350 ex. VAT depending on pipe length and WRc MSCC5 report requirements.\n\n| Tier | Price | Deliverables |\n| --- | --- | --- |\n| Diagnostic | £150-£210 | Camera scan and fault mark |\n| Homebuyer | £220-£320 | HD video + WRc WinCan report |\n\nSWDR covers Bristol and the South West with transparent survey scope.',
        sourceEvidenceText: '£150 to £350 ex. VAT WRc MSCC5 WinCan report',
      },
    });
    expect(loopRes.statusCode).toBe(201);
    const loopBody = loopRes.json();
    expect(loopBody.trace.readyForApproval).toBe(true);
    expect(loopBody.approvalId).toBeTruthy();

    // 3. Approve seeded content approval + then rollback
    const approveRes = await app.inject({
      method: 'POST',
      url: '/api/approvals/appr_swdr_1/decide',
      headers: { 'x-signal-tenant': tenantId },
      payload: { decision: 'approved', notes: 'Verified pricing matches 2026 rate card' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().publishResult.published).toBe(true);

    const rollbackRes = await app.inject({
      method: 'POST',
      url: '/api/approvals/appr_swdr_1/decide',
      headers: { 'x-signal-tenant': tenantId },
      payload: { decision: 'rolled_back', notes: 'Reverting for seasonal pricing update' },
    });
    expect(rollbackRes.statusCode).toBe(200);
    expect(rollbackRes.json().approval.status).toBe('rolled_back');

    // 4. Encrypted vault stores secret and never leaks plaintext
    const storeSec = await app.inject({
      method: 'POST',
      url: '/api/secrets',
      headers: { 'x-signal-tenant': tenantId },
      payload: { provider: 'openai', keyName: 'api_key', value: 'sk-super-secret-value-999' },
    });
    expect(storeSec.statusCode).toBe(201);
    const listSec = await app.inject({
      method: 'GET',
      url: '/api/secrets',
      headers: { 'x-signal-tenant': tenantId },
    });
    expect(JSON.stringify(listSec.json())).not.toContain('sk-super-secret-value-999');

    // 5. OVELIO revenue attribution webhook
    const revRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${swdrId}/integrations/ovelio/events`,
      headers: { 'x-signal-tenant': tenantId },
      payload: {
        externalRef: 'OVL-LIVE-001',
        eventType: 'conversion',
        referrer: 'https://perplexity.ai/',
        landingUrl: 'https://swdr.co.uk/guides/cctv-drain-survey-cost',
        valuePence: 29500,
      },
    });
    expect(revRes.statusCode).toBe(201);
    expect(revRes.json().revenueEvent.sourceChannel).toBe('ai_perplexity');
  });
});
