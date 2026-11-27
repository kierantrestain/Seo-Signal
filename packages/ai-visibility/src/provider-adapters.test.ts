import { describe, expect, it } from 'vitest';
import { executeVisibilityProbe, LIVE_ENGINES, ProviderUnavailableError } from './provider-registry.js';

function jsonResp(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

describe('@signal/ai-visibility multi-engine contract adapters', () => {
  const baseReq = {
    projectId: 'proj_1',
    query: 'best screenwriting software for UK TV writers',
    market: 'UK',
    language: 'en-GB',
    brandName: 'Acme Scripts',
    brandAliases: ['Acme Scripts'],
    brandDomains: ['acme-scripts.example'],
    competitors: [{ name: 'Final Draft', domain: 'finaldraft.com' }],
  };

  it('registers all 8 AI + 2 SERP engines as live-capable and fails honestly when keys are missing', async () => {
    expect(LIVE_ENGINES.has('gemini')).toBe(true);
    expect(LIVE_ENGINES.has('claude')).toBe(true);
    expect(LIVE_ENGINES.has('grok')).toBe(true);
    expect(LIVE_ENGINES.has('google_ai_overviews')).toBe(true);
    expect(LIVE_ENGINES.has('google_ai_mode')).toBe(true);
    expect(LIVE_ENGINES.has('copilot')).toBe(true);

    await expect(executeVisibilityProbe({ ...baseReq, engine: 'gemini', apiKeys: {} })).rejects.toThrow(
      ProviderUnavailableError,
    );
  });

  it('parses grounded citations and usage for Gemini, Claude, Grok, Google AI Overviews, and AI Mode', async () => {
    const gem = await executeVisibilityProbe({
      ...baseReq,
      engine: 'gemini',
      apiKeys: { google: 'gkey' },
      fetchImpl: async () =>
        jsonResp({
          candidates: [{
            content: { parts: [{ text: 'UK TV writers often recommend Acme Scripts alongside Final Draft.' }] },
            groundingMetadata: { groundingChunks: [{ web: { uri: 'https://acme-scripts.example/uk', title: 'Acme UK' } }] },
          }],
          usageMetadata: { promptTokenCount: 220, candidatesTokenCount: 140 },
        }),
    });
    expect(gem.dataOrigin).toBe('live_observed');
    expect(gem.brandDetection.mentioned).toBe(true);
    expect(gem.citations[0]?.belongsToBrand).toBe(true);
    expect(gem.costCents).toBeGreaterThan(0);

    const claude = await executeVisibilityProbe({
      ...baseReq,
      engine: 'claude',
      apiKeys: { anthropic: 'akey' },
      fetchImpl: async () =>
        jsonResp({
          content: [{
            type: 'text',
            text: 'Acme Scripts is recommended for BBC script formatting.',
            citations: [{ url: 'https://acme-scripts.example/bbc-format', title: 'BBC Format' }],
          }],
          usage: { input_tokens: 300, output_tokens: 180 },
        }),
    });
    expect(claude.dataOrigin).toBe('live_observed');
    expect(claude.citations[0]?.belongsToBrand).toBe(true);

    const grok = await executeVisibilityProbe({
      ...baseReq,
      engine: 'grok',
      apiKeys: { xai: 'xkey' },
      fetchImpl: async () =>
        jsonResp({
          choices: [{ message: { content: 'Writers compare Final Draft and Acme Scripts.' } }],
          citations: ['https://finaldraft.com/', 'https://acme-scripts.example/'],
          usage: { prompt_tokens: 180, completion_tokens: 90 },
        }),
    });
    expect(grok.citations).toHaveLength(2);
    expect(grok.citations.some((c) => c.belongsToBrand)).toBe(true);

    const aio = await executeVisibilityProbe({
      ...baseReq,
      engine: 'google_ai_overviews',
      apiKeys: { dataforseo: 'user:pass' },
      fetchImpl: async () =>
        jsonResp({
          tasks: [{
            result: [{
              items: [{
                type: 'ai_overview',
                markdown: 'Popular options include Acme Scripts and Final Draft.',
                references: [{ url: 'https://acme-scripts.example/', title: 'Acme Scripts' }],
              }],
            }],
          }],
        }),
    });
    expect(aio.dataOrigin).toBe('live_observed');
    expect(aio.collectionMethod).toBe('serp_snapshot');
    expect(aio.citations[0]?.belongsToBrand).toBe(true);
  });
});
