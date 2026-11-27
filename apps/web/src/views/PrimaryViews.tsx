import React, { useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Stack } from '@astryxdesign/core/Stack';
import { Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { formatCostPence, formatMoneyGbp, signalApi, type OverviewResponse } from '../api.js';
import { EngineVisibilityChart, KnowledgeGraphPanel, OriginToken, StatMetric } from '../components/SignalPrimitives.js';

export function CommandCentreView({
  data,
  onNavigate,
}: {
  data: OverviewResponse;
  onNavigate: (module: string) => void;
}) {
  const { kpis, visibilitySummary, opportunities, approvals } = data;
  const spendPct = Math.round((kpis.monthlySpendCents / Math.max(1, kpis.monthlyBudgetCents)) * 100);

  return (
    <Stack direction="vertical" gap={5}>
      {data.project.dataOrigin === 'demo_seed' && (
        <Banner
          status="info"
          title="Demo workspace: fictional data"
          description="Brands, competitors and metrics in this workspace are fictional (.example domains) for evaluation only. New crawls, live probes and OVELIO events you trigger are stored as Live or Simulated with full provenance."
        />
      )}

      <Grid columns={{ minWidth: 210, max: 4 }} gap={3}>
        <StatMetric
          label="AI citation rate"
          value={kpis.citationCI.trials ? `${kpis.citationRatePct}%` : '—'}
          comparison={
            kpis.citationCI.trials
              ? `95% CI ${Math.round(kpis.citationCI.low * 100)}–${Math.round(kpis.citationCI.high * 100)}% (n=${kpis.citationCI.trials})`
              : 'Not measured yet: connect an AI engine key or import answers'
          }
        />
        <StatMetric
          label="Technical readiness"
          value={data.audits.length ? `${kpis.avgReadinessScore}/100` : '—'}
          comparison={
            data.audits.length
              ? `${data.audits.length} audited URLs · ${kpis.openOpportunities} open opportunities`
              : 'Audit pending: results appear when the first crawl completes'
          }
        />
        <StatMetric
          label="Attributed revenue"
          value={formatMoneyGbp(kpis.attributedRevenueCents)}
          comparison={`${data.revenueEvents.length} OVELIO events across AI and organic`}
        />
        <StatMetric
          label="Monthly compute spend"
          value={formatCostPence(kpis.monthlySpendCents)}
          comparison={`${spendPct}% of ${formatCostPence(kpis.monthlyBudgetCents)} project budget`}
        />
      </Grid>

      <Grid columns={{ minWidth: 360, max: 2 }} gap={4}>
        <EngineVisibilityChart data={visibilitySummary.byEngine} />

        <Card padding={5}>
          <Stack direction="vertical" gap={3}>
            <Stack direction="horizontal" justify="between" align="center">
              <Stack direction="vertical" gap={0.5}>
                <Text type="large" size="lg" weight="medium">
                  Prioritised opportunities
                </Text>
                <Text type="supporting" size="sm" color="secondary">
                  Ranked by commercial value, evidence strength, cost, and risk
                </Text>
              </Stack>
              <Button label="Open lab" variant="secondary" size="sm" onClick={() => onNavigate('experiments')} />
            </Stack>
            <Divider />
            <Stack direction="vertical" gap={3}>
              {opportunities.length === 0 ? (
                <EmptyState title="No open opportunities" description="Run a website audit or AI visibility probe to generate prioritised actions." />
              ) : (
                opportunities.slice(0, 4).map((opp) => (
                  <Stack key={opp.id} direction="vertical" gap={1}>
                    <Stack direction="horizontal" justify="between" align="center" gap={2}>
                      <Text type="body" size="sm" weight="medium">
                        {opp.title}
                      </Text>
                      <Text type="code" size="sm" color="accent" hasTabularNumbers>
                        Score {opp.priorityScore}
                      </Text>
                    </Stack>
                    <Text type="supporting" size="xsm" color="secondary">
                      {opp.summary}
                    </Text>
                    <Stack direction="horizontal" gap={1.5} align="center" wrap="wrap">
                      <Token label={`Est. ${formatMoneyGbp(opp.estimatedMonthlyValueCents)}/mo`} size="sm" />
                      <Token label={`Cost ${formatCostPence(opp.estimatedCostCents)}`} size="sm" />
                      <Token label={`Effort: ${opp.effortLevel}`} size="sm" />
                      <OriginToken origin={opp.dataOrigin} />
                    </Stack>
                  </Stack>
                ))
              )}
            </Stack>
          </Stack>
        </Card>
      </Grid>

      <Grid columns={{ minWidth: 340, max: 2 }} gap={4}>
        <KnowledgeGraphPanel graph={data.knowledgeGraph} />
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Stack direction="horizontal" justify="between" align="center">
              <Stack direction="vertical" gap={0.5}>
                <Text type="large" size="base" weight="medium">
                  Pending approvals
                </Text>
                <Text type="supporting" size="sm" color="secondary">
                  All content publishing and schema changes require explicit sign-off
                </Text>
              </Stack>
              <Button label="Review queue" variant="secondary" size="sm" onClick={() => onNavigate('workforce')} />
            </Stack>
            <Divider />
            {approvals.length === 0 ? (
              <EmptyState title="Queue clear" description="No changes awaiting approval." />
            ) : (
              <Stack direction="vertical" gap={2}>
                {approvals.slice(0, 4).map((ap) => (
                  <Stack key={ap.id} direction="horizontal" justify="between" align="center" gap={2}>
                    <Stack direction="vertical" gap={0.5}>
                      <Text type="body" size="sm" weight="medium">
                        {ap.title}
                      </Text>
                      <Text type="supporting" size="xsm" color="secondary">
                        {ap.entityType.replace(/_/g, ' ')} · requested by {ap.requestedBy}
                      </Text>
                    </Stack>
                    <Token label={ap.status.replace(/_/g, ' ')} size="sm" />
                  </Stack>
                ))}
              </Stack>
            )}
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

export function SeoIntelligenceView({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [intentFilter, setIntentFilter] = useState('all');
  const [term, setTerm] = useState('');
  const [cluster, setCluster] = useState('');
  const [volume, setVolume] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filtered = data.keywords.filter((k) => intentFilter === 'all' || k.intent === intentFilter);

  async function handleAddKeyword() {
    if (!term.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await signalApi.addKeyword(data.project.id, {
        term: term.trim(),
        cluster: cluster.trim() || 'Core Services',
        // Only a volume the user actually knows is sent; otherwise it stays unknown.
        ...(Number(volume) > 0 ? { monthlyVolume: Number(volume) } : {}),
        currentRank: null,
      });
      setTerm('');
      setCluster('');
      setFeedback('Keyword added with deterministic intent classification');
      await onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Failed to add keyword');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Track search term
          </Text>
          <Grid columns={{ minWidth: 180, max: 4 }} gap={3} align="end">
            <TextInput label="Keyword or buyer query" value={term} onChange={(v) => setTerm(v)} placeholder="e.g. drain relining cost bristol" />
            <TextInput label="Topic cluster" value={cluster} onChange={(v) => setCluster(v)} placeholder="Drain Relining" />
            <TextInput label="Monthly volume" isOptional description="Leave blank unless you have a sourced figure" value={volume} onChange={(v) => setVolume(v)} />
            <Button label={submitting ? 'Adding...' : 'Add keyword'} variant="primary" isDisabled={submitting || !term.trim()} onClick={handleAddKeyword} />
          </Grid>
          {feedback && (
            <Text type="supporting" size="sm" color="secondary">
              {feedback}
            </Text>
          )}
        </Stack>
      </Card>

      <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
        <SegmentedControl label="Saved intent view" value={intentFilter} onChange={setIntentFilter}>
          <SegmentedControlItem value="all" label={`All (${data.keywords.length})`} />
          <SegmentedControlItem value="commercial" label="Commercial" />
          <SegmentedControlItem value="informational" label="Informational" />
          <SegmentedControlItem value="transactional" label="Transactional" />
        </SegmentedControl>
        <Text type="supporting" size="sm" color="secondary" hasTabularNumbers>
          {data.keywordClusters.length} topical clusters · Market {data.project.market} ({data.project.language})
        </Text>
      </Stack>

      <Card padding={4}>
        <Table
          data={filtered}
          idKey="id"
          density="balanced"
          columns={[
            {
              key: 'term',
              header: 'Search query',
              renderCell: (row) => (
                <Stack direction="vertical" gap={0.5}>
                  <Text type="body" size="sm" weight="medium">{row.term}</Text>
                  <Text type="supporting" size="xsm" color="secondary">{row.cluster}</Text>
                </Stack>
              ),
            },
            { key: 'intent', header: 'Intent', renderCell: (row) => <Token label={row.intent} size="sm" /> },
            {
              key: 'monthlyVolume',
              header: 'Volume/mo',
              align: 'end',
              renderCell: (row) => (
                <Text type="body" size="sm" hasTabularNumbers color={row.monthlyVolume == null ? 'secondary' : undefined}>
                  {row.monthlyVolume == null ? '—' : row.monthlyVolume.toLocaleString('en-GB')}
                </Text>
              ),
            },
            {
              key: 'currentRank',
              header: 'Rank',
              align: 'end',
              renderCell: (row) => {
                const delta = row.previousRank && row.currentRank ? row.previousRank - row.currentRank : null;
                return (
                  <Text type="body" size="sm" hasTabularNumbers>
                    {row.currentRank ?? '—'}{delta !== null ? ` (${delta >= 0 ? '+' : ''}${delta})` : ''}
                  </Text>
                );
              },
            },
            {
              key: 'aiOverviewPresent',
              header: 'AI Overview',
              renderCell: (row) => <Token label={row.aiOverviewPresent ? 'Present' : 'Absent'} size="sm" />,
            },
            {
              key: 'dataOrigin',
              header: 'Origin',
              renderCell: (row) => <OriginToken origin={row.dataOrigin} />,
            },
          ]}
        />
      </Card>
    </Stack>
  );
}

export function AiVisibilityView({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [query, setQuery] = useState('best no-dig drain repair company in Bristol');
  const [engine, setEngine] = useState('perplexity');
  const [replayText, setReplayText] = useState('');
  const [running, setRunning] = useState(false);
  const [selectedObsId, setSelectedObsId] = useState<string | null>(data.observations[0]?.id ?? null);
  const [error, setError] = useState<string | null>(null);

  const selectedObs = data.observations.find((o) => o.id === selectedObsId) ?? data.observations[0] ?? null;

  async function handleRunProbe() {
    if (!query.trim()) return;
    setRunning(true);
    setError(null);
    try {
      await signalApi.runVisibilityProbe(data.project.id, {
        query: query.trim(),
        engine,
        replayText: replayText.trim() || undefined,
      });
      setReplayText('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Probe failed');
    } finally {
      setRunning(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      {!data.kpis.citationCI.sufficientSample && (
        <Banner
          status="warning"
          title="Small sample size — confidence intervals are wide"
          description={`Observed ${data.kpis.citationCI.trials} prompts. SIGNAL requires at least 10 repeated prompts per arm before claiming statistical significance.`}
        />
      )}

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Run multi-engine visibility probe
          </Text>
          <Grid columns={{ minWidth: 220, max: 3 }} gap={3} align="end">
            <TextInput label="Buyer prompt" value={query} onChange={setQuery} />
            <Selector
              label="Target AI surface"
              value={engine}
              onChange={(v) => { if (typeof v === 'string') setEngine(v); }}
              options={data.engines.map((e) => ({ value: e.engine, label: e.displayName }))}
            />
            <Button label={running ? 'Probing...' : 'Execute probe'} variant="primary" isDisabled={running} onClick={handleRunProbe} />
          </Grid>
          <TextArea
            label="Optional observed response text to parse (leave empty for offline simulation or configured BYOK live API)"
            value={replayText}
            onChange={setReplayText}
            rows={2}
            placeholder="Paste a grounded AI response with citations to test deterministic brand detection and citation extraction..."
          />
          {error && <Banner status="error" title="Probe error" description={error} />}
        </Stack>
      </Card>

      <EngineVisibilityChart data={data.visibilitySummary.byEngine} />

      <Grid columns={{ minWidth: 360, max: 2 }} gap={4}>
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Observed responses
            </Text>
            <Table
              data={data.observations}
              idKey="id"
              density="compact"
              columns={[
                {
                  key: 'query',
                  header: 'Prompt',
                  renderCell: (row) => (
                    <Button
                      label={row.query.slice(0, 44)}
                      variant={row.id === selectedObs?.id ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => setSelectedObsId(row.id)}
                    />
                  ),
                },
                { key: 'engine', header: 'Engine', renderCell: (row) => <Text type="code" size="xsm">{row.engine}</Text> },
                {
                  key: 'cited',
                  header: 'Cited',
                  renderCell: (row) => <Token label={row.cited ? 'Cited' : row.mentioned ? 'Mentioned' : 'Absent'} size="sm" />,
                },
                {
                  key: 'dataOrigin',
                  header: 'Origin',
                  renderCell: (row) => <OriginToken origin={row.dataOrigin} />,
                },
              ]}
            />
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Evidence drill-down
            </Text>
            {selectedObs ? (
              <Stack direction="vertical" gap={2}>
                <Stack direction="horizontal" gap={1.5} wrap="wrap">
                  <Token label={selectedObs.engine} size="sm" />
                  <Token label={selectedObs.providerVersion} size="sm" />
                  <Token label={`Sentiment: ${selectedObs.sentiment}`} size="sm" />
                  <Token label={`Cost: ${formatCostPence(selectedObs.costCents)}`} size="sm" />
                  <OriginToken origin={selectedObs.dataOrigin} />
                </Stack>
                <Divider />
                <Text type="body" size="sm">
                  {selectedObs.rawResponseText}
                </Text>
                <Divider />
                <Text type="supporting" size="sm" weight="medium">
                  Extracted citations ({selectedObs.citations.length})
                </Text>
                {selectedObs.citations.map((c, idx) => (
                  <Stack key={idx} direction="horizontal" justify="between" align="center" gap={2}>
                    <Text type="code" size="xsm">{c.url}</Text>
                    <Token label={c.belongsToBrand ? 'Brand' : c.belongsToCompetitor ?? c.domainCategory} size="sm" />
                  </Stack>
                ))}
              </Stack>
            ) : (
              <EmptyState title="Select an observation" description="Choose a row to inspect raw answer text and citation provenance." />
            )}
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

export function CompetitorAndCitationView({
  data,
  mode,
}: {
  data: OverviewResponse;
  mode: 'competitors' | 'citations';
}) {
  const sov = data.visibilitySummary.shareOfVoiceByDomain;
  const allCitations = data.observations.flatMap((o) =>
    o.citations.map((c) => ({
      id: `${o.id}-${c.position}-${c.normalizedDomain}`,
      query: o.query,
      engine: o.engine,
      domain: c.normalizedDomain,
      url: c.url,
      category: c.domainCategory,
      owner: c.belongsToBrand ? data.project.name : c.belongsToCompetitor ?? 'Third party',
    })),
  );

  return (
    <Stack direction="vertical" gap={5}>
      <Grid columns={{ minWidth: 320, max: 2 }} gap={4}>
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              {mode === 'competitors' ? 'Share of voice by cited domain' : 'Citation source authority breakdown'}
            </Text>
            <Table
              data={sov}
              idKey="domain"
              density="compact"
              columns={[
                { key: 'domain', header: 'Domain', renderCell: (r) => <Text type="code" size="sm">{r.domain}</Text> },
                { key: 'isBrand', header: 'Classification', renderCell: (r) => <Token label={r.isBrand ? 'Brand owned' : 'External / Competitor'} size="sm" /> },
                { key: 'citations', header: 'Citations', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{r.citations}</Text> },
                { key: 'sharePct', header: 'Share %', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{r.sharePct}%</Text> },
              ]}
            />
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Tracked competitor roster
            </Text>
            <Table
              data={data.project.competitors}
              idKey="domain"
              density="compact"
              columns={[
                { key: 'name', header: 'Competitor' },
                { key: 'domain', header: 'Primary domain', renderCell: (r) => <Text type="code" size="sm">{r.domain}</Text> },
              ]}
            />
          </Stack>
        </Card>
      </Grid>

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Observable citation evidence graph
          </Text>
          <Table
            data={allCitations}
            idKey="id"
            density="balanced"
            columns={[
              { key: 'query', header: 'Buyer prompt' },
              { key: 'engine', header: 'Surface', renderCell: (r) => <Text type="code" size="xsm">{r.engine}</Text> },
              { key: 'domain', header: 'Source domain', renderCell: (r) => <Text type="code" size="sm">{r.domain}</Text> },
              { key: 'category', header: 'Source type', renderCell: (r) => <Token label={r.category.replace(/_/g, ' ')} size="sm" /> },
              { key: 'owner', header: 'Attribution' },
            ]}
          />
        </Stack>
      </Card>
    </Stack>
  );
}

export function WebsiteIntelligenceView({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [auditUrl, setAuditUrl] = useState(`https://${data.project.primaryDomain}/guides/cctv-drain-survey-cost`);
  const [sampleHtml, setSampleHtml] = useState(
    `<html lang="en-GB"><head><meta name="viewport" content="width=device-width"><title>CCTV Drain Survey Cost UK | SWDR</title><meta name="description" content="Domestic UK CCTV drain survey pricing bands (£150-£380) and WRc WinCan reporting deliverables."><link rel="canonical" href="https://swdr.co.uk/guides/cctv-drain-survey-cost"><script type="application/ld+json">{"@context":"https://schema.org","@type":"Service","name":"CCTV Drain Survey","offers":{"@type":"Offer","price":"150","priceCurrency":"GBP"}}</script></head><body><h1>CCTV Drain Survey Cost in the UK</h1><p>A domestic CCTV drain survey costs £150 to £350 ex. VAT depending on access and report requirements. ${'Detailed engineering explanation covering WRc MSCC5 coding and pre-purchase surveys. '.repeat(26)}</p><ul><li>Diagnostic survey: £150–£210</li><li>Homebuyer WRc report: £220–£320</li></ul><a href="/quote">Request fixed quote</a><a href="tel:+441170000000">Call SWDR</a></body></html>`,
  );
  const [runningAudit, setRunningAudit] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [rawLogs, setRawLogs] = useState(
    `198.51.100.12 - - [26/Nov/2026:09:14:22 +0000] "GET /services/no-dig-drain-relining HTTP/1.1" 200 18420 "-" "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)"\n198.51.100.19 - - [26/Nov/2026:09:16:04 +0000] "GET /guides/cctv-drain-survey-cost HTTP/1.1" 403 512 "-" "PerplexityBot/1.0"\n198.51.100.41 - - [26/Nov/2026:09:20:11 +0000] "GET /services/no-dig-drain-relining HTTP/1.1" 200 18420 "https://chatgpt.com/" "Mozilla/5.0"`,
  );
  const [logSummary, setLogSummary] = useState<{
    parsedLines: number;
    byBot: Record<string, { vendor: string; botClass: string; hits: number; errors: number }>;
    aiReferrals: Record<string, number>;
    blockedOrErrorPaths: Array<{ path: string; statusCode: number; botName: string; count: number }>;
  } | null>(null);

  async function handleRunAudit() {
    setRunningAudit(true);
    setAuditError(null);
    try {
      await signalApi.runAudit(data.project.id, {
        url: auditUrl.trim(),
        html: sampleHtml.trim() || undefined,
      });
      await onRefresh();
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Audit failed');
    } finally {
      setRunningAudit(false);
    }
  }

  async function handleAnalyzeLogs() {
    const res = await signalApi.analyzeCrawlerLogs(data.project.id, rawLogs);
    setLogSummary(res.summary);
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Deterministic 18-rule technical SEO and schema audit
          </Text>
          <Grid columns={{ minWidth: 260, max: 2 }} gap={3} align="end">
            <TextInput label="Target URL (SSRF-protected)" value={auditUrl} onChange={setAuditUrl} />
            <Button label={runningAudit ? 'Auditing...' : 'Run audit'} variant="primary" isDisabled={runningAudit} onClick={handleRunAudit} />
          </Grid>
          <TextArea
            label="HTML payload (leave blank to fetch live public URL over HTTPS)"
            value={sampleHtml}
            onChange={setSampleHtml}
            rows={3}
          />
          {auditError && <Banner status="error" title="Audit rejected" description={auditError} />}
        </Stack>
      </Card>

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Audited pages and defects
          </Text>
          <Table
            data={data.audits}
            idKey="id"
            density="balanced"
            columns={[
              { key: 'url', header: 'URL', renderCell: (r) => <Text type="code" size="xsm">{r.url}</Text> },
              { key: 'statusCode', header: 'HTTP', align: 'end', renderCell: (r) => <Text type="code" size="sm" hasTabularNumbers>{r.statusCode}</Text> },
              { key: 'readinessScore', header: 'Readiness', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{r.readinessScore}/100</Text> },
              { key: 'defects', header: 'Defects', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{r.defects.length}</Text> },
              {
                key: 'structuredDataTypes',
                header: 'Schema.org',
                renderCell: (r) => <Text type="supporting" size="xsm">{r.structuredDataTypes.join(', ') || 'None'}</Text>,
              },
              { key: 'dataOrigin', header: 'Origin', renderCell: (r) => <OriginToken origin={r.dataOrigin} /> },
            ]}
          />
        </Stack>
      </Card>

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Stack direction="horizontal" justify="between" align="center">
            <Stack direction="vertical" gap={0.5}>
              <Text type="large" size="base" weight="medium">
                Verified AI crawler and referral log analyzer
              </Text>
              <Text type="supporting" size="sm" color="secondary">
                Separates OAI-SearchBot, GPTBot, PerplexityBot, ClaudeBot, and human AI referrals
              </Text>
            </Stack>
            <Button label="Analyze logs" variant="secondary" size="sm" onClick={handleAnalyzeLogs} />
          </Stack>
          <TextArea label="Combined server access log lines" value={rawLogs} onChange={setRawLogs} rows={3} />
          {logSummary && (
            <Stack direction="vertical" gap={2}>
              <Divider />
              <Stack direction="horizontal" gap={2} wrap="wrap">
                <Token label={`Parsed lines: ${logSummary.parsedLines}`} size="sm" />
                {Object.entries(logSummary.byBot).map(([bot, info]) => (
                  <Token key={bot} label={`${bot} (${info.botClass}): ${info.hits} hits, ${info.errors} err`} size="sm" />
                ))}
                {Object.entries(logSummary.aiReferrals).map(([src, hits]) => (
                  <Token key={src} label={`Referral ${src}: ${hits}`} size="sm" />
                ))}
              </Stack>
              {logSummary.blockedOrErrorPaths.length > 0 && (
                <Banner
                  status="warning"
                  title="Blocked AI crawler path detected"
                  description={logSummary.blockedOrErrorPaths.map((b) => `${b.botName} received HTTP ${b.statusCode} on ${b.path}`).join(' · ')}
                />
              )}
            </Stack>
          )}
        </Stack>
      </Card>
    </Stack>
  );
}
