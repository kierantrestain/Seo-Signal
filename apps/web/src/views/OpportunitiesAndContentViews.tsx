import React, { useEffect, useMemo, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Divider } from '@astryxdesign/core/Divider';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Stack } from '@astryxdesign/core/Stack';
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
import { DiffViewer, MarkdownPreview, OriginToken } from '../components/SignalPrimitives.js';

// ============================================================================
// 5. OPPORTUNITIES SECTION
// ============================================================================
export function OpportunitiesSection({
  data,
  onRefresh,
  onDraftInContent,
  onTestInAutomation,
}: {
  data: OverviewResponse;
  onRefresh: () => Promise<void>;
  onDraftInContent: (opp: OverviewResponse['opportunities'][number]) => void;
  onTestInAutomation: (opp: OverviewResponse['opportunities'][number]) => void;
}) {
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ status: 'info' | 'error'; text: string } | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(data.opportunities.map((o) => o.category))),
    [data.opportunities],
  );

  const filtered = useMemo(
    () =>
      categoryFilter === 'all'
        ? data.opportunities
        : data.opportunities.filter((o) => o.category === categoryFilter),
    [data.opportunities, categoryFilter],
  );

  async function handleGenerate() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await signalApi.generateOpportunities(data.project.id);
      setNotice({
        status: 'info',
        text: `Synthesized ${res.generated.length} prioritised opportunities from crawl runs, technical audits, striking-distance keywords, and AI citation gaps.`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({ status: 'error', text: err instanceof Error ? err.message : 'Unable to generate opportunities.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateOpportunity(
    opportunityId: string,
    patch: { status?: 'open' | 'in_progress' | 'approved' | 'implemented' | 'verified' | 'dismissed'; assignedTo?: string },
  ) {
    setBusy(true);
    setNotice(null);
    try {
      const res = await signalApi.updateOpportunity(data.project.id, opportunityId, patch);
      setNotice({
        status: 'info',
        text: `Updated "${res.opportunity.title}" (${res.opportunity.status.replace(/_/g, ' ')}).`,
      });
      await onRefresh();
    } catch (err) {
      setNotice({ status: 'error', text: err instanceof Error ? err.message : 'Unable to update opportunity.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      <Card padding={4}>
        <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={3}>
          <Stack direction="vertical" gap={0.5}>
            <Text type="large" size="base" weight="medium">
              Evidence-backed opportunity centre ({filtered.length})
            </Text>
            <Text type="supporting" size="sm" color="secondary">
              Every opportunity lists supporting evidence, commercial rationale, affected pages, effort, cost, proposed solution, and measurable success criteria.
            </Text>
          </Stack>
          <Stack direction="horizontal" gap={2} align="center">
            <Selector
              label="Category"
              isLabelHidden
              size="sm"
              value={categoryFilter}
              onChange={(v) => { if (typeof v === 'string') setCategoryFilter(v); }}
              options={[
                { value: 'all', label: 'All categories' },
                ...categories.map((c) => ({ value: c, label: c.replace(/_/g, ' ') })),
              ]}
            />
            <Button
              label={busy ? 'Generating…' : 'Generate from evidence'}
              variant="primary"
              size="sm"
              isDisabled={busy}
              onClick={() => void handleGenerate()}
            />
          </Stack>
        </Stack>
      </Card>

      {notice && (
        <Banner
          status={notice.status}
          title={notice.status === 'error' ? 'Generation notice' : 'Opportunities updated'}
          description={notice.text}
        />
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No open opportunities"
          description="Click Generate from evidence to synthesize prioritised actions from your site audits, keywords, and AI visibility telemetry."
          actions={<Button label="Generate from evidence" variant="primary" onClick={() => void handleGenerate()} />}
        />
      ) : (
        <Stack direction="vertical" gap={3}>
          {filtered.map((opp) => (
            <Card key={opp.id} padding={4}>
              <Stack direction="vertical" gap={3}>
                <Stack direction="horizontal" justify="between" align="start" wrap="wrap" gap={2}>
                  <Stack direction="vertical" gap={0.5}>
                    <Text type="large" size="base" weight="medium">{opp.title}</Text>
                    <Text type="body" size="sm" color="secondary">{opp.summary}</Text>
                  </Stack>
                  <Stack direction="horizontal" gap={1.5} wrap="wrap">
                    <Token label={opp.status.replace(/_/g, ' ')} size="sm" />
                    <Token label={`Priority ${Math.round(opp.priorityScore)}`} size="sm" />
                    <Token label={opp.category.replace(/_/g, ' ')} size="sm" />
                    <Token label={`${opp.effortLevel} effort`} size="sm" />
                    <OriginToken origin={opp.dataOrigin} />
                  </Stack>
                </Stack>

                <Grid columns={{ minWidth: 210, max: 4 }} gap={3}>
                  <Card padding={2}>
                    <Stack direction="vertical" gap={0}>
                      <Text type="supporting" size="xsm" color="secondary">Commercial value</Text>
                      <Text type="body" size="sm" weight="semibold" hasTabularNumbers>
                        {formatMoneyGbp(opp.estimatedMonthlyValueCents)}/mo
                      </Text>
                    </Stack>
                  </Card>
                  <Card padding={2}>
                    <Stack direction="vertical" gap={0}>
                      <Text type="supporting" size="xsm" color="secondary">Confidence</Text>
                      <Text type="body" size="sm" weight="semibold" hasTabularNumbers>
                        {Math.round(opp.confidence * 100)}%
                      </Text>
                    </Stack>
                  </Card>
                  <Card padding={2}>
                    <Stack direction="vertical" gap={0}>
                      <Text type="supporting" size="xsm" color="secondary">Est. execution cost</Text>
                      <Text type="body" size="sm" weight="semibold" hasTabularNumbers>
                        {formatCostPence(opp.estimatedCostCents)}
                      </Text>
                    </Stack>
                  </Card>
                  <Card padding={2}>
                    <Stack direction="vertical" gap={0}>
                      <Text type="supporting" size="xsm" color="secondary">Affected pages</Text>
                      <Text type="body" size="sm" weight="semibold" hasTabularNumbers>
                        {opp.affectedPages?.length ? `${opp.affectedPages.length} URL${opp.affectedPages.length === 1 ? '' : 's'}` : opp.targetUrl ? '1 URL' : 'Site-wide'}
                      </Text>
                    </Stack>
                  </Card>
                </Grid>

                {(opp.proposedSolution || opp.successCriteria) && (
                  <Grid columns={{ minWidth: 280, max: 2 }} gap={3}>
                    <Stack direction="vertical" gap={0.5}>
                      <Text type="supporting" size="xsm" weight="semibold">Proposed solution</Text>
                      <Text type="supporting" size="sm" color="secondary">
                        {opp.proposedSolution || 'Review evidence and apply structured update.'}
                      </Text>
                    </Stack>
                    <Stack direction="vertical" gap={0.5}>
                      <Text type="supporting" size="xsm" weight="semibold">Measurable success criteria</Text>
                      <Text type="supporting" size="sm" color="secondary">
                        {opp.successCriteria || 'Track lift on target query without regressing holdout queries.'}
                      </Text>
                    </Stack>
                  </Grid>
                )}

                <Divider />
                <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
                  <Text type="code" size="xsm" color="secondary">
                    {opp.targetUrl || (opp.affectedPages?.[0] ?? '')} {opp.targetQuery ? `· Query: "${opp.targetQuery}"` : ''}
                  </Text>
                  <Stack direction="horizontal" gap={2} align="center" wrap="wrap">
                    <Selector
                      label="Status"
                      isLabelHidden
                      size="sm"
                      value={opp.status}
                      onChange={(v) => {
                        if (
                          v === 'open' ||
                          v === 'in_progress' ||
                          v === 'approved' ||
                          v === 'implemented' ||
                          v === 'verified' ||
                          v === 'dismissed'
                        ) {
                          void handleUpdateOpportunity(opp.id, { status: v });
                        }
                      }}
                      options={[
                        { value: 'open', label: 'Open' },
                        { value: 'in_progress', label: 'In progress' },
                        { value: 'approved', label: 'Approved' },
                        { value: 'implemented', label: 'Implemented' },
                        { value: 'verified', label: 'Verified' },
                        { value: 'dismissed', label: 'Dismissed' },
                      ]}
                    />
                    <Button
                      label="Assign"
                      variant="ghost"
                      size="sm"
                      isDisabled={busy}
                      onClick={() => void handleUpdateOpportunity(opp.id, { status: 'in_progress', assignedTo: 'workspace-owner' })}
                    />
                    <Button label="Draft in content" variant="primary" size="sm" onClick={() => onDraftInContent(opp)} />
                    <Button label="Test in optimisation lab" variant="secondary" size="sm" onClick={() => onTestInAutomation(opp)} />
                  </Stack>
                </Stack>
              </Stack>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}

// ============================================================================
// 6. CONTENT SECTION (Visual Editor, Brief, Citations, Factual Gate, Diff, Connectors)
// ============================================================================
type ContentDoc = Awaited<ReturnType<typeof signalApi.listContent>>['documents'][number];

export function ContentSection({
  data,
  prefill,
  onRefresh,
  onNavigate,
}: {
  data: OverviewResponse;
  prefill?: { opportunityId?: string; title: string; targetUrl: string; targetQuery: string; briefNote?: string } | null;
  onRefresh: () => Promise<void>;
  onNavigate: (section: string) => void;
}) {
  const [docs, setDocs] = useState<ContentDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [editorMode, setEditorMode] = useState<'write' | 'preview' | 'diff'>('write');

  // Active editor fields
  const [title, setTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState(`https://${data.project.primaryDomain}/guides/`);
  const [targetQuery, setTargetQuery] = useState('');
  const [bodyMarkdown, setBodyMarkdown] = useState('');
  const [sourceEvidence, setSourceEvidence] = useState('');
  const [connectorId, setConnectorId] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ status: 'info' | 'error'; text: string } | null>(null);

  async function loadDocs() {
    try {
      const res = await signalApi.listContent(data.project.id);
      setDocs(res.documents);
      if (!selectedId && !prefill && res.documents[0]) {
        selectDoc(res.documents[0]);
      }
    } catch {
      // handled silently
    }
  }

  function selectDoc(doc: ContentDoc) {
    setSelectedId(doc.id);
    setTitle(doc.title);
    setTargetUrl(doc.targetUrl);
    setTargetQuery(doc.targetQuery);
    setBodyMarkdown(doc.bodyMarkdown);
    setSourceEvidence(doc.bodyMarkdown);
  }

  useEffect(() => {
    setSelectedId('');
    void loadDocs();
  }, [data.project.id]);

  useEffect(() => {
    if (prefill) {
      setSelectedId('');
      setTitle(prefill.title);
      setTargetUrl(prefill.targetUrl || `https://${data.project.primaryDomain}/`);
      setTargetQuery(prefill.targetQuery || '');
      const starter = `## ${prefill.title}\n\n${prefill.briefNote ?? 'Provide a direct, factual 2-sentence answer backed by verifiable first-party figures.'}\n\n### Key facts and pricing\n- Add verified pricing bands, service SLA, and accredited standards.\n`;
      setBodyMarkdown(starter);
      setSourceEvidence(starter);
    }
  }, [prefill]);

  const activeDoc = docs.find((d) => d.id === selectedId) ?? null;

  function insertSnippet(snippet: string) {
    setBodyMarkdown((prev) => `${prev}${prev.endsWith('\n') || !prev ? '' : '\n'}${snippet}\n`);
  }

  async function handleGenerateGroundedBrief() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await signalApi.generateContentBrief(data.project.id, {
        opportunityId: prefill?.opportunityId,
        targetQuery: targetQuery.trim() || undefined,
        targetUrl: targetUrl.trim() || undefined,
      });
      setSelectedId('');
      setTitle(res.draft.title);
      setTargetUrl(res.draft.targetUrl);
      setTargetQuery(res.draft.targetQuery);
      setBodyMarkdown(res.draft.bodyMarkdown);
      setSourceEvidence(res.draft.sourceEvidenceText);
      setFeedback({
        status: 'info',
        text: `Generated evidence-grounded draft from project audits, keywords, and citations (Factual Gate ${res.draft.factualGate.score}/100).`,
      });
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Unable to generate grounded brief.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveNew() {
    if (!title.trim() || !bodyMarkdown.trim()) return;
    setBusy(true);
    setFeedback(null);
    try {
      await signalApi.createContent(data.project.id, {
        title: title.trim(),
        targetUrl: targetUrl.trim() || `https://${data.project.primaryDomain}/`,
        targetQuery: targetQuery.trim() || title.trim(),
        bodyMarkdown,
        sourceEvidenceText: sourceEvidence.trim() || bodyMarkdown,
      });
      setFeedback({ status: 'info', text: 'Created new content brief and v1 revision with Factual Fidelity Gate evaluation.' });
      await Promise.all([loadDocs(), onRefresh()]);
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Unable to create document.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRevision(submitForApproval: boolean) {
    if (!activeDoc) return handleSaveNew();
    setBusy(true);
    setFeedback(null);
    try {
      await signalApi.updateContent(data.project.id, activeDoc.id, {
        title: title.trim(),
        bodyMarkdown,
        sourceEvidenceText: sourceEvidence.trim() || bodyMarkdown,
        submitForApproval,
        connectorId: connectorId || undefined,
      });
      setFeedback({
        status: 'info',
        text: submitForApproval
          ? `Saved v${activeDoc.version + 1} and submitted a version-bound approval for review in Automation.`
          : `Saved revision v${activeDoc.version + 1} and updated the line diff.`,
      });
      await Promise.all([loadDocs(), onRefresh()]);
    } catch (err) {
      setFeedback({ status: 'error', text: err instanceof Error ? err.message : 'Unable to save revision.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack direction="vertical" gap={5}>
      {feedback && (
        <Banner
          status={feedback.status}
          title={feedback.status === 'error' ? 'Content notice' : 'Content studio updated'}
          description={feedback.text}
        />
      )}

      <Grid columns={{ minWidth: 260, max: 3 }} gap={4}>
        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Stack direction="horizontal" justify="between" align="center">
              <Text type="large" size="base" weight="medium">Documents ({docs.length})</Text>
              <Button
                label="New draft"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedId('');
                  setTitle('');
                  setTargetQuery('');
                  setBodyMarkdown('');
                  setSourceEvidence('');
                }}
              />
            </Stack>
            <Divider />
            {docs.length === 0 ? (
              <Text type="supporting" size="sm" color="secondary">No content documents saved yet. Draft a new brief on the right.</Text>
            ) : (
              <Stack direction="vertical" gap={1.5}>
                {docs.map((d) => (
                  <Card key={d.id} padding={2}>
                    <Stack direction="vertical" gap={1}>
                      <Button
                        label={d.title}
                        variant={d.id === selectedId ? 'primary' : 'ghost'}
                        size="sm"
                        onClick={() => selectDoc(d)}
                      />
                      <Stack direction="horizontal" gap={1} wrap="wrap">
                        <Token label={`v${d.version}`} size="sm" />
                        <Token label={d.status.replace(/_/g, ' ')} size="sm" />
                        {d.factualGateReport && (
                          <Token label={`Fidelity ${d.factualGateReport.score}/100`} size="sm" />
                        )}
                      </Stack>
                    </Stack>
                  </Card>
                ))}
              </Stack>
            )}

            {activeDoc?.briefJson && (
              <>
                <Divider />
                <Text type="supporting" size="sm" weight="semibold">Evidence-led brief checklist</Text>
                {(activeDoc.briefJson.requiredSections ?? []).map((sec) => (
                  <Text key={sec} type="supporting" size="xsm" color="secondary">• {sec}</Text>
                ))}
                {(activeDoc.briefJson.requiredSchemaTypes ?? []).length > 0 && (
                  <Stack direction="horizontal" gap={1} wrap="wrap">
                    {activeDoc.briefJson.requiredSchemaTypes!.map((s) => (
                      <Token key={s} label={s} size="sm" />
                    ))}
                  </Stack>
                )}
              </>
            )}
          </Stack>
        </Card>

        <Stack direction="vertical" gap={4}>
          <Card padding={4}>
            <Stack direction="vertical" gap={3}>
              <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
                <Text type="large" size="base" weight="medium">
                  {activeDoc ? `Visual editor (v${activeDoc.version})` : 'New content draft'}
                </Text>
                <Stack direction="horizontal" gap={2} align="center" wrap="wrap">
                  <Button
                    label={busy ? 'Generating…' : 'Generate grounded draft'}
                    variant="secondary"
                    size="sm"
                    isDisabled={busy}
                    onClick={() => void handleGenerateGroundedBrief()}
                  />
                  <SegmentedControl value={editorMode} onChange={(v) => setEditorMode(v as 'write' | 'preview' | 'diff')} label="Editor view mode">
                    <SegmentedControlItem value="write" label="Edit" />
                    <SegmentedControlItem value="preview" label="Preview" />
                    <SegmentedControlItem value="diff" label="Diff" />
                  </SegmentedControl>
                </Stack>
              </Stack>

              <TextInput label="Document title" value={title} onChange={setTitle} placeholder="Commercial CCTV drain survey pricing guide" />
              <Grid columns={{ minWidth: 280, max: 2 }} gap={2}>
                <TextInput label="Target URL" value={targetUrl} onChange={setTargetUrl} />
                <TextInput label="Target query" value={targetQuery} onChange={setTargetQuery} />
              </Grid>

              <Stack direction="horizontal" gap={1} wrap="wrap">
                <Button label="H2 heading" variant="ghost" size="sm" onClick={() => insertSnippet('## Section heading')} />
                <Button label="H3 heading" variant="ghost" size="sm" onClick={() => insertSnippet('### Sub-heading')} />
                <Button label="Bullet list" variant="ghost" size="sm" onClick={() => insertSnippet('- Verified point one\n- Verified point two')} />
                <Button label="Pricing table" variant="ghost" size="sm" onClick={() => insertSnippet('| Tier | Scope | Price |\n| --- | --- | --- |\n| Standard | Up to 50m | £240 |')} />
                <Button label="Citation callout" variant="ghost" size="sm" onClick={() => insertSnippet('> Source evidence: verified operational figure from first-party records.')} />
                <Button label="FAQ block" variant="ghost" size="sm" onClick={() => insertSnippet('### Frequently asked question\nProvide a concise 2-sentence answer backed by factual evidence.')} />
              </Stack>

              {editorMode === 'write' && (
                <TextArea
                  label="Structured content body (Markdown)"
                  value={bodyMarkdown}
                  onChange={setBodyMarkdown}
                  rows={12}
                />
              )}
              {editorMode === 'preview' && (
                <Card padding={4}>
                  <MarkdownPreview markdown={bodyMarkdown} />
                </Card>
              )}
              {editorMode === 'diff' && (
                <DiffViewer diff={activeDoc?.diff ?? []} />
              )}
            </Stack>
          </Card>
        </Stack>

        <Card padding={4}>
          <Stack direction="vertical" gap={3}>
            <Text type="large" size="base" weight="medium">Factual validation & publishing gate</Text>
            <Text type="supporting" size="sm" color="secondary">
              All numerical claims and statements are checked against your verified source evidence before approval or external publishing.
            </Text>
            <TextArea
              label="Verified source evidence (first-party docs, quotes, specs)"
              value={sourceEvidence}
              onChange={setSourceEvidence}
              rows={6}
            />
            {activeDoc?.factualGateReport && (
              <Card padding={3}>
                <Stack direction="vertical" gap={1}>
                  <Stack direction="horizontal" justify="between" align="center">
                    <Text type="body" size="sm" weight="semibold">Factual fidelity gate</Text>
                    <Token
                      label={`${activeDoc.factualGateReport.passed ? 'Pass' : 'Flagged'} · ${activeDoc.factualGateReport.score}/100`}
                      size="sm"
                    />
                  </Stack>
                  {activeDoc.factualGateReport.issues.map((iss, idx) => (
                    <Text key={idx} type="supporting" size="xsm" color="secondary">
                      • {iss.code}: {iss.message}
                    </Text>
                  ))}
                </Stack>
              </Card>
            )}

            <Divider />
            <Selector
              label="Target publishing connector"
              value={connectorId}
              onChange={(v) => { if (typeof v === 'string') setConnectorId(v); }}
              options={[
                { value: '', label: 'Manual approval only (no connector)' },
                ...(data.connectors ?? []).map((c) => ({ value: c.id, label: `${c.name} (${c.kind})` })),
              ]}
            />
            {(data.connectors?.length ?? 0) === 0 && (
              <Button
                label="Add WordPress / GitHub PR / Webhook connector"
                variant="ghost"
                size="sm"
                onClick={() => onNavigate('settings')}
              />
            )}

            <Stack direction="vertical" gap={2}>
              <Button
                label={busy ? 'Saving…' : activeDoc ? 'Save new revision' : 'Create v1 draft'}
                variant="secondary"
                isDisabled={busy || !title.trim() || !bodyMarkdown.trim()}
                onClick={() => void handleSaveRevision(false)}
              />
              {activeDoc && (
                <Button
                  label={busy ? 'Submitting…' : 'Save & submit version-bound approval'}
                  variant="primary"
                  isDisabled={busy || !title.trim() || !bodyMarkdown.trim()}
                  onClick={() => void handleSaveRevision(true)}
                />
              )}
            </Stack>
          </Stack>
        </Card>
      </Grid>
    </Stack>
  );
}
