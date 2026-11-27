import { normalizeHostname } from '@signal/contracts';
import { classifyKeywordIntent, type SearchIntent } from './seo-adapters.js';

/**
 * RFC-4180 CSV parser and importers for Keywords (Ahrefs, Semrush, GSC, generic)
 * and Backlinks. Unknown numeric fields stay strictly `null` (never fabricated).
 */

export function parseCsvRows(rawCsv: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const text = rawCsv.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  if (rows.length < 2) return [];

  const headers = rows[0]!.map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  return rows.slice(1).map((cols) => {
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) rec[h] = cols[idx] ?? '';
    });
    return rec;
  });
}

function parseNullableInt(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.replace(/[£$€,\s]/g, '');
  if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'n/a') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function parseNullablePence(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.replace(/[£$€,\s]/g, '');
  if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'n/a') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

export interface ImportedKeywordRow {
  term: string;
  cluster: string;
  intent: SearchIntent;
  monthlyVolume: number | null;
  difficulty: number | null;
  currentRank: number | null;
  cpcPence: number | null;
  targetUrl: string | null;
  dataOrigin: 'imported';
}

export function importKeywordsFromCsv(
  rawCsv: string,
  brandAliases: readonly string[] = [],
): ImportedKeywordRow[] {
  const parsed = parseCsvRows(rawCsv);
  const out: ImportedKeywordRow[] = [];
  const seen = new Set<string>();

  for (const r of parsed) {
    const term = (r.keyword ?? r.query ?? r.term ?? r.top_queries ?? '').trim();
    if (!term || seen.has(term.toLowerCase())) continue;
    seen.add(term.toLowerCase());

    const rawIntent = (r.intent ?? '').toLowerCase();
    const intent: SearchIntent =
      rawIntent === 'commercial' || rawIntent === 'informational' || rawIntent === 'transactional' || rawIntent === 'navigational'
        ? rawIntent
        : classifyKeywordIntent(term, brandAliases);

    out.push({
      term,
      cluster: (r.cluster ?? r.topic ?? r.group ?? 'Imported').trim() || 'Imported',
      intent,
      monthlyVolume: parseNullableInt(r.volume ?? r.search_volume ?? r.monthly_volume ?? r.impressions),
      difficulty: parseNullableInt(r.difficulty ?? r.kd ?? r.keyword_difficulty),
      currentRank: parseNullableInt(r.rank ?? r.position ?? r.current_rank ?? r.current_position),
      cpcPence: parseNullablePence(r.cpc ?? r.cpc_gbp ?? r.cpc_usd),
      targetUrl: (r.url ?? r.target_url ?? r.page ?? '').trim() || null,
      dataOrigin: 'imported',
    });
  }

  return out;
}

export interface ImportedBacklinkRow {
  sourceDomain: string;
  sourceUrl: string;
  targetUrl: string;
  anchorText: string | null;
  domainRank: number | null;
  isDofollow: boolean;
  dataOrigin: 'imported';
}

export function importBacklinksFromCsv(rawCsv: string): ImportedBacklinkRow[] {
  const parsed = parseCsvRows(rawCsv);
  const out: ImportedBacklinkRow[] = [];

  for (const r of parsed) {
    const sourceUrl = (r.referring_page_url ?? r.source_url ?? r.url_from ?? '').trim();
    const targetUrl = (r.target_url ?? r.url_to ?? r.target ?? '').trim();
    if (!sourceUrl || !targetUrl) continue;
    const rawRel = (r.link_type ?? r.type ?? r.dofollow ?? 'dofollow').toLowerCase();
    const isDofollow = !rawRel.includes('nofollow') && rawRel !== 'false' && rawRel !== '0';

    out.push({
      sourceDomain: normalizeHostname(r.referring_domain ?? r.source_domain ?? sourceUrl),
      sourceUrl,
      targetUrl,
      anchorText: (r.anchor ?? r.anchor_text ?? '').trim() || null,
      domainRank: parseNullableInt(r.dr ?? r.domain_rating ?? r.domain_rank ?? r.authority_score),
      isDofollow,
      dataOrigin: 'imported',
    });
  }

  return out;
}
