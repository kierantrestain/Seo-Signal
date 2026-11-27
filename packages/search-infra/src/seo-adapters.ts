/**
 * Deterministic Keyword Intent Classifier & Topical Clustering.
 * Avoids LLM spend for standard SEO grouping and intent segmentation.
 */

export type SearchIntent = 'transactional' | 'commercial' | 'informational' | 'navigational';

const TRANSACTIONAL_RE = /\b(buy|book|hire|quote|order|emergency|near me|call out|callout|pricing|cost|price|cheap|for sale|agency|company|installer|contractor)\b/i;
const COMMERCIAL_RE = /\b(best|top|vs|versus|compare|comparison|review|reviews|alternative|alternatives|software|platform|tool|crm|provider|specialist)\b/i;
const INFORMATIONAL_RE = /\b(how|what|why|when|guide|tutorial|lifespan|meaning|checklist|insurance|claim|causes|symptoms|fix|repair|difference)\b/i;

export function classifyKeywordIntent(term: string, brandAliases: readonly string[] = []): SearchIntent {
  const lower = term.toLowerCase();
  if (brandAliases.some((a) => a.length >= 2 && lower.includes(a.toLowerCase()))) {
    return 'navigational';
  }
  if (COMMERCIAL_RE.test(lower)) return 'commercial';
  if (TRANSACTIONAL_RE.test(lower)) return 'transactional';
  if (INFORMATIONAL_RE.test(lower)) return 'informational';
  return 'commercial';
}

export interface KeywordClusterSummary {
  cluster: string;
  keywordCount: number;
  /** Sum over keywords with known volume; null when none is known. */
  totalMonthlyVolume: number | null;
  avgDifficulty: number | null;
  /** Keywords whose volume is known (from a provider or import). */
  measuredCount: number;
  avgRank: number | null;
  aiOverviewRate: number;
  terms: string[];
}

export function clusterKeywordsDeterministically(
  items: ReadonlyArray<{
    term: string;
    cluster?: string;
    monthlyVolume: number | null;
    difficulty: number | null;
    currentRank: number | null;
    aiOverviewPresent: boolean;
  }>,
): KeywordClusterSummary[] {
  const groups = new Map<string, typeof items[number][]>();

  for (const item of items) {
    const key =
      item.cluster?.trim() ||
      item.term
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')
        .split(/\s+/)
        .filter((w) => w.length > 3 && !['best', 'near', 'cost', 'price', 'guide', 'what', 'does'].includes(w))
        .slice(0, 2)
        .join(' ') ||
      'General';
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return Array.from(groups.entries())
    .map(([cluster, list]) => {
      const ranked = list.filter((x) => x.currentRank !== null).map((x) => x.currentRank as number);
      return {
        cluster,
        keywordCount: list.length,
        totalMonthlyVolume: list.some((x) => x.monthlyVolume != null) ? list.reduce((s, x) => s + (x.monthlyVolume ?? 0), 0) : null,
        avgDifficulty: (() => {
          const known = list.filter((x) => x.difficulty != null).map((x) => x.difficulty as number);
          return known.length ? Math.round(known.reduce((s, d) => s + d, 0) / known.length) : null;
        })(),
        measuredCount: list.filter((x) => x.monthlyVolume != null).length,
        avgRank: ranked.length > 0 ? Math.round((ranked.reduce((s, r) => s + r, 0) / ranked.length) * 10) / 10 : null,
        aiOverviewRate: Math.round((list.filter((x) => x.aiOverviewPresent).length / Math.max(1, list.length)) * 100),
        terms: list.map((x) => x.term),
      };
    })
    .sort((a, b) => (b.totalMonthlyVolume ?? -1) - (a.totalMonthlyVolume ?? -1));
}
