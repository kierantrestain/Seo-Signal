import React, { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { Selector } from '@astryxdesign/core/Selector';
import { Stack } from '@astryxdesign/core/Stack';
import { Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { formatCostPence, formatMoneyGbp, signalApi, type OverviewResponse, type ProjectRecord } from '../api.js';
import { DiffViewer, OriginToken, StatMetric } from '../components/SignalPrimitives.js';

export function ContentStudioView({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [docs, setDocs] = useState<Awaited<ReturnType<typeof signalApi.listContent>>['documents']>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [targetQuery, setTargetQuery] = useState('');
  const [bodyMarkdown, setBodyMarkdown] = useState('');
  const [sourceEvidence, setSourceEvidence] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function loadDocs() {
    const res = await signalApi.listContent(data.project.id);
    setDocs(res.documents);
    if (!selectedId && res.documents[0]) {
      setSelectedId(res.documents[0].id);
    }
  }

  useEffect(() => {
    void loadDocs();
  }, [data.project.id]);

  const activeDoc = docs.find((d) => d.id === selectedId) ?? docs[0] ?? null;

  async function handleCreateDraft() {
    if (!title.trim() || !targetQuery.trim() || !bodyMarkdown.trim()) return;
    setSaving(true);
    setMessage(null);
    try {
      await signalApi.createContent(data.project.id, {
        title: title.trim(),
        targetUrl: `https://${data.project.primaryDomain}/guides/${title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        targetQuery: targetQuery.trim(),
        bodyMarkdown,
        sourceEvidenceText: sourceEvidence || bodyMarkdown,
      });
      setTitle('');
      setTargetQuery('');
      setBodyMarkdown('');
      setMessage('Draft validated against Factual Fidelity Gate and saved');
      await loadDocs();
      await onRefresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Grid columns={{ minWidth: 360, max: 2 }} gap={4}>
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Draft and validate content
            </Text>
            <TextInput label="Document title" value={title} onChange={setTitle} placeholder="e.g. Collapsed Drain Insurance Checklist UK" />
            <TextInput label="Primary target query" value={targetQuery} onChange={setTargetQuery} placeholder="collapsed drain repair insurance claim" />
            <TextArea
              label="Markdown body"
              value={bodyMarkdown}
              onChange={setBodyMarkdown}
              rows={6}
              placeholder="Lead with a direct factual answer and verifiable deliverables..."
            />
            <TextArea
              label="Verified source evidence (grounds numeric claims for Factual Fidelity Gate)"
              value={sourceEvidence}
              onChange={setSourceEvidence}
              rows={2}
              placeholder="Paste first-party pricing, WRc standards, or cited data..."
            />
            <Stack direction="horizontal" gap={2} align="center">
              <Button label={saving ? 'Validating...' : 'Validate and save draft'} variant="primary" isDisabled={saving} onClick={handleCreateDraft} />
              {message && <Text type="supporting" size="sm" color="secondary">{message}</Text>}
            </Stack>
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Versioned document inspector
            </Text>
            {docs.length === 0 ? (
              <EmptyState title="No content drafts yet" description="Create a draft on the left to inspect its factual fidelity score and diff." />
            ) : (
              <Stack direction="vertical" gap={3}>
                <Stack direction="horizontal" gap={1.5} wrap="wrap">
                  {docs.map((d) => (
                    <Button
                      key={d.id}
                      label={`${d.title.slice(0, 28)} (v${d.version})`}
                      variant={d.id === activeDoc?.id ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => setSelectedId(d.id)}
                    />
                  ))}
                </Stack>
                {activeDoc && (
                  <Stack direction="vertical" gap={2}>
                    <Stack direction="horizontal" gap={1.5} wrap="wrap">
                      <Token label={`Status: ${activeDoc.status.replace(/_/g, ' ')}`} size="sm" />
                      {activeDoc.factualGateReport && (
                        <Token label={`Factual gate: ${activeDoc.factualGateReport.score}/100`} size="sm" />
                      )}
                      <Token label={`v${activeDoc.version}`} size="sm" />
                    </Stack>
                    <Text type="code" size="xsm" color="secondary">{activeDoc.targetUrl}</Text>
                    <Divider />
                    <Text type="supporting" size="sm" weight="medium">
                      Line diff vs prior version
                    </Text>
                    <DiffViewer diff={activeDoc.diff} />
                  </Stack>
                )}
              </Stack>
            )}
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

export function ExperimentationLabView({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [query, setQuery] = useState('how much does a CCTV drain survey cost in the UK');
  const [engine, setEngine] = useState('perplexity');
  const [baselineText, setBaselineText] = useState('Contact SWDR for a tailored CCTV drain survey quote in Bristol.');
  const [candidateText, setCandidateText] = useState(
    '# CCTV Drain Survey Cost in the UK\n\nA domestic CCTV drain survey in the UK typically costs £150 to £350 ex. VAT depending on pipe length and WRc MSCC5 WinCan report requirements.\n\n| Tier | Price | Deliverables |\n| --- | --- | --- |\n| Diagnostic | £150–£210 | Camera scan and fault location |\n| Homebuyer | £220–£320 | HD video footage, WRc defect log, drainage schematic |\n\nSWDR provides fixed-fee survey quotes across Bristol and the South West.',
  );
  const [running, setRunning] = useState(false);
  const [traceResult, setTraceResult] = useState<Awaited<ReturnType<typeof signalApi.runOptimisationLoop>> | null>(null);

  async function handleRunLoop() {
    setRunning(true);
    try {
      const res = await signalApi.runOptimisationLoop(data.project.id, {
        query,
        engine,
        intent: 'commercial',
        baselineText,
        candidateText,
        sourceEvidenceText: 'Verified pricing £150 to £350 ex. VAT. WRc MSCC5 WinCan report.',
      });
      setTraceResult(res);
      await onRefresh();
    } finally {
      setRunning(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Stack direction="horizontal" justify="between" align="center">
            <Stack direction="vertical" gap={0.5}>
              <Text type="large" size="base" weight="medium">
                10-Stage Adaptive Optimisation Loop
              </Text>
              <Text type="supporting" size="sm" color="secondary">
                Observe → Diagnose → Select → Generate → Simulate → Validate → Approve → Execute → Measure → Learn
              </Text>
            </Stack>
            <Button label={running ? 'Running loop...' : 'Run stages 1–7'} variant="primary" isDisabled={running} onClick={handleRunLoop} />
          </Stack>
          <Grid columns={{ minWidth: 220, max: 2 }} gap={3}>
            <TextInput label="Target query" value={query} onChange={setQuery} />
            <Selector
              label="Target AI surface"
              value={engine}
              onChange={(v) => { if (typeof v === 'string') setEngine(v); }}
              options={data.engines.map((e) => ({ value: e.engine, label: e.displayName }))}
            />
          </Grid>
          <Grid columns={{ minWidth: 260, max: 2 }} gap={3}>
            <TextArea label="Baseline content" value={baselineText} onChange={setBaselineText} rows={4} />
            <TextArea label="Candidate intervention" value={candidateText} onChange={setCandidateText} rows={4} />
          </Grid>

          {traceResult && (
            <Stack direction="vertical" gap={3}>
              <Divider />
              <Banner
                status={traceResult.trace.readyForApproval ? 'success' : 'warning'}
                title={
                  traceResult.trace.readyForApproval
                    ? `Passed simulation and factual gates — queued approval ${traceResult.approvalId}`
                    : 'Intervention blocked before approval gate'
                }
                description={`${traceResult.trace.selectedStrategy.rationale} · Simulated score ${traceResult.trace.simulation.baselineBrandScore} → ${traceResult.trace.simulation.candidateBrandScore} (${(traceResult.trace.simulation.predictedRelativeLift * 100).toFixed(1)}% simulated lift, origin=simulated)`}
              />
              <Table
                data={traceResult.trace.stages}
                idKey="stage"
                density="compact"
                columns={[
                  { key: 'stage', header: 'Stage', renderCell: (r) => <Text type="code" size="sm">{r.stage}</Text> },
                  { key: 'status', header: 'Gate status', renderCell: (r) => <Token label={r.status.replace(/_/g, ' ')} size="sm" /> },
                  { key: 'summary', header: 'Evidence summary' },
                  { key: 'dataOrigin', header: 'Origin', renderCell: (r) => <OriginToken origin={r.dataOrigin} /> },
                ]}
              />
            </Stack>
          )}
        </Stack>
      </Card>

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Controlled experiments and holdouts
          </Text>
          <Table
            data={data.experiments}
            idKey="id"
            density="balanced"
            columns={[
              {
                key: 'name',
                header: 'Experiment',
                renderCell: (r) => (
                  <Stack direction="vertical" gap={0.5}>
                    <Text type="body" size="sm" weight="medium">{r.name}</Text>
                    <Text type="supporting" size="xsm" color="secondary">{r.hypothesis}</Text>
                  </Stack>
                ),
              },
              { key: 'targetEngine', header: 'Engine', renderCell: (r) => <Text type="code" size="xsm">{r.targetEngine}</Text> },
              {
                key: 'baselineMetric',
                header: 'Baseline → Simulated → Live',
                align: 'end',
                renderCell: (r) => (
                  <Text type="code" size="sm" hasTabularNumbers>
                    {Math.round(r.baselineMetric * 100)}% → {Math.round(r.simulatedMetric * 100)}% → {r.observedLiveMetric !== null ? `${Math.round(r.observedLiveMetric * 100)}%` : 'Pending'}
                  </Text>
                ),
              },
              { key: 'holdoutQueries', header: 'Holdouts', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{r.holdoutQueries.length}</Text> },
              { key: 'dataOrigin', header: 'Origin', renderCell: (r) => <OriginToken origin={r.dataOrigin} /> },
            ]}
          />
        </Stack>
      </Card>
    </Stack>
  );
}

export function AiWorkforceView({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [network, setNetwork] = useState<Awaited<ReturnType<typeof signalApi.getBenchmarkNetwork>> | null>(null);

  useEffect(() => {
    void signalApi.getBenchmarkNetwork().then(setNetwork);
  }, []);

  async function handleDecide(approvalId: string, decision: 'approved' | 'rejected' | 'rolled_back') {
    setBusyId(approvalId);
    try {
      await signalApi.decideApproval(approvalId, decision, `Operator decision: ${decision}`);
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleLearn(strategyId: string, succeeded: boolean) {
    setBusyId(strategyId);
    try {
      await signalApi.learnStrategy(strategyId, {
        verifiedLiveLift: succeeded ? 0.24 : -0.05,
        actualCostCents: 130,
        succeeded,
      });
      await onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Approval and rollback control gate
          </Text>
          <Table
            data={data.approvals}
            idKey="id"
            density="balanced"
            columns={[
              {
                key: 'title',
                header: 'Proposed change',
                renderCell: (r) => (
                  <Stack direction="vertical" gap={0.5}>
                    <Text type="body" size="sm" weight="medium">{r.title}</Text>
                    <Text type="supporting" size="xsm" color="secondary">{r.summary}</Text>
                  </Stack>
                ),
              },
              { key: 'status', header: 'Status', renderCell: (r) => <Token label={r.status.replace(/_/g, ' ')} size="sm" /> },
              {
                key: 'actions',
                header: 'Controls',
                renderCell: (r) => (
                  <Stack direction="horizontal" gap={1.5}>
                    {r.status === 'pending_approval' && (
                      <>
                        <Button label="Approve" variant="primary" size="sm" isDisabled={busyId === r.id} onClick={() => handleDecide(r.id, 'approved')} />
                        <Button label="Reject" variant="secondary" size="sm" isDisabled={busyId === r.id} onClick={() => handleDecide(r.id, 'rejected')} />
                      </>
                    )}
                    {(r.status === 'approved' || r.status === 'executed') && (
                      <Button label="Revert to previous version" variant="destructive" size="sm" isDisabled={busyId === r.id} onClick={() => handleDecide(r.id, 'rolled_back')} />
                    )}
                  </Stack>
                ),
              },
            ]}
          />
        </Stack>
      </Card>

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Versioned Strategy Memory (controlled reversible learning)
          </Text>
          <Table
            data={data.strategies}
            idKey="id"
            density="balanced"
            columns={[
              {
                key: 'name',
                header: 'Strategy',
                renderCell: (r) => (
                  <Stack direction="vertical" gap={0.5}>
                    <Text type="body" size="sm" weight="medium">{r.name} (v{r.version})</Text>
                    <Text type="supporting" size="xsm" color="secondary">{r.limitations}</Text>
                  </Stack>
                ),
              },
              {
                key: 'successes',
                header: 'W / L',
                align: 'end',
                renderCell: (r) => <Text type="code" size="sm" hasTabularNumbers>{r.successes} / {r.failures}</Text>,
              },
              {
                key: 'avgLift',
                header: 'Avg lift',
                align: 'end',
                renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>+{(r.avgLift * 100).toFixed(1)}%</Text>,
              },
              {
                key: 'confidence',
                header: 'Confidence',
                align: 'end',
                renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{Math.round(r.confidence * 100)}%</Text>,
              },
              {
                key: 'learn',
                header: 'Record live outcome',
                renderCell: (r) => (
                  <Stack direction="horizontal" gap={1}>
                    <Button label="+Win" variant="secondary" size="sm" isDisabled={busyId === r.id} onClick={() => handleLearn(r.id, true)} />
                    <Button label="+Loss" variant="ghost" size="sm" isDisabled={busyId === r.id} onClick={() => handleLearn(r.id, false)} />
                  </Stack>
                ),
              },
            ]}
          />
        </Stack>
      </Card>

      <Grid columns={{ minWidth: 340, max: 2 }} gap={4}>
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Specialist AI workforce
            </Text>
            <Table
              data={data.workforce}
              idKey="id"
              density="compact"
              columns={[
                { key: 'name', header: 'Agent' },
                { key: 'defaultScheduleCron', header: 'Schedule', renderCell: (r) => <Text type="code" size="xsm">{r.defaultScheduleCron}</Text> },
                { key: 'maxCostCentsPerRun', header: 'Cap/run', align: 'end', renderCell: (r) => <Text type="code" size="xsm" hasTabularNumbers>{formatCostPence(r.maxCostCentsPerRun)}</Text> },
              ]}
            />
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Opt-in Benchmarking Network
            </Text>
            <Text type="supporting" size="sm" color="secondary">
              {network?.privacyGuarantee ?? 'Loading privacy guarantees...'}
            </Text>
            <Stack direction="horizontal" gap={1.5} wrap="wrap">
              <Token label={`Workspace opt-in: ${data.project.benchmarkOptIn ? 'Enabled' : 'Private'}`} size="sm" />
              <Token label={`k-anonymity threshold: k >= ${network?.minKThreshold ?? 5}`} size="sm" />
              <Token label={`Opted-in tenants: ${network?.optedInTenantCount ?? 0}`} size="sm" />
            </Stack>
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}

export function BrandAndCommerceView({
  data,
  mode,
}: {
  data: OverviewResponse;
  mode: 'brand' | 'commerce';
}) {
  if (mode === 'brand') {
    const pos = data.observations.filter((o) => o.sentiment === 'positive').length;
    const neg = data.observations.filter((o) => o.sentiment === 'negative').length;
    const rec = data.observations.filter((o) => o.recommended).length;
    return (
      <Stack direction="vertical" gap={5}>
        <Grid columns={{ minWidth: 210, max: 3 }} gap={3}>
          <StatMetric label="Entity aliases tracked" value={String(data.project.brandAliases.length)} comparison={data.project.brandAliases.join(', ')} />
          <StatMetric label="Recommendation rate" value={`${Math.round((rec / Math.max(1, data.observations.length)) * 100)}%`} comparison={`${rec} of ${data.observations.length} responses`} />
          <StatMetric label="Sentiment balance" value={`${pos} pos / ${neg} neg`} comparison={`Avg score ${data.visibilitySummary.avgSentimentScore}`} />
        </Grid>

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Brand positioning and misinformation check
            </Text>
            <Table
              data={data.observations}
              idKey="id"
              density="balanced"
              columns={[
                { key: 'engine', header: 'Surface', renderCell: (r) => <Text type="code" size="xsm">{r.engine}</Text> },
                { key: 'query', header: 'Prompt' },
                { key: 'sentiment', header: 'Sentiment', renderCell: (r) => <Token label={r.sentiment} size="sm" /> },
                { key: 'positionRank', header: 'Rank', align: 'end', renderCell: (r) => <Text type="code" size="sm" hasTabularNumbers>{r.positionRank ?? '—'}</Text> },
                { key: 'rawResponseText', header: 'Excerpt', renderCell: (r) => <Text type="supporting" size="xsm">{r.rawResponseText.slice(0, 95)}...</Text> },
              ]}
            />
          </Stack>
        </Card>
      </Stack>
    );
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Banner
        status="info"
        title="Agent Commerce readiness (evidence-led)"
        description="Checks verifiable Schema.org Product/Service + Offer markup, machine-readable pricing tables, accessible quotation workflows, and optional emerging WebMCP/UCP hooks."
      />
      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            Page-level Agent Commerce audit status
          </Text>
          <Table
            data={data.audits}
            idKey="id"
            density="balanced"
            columns={[
              { key: 'url', header: 'Page URL', renderCell: (r) => <Text type="code" size="xsm">{r.url}</Text> },
              {
                key: 'structuredDataTypes',
                header: 'Detected schema',
                renderCell: (r) => <Text type="body" size="sm">{r.structuredDataTypes.join(', ') || 'None'}</Text>,
              },
              {
                key: 'offerReady',
                header: 'Service / Offer readiness',
                renderCell: (r) => (
                  <Token
                    label={r.structuredDataTypes.some((t) => ['Service', 'Product', 'Offer', 'LocalBusiness'].includes(t)) ? 'Structured' : 'Missing Offer schema'}
                    size="sm"
                  />
                ),
              },
              { key: 'readinessScore', header: 'Technical score', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{r.readinessScore}/100</Text> },
            ]}
          />
        </Stack>
      </Card>
    </Stack>
  );
}

export function RevenueIntelligenceView({
  data,
  onRefresh,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
}) {
  const [externalRef, setExternalRef] = useState(`OVL-2026-${Math.floor(5000 + Math.random() * 4000)}`);
  const [referrer, setReferrer] = useState('https://chatgpt.com/');
  const [valueGbp, setValueGbp] = useState('1450');
  const [saving, setSaving] = useState(false);

  const aiRev = data.revenueEvents.filter((r) => r.sourceChannel.startsWith('ai_')).reduce((s, r) => s + r.valueCents, 0);
  const organicRev = data.revenueEvents.filter((r) => r.sourceChannel.startsWith('organic_')).reduce((s, r) => s + r.valueCents, 0);
  const totalRev = aiRev + organicRev;
  const roiMultiple = data.kpis.monthlySpendCents > 0 ? (totalRev / data.kpis.monthlySpendCents).toFixed(1) : '—';

  async function handleIngestOvelio() {
    setSaving(true);
    try {
      await signalApi.ingestOvelioEvent(data.project.id, {
        externalRef,
        eventType: 'conversion',
        referrer,
        landingUrl: `https://${data.project.primaryDomain}/services/no-dig-drain-relining`,
        valuePence: Math.round(Number(valueGbp) * 100),
      });
      setExternalRef(`OVL-2026-${Math.floor(5000 + Math.random() * 4000)}`);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Grid columns={{ minWidth: 210, max: 3 }} gap={3}>
        <StatMetric label="AI search attributed revenue" value={formatMoneyGbp(aiRev)} comparison="ChatGPT, Gemini, Perplexity, Claude referrals" />
        <StatMetric label="Organic search revenue" value={formatMoneyGbp(organicRev)} comparison="Google and Bing organic referrals" />
        <StatMetric label="Observed return on compute" value={`${roiMultiple}x`} comparison={`Against ${formatCostPence(data.kpis.monthlySpendCents)} tracked API/compute spend`} />
      </Grid>

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Text type="large" size="base" weight="medium">
            OVELIO CRM webhook adapter (record live conversion)
          </Text>
          <Grid columns={{ minWidth: 180, max: 4 }} gap={3} align="end">
            <TextInput label="OVELIO reference ID" value={externalRef} onChange={setExternalRef} />
            <TextInput label="Referral origin URL" value={referrer} onChange={setReferrer} />
            <TextInput label="Conversion value (GBP)" value={valueGbp} onChange={setValueGbp} />
            <Button label={saving ? 'Ingesting...' : 'Ingest OVELIO event'} variant="primary" isDisabled={saving} onClick={handleIngestOvelio} />
          </Grid>
        </Stack>
      </Card>

      <Card padding={4}>
        <Table
          data={data.revenueEvents}
          idKey="id"
          density="balanced"
          columns={[
            { key: 'externalRef', header: 'CRM ref', renderCell: (r) => <Text type="code" size="sm">{r.externalRef ?? '—'}</Text> },
            { key: 'sourceChannel', header: 'Channel', renderCell: (r) => <Token label={r.sourceChannel.replace(/_/g, ' ')} size="sm" /> },
            { key: 'eventType', header: 'Event' },
            { key: 'landingUrl', header: 'Landing URL', renderCell: (r) => <Text type="code" size="xsm">{r.landingUrl}</Text> },
            { key: 'valueCents', header: 'Value', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{formatMoneyGbp(r.valueCents)}</Text> },
            { key: 'dataOrigin', header: 'Origin', renderCell: (r) => <OriginToken origin={r.dataOrigin} /> },
          ]}
        />
      </Card>
    </Stack>
  );
}

export function AgencyWorkspaceView({
  projects,
  activeProjectId,
  onSelectProject,
  onProjectCreated,
}: {
  projects: ProjectRecord[];
  activeProjectId: string;
  onSelectProject: (id: string) => void;
  onProjectCreated: (projectId: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [budgetGbp, setBudgetGbp] = useState('400');
  const [provider, setProvider] = useState('openai');
  const [secretVal, setSecretVal] = useState('');
  const [secrets, setSecrets] = useState<Array<{ id: string; provider: string; keyName: string; updatedAt: string }>>([]);
  const [tenantInfo, setTenantInfo] = useState<{ name: string; licenseTier: string; licenseKeyMasked: string } | null>(null);
  const [backupChecksum, setBackupChecksum] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    void signalApi.listSecrets().then((r) => setSecrets(r.secrets));
    void signalApi.getTenant().then((r) => setTenantInfo(r.tenant));
  }, []);

  async function handleCreateProject() {
    if (!name.trim() || !domain.trim()) return;
    const res = await signalApi.createProject({
      name: name.trim(),
      primaryDomain: domain.trim(),
      market: 'UK',
      monthlyBudgetCents: Math.round(Number(budgetGbp) * 100),
      benchmarkOptIn: false,
    });
    setName('');
    setDomain('');
    setStatusMsg(`Onboarded client workspace "${res.project.name}"`);
    await onProjectCreated(res.project.id);
  }

  async function handleStoreSecret() {
    if (!secretVal.trim()) return;
    await signalApi.storeSecret({ provider, keyName: 'api_key', value: secretVal.trim() });
    setSecretVal('');
    const list = await signalApi.listSecrets();
    setSecrets(list.secrets);
    setStatusMsg(`Encrypted ${provider} key stored with AES-256-GCM`);
  }

  async function handleBackupExport() {
    const bundle = await signalApi.exportBackup();
    setBackupChecksum(String(bundle.sha256 ?? ''));
    setStatusMsg('Tenant backup exported with SHA-256 integrity seal');
  }

  return (
    <Stack direction="vertical" gap={5}>
      {statusMsg && <Banner status="success" title="Workspace updated" description={statusMsg} />}

      <Card padding={4}>
        <Stack direction="vertical" gap={3}>
          <Stack direction="horizontal" justify="between" align="center">
            <Stack direction="vertical" gap={0.5}>
              <Text type="large" size="base" weight="medium">
                Client workspaces and perpetual licensing
              </Text>
              <Text type="supporting" size="sm" color="secondary">
                {tenantInfo ? `${tenantInfo.name} · ${tenantInfo.licenseTier} · Key ${tenantInfo.licenseKeyMasked}` : 'Loading tenant license...'}
              </Text>
            </Stack>
            <Button label="Export SHA-256 backup" variant="secondary" size="sm" onClick={handleBackupExport} />
          </Stack>
          {backupChecksum && (
            <Text type="code" size="xsm" color="secondary">
              Latest backup checksum: {backupChecksum}
            </Text>
          )}
          <Table
            data={projects}
            idKey="id"
            density="balanced"
            columns={[
              { key: 'name', header: 'Client workspace' },
              { key: 'primaryDomain', header: 'Primary domain', renderCell: (r) => <Text type="code" size="sm">{r.primaryDomain}</Text> },
              { key: 'monthlyBudgetCents', header: 'Budget/mo', align: 'end', renderCell: (r) => <Text type="body" size="sm" hasTabularNumbers>{formatCostPence(r.monthlyBudgetCents)}</Text> },
              { key: 'dataOrigin', header: 'Origin', renderCell: (r) => <OriginToken origin={r.dataOrigin} /> },
              {
                key: 'switch',
                header: 'Workspace',
                renderCell: (r) => (
                  <Button
                    label={r.id === activeProjectId ? 'Active' : 'Open'}
                    variant={r.id === activeProjectId ? 'secondary' : 'primary'}
                    size="sm"
                    isDisabled={r.id === activeProjectId}
                    onClick={() => onSelectProject(r.id)}
                  />
                ),
              },
            ]}
          />
        </Stack>
      </Card>

      <Grid columns={{ minWidth: 340, max: 2 }} gap={4}>
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Onboard new client project
            </Text>
            <TextInput label="Client or brand name" value={name} onChange={setName} placeholder="e.g. Severn Valley Solar" />
            <TextInput label="Primary domain" value={domain} onChange={setDomain} placeholder="severnvalleysolar.co.uk" />
            <TextInput label="Monthly API/compute budget cap (GBP)" value={budgetGbp} onChange={setBudgetGbp} />
            <Button label="Create client workspace" variant="primary" isDisabled={!name.trim() || !domain.trim()} onClick={handleCreateProject} />
          </Stack>
        </Card>

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">
              Encrypted BYOK credentials vault (AES-256-GCM)
            </Text>
            <Selector
              label="Provider"
              value={provider}
              onChange={(v) => { if (typeof v === 'string') setProvider(v); }}
              options={[
                { value: 'openai', label: 'OpenAI (ChatGPT Search)' },
                { value: 'google', label: 'Google Gemini' },
                { value: 'anthropic', label: 'Anthropic Claude' },
                { value: 'perplexity', label: 'Perplexity Sonar' },
                { value: 'dataforseo', label: 'DataForSEO (SERP & AI Overviews)' },
              ]}
            />
            <TextInput label="API key (stored encrypted, never displayed)" type="password" value={secretVal} onChange={setSecretVal} placeholder="sk-..." />
            <Button label="Encrypt and store key" variant="secondary" isDisabled={!secretVal.trim()} onClick={handleStoreSecret} />
            <Divider />
            <Stack direction="horizontal" gap={1.5} wrap="wrap">
              {secrets.length === 0 ? (
                <Text type="supporting" size="xsm" color="secondary">No provider keys stored yet (offline simulation mode active)</Text>
              ) : (
                secrets.map((s) => <Token key={s.id} label={`${s.provider}:${s.keyName} (encrypted)`} size="sm" />)
              )}
            </Stack>
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}
