import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  createDatabase,
  createTenant,
  createUser,
  DEMO_TENANT_ID,
  seedDemoWorkspace,
  upsertMembership,
  type DatabaseHandle,
} from '@signal/db';
import { buildApiServer } from './app.js';

const MASTER_KEY = crypto.randomBytes(48).toString('base64');
const PASSWORD = 'integration-test-password';

describe('@signal/api integration & security', () => {
  let dbHandle: DatabaseHandle;
  let app: FastifyInstance;
  let tenantId: string;
  let projectId: string;
  let ownerCookie: string;

  const owner = (extra: Record<string, string> = {}) => ({ cookie: ownerCookie, 'x-requested-with': 'signal', ...extra });

  async function login(email: string): Promise<string> {
    const res = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: PASSWORD } });
    expect(res.statusCode).toBe(200);
    return String(res.headers['set-cookie']).split(';')[0]!;
  }

  beforeAll(async () => {
    dbHandle = await createDatabase({ pglitePath: 'memory://' });
    const seeded = await seedDemoWorkspace(dbHandle.db);
    tenantId = seeded.tenantId;
    projectId = seeded.projectIds.drainage;
    app = await buildApiServer({
      db: dbHandle.db,
      masterKey: MASTER_KEY,
      onBootstrap: (userId) => upsertMembership(dbHandle.db, DEMO_TENANT_ID, userId, 'owner'),
    });
    const boot = await app.inject({
      method: 'POST',
      url: '/api/auth/bootstrap',
      payload: { email: 'owner@example.com', name: 'Owner', password: PASSWORD, workspaceName: 'Agency' },
    });
    expect(boot.statusCode).toBe(201);
    ownerCookie = String(boot.headers['set-cookie']).split(';')[0]!;
    expect(String(boot.headers['set-cookie'])).toMatch(/HttpOnly; SameSite=Strict/);
  });

  afterAll(async () => {
    await app.close();
    await dbHandle.close();
  });

  it('refuses to start without a strong master key', async () => {
    await expect(buildApiServer({ db: dbHandle.db, masterKey: 'short' })).rejects.toThrow(/SIGNAL_MASTER_KEY/);
  });

  it('requires authentication and ignores client-supplied identity/role headers', async () => {
    const anon = await app.inject({ method: 'GET', url: '/api/projects', headers: { 'x-signal-tenant': tenantId, 'x-signal-role': 'owner', 'x-signal-user': 'user_owner_1' } });
    expect(anon.statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/auth/status' })).json().needsBootstrap).toBe(false);

    const second = await app.inject({
      method: 'POST', url: '/api/auth/bootstrap',
      payload: { email: 'attacker@example.com', name: 'A', password: PASSWORD, workspaceName: 'Mine' },
    });
    expect(second.statusCode).toBe(409);

    const bad = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'owner@example.com', password: 'nope-nope-nope' } });
    expect(bad.statusCode).toBe(401);
  });

  it('enforces tenant isolation from memberships, CSRF on cookie writes, and server-side RBAC', async () => {
    const overview = await app.inject({ method: 'GET', url: `/api/projects/${projectId}/overview`, headers: owner({ 'x-signal-tenant': tenantId }) });
    expect(overview.statusCode).toBe(200);
    expect(overview.json().project.slug).toBe('harbourline-demo');
    expect(overview.json().knowledgeGraph.stats.nodeCount).toBeGreaterThan(5);

    // A workspace the owner does not belong to is unreachable even if named explicitly.
    const foreign = await createTenant(dbHandle.db, { name: 'Foreign Agency' });
    const crossTenant = await app.inject({ method: 'GET', url: `/api/projects/${projectId}/overview`, headers: owner({ 'x-signal-tenant': foreign.id }) });
    expect(crossTenant.statusCode).toBe(403);

    // Cookie-authenticated write without the CSRF header is refused.
    const csrf = await app.inject({ method: 'POST', url: '/api/projects', headers: { cookie: ownerCookie, 'x-signal-tenant': tenantId }, payload: { name: 'X', primaryDomain: 'x.example' } });
    expect(csrf.statusCode).toBe(403);

    // Viewer role comes from the membership; a forged role header changes nothing.
    const viewer = await createUser(dbHandle.db, { email: 'viewer@example.com', name: 'V', password: PASSWORD });
    await upsertMembership(dbHandle.db, tenantId, viewer.id, 'viewer');
    const viewerCookie = await login('viewer@example.com');
    const viewerWrite = await app.inject({
      method: 'POST', url: '/api/projects',
      headers: { cookie: viewerCookie, 'x-requested-with': 'signal', 'x-signal-tenant': tenantId, 'x-signal-role': 'owner' },
      payload: { name: 'Blocked', primaryDomain: 'blocked.example' },
    });
    expect(viewerWrite.statusCode).toBe(403);
    const viewerBackup = await app.inject({ method: 'GET', url: '/api/admin/backup', headers: { cookie: viewerCookie, 'x-signal-tenant': tenantId } });
    expect(viewerBackup.statusCode).toBe(403);

    // SSRF protection on live audit endpoint.
    const ssrf = await app.inject({ method: 'POST', url: `/api/projects/${projectId}/audits`, headers: owner({ 'x-signal-tenant': tenantId }), payload: { url: 'http://169.254.169.254/latest/meta-data/' } });
    expect(ssrf.statusCode).toBe(400);
    expect(ssrf.json().error).toContain('SSRF_BLOCKED');
  });

  it('issues tenant-bound API tokens capped by role, and revokes them', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/auth/tokens', headers: owner({ 'x-signal-tenant': tenantId }), payload: { name: 'mcp', role: 'analyst' } });
    expect(created.statusCode).toBe(201);
    const { token, id } = created.json();
    const auth = { authorization: `Bearer ${token}` };
    expect((await app.inject({ method: 'GET', url: '/api/projects', headers: auth })).statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/admin/backup', headers: auth })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/auth/tokens', headers: auth, payload: { name: 'x' } })).statusCode).toBe(403);
    const list = await app.inject({ method: 'GET', url: '/api/auth/tokens', headers: auth });
    expect(JSON.stringify(list.json())).not.toContain(token);
    await app.inject({ method: 'DELETE', url: `/api/auth/tokens/${id}`, headers: owner({ 'x-signal-tenant': tenantId }) });
    expect((await app.inject({ method: 'GET', url: '/api/projects', headers: auth })).statusCode).toBe(401);
  });

  it('refuses restoring a backup into a different workspace', async () => {
    const backup = await app.inject({ method: 'GET', url: '/api/admin/backup', headers: owner({ 'x-signal-tenant': tenantId }) });
    expect(backup.statusCode).toBe(200);
    const bundle = backup.json();
    const me = await app.inject({ method: 'GET', url: '/api/auth/me', headers: owner() });
    const ownTenant = me.json().memberships.find((m: { tenantId: string }) => m.tenantId !== tenantId).tenantId;
    const res = await app.inject({ method: 'POST', url: '/api/admin/restore', headers: owner({ 'x-signal-tenant': ownTenant }), payload: bundle });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/BACKUP_TENANT_MISMATCH/);
  });

  it('accepts only correctly signed, fresh OVELIO webhooks and deduplicates by externalRef', async () => {
    const rot = await app.inject({ method: 'POST', url: `/api/projects/${projectId}/integrations/ovelio/webhook-secret`, headers: owner({ 'x-signal-tenant': tenantId }) });
    expect(rot.statusCode).toBe(201);
    const secret: string = rot.json().signingSecret;
    const payload = JSON.stringify({ externalRef: 'OVL-WH-1', eventType: 'conversion', referrer: 'https://chatgpt.com/', landingUrl: 'https://harbourline.example/x', valuePence: 1000 });
    const sign = (ts: number, body: string, key = secret) => `sha256=${crypto.createHmac('sha256', key).update(`${ts}.${body}`).digest('hex')}`;
    const send = (headers: Record<string, string>, body = payload) =>
      app.inject({ method: 'POST', url: `/api/webhooks/ovelio/${projectId}`, headers: { 'content-type': 'application/json', ...headers }, payload: body });

    const now = Date.now();
    expect((await send({ 'x-signal-timestamp': String(now), 'x-signal-signature': sign(now, payload, 'whsec_wrong') })).statusCode).toBe(401);
    const stale = now - 10 * 60 * 1000;
    expect((await send({ 'x-signal-timestamp': String(stale), 'x-signal-signature': sign(stale, payload) })).statusCode).toBe(401);
    const tampered = payload.replace('1000', '999999');
    expect((await send({ 'x-signal-timestamp': String(now), 'x-signal-signature': sign(now, payload) }, tampered)).statusCode).toBe(401);
    const ok = await send({ 'x-signal-timestamp': String(now), 'x-signal-signature': sign(now, payload) });
    expect(ok.statusCode).toBe(201);
    const again = await send({ 'x-signal-timestamp': String(now), 'x-signal-signature': sign(now, payload) });
    expect(again.statusCode).toBe(200);
    expect(again.json().duplicate).toBe(true);
  });

  it('executes complete onboarding -> audit -> loop -> approval -> publish -> rollback -> vault -> OVELIO workflow', async () => {
    // 1. HTML audit
    const auditRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/audits`,
      headers: owner({ 'x-signal-tenant': tenantId }),
      payload: {
        url: 'https://harbourline.example/test-page',
        html: '<html lang="en-GB"><head><meta name="viewport" content="width=device-width"><title>Test Drain Page Harbourline</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"Service","offers":{"@type":"Offer","price":"180"}}</script></head><body><h1>Drain Service</h1><p>From £180.</p><a href="/quote">Get Quote</a></body></html>',
      },
    });
    expect(auditRes.statusCode).toBe(201);
    expect(auditRes.json().agentCommerce.score).toBeGreaterThanOrEqual(60);

    // 2. Run 10-stage optimisation loop (stages 1-7)
    const loopRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/intelligence/run-loop`,
      headers: owner({ 'x-signal-tenant': tenantId }),
      payload: {
        query: 'how much does a CCTV drain survey cost in the UK',
        engine: 'perplexity',
        intent: 'commercial',
        baselineText: 'Call Harbourline for a drain quote.',
        candidateText:
          '# CCTV Drain Survey Cost UK\n\nDomestic UK CCTV drain surveys cost £150 to £350 ex. VAT depending on pipe length and WRc MSCC5 report requirements.\n\n| Tier | Price | Deliverables |\n| --- | --- | --- |\n| Diagnostic | £150-£210 | Camera scan and fault mark |\n| Homebuyer | £220-£320 | HD video + WRc WinCan report |\n\nHarbourline covers Bristol and the South West with transparent survey scope.',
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
      url: '/api/approvals/appr_drain_1/decide',
      headers: owner({ 'x-signal-tenant': tenantId }),
      payload: { decision: 'approved', notes: 'Verified pricing matches 2026 rate card' },
    });
    expect(approveRes.statusCode).toBe(200);
    expect(approveRes.json().publishResult.published).toBe(false);
    expect(approveRes.json().publishResult.executionStatus).toBe('awaiting_connector');
    expect(approveRes.json().approval.status).toBe('approved');

    const rollbackRes = await app.inject({
      method: 'POST',
      url: '/api/approvals/appr_drain_1/decide',
      headers: owner({ 'x-signal-tenant': tenantId }),
      payload: { decision: 'rolled_back', notes: 'Reverting for seasonal pricing update' },
    });
    expect(rollbackRes.statusCode).toBe(200);
    expect(rollbackRes.json().approval.status).toBe('rolled_back');

    // 4. Encrypted vault stores secret and never leaks plaintext
    const storeSec = await app.inject({
      method: 'POST',
      url: '/api/secrets',
      headers: owner({ 'x-signal-tenant': tenantId }),
      payload: { provider: 'openai', keyName: 'api_key', value: 'sk-super-secret-value-999' },
    });
    expect(storeSec.statusCode).toBe(201);
    const listSec = await app.inject({
      method: 'GET',
      url: '/api/secrets',
      headers: owner({ 'x-signal-tenant': tenantId }),
    });
    expect(JSON.stringify(listSec.json())).not.toContain('sk-super-secret-value-999');

    // 5. OVELIO revenue attribution webhook
    const revRes = await app.inject({
      method: 'POST',
      url: `/api/projects/${projectId}/integrations/ovelio/events`,
      headers: owner({ 'x-signal-tenant': tenantId }),
      payload: {
        externalRef: 'OVL-LIVE-001',
        eventType: 'conversion',
        referrer: 'https://perplexity.ai/',
        landingUrl: 'https://harbourline.example/guides/cctv-drain-survey-cost',
        valuePence: 29500,
      },
    });
    expect(revRes.statusCode).toBe(201);
    expect(revRes.json().revenueEvent.sourceChannel).toBe('ai_perplexity');
  });
});
