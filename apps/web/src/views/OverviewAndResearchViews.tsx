import React, { useEffect, useMemo, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Stack, StackItem } from '@astryxdesign/core/Stack';
import { Table, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import {
  formatCostPence,
  formatMoneyGbp,
  signalApi,
  type OverviewResponse,
} from '../api.js';
import {
  EngineVisibilityChart,
  KnowledgeGraphPanel,
  OriginToken,
  StatMetric,
} from '../components/SignalPrimitives.js';

export type DateRangeKey = '7d' | '30d' | '90d' | 'all';

function withinDateRange(isoDate: string, range: DateRangeKey): boolean {
  if (range === 'all') return true;
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const cutoff = Date.now() - days * 86_400_000;
  const ts = Date.parse(isoDate);
  return Number.isNaN(ts) || ts >= cutoff;
}

// ============================================================================
// 1. OVERVIEW SECTION
// ============================================================================
export function OverviewSection({
  data,
  dateRange,
  onNavigate,
  onDraftOpportunity,
  onRefresh,
}: {
  data: OverviewResponse;
  dateRange: DateRangeKey;
  onNavigate: (section: string) => void;
  onDraftOpportunity: (opp: OverviewResponse['opportunities'][number]) => void;
  onRefresh: () => Promise<void>;
}) {
  const [generating, setGenerating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const filteredObs = useMemo(
    () => data.observations.filter((o) => withinDateRange(o.observedAt, dateRange)),
    [data.observations, dateRange],
  );
  const filteredRevenueCents = useMemo(
    () =>
      data.revenueEvents
        .filter((r) => withinDateRange(r.occurredAt, dateRange))
        .reduce((sum, r) => sum + r.valueCents, 0),
    [data.revenueEvents, dateRange],
  );

  const rangeMentionPct = useMemo(() => {
    if (filteredObs.length === 0) return data.kpis.mentionRatePct;
    const hits = filteredObs.filter((o) => o.mentioned).length;
    return Math.round((hits / filteredObs.length) * 1000) / 10;
  }, [filteredObs, data.kpis.mentionRatePct]);

  const rangeCitationPct = useMemo(() => {
    if (filteredObs.length === 0) return data.kpis.citationRatePct;
    const hits = filteredObs.filter((o) => o.cited).length;
    return Math.round((hits / filteredObs.length) * 1000) / 10;
  }, [filteredObs, data.kpis.citationRatePct]);

  const hasDemoRows =
    data.project.dataOrigin === 'demo_seed' ||
    data.observations.some((o) => o.dataOrigin === 'demo_seed') ||
    data.keywords.some((k) => k.dataOrigin === 'demo_seed') ||
    data.audits.some((a) => a.dataOrigin === 'demo_seed') ||
    data.opportunities.some((o) => o.dataOrigin === 'demo_seed') ||
    data.revenueEvents.some((r) => r.dataOrigin === 'demo_seed');

  const budgetPct = Math.min(
    100,
    Math.round((data.kpis.monthlySpendCents / Math.max(1, data.kpis.monthlyBudgetCents)) * 100),
  );

  async function handleQuickGenerateOpportunities() {
    setGenerating(true);
    setNotice(null);
    try {
      const res = await signalApi.generateOpportunities(data.project.id);
      setNotice(`Generated ${res.generated.length} evidence-backed opportunities from project telemetry.`);
      await onRefresh();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to generate opportunities.');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      {hasDemoRows && (
        <Banner
          status="info"
          title="Demo workspace active"
          description="Sample observations and keywords are labelled Demo data. Add your website or connect a provider key in Settings to record live telemetry."
          endContent={
            <Stack direction="horizontal" gap={2}>
              <Button label="Add a website" size="sm" variant="primary" onClick={() => onNavigate('onboarding')} />
              <Button label="Open integration centre" size="sm" variant="secondary" onClick={() => onNavigate('settings')} />
            </Stack>
          }
        />
      )}

      {data.kpis.pendingApprovals > 0 && (
        <Banner
          status="warning"
          title={`${data.kpis.pendingApprovals} change${data.kpis.pendingApprovals === 1 ? '' : 's'} waiting for approval`}
          description="All external content publications, schema patches, and specialist write proposals stay gated until reviewed."
          endContent={
            <Button label="Review approvals" size="sm" variant="primary" onClick={() => onNavigate('automation')} />
          }
        />
      )}

      {notice && <Banner status="info" title="Workspace update" description={notice} />}

      <Grid columns={{ minWidth: 210, max: 4 }} gap={4}>
        <StatMetric
          label="AI citation rate"
          value={`${rangeCitationPct}%`}
          comparison={`95% CI ${Math.round(data.kpis.citationCI.low * 100)}–${Math.round(data.kpis.citationCI.high * 100)}% (n=${filteredObs.length || data.kpis.citationCI.trials})`}
        />
        <StatMetric
          label="Brand mention rate"
          value={`${rangeMentionPct}%`}
          comparison={`${data.kpis.trackedPromptsCount ?? data.prompts?.length ?? 0} tracked prompts · ${data.engines.length} surfaces`}
        />
        <StatMetric
          label="Website readiness"
          value={`${data.kpis.avgReadinessScore}/100`}
          comparison={`${data.audits.length} audited pages · ${data.crawls?.length ?? 0} crawl runs`}
        />
        <StatMetric
          label="Attributed revenue"
          value={formatMoneyGbp(filteredRevenueCents)}
          comparison={`Budget used ${formatCostPence(data.kpis.monthlySpendCents)} / ${formatMoneyGbp(data.kpis.monthlyBudgetCents)} (${budgetPct}%)`}
        />
      </Grid>

      <Grid columns={{ minWidth: 280, max: 2 }} gap={5}>
        <EngineVisibilityChart data={data.visibilitySummary.byEngine} />

        <Card padding={5}>
          <Stack direction="vertical" gap={3}>
            <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
              <Stack direction="vertical" gap={0.5}>
                <Text type="large" size="lg" weight="medium">
                  What to do next
                </Text>
                <Text type="supporting" size="sm" color="secondary">
                  Evidence-ranked opportunities by commercial impact and confidence
                </Text>
              </Stack>
              <Stack direction="horizontal" gap={1.5}>
                <Button
                  label={generating ? 'Generating…' : 'Refresh priorities'}
                  variant="secondary"
                  size="sm"
                  isDisabled={generating}
                  onClick={() => void handleQuickGenerateOpportunities()}
                />
                <Button label="View all" variant="ghost" size="sm" onClick={() => onNavigate('opportunities')} />
              </Stack>
            </Stack>
            <Divider />
            {data.opportunities.length === 0 ? (
              <EmptyState
                title="No opportunities generated yet"
                description="Run a crawl or generate opportunities from your existing keyword and visibility telemetry."
                actions={
                  <Button
                    label="Generate opportunities"
                    variant="primary"
                    size="sm"
                    onClick={() => void handleQuickGenerateOpportunities()}
                  />
                }
              />
            ) : (
              <Stack direction="vertical" gap={2}>
                {data.opportunities.slice(0, 4).map((opp) => (
                  <Card key={opp.id} padding={3}>
                    <Stack direction="vertical" gap={1.5}>
                      <Stack direction="horizontal" justify="between" align="center" gap={2}>
                        <Text type="body" size="sm" weight="semibold">
                          {opp.title}
                        </Text>
                        <Token label={`Score ${Math.round(opp.priorityScore)}`} size="sm" />
                      </Stack>
                      <Text type="supporting" size="xsm" color="secondary">
                        {opp.summary}
                      </Text>
                      <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
                        <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                          Est. {formatMoneyGbp(opp.estimatedMonthlyValueCents)}/mo · {opp.effortLevel} effort · {Math.round(opp.confidence * 100)}% confidence
                        </Text>
                        <Stack direction="horizontal" gap={1}>
                          <Button label="Draft in content" variant="secondary" size="sm" onClick={() => onDraftOpportunity(opp)} />
                          <OriginToken origin={opp.dataOrigin} />
                        </Stack>
                      </Stack>
                    </Stack>
                  </Card>
                ))}
              </Stack>
            )}
          </Stack>
        </Card>
      </Grid>

      <Grid columns={{ minWidth: 280, max: 2 }} gap={5}>
        <KnowledgeGraphPanel graph={data.knowledgeGraph} />

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Stack direction="horizontal" justify="between" align="center">
              <Stack direction="vertical" gap={0.5}>
                <Text type="large" size="base" weight="medium">
                  Active operations and coverage
                </Text>
                <Text type="supporting" size="sm" color="secondary">
                  Recent durable jobs, crawl runs, and specialist runs
                </Text>
              </Stack>
              <Button label="Open automation" variant="ghost" size="sm" onClick={() => onNavigate('automation')} />
            </Stack>
            <Divider />
            <Grid columns={{ minWidth: 210, max: 4 }} gap={2}>
              <Card padding={3}>
                <Stack direction="vertical" gap={0.5}>
                  <Text type="supporting" size="xsm" color="secondary">Keywords</Text>
                  <Text type="large" size="lg" weight="semibold" hasTabularNumbers>{data.keywords.length}</Text>
                </Stack>
              </Card>
              <Card padding={3}>
                <Stack direction="vertical" gap={0.5}>
                  <Text type="supporting" size="xsm" color="secondary">Backlinks</Text>
                  <Text type="large" size="lg" weight="semibold" hasTabularNumbers>{data.kpis.backlinksCount ?? 0}</Text>
                </Stack>
              </Card>
              <Card padding={3}>
                <Stack direction="vertical" gap={0.5}>
                  <Text type="supporting" size="xsm" color="secondary">Verified outcomes</Text>
                  <Text type="large" size="lg" weight="semibold" hasTabularNumbers>
                    {data.opportunities.filter((o) => o.status === 'verified' || o.status === 'implemented').length +
                      data.experiments.filter((e) => e.status === 'completed').length}
                  </Text>
                </Stack>
              </Card>
              <Card padding={3}>
                <Stack direction="vertical" gap={0.5}>
                  <Text type="supporting" size="xsm" color="secondary">Specialist tasks</Text>
                  <Text type="large" size="lg" weight="semibold" hasTabularNumbers>{data.automationTasks?.length ?? 0}</Text>
                </Stack>
              </Card>
            </Grid>
            <Stack direction="vertical" gap={1.5}>
              {data.jobs.slice(0, 5).map((j) => (
                <Stack key={j.id} direction="horizontal" justify="between" align="center">
                  <Text type="body" size="sm">
                    {j.type.replace(/_/g, ' ')}
                  </Text>
                  <Stack direction="horizontal" gap={1.5} align="center">
                    <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                      {formatCostPence(j.actualCostCents)}
                    </Text>
                    <Token label={j.status} size="sm" />
                  </Stack>
                </Stack>
              ))}
              {data.jobs.length === 0 && (
                <Text type="supporting" size="sm" color="secondary">
                  No background jobs queued yet. Run a site crawl, keyword lookup, or visibility check to start.
                </Text>
              )}
            </Stack>
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

// ============================================================================
// 2. RESEARCH SECTION (Domain Explorer, Keywords, SERP/Ranks, Backlinks & Gaps, First-Party & CSV)
// ============================================================================
type ResearchTab = 'keywords' | 'domain' | 'serp' | 'backlinks' | 'imports';

type KeywordRow = {
  id: string;
  term: string;
  cluster: string;
  intent: string;
  monthlyVolume: number | null;
  difficulty: number | null;
  currentRank: number | null;
  cpcPence: number | null;
  aiOverviewPresent: boolean;
  dataOrigin: string;
};

type BacklinkRow = {
  id: string;
  sourceDomain: string;
  sourceUrl: string;
  targetUrl: string;
  anchorText: string | null;
  domainRank: number | null;
  isDofollow: boolean;
  dataOrigin: string;
};

type RankSnapshotRow = {
  id: string;
  term: string;
  engine: string;
  market: string;
  rank: number | null;
  rankedUrl: string | null;
  aiOverviewPresent: boolean;
  serpFeatures: string[];
  observedAt: string;
};

export function ResearchSection({
  data,
  onRefresh,
  onNavigate,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
  onNavigate: (section: string) => void;
}) {
  const [tab, setTab] = useState<ResearchTab>('keywords');
  const [statusMsg, setStatusMsg] = useState<{ status: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Keyword Explorer state
  const [seedQuery, setSeedQuery] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [intentFilter, setIntentFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'term' | 'volume_desc' | 'kd_asc' | 'rank_asc'>('volume_desc');
  const [page, setPage] = useState(1);
  const pageSize = 15;
  const [manualTerm, setManualTerm] = useState('');
  const [manualCluster, setManualCluster] = useState('Core services');
  const [manualRank, setManualRank] = useState('');

  // Domain Explorer state
  const [domainQuery, setDomainQuery] = useState(data.project.primaryDomain);
  const [domainResult, setDomainResult] = useState<Awaited<ReturnType<typeof signalApi.exploreDomain>>['domainExplorer'] | null>(null);

  // SERP & Rank Tracker state
  const [serpTerm, setSerpTerm] = useState(data.keywords[0]?.term ?? '');
  const [serpEngine, setSerpEngine] = useState<'google' | 'bing'>('google');
  const [serpResult, setSerpResult] = useState<Awaited<ReturnType<typeof signalApi.analyzeSerp>>['serp'] | null>(null);

  // Summary (rank snapshots, backlinks, content gaps)
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof signalApi.getResearchSummary>> | null>(null);
  const [backlinkDomain, setBacklinkDomain] = useState(data.project.primaryDomain);

  // First-Party & CSV state
  const [csvKind, setCsvKind] = useState<'keywords' | 'backlinks'>('keywords');
  const [csvText, setCsvText] = useState(
    'term,cluster,monthly_volume,difficulty,rank\n"commercial drain survey","Core services",480,28,8\n"24 hour emergency plumber","Emergency",,,',
  );
  const [fpProvider, setFpProvider] = useState<'gsc' | 'ga4' | 'bing_webmaster' | 'gbp'>('gsc');
  const [fpIdentifier, setFpIdentifier] = useState(`https://${data.project.primaryDomain}/`);
  const [fpOutput, setFpOutput] = useState<string | null>(null);

  async function loadSummary() {
    try {
      const res = await signalApi.getResearchSummary(data.project.id);
      setSummary(res);
    } catch {
      // handled silently on background load
    }
  }

  useEffect(() => {
    setDomainQuery(data.project.primaryDomain);
    setBacklinkDomain(data.project.primaryDomain);
    setFpIdentifier(`https://${data.project.primaryDomain}/`);
    setPage(1);
    void loadSummary();
  }, [data.project.id]);

  useEffect(() => {
    setPage(1);
  }, [filterQuery, intentFilter, sortBy]);

  const filteredKeywords = useMemo<KeywordRow[]>(() => {
    const q = filterQuery.trim().toLowerCase();
    const list = data.keywords.filter((k) => {
      if (intentFilter !== 'all' && k.intent !== intentFilter) return false;
      if (!q) return true;
      return k.term.toLowerCase().includes(q) || k.cluster.toLowerCase().includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'term') return a.term.localeCompare(b.term);
      if (sortBy === 'volume_desc') return (b.monthlyVolume ?? -1) - (a.monthlyVolume ?? -1);
      if (sortBy === 'kd_asc') return (a.difficulty ?? 999) - (b.difficulty ?? 999);
      return (a.currentRank ?? 999) - (b.currentRank ?? 999);
    });
  }, [data.keywords, filterQuery, intentFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredKeywords.length / pageSize));
  const pagedKeywords = useMemo(
    () => filteredKeywords.slice((page - 1) * pageSize, page * pageSize),
    [filteredKeywords, page],
  );

  function handleExportKeywordsCsv() {
    const header = 'term,cluster,intent,monthly_volume,difficulty,cpc_pence,current_rank,ai_overview,source';
    const rows = filteredKeywords.map((k) =>
      [
        JSON.stringify(k.term),
        JSON.stringify(k.cluster),
        k.intent,
        k.monthlyVolume ?? '',
        k.difficulty ?? '',
        k.cpcPence ?? '',
        k.currentRank ?? '',
        k.aiOverviewPresent ? 'true' : 'false',
        k.dataOrigin,
      ].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.project.slug}-keywords.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ status: 'info', text: `Exported ${filteredKeywords.length} filtered keywords to CSV.` });
  }

  async function handleExploreKeywords() {
    if (!seedQuery.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await signalApi.exploreKeywords(data.project.id, seedQuery.trim());
      setStatusMsg({ status: 'info', text: `Discovered ${res.keywords.length} keywords and added ${res.inserted} new terms (${formatCostPence(res.costCents)}).` });
      setSeedQuery('');
      await onRefresh();
    } catch (err) {
      setStatusMsg({ status: 'error', text: err instanceof Error ? err.message : 'Keyword discovery unavailable.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddManualKeyword() {
    if (!manualTerm.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await signalApi.addKeyword(data.project.id, {
        term: manualTerm.trim(),
        cluster: manualCluster.trim() || 'Core services',
        currentRank: manualRank.trim() ? Number(manualRank) : null,
      });
      setManualTerm('');
      setManualRank('');
      setStatusMsg({ status: 'info', text: 'Keyword saved. Volume and difficulty remain blank until observed from DataForSEO or CSV import.' });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ status: 'error', text: err instanceof Error ? err.message : 'Failed to add keyword.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleExploreDomain() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await signalApi.exploreDomain(data.project.id, domainQuery.trim() || data.project.primaryDomain);
      setDomainResult(res.domainExplorer);
      setStatusMsg({ status: 'info', text: `Loaded live domain intelligence for ${res.domainExplorer.domain}.` });
    } catch (err) {
      setStatusMsg({ status: 'error', text: err instanceof Error ? err.message : 'Domain explorer unavailable.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleAnalyzeSerp() {
    if (!serpTerm.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await signalApi.analyzeSerp(data.project.id, serpTerm.trim(), serpEngine);
      setSerpResult(res.serp);
      setStatusMsg({ status: 'info', text: `Recorded live ${serpEngine} SERP snapshot for "${res.serp.term}".` });
      await loadSummary();
    } catch (err) {
      setStatusMsg({ status: 'error', text: err instanceof Error ? err.message : 'SERP check unavailable.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleFetchBacklinks() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await signalApi.fetchBacklinks(data.project.id, backlinkDomain.trim() || data.project.primaryDomain);
      setStatusMsg({ status: 'info', text: `Fetched ${res.backlinks.length} backlinks (${formatCostPence(res.costCents)}).` });
      await Promise.all([loadSummary(), onRefresh()]);
    } catch (err) {
      setStatusMsg({ status: 'error', text: err instanceof Error ? err.message : 'Backlink lookup unavailable.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportCsv() {
    if (!csvText.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await signalApi.importCsv(data.project.id, csvKind, csvText);
      setStatusMsg({ status: 'info', text: `Imported ${res.imported} of ${res.parsed} ${res.kind} rows. Missing metrics were preserved as unknown.` });
      await Promise.all([loadSummary(), onRefresh()]);
    } catch (err) {
      setStatusMsg({ status: 'error', text: err instanceof Error ? err.message : 'CSV import failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSyncFirstParty() {
    setBusy(true);
    setStatusMsg(null);
    setFpOutput(null);
    try {
      const res = await signalApi.syncFirstParty(data.project.id, {
        provider: fpProvider,
        siteUrl: fpProvider === 'gsc' || fpProvider === 'bing_webmaster' ? fpIdentifier : undefined,
        propertyId: fpProvider === 'ga4' ? fpIdentifier : undefined,
        locationId: fpProvider === 'gbp' ? fpIdentifier : undefined,
      });
      setFpOutput(JSON.stringify(res, null, 2));
      setStatusMsg({ status: 'info', text: `Synced first-party telemetry from ${fpProvider.toUpperCase()}.` });
    } catch (err) {
      setStatusMsg({ status: 'error', text: err instanceof Error ? err.message : 'First-party sync unavailable.' });
    } finally {
      setBusy(false);
    }
  }

  const kwColumns: TableColumn<KeywordRow>[] = [
    { key: 'term', header: 'Keyword', renderCell: (row) => <Text type="body" size="sm">{row.term}</Text> },
    { key: 'cluster', header: 'Topic cluster', renderCell: (row) => <Text type="body" size="sm">{row.cluster}</Text> },
    { key: 'intent', header: 'Intent', renderCell: (row) => <Text type="body" size="sm">{row.intent}</Text> },
    { key: 'monthlyVolume', header: 'Volume', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{row.monthlyVolume != null ? row.monthlyVolume.toLocaleString('en-GB') : '—'}</Text> },
    { key: 'difficulty', header: 'KD', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{row.difficulty != null ? String(row.difficulty) : '—'}</Text> },
    { key: 'cpcPence', header: 'CPC', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{row.cpcPence != null ? formatCostPence(row.cpcPence) : '—'}</Text> },
    { key: 'currentRank', header: 'Rank', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{row.currentRank != null ? `#${row.currentRank}` : '—'}</Text> },
    { key: 'aiOverviewPresent', header: 'AI overview', renderCell: (row) => <Token label={row.aiOverviewPresent ? 'Detected' : 'None'} size="sm" /> },
    { key: 'dataOrigin', header: 'Source', renderCell: (row) => <OriginToken origin={row.dataOrigin} /> },
  ];

  const blColumns: TableColumn<BacklinkRow>[] = [
    { key: 'sourceDomain', header: 'Referring domain', renderCell: (row) => <Text type="body" size="sm">{row.sourceDomain}</Text> },
    { key: 'anchorText', header: 'Anchor', renderCell: (row) => <Text type="body" size="sm">{row.anchorText ?? '—'}</Text> },
    { key: 'domainRank', header: 'DR', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{row.domainRank != null ? String(row.domainRank) : '—'}</Text> },
    { key: 'isDofollow', header: 'Link type', renderCell: (row) => <Token label={row.isDofollow ? 'Dofollow' : 'Nofollow'} size="sm" /> },
    { key: 'targetUrl', header: 'Target URL', renderCell: (row) => <Text type="code" size="xsm">{row.targetUrl}</Text> },
    { key: 'dataOrigin', header: 'Source', renderCell: (row) => <OriginToken origin={row.dataOrigin} /> },
  ];

  const snapColumns: TableColumn<RankSnapshotRow>[] = [
    { key: 'term', header: 'Query', renderCell: (row) => <Text type="body" size="sm">{row.term}</Text> },
    { key: 'engine', header: 'Engine', renderCell: (row) => <Text type="body" size="sm">{row.engine}</Text> },
    { key: 'rank', header: 'Rank', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{row.rank != null ? `#${row.rank}` : '—'}</Text> },
    { key: 'aiOverviewPresent', header: 'AI overview', renderCell: (row) => <Token label={row.aiOverviewPresent ? 'Yes' : 'No'} size="sm" /> },
    { key: 'serpFeatures', header: 'SERP features', renderCell: (row) => <Text type="supporting" size="xsm" color="secondary">{row.serpFeatures.join(', ') || '—'}</Text> },
    { key: 'observedAt', header: 'Observed', renderCell: (row) => <Text type="supporting" size="xsm" color="secondary">{new Date(row.observedAt).toLocaleDateString('en-GB')}</Text> },
  ];

  return (
    <Stack direction="vertical" gap={5}>
      <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={3}>
        <SegmentedControl
          value={tab}
          onChange={(v) => setTab(v as ResearchTab)}
          label="Research tools"
        >
          <SegmentedControlItem value="keywords" label="Keyword explorer" />
          <SegmentedControlItem value="domain" label="Domain explorer" />
          <SegmentedControlItem value="serp" label="Rank tracker & SERP" />
          <SegmentedControlItem value="backlinks" label="Backlinks & gaps" />
          <SegmentedControlItem value="imports" label="First-party & CSV" />
        </SegmentedControl>
        <Button label="Connect DataForSEO / GSC" variant="ghost" size="sm" onClick={() => onNavigate('settings')} />
      </Stack>

      {statusMsg && (
        <Banner
          status={statusMsg.status}
          title={statusMsg.status === 'error' ? 'Provider or input notice' : 'Research updated'}
          description={statusMsg.text}
        />
      )}

      {tab === 'keywords' && (
        <Stack direction="vertical" gap={4}>
          <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
            <Card padding={4}>
              <Stack direction="vertical" gap={3}>
                <Text type="large" size="base" weight="medium">
                  Live keyword discovery (DataForSEO)
                </Text>
                <Text type="supporting" size="sm" color="secondary">
                  Pull real search volume, keyword difficulty, CPC, and intent for {data.project.market} ({data.project.language}).
                </Text>
                <Stack direction="horizontal" gap={2} align="end">
                  <StackItem size="fill">
                    <TextInput
                      label="Seed topic or phrase"
                      value={seedQuery}
                      onChange={setSeedQuery}
                      placeholder="e.g. emergency drain survey kent"
                    />
                  </StackItem>
                  <Button
                    label={busy ? 'Searching…' : 'Discover keywords'}
                    variant="primary"
                    isDisabled={busy || !seedQuery.trim()}
                    onClick={() => void handleExploreKeywords()}
                  />
                </Stack>
              </Stack>
            </Card>

            <Card padding={4}>
              <Stack direction="vertical" gap={3}>
                <Text type="large" size="base" weight="medium">
                  Track a keyword manually
                </Text>
                <Stack direction="horizontal" gap={2} align="end" wrap="wrap">
                  <StackItem size="fill">
                    <TextInput label="Keyword" value={manualTerm} onChange={setManualTerm} placeholder="Keyword phrase" />
                  </StackItem>
                  <StackItem size="fill">
                    <TextInput label="Topic cluster" value={manualCluster} onChange={setManualCluster} />
                  </StackItem>
                  <Stack width={90}>
                    <TextInput label="Rank" value={manualRank} onChange={setManualRank} placeholder="Optional" />
                  </Stack>
                  <Button label="Add" variant="secondary" isDisabled={busy || !manualTerm.trim()} onClick={() => void handleAddManualKeyword()} />
                </Stack>
              </Stack>
            </Card>
          </Grid>

          {data.keywordClusters.length > 0 && (
            <Grid columns={{ minWidth: 240, max: 3 }} gap={3}>
              {data.keywordClusters.slice(0, 6).map((c) => (
                <Card key={c.cluster} padding={3}>
                  <Stack direction="vertical" gap={1}>
                    <Stack direction="horizontal" justify="between" align="center">
                      <Text type="body" size="sm" weight="semibold">{c.cluster}</Text>
                      <Token label={`${c.keywordCount} terms`} size="sm" />
                    </Stack>
                    <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                      Vol: {c.totalMonthlyVolume != null ? c.totalMonthlyVolume.toLocaleString('en-GB') : '—'} · Avg KD: {c.avgDifficulty != null ? Math.round(c.avgDifficulty) : '—'} · Avg rank: {c.avgRank != null ? `#${c.avgRank.toFixed(1)}` : '—'}
                    </Text>
                  </Stack>
                </Card>
              ))}
            </Grid>
          )}

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Stack direction="horizontal" justify="between" align="end" wrap="wrap" gap={2}>
                <Stack direction="horizontal" gap={2} align="end" wrap="wrap">
                  <TextInput
                    label="Filter keywords"
                    value={filterQuery}
                    onChange={setFilterQuery}
                    placeholder="Search term or cluster"
                    size="sm"
                  />
                  <Selector
                    label="Intent"
                    size="sm"
                    value={intentFilter}
                    onChange={(v) => { if (typeof v === 'string') setIntentFilter(v); }}
                    options={[
                      { value: 'all', label: 'All intents' },
                      { value: 'commercial', label: 'Commercial' },
                      { value: 'transactional', label: 'Transactional' },
                      { value: 'informational', label: 'Informational' },
                      { value: 'navigational', label: 'Navigational' },
                    ]}
                  />
                  <Selector
                    label="Sort by"
                    size="sm"
                    value={sortBy}
                    onChange={(v) => {
                      if (v === 'term' || v === 'volume_desc' || v === 'kd_asc' || v === 'rank_asc') {
                        setSortBy(v);
                      }
                    }}
                    options={[
                      { value: 'volume_desc', label: 'Volume (high to low)' },
                      { value: 'rank_asc', label: 'Rank (best first)' },
                      { value: 'kd_asc', label: 'Difficulty (low to high)' },
                      { value: 'term', label: 'Keyword (A to Z)' },
                    ]}
                  />
                  <Button
                    label="Export CSV"
                    variant="secondary"
                    size="sm"
                    isDisabled={filteredKeywords.length === 0}
                    onClick={handleExportKeywordsCsv}
                  />
                </Stack>
                <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                  Showing {pagedKeywords.length} of {filteredKeywords.length} filtered ({data.keywords.length} total) · Unknown metrics stay blank (—)
                </Text>
              </Stack>
              <Table
                columns={kwColumns}
                data={pagedKeywords}
                idKey="id"
                density="compact"
                emptyState={<EmptyState title="No matching keywords" description="Discover keywords via DataForSEO, import a CSV, or add terms manually." />}
              />
              {totalPages > 1 && (
                <Stack direction="horizontal" justify="between" align="center">
                  <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                    Page {page} of {totalPages}
                  </Text>
                  <Stack direction="horizontal" gap={1.5}>
                    <Button
                      label="Previous"
                      variant="secondary"
                      size="sm"
                      isDisabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    />
                    <Button
                      label="Next"
                      variant="secondary"
                      size="sm"
                      isDisabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    />
                  </Stack>
                </Stack>
              )}
            </Stack>
          </Card>
        </Stack>
      )}

      {tab === 'domain' && (
        <Stack direction="vertical" gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">
                Domain explorer and competitor discovery
              </Text>
              <Stack direction="horizontal" gap={2} align="end">
                <StackItem size="fill">
                  <TextInput
                    label="Domain to inspect"
                    value={domainQuery}
                    onChange={setDomainQuery}
                    placeholder="example.co.uk"
                  />
                </StackItem>
                <Button
                  label={busy ? 'Exploring…' : 'Explore domain'}
                  variant="primary"
                  isDisabled={busy}
                  onClick={() => void handleExploreDomain()}
                />
              </Stack>
            </Stack>
          </Card>

          {domainResult ? (
            <Stack direction="vertical" gap={4}>
              <Grid columns={{ minWidth: 240, max: 3 }} gap={4}>
                <StatMetric
                  label="Organic keywords"
                  value={domainResult.organicKeywordsCount != null ? domainResult.organicKeywordsCount.toLocaleString('en-GB') : '—'}
                  comparison={`Market ${data.project.market}`}
                />
                <StatMetric
                  label="Estimated monthly traffic (ETV)"
                  value={domainResult.estimatedTrafficEtv != null ? Math.round(domainResult.estimatedTrafficEtv).toLocaleString('en-GB') : '—'}
                  comparison="Live DataForSEO Labs estimate"
                />
                <StatMetric
                  label="Overlapping competitors"
                  value={String(domainResult.competitors.length)}
                  comparison="Discovered by shared SERP keywords"
                />
              </Grid>
              <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
                <Card padding={4}>
                  <Stack direction="vertical" gap={2}>
                    <Text type="large" size="base" weight="medium">Discovered competitors</Text>
                    <Divider />
                    {domainResult.competitors.map((c) => (
                      <Stack key={c.domain} direction="horizontal" justify="between" align="center">
                        <Text type="body" size="sm">{c.domain}</Text>
                        <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                          {c.intersections} shared keywords · avg #{c.avgPosition != null ? c.avgPosition.toFixed(1) : '—'}
                        </Text>
                      </Stack>
                    ))}
                  </Stack>
                </Card>
                <Card padding={4}>
                  <Stack direction="vertical" gap={2}>
                    <Text type="large" size="base" weight="medium">Top organic pages</Text>
                    <Divider />
                    {domainResult.topPages.map((p) => (
                      <Stack key={p.url} direction="horizontal" justify="between" align="center">
                        <Text type="code" size="xsm">{p.url}</Text>
                        <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                          {p.organicKeywords ?? '—'} kws
                        </Text>
                      </Stack>
                    ))}
                  </Stack>
                </Card>
              </Grid>
            </Stack>
          ) : (
            <Card padding={4}>
              <Stack direction="vertical" gap={2}>
                <Text type="large" size="base" weight="medium">Configured project competitors</Text>
                <Text type="supporting" size="sm" color="secondary">
                  Run Domain Explorer with a DataForSEO credential to fetch live domain keyword counts, top pages, and newly discovered rivals.
                </Text>
                <Divider />
                {data.project.competitors.length === 0 ? (
                  <Text type="supporting" size="sm" color="secondary">No competitors configured for this project yet.</Text>
                ) : (
                  <Stack direction="horizontal" gap={2} wrap="wrap">
                    {data.project.competitors.map((c) => (
                      <Token key={c.name + c.domain} label={c.domain ? `${c.name} (${c.domain})` : c.name} size="sm" />
                    ))}
                  </Stack>
                )}
              </Stack>
            </Card>
          )}
        </Stack>
      )}

      {tab === 'serp' && (
        <Stack direction="vertical" gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">
                Live SERP analysis and rank tracking
              </Text>
              <Stack direction="horizontal" gap={2} align="end" wrap="wrap">
                <StackItem size="fill">
                  <TextInput label="Search query" value={serpTerm} onChange={setSerpTerm} placeholder="Enter keyword to check live SERP" />
                </StackItem>
                <Selector
                  label="Engine"
                  value={serpEngine}
                  onChange={(v) => { if (v === 'google' || v === 'bing') setSerpEngine(v); }}
                  options={[
                    { value: 'google', label: 'Google organic & AI Overviews' },
                    { value: 'bing', label: 'Bing organic' },
                  ]}
                />
                <Button label={busy ? 'Checking…' : 'Check live SERP'} variant="primary" isDisabled={busy || !serpTerm.trim()} onClick={() => void handleAnalyzeSerp()} />
              </Stack>
            </Stack>
          </Card>

          {serpResult && (
            <Card padding={4}>
              <Stack direction="vertical" gap={3}>
                <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
                  <Text type="large" size="base" weight="medium">
                    SERP snapshot: {serpResult.term}
                  </Text>
                  <Stack direction="horizontal" gap={1.5}>
                    <Token label={serpResult.brandRank ? `Brand rank #${serpResult.brandRank}` : 'Not in top 20'} size="sm" />
                    <Token label={serpResult.aiOverviewPresent ? 'AI Overview present' : 'No AI Overview'} size="sm" />
                  </Stack>
                </Stack>
                {serpResult.peopleAlsoAsk.length > 0 && (
                  <Stack direction="vertical" gap={1}>
                    <Text type="supporting" size="sm" weight="semibold">People also ask</Text>
                    {serpResult.peopleAlsoAsk.map((q) => (
                      <Text key={q} type="supporting" size="sm" color="secondary">• {q}</Text>
                    ))}
                  </Stack>
                )}
                <Divider />
                {serpResult.organicResults.slice(0, 10).map((r) => (
                  <Stack key={r.rank + r.url} direction="horizontal" justify="between" align="center" gap={2}>
                    <Text type="body" size="sm" hasTabularNumbers>
                      #{r.rank} {r.title}
                    </Text>
                    <Text type="code" size="xsm" color="secondary">{r.domain}</Text>
                  </Stack>
                ))}
              </Stack>
            </Card>
          )}

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Recorded rank snapshot history</Text>
              <Table
                columns={snapColumns}
                data={summary?.rankSnapshots ?? []}
                idKey="id"
                density="compact"
                emptyState={<EmptyState title="No rank snapshots yet" description="Run a live SERP check above to build ranking history over time." />}
              />
            </Stack>
          </Card>
        </Stack>
      )}

      {tab === 'backlinks' && (
        <Stack direction="vertical" gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Backlink profile lookup (DataForSEO)</Text>
              <Stack direction="horizontal" gap={2} align="end">
                <StackItem size="fill">
                  <TextInput label="Target domain" value={backlinkDomain} onChange={setBacklinkDomain} />
                </StackItem>
                <Button label={busy ? 'Fetching…' : 'Fetch live backlinks'} variant="primary" isDisabled={busy} onClick={() => void handleFetchBacklinks()} />
              </Stack>
            </Stack>
          </Card>

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">
                Referring domains and backlinks ({summary?.backlinks.length ?? 0})
              </Text>
              <Table
                columns={blColumns}
                data={summary?.backlinks ?? []}
                idKey="id"
                density="compact"
                emptyState={<EmptyState title="No backlinks stored yet" description="Fetch live backlinks with DataForSEO or import a backlink CSV from Ahrefs/GSC." />}
              />
            </Stack>
          </Card>

          <Card padding={4}>
            <Stack direction="vertical" gap={2}>
              <Text type="large" size="base" weight="medium">
                Competitor content gaps ({summary?.contentGaps.length ?? 0})
              </Text>
              <Text type="supporting" size="sm" color="secondary">
                Queries where configured competitors rank in the top 20 and {data.project.primaryDomain} is absent or trailing.
              </Text>
              <Divider />
              {(summary?.contentGaps.length ?? 0) === 0 ? (
                <Text type="supporting" size="sm" color="secondary">
                  Run SERP checks on target queries to compute live competitor content gaps.
                </Text>
              ) : (
                summary!.contentGaps.map((g) => (
                  <Stack key={g.term} direction="horizontal" justify="between" align="center">
                    <Text type="body" size="sm">{g.term}</Text>
                    <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                      {g.leadingCompetitor} #{g.competitorBestRank} vs brand {g.brandRank ? `#${g.brandRank}` : 'unranked'} · vol {g.monthlyVolume ?? '—'}
                    </Text>
                  </Stack>
                ))
              )}
            </Stack>
          </Card>
        </Stack>
      )}

      {tab === 'imports' && (
        <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">CSV import (Keywords & backlinks)</Text>
              <Text type="supporting" size="sm" color="secondary">
                Free-first workflow: import exports from Google Search Console, Ahrefs, or Semrush. Missing numbers stay unknown (never fabricated).
              </Text>
              <Selector
                label="Dataset type"
                value={csvKind}
                onChange={(v) => {
                  if (v === 'keywords' || v === 'backlinks') {
                    setCsvKind(v);
                    setCsvText(
                      v === 'keywords'
                        ? 'term,cluster,monthly_volume,difficulty,rank\n"commercial drain survey","Core services",480,28,8'
                        : 'source_url,target_url,anchor,domain_rank,dofollow\nhttps://example-chamber.org.uk/members,https://' + data.project.primaryDomain + '/,Official listing,54,true',
                    );
                  }
                }}
                options={[
                  { value: 'keywords', label: 'Keywords CSV (term, cluster, monthly_volume, difficulty, rank)' },
                  { value: 'backlinks', label: 'Backlinks CSV (source_url, target_url, anchor, domain_rank, dofollow)' },
                ]}
              />
              <TextArea label="CSV content" value={csvText} onChange={setCsvText} rows={7} />
              <Button label={busy ? 'Importing…' : 'Import CSV rows'} variant="primary" isDisabled={busy} onClick={() => void handleImportCsv()} />
            </Stack>
          </Card>

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">First-party search and analytics sync</Text>
              <Text type="supporting" size="sm" color="secondary">
                Connect OAuth tokens or API keys in Settings → Integration centre to pull verified first-party data.
              </Text>
              <Selector
                label="Provider"
                value={fpProvider}
                onChange={(v) => {
                  if (v === 'gsc' || v === 'ga4' || v === 'bing_webmaster' || v === 'gbp') setFpProvider(v);
                }}
                options={[
                  { value: 'gsc', label: 'Google Search Console (clicks, impressions, CTR, position)' },
                  { value: 'ga4', label: 'Google Analytics 4 (organic & AI referral sessions/conversions)' },
                  { value: 'bing_webmaster', label: 'Bing Webmaster Tools (query performance)' },
                  { value: 'gbp', label: 'Google Business Profile (local search & call actions)' },
                ]}
              />
              <TextInput
                label={fpProvider === 'ga4' ? 'GA4 property ID' : fpProvider === 'gbp' ? 'GBP location ID' : 'Verified site URL'}
                value={fpIdentifier}
                onChange={setFpIdentifier}
              />
              <Button label={busy ? 'Syncing…' : 'Sync now'} variant="secondary" isDisabled={busy} onClick={() => void handleSyncFirstParty()} />
              {fpOutput && (
                <Card padding={2}>
                  <Text type="code" size="xsm">{fpOutput.slice(0, 1200)}</Text>
                </Card>
              )}
            </Stack>
          </Card>
        </Grid>
      )}
    </Stack>
  );
}
