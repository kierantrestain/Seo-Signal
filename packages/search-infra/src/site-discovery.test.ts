import { describe, expect, it } from 'vitest';
import { discoverSite, parseRobots, type DiscoveryFetcher } from './site-discovery.js';

const HOME = `<!doctype html><html lang="en-GB"><head>
<title>Scriptly | Screenwriting software for film and TV writers</title>
<meta name="description" content="Scriptly is screenwriting software for independent filmmakers and TV writers.">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication","name":"Scriptly","applicationCategory":"BusinessApplication",
 "offers":{"@type":"Offer","price":"9.99","priceCurrency":"GBP"},"audience":{"@type":"Audience","audienceType":"Screenwriters"}}</script>
<script type="application/ld+json">{"@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Can I import Final Draft files?"}]}</script>
</head><body><header><nav><a href="/">Home</a><a href="/features/collaboration">Real-time collaboration</a><a href="/features/formatting">Industry formatting</a><a href="/pricing">Pricing</a><a href="https://twitter.com/x">Twitter</a></nav></header>
<h1>Write your screenplay for film and television</h1><h2>How long is a feature screenplay?</h2></body></html>`;

const pages: Record<string, { status: number; body: string }> = {
  'https://scriptly.example/': { status: 200, body: HOME },
  'https://scriptly.example/robots.txt': { status: 200, body: 'User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /admin\nSitemap: https://scriptly.example/sitemap.xml' },
  'https://scriptly.example/sitemap.xml': {
    status: 200,
    body: '<urlset><url><loc>https://scriptly.example/</loc></url><url><loc>https://scriptly.example/blog/a</loc></url><url><loc>https://scriptly.example/blog/b</loc></url><url><loc>https://scriptly.example/compare/scriptly-vs-final-draft</loc></url></urlset>',
  },
};
const fetcher: DiscoveryFetcher = async (url) => {
  const p = pages[url];
  return p ? { status: p.status, body: p.body, finalUrl: url, redirectHops: 0, headers: {}, truncated: false, elapsedMs: 1 } : { status: 404, body: '', finalUrl: url, redirectHops: 0, headers: {}, truncated: false, elapsedMs: 1 };
};

describe('discoverSite', () => {
  it('extracts evidence-backed identity, offerings, pricing, audiences, questions, structure and competitors', async () => {
    const d = await discoverSite('scriptly.example', { language: 'en-GB', fetcher });
    expect(d.reachable).toBe(true);
    expect(d.identity.name).toMatchObject({ value: 'Scriptly', confidence: 'high' });
    expect(d.identity.name!.evidence[0]!.source).toBe('json-ld');
    expect(d.businessTypes.map((b) => b.value)).toContain('SoftwareApplication');
    expect(d.offerings.map((o) => o.value)).toEqual(expect.arrayContaining(['Scriptly', 'Real-time collaboration', 'Industry formatting']));
    expect(d.offerings.map((o) => o.value)).not.toContain('Twitter');
    expect(d.pricing.offers[0]!.value).toEqual({ name: 'Scriptly', price: '9.99', currency: 'GBP' });
    expect(d.pricing.pageUrl).toBe('https://scriptly.example/pricing');
    expect(d.audiences[0]).toMatchObject({ value: 'Screenwriters', confidence: 'high' });
    expect(d.buyerQuestions.map((q) => q.value)).toEqual(expect.arrayContaining(['Can I import Final Draft files?', 'How long is a feature screenplay?']));
    expect(d.structure).toMatchObject({ pageCount: 4 });
    expect(d.structure.sections[0]).toEqual({ path: '/blog', count: 2 });
    expect(d.robots.blockedAiCrawlers).toEqual(['GPTBot']);
    expect(d.competitorCandidates.map((c) => c.value)).toEqual(['Final Draft']);
    expect(d.seedKeywords.map((k) => k.term)).toEqual(expect.arrayContaining(['scriptly', 'scriptly pricing', 'final draft alternatives']));
    expect(d.seedPrompts.map((p) => p.text)).toContain('Scriptly vs Final Draft: which is better?');
  });

  it('reports gaps instead of inventing facts for an unreachable or bare site', async () => {
    const d = await discoverSite('https://missing.example', { fetcher });
    expect(d.reachable).toBe(false);
    expect(d.identity.name).toBeNull();
    expect(d.offerings).toEqual([]);
    expect(d.seedKeywords).toEqual([]);
    expect(d.gaps.join(' ')).toMatch(/could not be fetched/);
    expect(d.gaps.join(' ')).toMatch(/Competitors cannot be identified/);
  });

  it('parses robots groups, including wildcard disallow', () => {
    expect(parseRobots('User-agent: *\nDisallow: /').blockedAiCrawlers).toContain('ClaudeBot');
    expect(parseRobots('User-agent: ClaudeBot\nAllow: /\n\nUser-agent: *\nDisallow: /').blockedAiCrawlers).not.toContain('ClaudeBot');
  });
});
