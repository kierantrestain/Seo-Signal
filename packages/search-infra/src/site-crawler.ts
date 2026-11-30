import * as cheerio from 'cheerio';
import {
  normalizeHostname,
  type PageAuditResult,
  type TechnicalDefect,
} from '@signal/contracts';
import { safeFetch, type SafeFetchOptions, type SafeFetchResult } from './safe-http.js';
import { auditHtmlDocument, detectSiteLevelDefects } from './technical-auditor.js';

/**
 * Comprehensive Multi-Page Site Crawler built on DNS-aware `safeFetch`.
 * - Fetches & parses robots.txt (evaluating rules for Googlebot, Bingbot, OAI-SearchBot,
 *   GPTBot, ClaudeBot, Claude-SearchBot, PerplexityBot, Google-Extended).
 * - Discovers URLs via sitemap.xml (including sitemap indexes) + BFS internal link graph.
 * - Supports incremental monitoring via `previousHashes` (skips unchanged pages cleanly).
 * - Computes orphan pages (sitemap URLs with 0 internal inbound links), duplicate meta
 *   descriptions, hreflang/OpenGraph/mixed-content/render-blocking/accessibility checks,
 *   and grouped issues across affected pages.
 */

export interface RobotsPolicySummary {
  found: boolean;
  sitemaps: string[];
  aiCrawlerAccess: Record<string, 'allowed' | 'disallowed' | 'partial'>;
  blockedAiCrawlers: string[];
}

export interface GroupedCrawlIssue {
  code: string;
  category: TechnicalDefect['category'];
  severity: TechnicalDefect['severity'];
  message: string;
  recommendation: string;
  affectedCount: number;
  affectedUrls: string[];
  sampleEvidence: string;
}

export interface MultiPageCrawlPage extends PageAuditResult {
  internalLinks: string[];
  skippedUnchanged?: boolean;
}

export interface InternalLinkOpportunity {
  sourceUrl: string;
  targetUrl: string;
  suggestedAnchorText: string;
  sharedTopics: string[];
  targetInboundCount: number;
  evidence: string;
}

export interface MultiPageCrawlResult {
  seedUrl: string;
  pagesDiscovered: number;
  pagesCrawled: number;
  pagesUnchanged: number;
  avgReadinessScore: number;
  robots: RobotsPolicySummary;
  orphanUrls: string[];
  internalLinkOpportunities: InternalLinkOpportunity[];
  groupedIssues: GroupedCrawlIssue[];
  pages: MultiPageCrawlPage[];
}

const AI_BOTS_TO_CHECK = [
  'OAI-SearchBot',
  'GPTBot',
  'PerplexityBot',
  'Claude-SearchBot',
  'ClaudeBot',
  'Google-Extended',
  'Googlebot',
  'Bingbot',
] as const;

export function parseRobotsTxt(raw: string): RobotsPolicySummary {
  const sitemaps: string[] = [];
  const rulesByAgent = new Map<string, { allow: string[]; disallow: string[] }>();
  let currentAgents: string[] = [];
  let sawRuleInGroup = false;

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) {
      sawRuleInGroup = false;
      continue;
    }
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();

    if (key === 'sitemap' && val) {
      sitemaps.push(val);
    } else if (key === 'user-agent' && val) {
      const ua = val.toLowerCase();
      if (sawRuleInGroup) {
        currentAgents = [ua];
        sawRuleInGroup = false;
      } else if (!currentAgents.includes(ua)) {
        currentAgents.push(ua);
      }
      if (!rulesByAgent.has(ua)) rulesByAgent.set(ua, { allow: [], disallow: [] });
    } else if (key === 'disallow') {
      sawRuleInGroup = true;
      for (const ua of currentAgents) {
        rulesByAgent.get(ua)?.disallow.push(val);
      }
    } else if (key === 'allow') {
      sawRuleInGroup = true;
      for (const ua of currentAgents) {
        rulesByAgent.get(ua)?.allow.push(val);
      }
    }
  }

  const aiCrawlerAccess: Record<string, 'allowed' | 'disallowed' | 'partial'> = {};
  const blockedAiCrawlers: string[] = [];
  const wildcard = rulesByAgent.get('*') ?? { allow: [], disallow: [] };

  for (const bot of AI_BOTS_TO_CHECK) {
    const specific = rulesByAgent.get(bot.toLowerCase());
    const effective = specific ?? wildcard;
    const blocksRoot = effective.disallow.some((d) => d === '/');
    const blocksSome = effective.disallow.some((d) => d.length > 0 && d !== '/');
    const allowsRoot = effective.allow.some((a) => a === '/');

    if (blocksRoot && !allowsRoot) {
      aiCrawlerAccess[bot] = 'disallowed';
      if (bot !== 'Googlebot' && bot !== 'Bingbot') blockedAiCrawlers.push(bot);
    } else if (blocksSome) {
      aiCrawlerAccess[bot] = 'partial';
    } else {
      aiCrawlerAccess[bot] = 'allowed';
    }
  }

  return {
    found: raw.trim().length > 0,
    sitemaps: Array.from(new Set(sitemaps)),
    aiCrawlerAccess,
    blockedAiCrawlers,
  };
}

export function extractSitemapUrls(xml: string, maxUrls = 100): { urls: string[]; nestedSitemaps: string[] } {
  const urls: string[] = [];
  const nestedSitemaps: string[] = [];
  const isIndex = /<sitemapindex\b/i.test(xml);
  const locRe = /<loc>\s*([^<]+?)\s*<\/loc>/gi;
  let m: RegExpExecArray | null;
  while ((m = locRe.exec(xml)) !== null) {
    const loc = m[1]!.replace(/&amp;/g, '&').trim();
    if (!loc.startsWith('http://') && !loc.startsWith('https://')) continue;
    if (isIndex) nestedSitemaps.push(loc);
    else urls.push(loc);
    if (urls.length >= maxUrls) break;
  }
  return { urls: Array.from(new Set(urls)), nestedSitemaps: Array.from(new Set(nestedSitemaps)) };
}

/**
 * Extended Seonaut/GEOptimize-adapted page rules layered cleanly on top of auditHtmlDocument:
 * hreflang validity, OpenGraph completeness, mixed content, render-blocking scripts,
 * semantic landmarks, and form input labels.
 */
export function auditExtendedHtmlRules(url: string, html: string): TechnicalDefect[] {
  const $ = cheerio.load(html);
  const extra: TechnicalDefect[] = [];

  // 1. OpenGraph social/AI card metadata
  const ogTitle = $('meta[property="og:title"]').attr('content')?.trim();
  const ogDesc = $('meta[property="og:description"]').attr('content')?.trim();
  if (!ogTitle || !ogDesc) {
    extra.push({
      code: 'OPENGRAPH_INCOMPLETE',
      category: 'metadata',
      severity: 'low',
      url,
      message: 'Incomplete OpenGraph metadata (og:title / og:description)',
      evidence: `og:title=${ogTitle ? 'present' : 'missing'}, og:description=${ogDesc ? 'present' : 'missing'}`,
      recommendation: 'Add og:title and og:description matching your canonical title and summary for clean social/AI card previews.',
    });
  }

  // 2. Hreflang reciprocal/format check
  const hreflangLinks = $('link[rel="alternate"][hreflang]');
  if (hreflangLinks.length > 0) {
    let invalidLang = false;
    hreflangLinks.each((_, el) => {
      const code = ($(el).attr('hreflang') ?? '').trim();
      if (code !== 'x-default' && !/^[a-z]{2}(-[A-Z]{2})?$/i.test(code)) {
        invalidLang = true;
      }
    });
    if (invalidLang) {
      extra.push({
        code: 'HREFLANG_INVALID_CODE',
        category: 'canonical',
        severity: 'high',
        url,
        message: 'Invalid BCP-47 hreflang language/region code detected',
        evidence: 'One or more <link rel="alternate" hreflang="..."> tags failed BCP-47 syntax validation',
        recommendation: 'Use valid ISO 639-1 language and ISO 3166-1 Alpha-2 region codes (e.g. en-GB, en-US, x-default).',
      });
    }
  }

  // 3. Mixed content on HTTPS pages
  if (url.startsWith('https://')) {
    const insecureAssets = $('img[src^="http://"], script[src^="http://"], link[href^="http://"]').length;
    if (insecureAssets > 0) {
      extra.push({
        code: 'MIXED_CONTENT_ASSETS',
        category: 'performance',
        severity: 'high',
        url,
        message: `${insecureAssets} insecure http:// asset(s) loaded on HTTPS page`,
        evidence: `${insecureAssets} img/script/link tags reference plain HTTP URLs`,
        recommendation: 'Upgrade all embedded scripts, stylesheets, and image URLs to HTTPS.',
      });
    }
  }

  // 4. Render-blocking head scripts (sync <script src> without defer/async)
  let blockingScripts = 0;
  $('head script[src]').each((_, el) => {
    const hasAsync = $(el).attr('async') !== undefined;
    const hasDefer = $(el).attr('defer') !== undefined;
    const isModule = $(el).attr('type') === 'module';
    if (!hasAsync && !hasDefer && !isModule) blockingScripts += 1;
  });
  if (blockingScripts >= 3) {
    extra.push({
      code: 'RENDER_BLOCKING_SCRIPTS',
      category: 'performance',
      severity: 'medium',
      url,
      message: `${blockingScripts} synchronous render-blocking scripts in <head>`,
      evidence: `${blockingScripts} <script src> elements lack defer, async, or type="module"`,
      recommendation: 'Add defer or async to non-critical scripts to improve LCP and First Contentful Paint.',
    });
  }

  // 5. Accessibility: main landmark + unlabelled form inputs
  if ($('main, [role="main"]').length === 0) {
    extra.push({
      code: 'A11Y_MISSING_MAIN_LANDMARK',
      category: 'accessibility',
      severity: 'low',
      url,
      message: 'Missing <main> landmark element',
      evidence: '0 <main> or [role="main"] elements found',
      recommendation: 'Wrap primary page content in a single <main> landmark for assistive technology and clean main-content extraction.',
    });
  }

  let unlabelledInputs = 0;
  $('input:not([type="hidden"]):not([type="submit"]):not([type="button"])').each((_, el) => {
    const id = $(el).attr('id');
    const aria = $(el).attr('aria-label') || $(el).attr('aria-labelledby');
    const hasLabel = id ? $(`label[for="${id}"]`).length > 0 : false;
    const wrapped = $(el).parents('label').length > 0;
    if (!aria && !hasLabel && !wrapped) unlabelledInputs += 1;
  });
  if (unlabelledInputs > 0) {
    extra.push({
      code: 'A11Y_UNLABELLED_FORM_INPUTS',
      category: 'accessibility',
      severity: 'medium',
      url,
      message: `${unlabelledInputs} form input(s) lack accessible labels`,
      evidence: `${unlabelledInputs} inputs missing <label>, aria-label, or aria-labelledby`,
      recommendation: 'Associate every form input with a visible <label for="..."> or explicit aria-label.',
    });
  }

  return extra;
}

export function extractSameHostLinks(pageUrl: string, html: string): string[] {
  const $ = cheerio.load(html);
  const host = normalizeHostname(pageUrl);
  const links = new Set<string>();
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href')?.trim();
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
      return;
    }
    try {
      const resolved = new URL(href, pageUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return;
      if (normalizeHostname(resolved.toString()) !== host) return;
      resolved.hash = '';
      // Skip binary asset extensions
      if (/\.(pdf|png|jpg|jpeg|gif|webp|svg|zip|mp4|css|js|ico)$/i.test(resolved.pathname)) return;
      links.add(resolved.toString());
    } catch {
      // ignore invalid URLs
    }
  });
  return Array.from(links);
}

export function groupDefectsAcrossPages(defects: readonly TechnicalDefect[]): GroupedCrawlIssue[] {
  const map = new Map<string, GroupedCrawlIssue>();
  for (const d of defects) {
    const existing = map.get(d.code);
    if (existing) {
      if (!existing.affectedUrls.includes(d.url)) {
        existing.affectedUrls.push(d.url);
        existing.affectedCount = existing.affectedUrls.length;
      }
    } else {
      map.set(d.code, {
        code: d.code,
        category: d.category,
        severity: d.severity,
        message: d.message,
        recommendation: d.recommendation,
        affectedCount: 1,
        affectedUrls: [d.url],
        sampleEvidence: d.evidence,
      });
    }
  }
  const rank: Record<TechnicalDefect['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  return Array.from(map.values()).sort(
    (a, b) => rank[a.severity] - rank[b.severity] || b.affectedCount - a.affectedCount,
  );
}

export async function runMultiPageSiteCrawl(params: {
  seedUrl: string;
  maxPages?: number;
  previousHashes?: ReadonlyMap<string, string>;
  fetchOptions?: SafeFetchOptions;
  /** Test seam to supply fixture responses without real network I/O. */
  fetchPage?: (url: string) => Promise<SafeFetchResult>;
}): Promise<MultiPageCrawlResult> {
  const maxPages = Math.max(1, Math.min(50, params.maxPages ?? 15));
  const doFetch = params.fetchPage ?? ((url: string) => safeFetch(url, params.fetchOptions));
  const origin = new URL(params.seedUrl).origin;
  const seedHost = normalizeHostname(params.seedUrl);

  // 1. Fetch robots.txt
  let robots: RobotsPolicySummary = { found: false, sitemaps: [], aiCrawlerAccess: {}, blockedAiCrawlers: [] };
  try {
    const r = await doFetch(`${origin}/robots.txt`);
    if (r.status >= 200 && r.status < 300) {
      robots = parseRobotsTxt(r.body);
    }
  } catch {
    // robots.txt unavailable
  }

  // 2. Discover URLs from sitemap.xml (or robots-declared sitemaps)
  const sitemapCandidates = robots.sitemaps.length > 0 ? robots.sitemaps.slice(0, 2) : [`${origin}/sitemap.xml`];
  const sitemapUrls = new Set<string>();
  for (const smUrl of sitemapCandidates) {
    try {
      const smRes = await doFetch(smUrl);
      if (smRes.status >= 200 && smRes.status < 300 && smRes.body.includes('<loc>')) {
        const parsed = extractSitemapUrls(smRes.body, maxPages * 2);
        for (const u of parsed.urls) {
          if (normalizeHostname(u) === seedHost) sitemapUrls.add(u);
        }
        // Follow up to 2 nested sitemaps if sitemap index
        for (const sub of parsed.nestedSitemaps.slice(0, 2)) {
          try {
            const subRes = await doFetch(sub);
            if (subRes.status >= 200 && subRes.status < 300) {
              for (const u of extractSitemapUrls(subRes.body, maxPages).urls) {
                if (normalizeHostname(u) === seedHost) sitemapUrls.add(u);
              }
            }
          } catch {
            // ignore nested sitemap failure
          }
        }
      }
    } catch {
      // sitemap unavailable
    }
  }

  // 3. BFS crawl starting with seedUrl + sitemap URLs
  const queue: string[] = [params.seedUrl, ...Array.from(sitemapUrls)];
  const queued = new Set<string>(queue);
  const visited = new Set<string>();
  const inboundCounts = new Map<string, number>();
  const pages: MultiPageCrawlPage[] = [];
  let pagesUnchanged = 0;

  while (queue.length > 0 && pages.length < maxPages) {
    const nextUrl = queue.shift()!;
    if (visited.has(nextUrl)) continue;
    visited.add(nextUrl);

    let res: SafeFetchResult;
    try {
      res = await doFetch(nextUrl);
    } catch {
      continue;
    }

    const baseAudit = auditHtmlDocument({
      url: nextUrl,
      finalUrl: res.finalUrl,
      statusCode: res.status,
      html: res.body,
      responseTimeMs: res.elapsedMs,
      redirectHops: res.redirectHops,
      dataOrigin: 'live_observed',
    });

    const extraDefects = res.status >= 200 && res.status < 300 ? auditExtendedHtmlRules(nextUrl, res.body) : [];
    const internalLinks = res.status >= 200 && res.status < 300 ? extractSameHostLinks(res.finalUrl, res.body) : [];
    const skippedUnchanged = params.previousHashes?.get(nextUrl) === baseAudit.contentHash;
    if (skippedUnchanged) pagesUnchanged += 1;

    for (const target of internalLinks) {
      inboundCounts.set(target, (inboundCounts.get(target) ?? 0) + 1);
      if (!queued.has(target) && queued.size < maxPages * 3) {
        queued.add(target);
        queue.push(target);
      }
    }

    const allPageDefects = [...baseAudit.defects, ...extraDefects];
    const penalty: Record<TechnicalDefect['severity'], number> = {
      critical: 22,
      high: 12,
      medium: 6,
      low: 3,
      info: 0,
    };
    const score = Math.max(0, Math.min(100, Math.round(100 - allPageDefects.reduce((s, d) => s + penalty[d.severity], 0))));

    pages.push({
      ...baseAudit,
      defects: allPageDefects,
      readinessScore: score,
      internalLinks,
      skippedUnchanged,
    });
  }

  // 4. Site-level checks: duplicates (titles, meta descriptions, content hashes) + orphan pages + robots AI blocks
  const siteDefects: TechnicalDefect[] = [...detectSiteLevelDefects(pages)];

  // Duplicate meta descriptions
  const byMeta = new Map<string, string[]>();
  for (const p of pages) {
    if (p.metaDescription) {
      const k = p.metaDescription.toLowerCase();
      byMeta.set(k, [...(byMeta.get(k) ?? []), p.url]);
    }
  }
  for (const [desc, urls] of byMeta) {
    if (urls.length > 1) {
      siteDefects.push({
        code: 'DUPLICATE_META_DESCRIPTION',
        category: 'metadata',
        severity: 'medium',
        url: urls[0]!,
        message: `Duplicate meta description shared across ${urls.length} URLs`,
        evidence: `"${desc.slice(0, 90)}" on ${urls.join(', ')}`,
        recommendation: 'Write unique meta descriptions summarizing each distinct URL.',
      });
    }
  }

  // Orphan pages: present in sitemap (and not homepage/seedUrl) with 0 internal inbound links from crawled pages
  const orphanUrls: string[] = [];
  for (const smUrl of sitemapUrls) {
    if (smUrl === params.seedUrl || smUrl === `${origin}/` || smUrl === origin) continue;
    if ((inboundCounts.get(smUrl) ?? 0) === 0 && pages.length > 1) {
      orphanUrls.push(smUrl);
      siteDefects.push({
        code: 'ORPHAN_PAGE',
        category: 'links',
        severity: 'medium',
        url: smUrl,
        message: 'Sitemap URL has 0 internal inbound links from crawled pages',
        evidence: `${smUrl} listed in sitemap.xml but unlinked by any crawled page`,
        recommendation: 'Add contextual internal links from relevant hub/category pages so search and AI crawlers discover it naturally.',
      });
    }
  }

  // Robots.txt blocking AI search crawlers (OAI-SearchBot / PerplexityBot / Claude-SearchBot)
  const blockedSearchBots = robots.blockedAiCrawlers.filter((b) =>
    ['OAI-SearchBot', 'PerplexityBot', 'Claude-SearchBot'].includes(b),
  );
  if (blockedSearchBots.length > 0) {
    siteDefects.push({
      code: 'ROBOTS_BLOCKS_AI_SEARCH_BOTS',
      category: 'indexability',
      severity: 'high',
      url: `${origin}/robots.txt`,
      message: `robots.txt disallows AI search indexing crawler(s): ${blockedSearchBots.join(', ')}`,
      evidence: `Blocked crawlers in ${origin}/robots.txt: ${blockedSearchBots.join(', ')}`,
      recommendation: 'Allow OAI-SearchBot, PerplexityBot, and Claude-SearchBot if you want citations in AI search answers (you can still disallow training bots like GPTBot separately).',
    });
  }

  // Internal linking opportunities: recommend contextual links from topically overlapping hub pages
  // to orphan URLs and under-linked pages (< 2 inbound links)
  const STOP_WORDS = new Set(['https', 'http', 'www', 'com', 'co', 'uk', 'org', 'net', 'html', 'index', 'page', 'the', 'and', 'for', 'with', 'from']);
  const tokenizeUrlAndTitle = (u: string, title?: string | null): Set<string> => {
    const raw = `${u} ${title ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ');
    return new Set(raw.split(/\s+/).filter((t) => t.length >= 3 && !STOP_WORDS.has(t)));
  };
  const deriveAnchor = (u: string, title?: string | null): string => {
    if (title && title.trim().length >= 4) return title.trim().split(/\s*[|–—-]\s*/)[0]!.slice(0, 65);
    try {
      const segs = new URL(u).pathname.split('/').filter(Boolean);
      const last = segs[segs.length - 1] ?? 'homepage';
      return last.replace(/[-_]+/g, ' ').replace(/\.\w+$/, '').trim() || 'learn more';
    } catch {
      return 'learn more';
    }
  };

  const pageByUrl = new Map(pages.map((p) => [p.url, p]));
  const underLinkedTargets = Array.from(
    new Set([
      ...orphanUrls,
      ...pages
        .filter((p) => p.url !== params.seedUrl && p.url !== `${origin}/` && (inboundCounts.get(p.url) ?? 0) < 2)
        .map((p) => p.url),
    ]),
  );

  const internalLinkOpportunities: InternalLinkOpportunity[] = [];
  for (const targetUrl of underLinkedTargets) {
    const targetPage = pageByUrl.get(targetUrl);
    const targetTokens = tokenizeUrlAndTitle(targetUrl, targetPage?.title);
    const inbound = inboundCounts.get(targetUrl) ?? 0;

    let bestSource: MultiPageCrawlPage | null = null;
    let bestOverlap: string[] = [];
    let bestScore = -1;

    for (const candidate of pages) {
      if (candidate.url === targetUrl) continue;
      if (candidate.internalLinks.includes(targetUrl)) continue;
      const candTokens = tokenizeUrlAndTitle(candidate.url, candidate.title);
      const shared = Array.from(targetTokens).filter((t) => candTokens.has(t));
      const score = shared.length * 10 + Math.min(5, candidate.internalLinks.length);
      if (score > bestScore) {
        bestScore = score;
        bestSource = candidate;
        bestOverlap = shared.slice(0, 4);
      }
    }

    if (bestSource) {
      internalLinkOpportunities.push({
        sourceUrl: bestSource.url,
        targetUrl,
        suggestedAnchorText: deriveAnchor(targetUrl, targetPage?.title),
        sharedTopics: bestOverlap,
        targetInboundCount: inbound,
        evidence:
          inbound === 0
            ? `Orphan URL (0 inbound links); ${bestSource.url} does not link here${bestOverlap.length ? ` despite shared topics: ${bestOverlap.join(', ')}` : ''}`
            : `Low internal authority (${inbound} inbound link); add contextual link from ${bestSource.url}${bestOverlap.length ? ` (shared topics: ${bestOverlap.join(', ')})` : ''}`,
      });
    }
  }

  const allDefects = [...pages.flatMap((p) => p.defects), ...siteDefects];
  const groupedIssues = groupDefectsAcrossPages(allDefects);
  const avgReadinessScore =
    pages.length > 0 ? Math.round(pages.reduce((s, p) => s + p.readinessScore, 0) / pages.length) : 0;

  return {
    seedUrl: params.seedUrl,
    pagesDiscovered: queued.size,
    pagesCrawled: pages.length,
    pagesUnchanged,
    avgReadinessScore,
    robots,
    orphanUrls,
    internalLinkOpportunities: internalLinkOpportunities.slice(0, 20),
    groupedIssues,
    pages,
  };
}
