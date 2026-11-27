import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createDatabase, eq, projects, resolveApiToken } from '@signal/db';
import { hasPermission } from '@signal/contracts';
import { analyzeServerLogs, auditHtmlDocument } from '@signal/search-infra';
import { detectBrandInText, extractCitations } from '@signal/ai-visibility';
import { evaluateFactualFidelity, simulateContentIntervention } from '@signal/intelligence';

/**
 * SIGNAL Model Context Protocol (MCP) Server.
 * Exposes SIGNAL's deterministic auditing, brand/citation analysis, retrieval simulation,
 * factual fidelity gate, and project evidence store to compatible AI agents.
 */
async function main() {
  const dbHandle = await createDatabase({
    databaseUrl: process.env.DATABASE_URL,
    pglitePath: process.env.SIGNAL_PGLITE_PATH ?? '.signal-data/pglite',
  });
  // The MCP server acts with exactly one tenant-bound API token (create one in Settings → API tokens).
  // Tool arguments can never select another tenant.
  const token = process.env.SIGNAL_API_TOKEN;
  if (!token) throw new Error('SIGNAL_API_TOKEN is required (a tenant-bound SIGNAL API token)');
  const ctx = await resolveApiToken(dbHandle.db, token);
  if (!ctx) throw new Error('SIGNAL_API_TOKEN is invalid, expired or revoked');

  const server = new Server(
    { name: 'signal-search-intelligence', version: '1.0.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'signal_list_projects',
        description: 'List SIGNAL projects in the workspace bound to this server\'s API token, with domain, budget, and provenance status.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'signal_audit_html',
        description: 'Run SIGNAL deterministic 18-rule technical SEO & content-readiness audit on an HTML document.',
        inputSchema: {
          type: 'object',
          required: ['url', 'html'],
          properties: {
            url: { type: 'string' },
            html: { type: 'string' },
            statusCode: { type: 'number', default: 200 },
          },
        },
      },
      {
        name: 'signal_analyze_ai_response',
        description: 'Run high-precision brand mention detection and citation extraction on an AI engine answer.',
        inputSchema: {
          type: 'object',
          required: ['text', 'brandName', 'brandDomain'],
          properties: {
            text: { type: 'string' },
            brandName: { type: 'string' },
            brandDomain: { type: 'string' },
            aliases: { type: 'array', items: { type: 'string' } },
          },
        },
      },
      {
        name: 'signal_simulate_and_validate',
        description: 'Run local retrieval simulation (BM25 + extractability) and Factual Fidelity Gate before proposing content changes.',
        inputSchema: {
          type: 'object',
          required: ['query', 'brandName', 'brandDomain', 'baselineText', 'candidateText', 'sourceEvidenceText'],
          properties: {
            query: { type: 'string' },
            brandName: { type: 'string' },
            brandDomain: { type: 'string' },
            baselineText: { type: 'string' },
            candidateText: { type: 'string' },
            sourceEvidenceText: { type: 'string' },
          },
        },
      },
      {
        name: 'signal_analyze_crawler_logs',
        description: 'Parse web server access logs to classify AI search crawlers, training bots, and AI referral visits.',
        inputSchema: {
          type: 'object',
          required: ['rawLogs'],
          properties: { rawLogs: { type: 'string' } },
        },
      },
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    const a = args as Record<string, unknown>;

    if (name === 'signal_list_projects') {
      if (!hasPermission(ctx.role, 'workspace:read')) throw new Error('FORBIDDEN');
      const rows = await dbHandle.db.select().from(projects).where(eq(projects.tenantId, ctx.tenantId));
      return { content: [{ type: 'text', text: JSON.stringify(rows, null, 2) }] };
    }

    if (name === 'signal_audit_html') {
      const result = auditHtmlDocument({
        url: String(a.url),
        html: String(a.html),
        statusCode: Number(a.statusCode ?? 200),
        responseTimeMs: 100,
      });
      return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
    }

    if (name === 'signal_analyze_ai_response') {
      const text = String(a.text);
      const brandName = String(a.brandName);
      const brandDomain = String(a.brandDomain);
      const aliases = Array.isArray(a.aliases) ? a.aliases.map(String) : [];
      const brand = detectBrandInText(text, { brandName, aliases, primaryDomain: brandDomain });
      const citations = extractCitations(text, { brandDomains: [brandDomain] });
      return { content: [{ type: 'text', text: JSON.stringify({ brand, citations }, null, 2) }] };
    }

    if (name === 'signal_simulate_and_validate') {
      const simulation = simulateContentIntervention({
        query: String(a.query),
        baselineBrandDoc: {
          id: 'base',
          domain: String(a.brandDomain),
          isBrand: true,
          title: String(a.query),
          bodyText: String(a.baselineText),
        },
        candidateBrandDoc: {
          id: 'cand',
          domain: String(a.brandDomain),
          isBrand: true,
          title: String(a.query),
          bodyText: String(a.candidateText),
        },
        competitorDocs: [],
      });
      const factualGate = evaluateFactualFidelity({
        candidateText: String(a.candidateText),
        sourceEvidenceText: String(a.sourceEvidenceText),
        brandName: String(a.brandName),
      });
      return { content: [{ type: 'text', text: JSON.stringify({ simulation, factualGate }, null, 2) }] };
    }

    if (name === 'signal_analyze_crawler_logs') {
      const summary = analyzeServerLogs(String(a.rawLogs));
      return { content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }] };
    }

    throw new Error(`Unknown SIGNAL MCP tool: ${name}`);
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[SIGNAL MCP] Fatal error:', err);
  process.exit(1);
});
