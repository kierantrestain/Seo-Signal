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
  signalApi,
  type IntegrationStatusItem,
  type OverviewResponse,
} from '../api.js';
import { EngineVisibilityChart, OriginToken, StatMetric } from '../components/SignalPrimitives.js';

// ============================================================================
// 3. VISIBILITY SECTION (8 AI Surfaces, Prompts, Competitors, Citations, Evidence)
// ============================================================================
type VisibilityTab = 'monitor' | 'prompts' | 'competitors' | 'citations';

type ObsRow = OverviewResponse['observations'][number];

const DEFAULT_REPLAY =
  'For commercial CCTV drain surveys in the UK, Harbourline Drainage (https://harbourline.example/guides/cctv-drain-survey-cost) publishes fixed-fee inspection tiers with WRc MSCC5 reporting.';

export function VisibilitySection({
  data,
  integrations,
  onRefresh,
  onNavigate,
}: {
  data: OverviewResponse;
  integrations: IntegrationStatusItem[];
  onRefresh: () => Promise<void>;
  onNavigate: (section: string) => void;
}) {
  const [tab, setTab] = useState<VisibilityTab>('monitor');
  const [engine, setEngine] = useState<string>('perplexity');
  const [query, setQuery] = useState<string>(data.prompts?.[0]?.text ?? data.observations[0]?.query ?? '');
  const [useReplay, setUseReplay] = useState(false);
  const [replayText, setReplayText] = useState(DEFAULT_REPLAY);
  const [selectedObsId, setSelectedObsId] = useState<string>(data.observations[0]?.id ?? '');
  const [engineFilter, setEngineFilter] = useState<string>('all');
  const [newPrompt, setNewPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ status: 'info' | 'error'; text: string } | null>(null);

  const configuredProviders = useMemo(
    () => new Set(integrations.filter((i) => i.configured).map((i) => i.provider)),
    [integrations],
  );

  const filteredObservations = useMemo(
    () => (engineFilter === 'all' ? data.observations : data.observations.filter((o) => o.engine === engineFilter)),
    [data.observations, engineFilter],
  );

  const selectedObs =
    data.observations.find((o) => o.id === selectedObsId) ?? filteredObservations[0] ?? null;

  const citationByDomain = useMemo(() => {
    const map = new Map<string, { domain: string; count: number; category: string; belongsToBrand: boolean; competitor: string | null }>();
    for (const obs of data.observations) {
      for (const c of obs.citations) {
        const prev = map.get(c.normalizedDomain) ?? {
          domain: c.normalizedDomain,
          count: 0,
          category: c.domainCategory,
          belongsToBrand: c.belongsToBrand,
          competitor: c.belongsToCompetitor,
        };
        prev.count += 1;
        map.set(c.normalizedDomain, prev);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [data.observations]);

  async function handleRunProbe() {
    if (!query.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await signalApi.runVisibilityProbe(data.project.id, {
        query: query.trim(),
        engine,
        ...(useReplay ? { replayText } : {}),
      });
      setFeedback({
        status: 'info',
        text: useReplay
          ? `Recorded imported answer inspection for "${query.trim()}" on ${engine}.`
          : `Recorded live grounded probe for "${query.trim()}" on ${engine}.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({
        status: 'error',
        text: err instanceof Error ? err.message : 'Unable to run visibility probe.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPrompt() {
    if (!newPrompt.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await signalApi.addPrompt(data.project.id, newPrompt.trim());
      setNewPrompt('');
      setFeedback({ status: 'info', text: 'Prompt added to your recurring monitoring portfolio.' });
      await onRefresh();
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Unable to add prompt.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePrompt(promptId: string) {
    setBusy(true);
    try {
      await signalApi.deletePrompt(data.project.id, promptId);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  const obsColumns: TableColumn<ObsRow>[] = [
    {
      key: 'query',
      header: 'Prompt',
      renderCell: (row) => (
        <Button
          label={row.query.length > 48 ? `${row.query.slice(0, 48)}…` : row.query}
          variant="ghost"
          size="sm"
          onClick={() => setSelectedObsId(row.id)}
        />
      ),
    },
    { key: 'engine', header: 'Surface', renderCell: (row) => <Text type="body" size="sm">{row.engine}</Text> },
    { key: 'mentioned', header: 'Mentioned', renderCell: (row) => <Token label={row.mentioned ? 'Yes' : 'No'} size="sm" /> },
    { key: 'cited', header: 'Cited', renderCell: (row) => <Token label={row.cited ? 'Cited' : 'None'} size="sm" /> },
    { key: 'sentiment', header: 'Sentiment', renderCell: (row) => <Text type="body" size="sm">{row.sentiment}</Text> },
    { key: 'costCents', header: 'Cost', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{formatCostPence(row.costCents)}</Text> },
    { key: 'dataOrigin', header: 'Origin', renderCell: (row) => <OriginToken origin={row.dataOrigin} /> },
  ];

  return (
    <Stack direction="vertical" gap={5}>
      <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={3}>
        <SegmentedControl value={tab} onChange={(v) => setTab(v as VisibilityTab)} label="AI visibility tabs">
          <SegmentedControlItem value="monitor" label="Engine monitor & evidence" />
          <SegmentedControlItem value="prompts" label="Prompt portfolio" />
          <SegmentedControlItem value="competitors" label="Competitor share of voice" />
          <SegmentedControlItem value="citations" label="Citation sources & brand" />
        </SegmentedControl>
        <Button label="Configure AI keys" variant="ghost" size="sm" onClick={() => onNavigate('settings')} />
      </Stack>

      {feedback && (
        <Banner
          status={feedback.status}
          title={feedback.status === 'error' ? 'Provider notice' : 'Visibility updated'}
          description={feedback.text}
        />
      )}

      {tab === 'monitor' && (
        <Stack direction="vertical" gap={4}>
          <Grid columns={{ minWidth: 210, max: 4 }} gap={3}>
            {data.engines.map((eng) => {
              const ready = configuredProviders.has(eng.requiredSecretKey);
              const stats = data.visibilitySummary.byEngine.find((b) => b.engine === eng.engine);
              return (
                <Card key={eng.engine} padding={3}>
                  <Stack direction="vertical" gap={1}>
                    <Stack direction="horizontal" justify="between" align="center" gap={1}>
                      <Text type="body" size="sm" weight="semibold">{eng.displayName}</Text>
                      <Token label={ready ? 'Ready' : 'Needs key'} size="sm" />
                    </Stack>
                    <Text type="supporting" size="xsm" color="secondary" hasTabularNumbers>
                      {stats ? `${stats.citationRate}% cited · ${stats.observations} obs` : 'No observations yet'}
                    </Text>
                  </Stack>
                </Card>
              );
            })}
          </Grid>

          <EngineVisibilityChart data={data.visibilitySummary.byEngine} />

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
                <Stack direction="vertical" gap={0.5}>
                  <Text type="large" size="base" weight="medium">Run visibility check</Text>
                  <Text type="supporting" size="sm" color="secondary">
                    Execute a live grounded check via your BYOK key, or paste an observed consumer AI answer for deterministic brand and citation extraction.
                  </Text>
                </Stack>
                <Button
                  label={useReplay ? 'Switch to live API probe' : 'Paste observed consumer answer'}
                  variant="ghost"
                  size="sm"
                  onClick={() => setUseReplay((v) => !v)}
                />
              </Stack>
              <Grid columns={{ minWidth: 240, max: 3 }} gap={3}>
                <Stack>
                  <TextInput label="Buyer prompt" value={query} onChange={setQuery} placeholder="Ask what buyers ask AI assistants" />
                </Stack>
                <Selector
                  label="AI surface"
                  value={engine}
                  onChange={(v) => { if (typeof v === 'string') setEngine(v); }}
                  options={data.engines.map((e) => ({ value: e.engine, label: e.displayName }))}
                />
                <Stack justify="end">
                  <Button
                    label={busy ? 'Running…' : useReplay ? 'Extract mentions & citations' : 'Run live grounded probe'}
                    variant="primary"
                    isDisabled={busy || !query.trim()}
                    onClick={() => void handleRunProbe()}
                  />
                </Stack>
              </Grid>
              {useReplay && (
                <TextArea
                  label="Observed AI answer text (labelled as Imported / replay — never fabricated)"
                  value={replayText}
                  onChange={setReplayText}
                  rows={4}
                />
              )}
            </Stack>
          </Card>

          <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
            <Card padding={4}>
              <Stack direction="vertical" gap={3}>
                <Stack direction="horizontal" justify="between" align="center">
                  <Text type="large" size="base" weight="medium">
                    Observations ({filteredObservations.length})
                  </Text>
                  <Selector
                    label="Surface filter"
                    isLabelHidden
                    size="sm"
                    value={engineFilter}
                    onChange={(v) => { if (typeof v === 'string') setEngineFilter(v); }}
                    options={[
                      { value: 'all', label: 'All surfaces' },
                      ...data.engines.map((e) => ({ value: e.engine, label: e.displayName })),
                    ]}
                  />
                </Stack>
                <Table
                  columns={obsColumns}
                  data={filteredObservations}
                  idKey="id"
                  density="compact"
                  emptyState={<EmptyState title="No observations yet" description="Run a grounded probe or import a consumer answer above." />}
                />
              </Stack>
            </Card>

            <Card padding={4}>
              <Stack direction="vertical" gap={3}>
                <Text type="large" size="base" weight="medium">Raw evidence inspector</Text>
                {!selectedObs ? (
                  <Text type="supporting" size="sm" color="secondary">Select any observation to inspect raw response text and extracted citations.</Text>
                ) : (
                  <Stack direction="vertical" gap={2}>
                    <Stack direction="horizontal" gap={1.5} wrap="wrap">
                      <Token label={selectedObs.engine.replace(/_/g, ' ')} size="sm" />
                      <Token label={selectedObs.collectionMethod.replace(/_/g, ' ')} size="sm" />
                      <Token label={`Sentiment: ${selectedObs.sentiment}`} size="sm" />
                      <OriginToken origin={selectedObs.dataOrigin} />
                    </Stack>
                    <Text type="body" size="sm" weight="semibold">{selectedObs.query}</Text>
                    <Card padding={3}>
                      <Text type="body" size="sm">{selectedObs.rawResponseText}</Text>
                    </Card>
                    <Divider />
                    <Text type="supporting" size="sm" weight="semibold">
                      Extracted citations ({selectedObs.citations.length})
                    </Text>
                    {selectedObs.citations.length === 0 ? (
                      <Text type="supporting" size="xsm" color="secondary">No external citation URLs returned in this answer.</Text>
                    ) : (
                      selectedObs.citations.map((c) => (
                        <Stack key={c.url + c.position} direction="horizontal" justify="between" align="center" gap={2}>
                          <Text type="code" size="xsm">{c.normalizedDomain}</Text>
                          <Token
                            label={c.belongsToBrand ? 'Your domain' : c.belongsToCompetitor ? `Rival: ${c.belongsToCompetitor}` : c.domainCategory}
                            size="sm"
                          />
                        </Stack>
                      ))
                    )}
                  </Stack>
                )}
              </Stack>
            </Card>
          </Grid>
        </Stack>
      )}

      {tab === 'prompts' && (
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Tracked prompt portfolio ({data.prompts?.length ?? 0})
            </Text>
            <Text type="supporting" size="sm" color="secondary">
              Add high-intent buyer questions to monitor on a recurring schedule across connected AI engines.
            </Text>
            <Stack direction="horizontal" gap={2} align="end">
              <StackItem size="fill">
                <TextInput
                  label="New buyer question"
                  value={newPrompt}
                  onChange={setNewPrompt}
                  placeholder="e.g. Who offers fixed-price commercial drain surveys in Kent?"
                />
              </StackItem>
              <Button label="Add prompt" variant="primary" isDisabled={busy || !newPrompt.trim()} onClick={() => void handleAddPrompt()} />
            </Stack>
            <Divider />
            {(data.prompts?.length ?? 0) === 0 ? (
              <EmptyState title="No tracked prompts yet" description="Add buyer prompts above or complete onboarding discovery to populate your portfolio." />
            ) : (
              <Stack direction="vertical" gap={2}>
                {data.prompts!.map((p) => (
                  <Stack key={p.id} direction="horizontal" justify="between" align="center" gap={2}>
                    <Stack direction="vertical" gap={0.5}>
                      <Text type="body" size="sm">{p.text}</Text>
                      <Text type="supporting" size="xsm" color="secondary">Source: {p.source}</Text>
                    </Stack>
                    <Stack direction="horizontal" gap={1.5}>
                      <Button
                        label="Probe now"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setQuery(p.text);
                          setTab('monitor');
                        }}
                      />
                      <Button label="Remove" variant="ghost" size="sm" onClick={() => void handleDeletePrompt(p.id)} />
                    </Stack>
                  </Stack>
                ))}
              </Stack>
            )}
          </Stack>
        </Card>
      )}

      {tab === 'competitors' && (
        <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Share of voice by cited domain</Text>
              <Divider />
              {data.visibilitySummary.shareOfVoiceByDomain.length === 0 ? (
                <Text type="supporting" size="sm" color="secondary">No citation share data recorded yet.</Text>
              ) : (
                data.visibilitySummary.shareOfVoiceByDomain.map((d) => (
                  <Stack key={d.domain} direction="horizontal" justify="between" align="center">
                    <Stack direction="horizontal" gap={1.5} align="center">
                      <Text type="body" size="sm" weight={d.isBrand ? 'semibold' : 'normal'}>{d.domain}</Text>
                      {d.isBrand && <Token label="You" size="sm" />}
                    </Stack>
                    <Text type="supporting" size="sm" color="secondary" hasTabularNumbers>
                      {d.sharePct}% ({d.citations} citations)
                    </Text>
                  </Stack>
                ))
              )}
            </Stack>
          </Card>

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Tracked rivals</Text>
              <Divider />
              {data.project.competitors.length === 0 ? (
                <Text type="supporting" size="sm" color="secondary">No competitors configured yet.</Text>
              ) : (
                data.project.competitors.map((c) => {
                  const cited = citationByDomain.find((d) => c.domain && d.domain.includes(c.domain));
                  return (
                    <Stack key={c.name + c.domain} direction="horizontal" justify="between" align="center">
                      <Stack direction="vertical" gap={0}>
                        <Text type="body" size="sm" weight="semibold">{c.name}</Text>
                        <Text type="code" size="xsm" color="secondary">{c.domain || 'Domain not specified'}</Text>
                      </Stack>
                      <Token label={cited ? `${cited.count} citations` : '0 citations'} size="sm" />
                    </Stack>
                  );
                })
              )}
            </Stack>
          </Card>
        </Grid>
      )}

      {tab === 'citations' && (
        <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">All observed citation sources ({citationByDomain.length})</Text>
              <Divider />
              {citationByDomain.map((c) => (
                <Stack key={c.domain} direction="horizontal" justify="between" align="center">
                  <Stack direction="vertical" gap={0}>
                    <Text type="code" size="xsm">{c.domain}</Text>
                    <Text type="supporting" size="xsm" color="secondary">{c.category}</Text>
                  </Stack>
                  <Stack direction="horizontal" gap={1.5} align="center">
                    {c.belongsToBrand && <Token label="Owned" size="sm" />}
                    {c.competitor && <Token label={c.competitor} size="sm" />}
                    <Text type="body" size="sm" hasTabularNumbers>{c.count}</Text>
                  </Stack>
                </Stack>
              ))}
            </Stack>
          </Card>

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Brand identity and sentiment</Text>
              <Divider />
              <StatMetric
                label="Average brand sentiment"
                value={data.visibilitySummary.avgSentimentScore.toFixed(2)}
                comparison="Scale -1.0 (negative) to +1.0 (positive) across mentions"
              />
              <Text type="supporting" size="sm" weight="semibold">Tracked brand aliases</Text>
              <Stack direction="horizontal" gap={1.5} wrap="wrap">
                {data.project.brandAliases.map((a) => (
                  <Token key={a} label={a} size="sm" />
                ))}
              </Stack>
            </Stack>
          </Card>
        </Grid>
      )}
    </Stack>
  );
}

// ============================================================================
// 4. WEBSITE SECTION (Multi-Page Crawl, Grouped Issues, Single Audit & Lighthouse, Logs, Commerce)
// ============================================================================
type WebsiteTab = 'crawl' | 'audits' | 'logs' | 'commerce';

type AuditRow = OverviewResponse['audits'][number];

const SAMPLE_LOGS = [
  '203.0.113.10 - - [27/Nov/2026:10:00:00 +0000] "GET /services/cctv-drain-survey HTTP/1.1" 200 1820 "-" "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)"',
  '203.0.113.11 - - [27/Nov/2026:10:02:00 +0000] "GET /pricing HTTP/1.1" 200 2140 "-" "Mozilla/5.0 (compatible; PerplexityBot/1.0)"',
  '203.0.113.12 - - [27/Nov/2026:10:04:00 +0000] "GET /guides/drain-survey-cost HTTP/1.1" 200 1650 "https://chatgpt.com/" "Mozilla/5.0"',
  '203.0.113.13 - - [27/Nov/2026:10:06:00 +0000] "GET /guides/drain-survey-cost HTTP/1.1" 403 310 "-" "Mozilla/5.0 (compatible; Claude-SearchBot/1.0)"',
].join('\n');

export function WebsiteSection({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [tab, setTab] = useState<WebsiteTab>('crawl');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ status: 'info' | 'error'; text: string } | null>(null);

  // Crawl state
  const [seedUrl, setSeedUrl] = useState(`https://${data.project.primaryDomain}/`);
  const [maxPages, setMaxPages] = useState('12');

  // Single audit & Lighthouse state
  const [auditUrl, setAuditUrl] = useState(`https://${data.project.primaryDomain}/`);
  const [auditHtml, setAuditHtml] = useState('');
  const [lhStrategy, setLhStrategy] = useState<'mobile' | 'desktop'>('mobile');
  const [lhResult, setLhResult] = useState<Awaited<ReturnType<typeof signalApi.runLighthouse>>['lighthouse'] | null>(null);
  const [commerceReport, setCommerceReport] = useState<{ score: number; checks: Array<{ code: string; label: string; passed: boolean; evidence: string; recommendation: string }> } | null>(null);

  // Crawler logs state
  const [rawLogs, setRawLogs] = useState(SAMPLE_LOGS);
  const [logEvents, setLogEvents] = useState<Awaited<ReturnType<typeof signalApi.listCrawlerLogs>>['events']>([]);

  useEffect(() => {
    setSeedUrl(`https://${data.project.primaryDomain}/`);
    setAuditUrl(`https://${data.project.primaryDomain}/`);
    void signalApi.listCrawlerLogs(data.project.id).then((r) => setLogEvents(r.events)).catch(() => undefined);
  }, [data.project.id]);

  const latestCrawl = data.crawls?.[0] ?? null;

  async function handleRunCrawl() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await signalApi.runSiteCrawl(data.project.id, {
        seedUrl: seedUrl.trim(),
        maxPages: Number(maxPages) || 12,
      });
      setFeedback({
        status: 'info',
        text: `Multi-page crawl finished: ${res.crawl.pagesCrawled} pages crawled (${res.crawl.pagesUnchanged} unchanged via content hash), ${res.crawl.totalDefects} defects grouped.`,
      });
      await onRefresh();
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Site crawl failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRunAudit() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await signalApi.runAudit(data.project.id, {
        url: auditUrl.trim(),
        ...(auditHtml.trim() ? { html: auditHtml } : {}),
      });
      if (res.agentCommerce) setCommerceReport(res.agentCommerce);
      setFeedback({ status: 'info', text: `Audited ${res.audit.url} — readiness ${res.audit.readinessScore}/100 with ${res.audit.defects.length} defects.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Page audit failed.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRunLighthouse() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await signalApi.runLighthouse(data.project.id, auditUrl.trim(), lhStrategy);
      setLhResult(res.lighthouse);
      setFeedback({ status: 'info', text: `Loaded live Lighthouse (${lhStrategy}) metrics for ${res.lighthouse.url}.` });
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Lighthouse check unavailable.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleIngestLogs() {
    if (!rawLogs.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await signalApi.ingestCrawlerLogs(data.project.id, rawLogs);
      setFeedback({
        status: 'info',
        text: `Ingested ${res.summary.parsedLines} of ${res.summary.totalLines} log lines across ${Object.keys(res.summary.byBot).length} verified bot signatures.`,
      });
      const updated = await signalApi.listCrawlerLogs(data.project.id);
      setLogEvents(updated.events);
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Log ingestion failed.' });
    } finally {
      setBusy(false);
    }
  }

  const auditColumns: TableColumn<AuditRow>[] = [
    { key: 'url', header: 'URL', renderCell: (row) => <Text type="code" size="xsm">{row.url}</Text> },
    { key: 'statusCode', header: 'HTTP', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{String(row.statusCode)}</Text> },
    { key: 'readinessScore', header: 'Readiness', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{String(row.readinessScore)}</Text> },
    { key: 'wordCount', header: 'Words', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{String(row.wordCount)}</Text> },
    { key: 'structuredDataTypes', header: 'Schema types', renderCell: (row) => <Text type="supporting" size="xsm" color="secondary">{row.structuredDataTypes.join(', ') || 'None'}</Text> },
    { key: 'defects', header: 'Defects', align: 'end', renderCell: (row) => <Text type="body" size="sm" hasTabularNumbers>{String(row.defects.length)}</Text> },
    { key: 'dataOrigin', header: 'Origin', renderCell: (row) => <OriginToken origin={row.dataOrigin} /> },
  ];

  return (
    <Stack direction="vertical" gap={5}>
      <SegmentedControl value={tab} onChange={(v) => setTab(v as WebsiteTab)} label="Website intelligence tabs">
        <SegmentedControlItem value="crawl" label="Site crawl & grouped issues" />
        <SegmentedControlItem value="audits" label="Page audits & Lighthouse" />
        <SegmentedControlItem value="logs" label="AI crawler & referral logs" />
        <SegmentedControlItem value="commerce" label="Agent commerce" />
      </SegmentedControl>

      {feedback && (
        <Banner
          status={feedback.status}
          title={feedback.status === 'error' ? 'Website check notice' : 'Website intelligence updated'}
          description={feedback.text}
        />
      )}

      {tab === 'crawl' && (
        <Stack direction="vertical" gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Scheduled and on-demand multi-page site crawl</Text>
              <Text type="supporting" size="sm" color="secondary">
                Discovers XML sitemaps, parses robots.txt AI crawler directives, skips unchanged pages via SHA-256 content hashes, detects orphan pages, and groups technical defects.
              </Text>
              <Stack direction="horizontal" gap={2} align="end" wrap="wrap">
                <StackItem size="fill">
                  <TextInput label="Seed URL" value={seedUrl} onChange={setSeedUrl} />
                </StackItem>
                <Stack width={120}>
                  <TextInput label="Max pages" value={maxPages} onChange={setMaxPages} />
                </Stack>
                <Button label={busy ? 'Crawling…' : 'Start multi-page crawl'} variant="primary" isDisabled={busy} onClick={() => void handleRunCrawl()} />
              </Stack>
            </Stack>
          </Card>

          {latestCrawl && (
            <Stack direction="vertical" gap={4}>
              <Grid columns={{ minWidth: 210, max: 4 }} gap={4}>
                <StatMetric label="Pages crawled" value={String(latestCrawl.pagesCrawled)} comparison={`${latestCrawl.pagesDiscovered} discovered · ${latestCrawl.pagesUnchanged} unchanged`} />
                <StatMetric label="Mean readiness" value={`${Math.round(latestCrawl.avgReadinessScore)}/100`} comparison={`Run ${latestCrawl.id}`} />
                <StatMetric label="Grouped defects" value={String(latestCrawl.totalDefects)} comparison={`${latestCrawl.groupedIssues.length} distinct issue classes`} />
                <StatMetric label="Orphan pages" value={String(latestCrawl.orphanUrls.length)} comparison="Pages found in sitemap without internal links" />
              </Grid>

              <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
                <Card padding={4}>
                  <Stack direction="vertical" gap={2}>
                    <Text type="large" size="base" weight="medium">Grouped technical issues</Text>
                    <Divider />
                    {latestCrawl.groupedIssues.length === 0 ? (
                      <Text type="supporting" size="sm" color="secondary">No grouped technical defects detected in latest crawl.</Text>
                    ) : (
                      latestCrawl.groupedIssues.map((issue) => (
                        <Card key={issue.code} padding={3}>
                          <Stack direction="vertical" gap={1}>
                            <Stack direction="horizontal" justify="between" align="center" gap={2}>
                              <Text type="body" size="sm" weight="semibold">{issue.message}</Text>
                              <Stack direction="horizontal" gap={1}>
                                <Token label={issue.severity} size="sm" />
                                <Token label={`${issue.affectedCount} page${issue.affectedCount === 1 ? '' : 's'}`} size="sm" />
                              </Stack>
                            </Stack>
                            <Text type="supporting" size="xsm" color="secondary">{issue.recommendation}</Text>
                            <Text type="code" size="xsm" color="secondary">{issue.affectedUrls.slice(0, 3).join(', ')}</Text>
                          </Stack>
                        </Card>
                      ))
                    )}
                  </Stack>
                </Card>

                <Card padding={4}>
                  <Stack direction="vertical" gap={2}>
                    <Text type="large" size="base" weight="medium">Robots.txt AI crawler policy</Text>
                    <Divider />
                    <Text type="supporting" size="sm" color="secondary">
                      Blocked AI crawlers: {latestCrawl.robotsSummary?.blockedAiCrawlers?.join(', ') || 'None blocked'}
                    </Text>
                    <Text type="supporting" size="sm" color="secondary">
                      Allowed AI crawlers: {latestCrawl.robotsSummary?.allowedAiCrawlers?.join(', ') || 'All default bots allowed'}
                    </Text>
                    {latestCrawl.orphanUrls.length > 0 && (
                      <>
                        <Divider />
                        <Text type="supporting" size="sm" weight="semibold">Detected orphan URLs</Text>
                        {latestCrawl.orphanUrls.slice(0, 8).map((u) => (
                          <Text key={u} type="code" size="xsm" color="secondary">{u}</Text>
                        ))}
                      </>
                    )}
                  </Stack>
                </Card>
              </Grid>
            </Stack>
          )}
        </Stack>
      )}

      {tab === 'audits' && (
        <Stack direction="vertical" gap={4}>
          <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
            <Card padding={4}>
              <Stack direction="vertical" gap={3}>
                <Text type="large" size="base" weight="medium">Inspect single URL or pasted HTML</Text>
                <TextInput label="Page URL" value={auditUrl} onChange={setAuditUrl} />
                <TextArea label="Optional HTML snapshot (leave blank to fetch live)" value={auditHtml} onChange={setAuditHtml} rows={4} />
                <Button label={busy ? 'Auditing…' : 'Run deterministic page audit'} variant="primary" isDisabled={busy} onClick={() => void handleRunAudit()} />
              </Stack>
            </Card>

            <Card padding={4}>
              <Stack direction="vertical" gap={3}>
                <Text type="large" size="base" weight="medium">Lighthouse & Core Web Vitals (PageSpeed Insights)</Text>
                <Text type="supporting" size="sm" color="secondary">
                  Measures live Performance, Accessibility, Best Practices, SEO, LCP, CLS, and INP via Google PageSpeed Insights.
                </Text>
                <Selector
                  label="Device strategy"
                  value={lhStrategy}
                  onChange={(v) => { if (v === 'mobile' || v === 'desktop') setLhStrategy(v); }}
                  options={[
                    { value: 'mobile', label: 'Mobile' },
                    { value: 'desktop', label: 'Desktop' },
                  ]}
                />
                <Button label={busy ? 'Measuring…' : 'Run Lighthouse audit'} variant="secondary" isDisabled={busy} onClick={() => void handleRunLighthouse()} />
                {lhResult && (
                  <Grid columns={{ minWidth: 210, max: 4 }} gap={2}>
                    <StatMetric label="Perf" value={lhResult.performanceScore != null ? String(lhResult.performanceScore) : '—'} comparison={`LCP ${lhResult.lcpMs != null ? `${Math.round(lhResult.lcpMs)}ms` : '—'}`} />
                    <StatMetric label="A11y" value={lhResult.accessibilityScore != null ? String(lhResult.accessibilityScore) : '—'} comparison={`CLS ${lhResult.cls != null ? lhResult.cls.toFixed(2) : '—'}`} />
                    <StatMetric label="Best" value={lhResult.bestPracticesScore != null ? String(lhResult.bestPracticesScore) : '—'} comparison={`INP ${lhResult.inpMs != null ? `${Math.round(lhResult.inpMs)}ms` : '—'}`} />
                    <StatMetric label="SEO" value={lhResult.seoScore != null ? String(lhResult.seoScore) : '—'} comparison={lhResult.strategy} />
                  </Grid>
                )}
              </Stack>
            </Card>
          </Grid>

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Audited pages ({data.audits.length})</Text>
              <Table
                columns={auditColumns}
                data={data.audits}
                idKey="id"
                density="compact"
                emptyState={<EmptyState title="No pages audited yet" description="Run a site crawl or single-page audit above." />}
              />
            </Stack>
          </Card>
        </Stack>
      )}

      {tab === 'logs' && (
        <Grid columns={{ minWidth: 280, max: 2 }} gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Ingest web server access logs</Text>
              <Text type="supporting" size="sm" color="secondary">
                Classifies AI search crawlers (OAI-SearchBot, PerplexityBot, Claude-SearchBot), training bots, and human AI referrals (chatgpt.com, perplexity.ai).
              </Text>
              <TextArea label="Combined/CLF access log lines" value={rawLogs} onChange={setRawLogs} rows={8} />
              <Button label={busy ? 'Ingesting…' : 'Ingest and persist logs'} variant="primary" isDisabled={busy} onClick={() => void handleIngestLogs()} />
            </Stack>
          </Card>

          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Text type="large" size="base" weight="medium">Persisted AI crawler & referral history ({logEvents.length})</Text>
              <Divider />
              {logEvents.length === 0 ? (
                <EmptyState title="No crawler logs ingested yet" description="Paste Apache/Nginx/Cloudflare access logs on the left to record verified bot activity." />
              ) : (
                logEvents.slice(0, 14).map((e) => (
                  <Stack key={e.id} direction="horizontal" justify="between" align="center" gap={2}>
                    <Stack direction="vertical" gap={0}>
                      <Text type="body" size="sm" weight="semibold">{e.botName ?? e.aiReferrer ?? e.vendor}</Text>
                      <Text type="supporting" size="xsm" color="secondary">{e.botClass.replace(/_/g, ' ')} · HTTP {e.statusCode}</Text>
                    </Stack>
                    <Token label={`${e.hits} hit${e.hits === 1 ? '' : 's'}`} size="sm" />
                  </Stack>
                ))
              )}
            </Stack>
          </Card>
        </Grid>
      )}

      {tab === 'commerce' && (
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">Agent commerce & machine-readable offer readiness</Text>
            <Text type="supporting" size="sm" color="secondary">
              Evaluates Offer/Product/Service JSON-LD, transparent pricing units, quotation or checkout clarity, and structured contact endpoints. Run a single-page audit with HTML in the Page audits tab to inspect a live page.
            </Text>
            <Divider />
            {commerceReport ? (
              <Stack direction="vertical" gap={2}>
                <Token label={`Agent commerce score: ${commerceReport.score}/100`} size="sm" />
                {commerceReport.checks.map((ch) => (
                  <Card key={ch.code} padding={3}>
                    <Stack direction="horizontal" justify="between" align="center" gap={2}>
                      <Stack direction="vertical" gap={0.5}>
                        <Text type="body" size="sm" weight="semibold">{ch.label}</Text>
                        <Text type="supporting" size="xsm" color="secondary">{ch.passed ? ch.evidence : ch.recommendation}</Text>
                      </Stack>
                      <Token label={ch.passed ? 'Pass' : 'Gap'} size="sm" />
                    </Stack>
                  </Card>
                ))}
              </Stack>
            ) : (
              <EmptyState
                title="Run a page audit to inspect Agent Commerce readiness"
                description="Auditing any landing or pricing page evaluates structured Offer schema, transparent pricing, and quotation flow readiness."
                actions={<Button label="Go to page audits" variant="primary" size="sm" onClick={() => setTab('audits')} />}
              />
            )}
          </Stack>
        </Card>
      )}
    </Stack>
  );
}
