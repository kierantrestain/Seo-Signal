import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Icon } from '@astryxdesign/core/Icon';
import { Selector } from '@astryxdesign/core/Selector';
import { SideNav, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Stack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Theme } from '@astryxdesign/core/theme';
import { Token } from '@astryxdesign/core/Token';
import { TopNav } from '@astryxdesign/core/TopNav';
import { defaultThemeSlug, themes } from './astryx-themes.js';
import {
  Activity,
  Bookmark,
  Bot,
  Compass,
  FileBarChart2,
  FileEdit,
  Globe,
  Lightbulb,
  Moon,
  Plus,
  Radar,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import {
  setActiveTenant,
  signalApi,
  type IntegrationStatusItem,
  type OverviewResponse,
  type ProjectRecord,
  type SavedViewRecord,
} from './api.js';
import type { SessionContextValue } from './AuthGate.js';
import { OnboardingView } from './views/OnboardingView.js';
import { OverviewSection, ResearchSection, type DateRangeKey } from './views/OverviewAndResearchViews.js';
import { VisibilitySection, WebsiteSection } from './views/VisibilityAndWebsiteViews.js';
import { ContentSection, OpportunitiesSection } from './views/OpportunitiesAndContentViews.js';
import { AutomationSection, ReportsSection, SettingsSection } from './views/AutomationReportsSettingsViews.js';

type SectionId =
  | 'overview'
  | 'research'
  | 'visibility'
  | 'website'
  | 'opportunities'
  | 'content'
  | 'automation'
  | 'reports'
  | 'settings'
  | 'onboarding';

const SECTION_META: Record<SectionId, { title: string; subtitle: string }> = {
  overview: { title: 'Overview', subtitle: 'What changed, why it matters, what to do next, and verified outcomes' },
  research: { title: 'Research', subtitle: 'Domain explorer, keyword demand, SERP ranks, backlinks, content gaps, and first-party imports' },
  visibility: { title: 'Visibility', subtitle: 'Multi-engine AI mentions, citations, prompt portfolios, competitors, and raw evidence' },
  website: { title: 'Website', subtitle: 'Multi-page crawling, grouped technical issues, Lighthouse, AI crawler logs, and agent commerce' },
  opportunities: { title: 'Opportunities', subtitle: 'Evidence-backed actions with commercial value, lifecycle tracking, and measurable criteria' },
  content: { title: 'Content', subtitle: 'Visual editor, evidence-led briefs, factual fidelity gate, diffs, and connector publishing' },
  automation: { title: 'Automation', subtitle: 'Central assistant, six executable specialists, approvals, schedules, and strategy memory' },
  reports: { title: 'Reports', subtitle: 'Downloadable white-label PDF & HTML reports, CSV exports, prospect audits, and OVELIO attribution' },
  settings: { title: 'Settings', subtitle: 'Integration centre, connection tests, members & RBAC, API tokens, license, and backups' },
  onboarding: { title: 'Add a website', subtitle: 'URL-first evidence-backed site discovery, confirmed by you' },
};

const PROJECT_STORAGE_KEY = 'signal.activeProjectId';
const TENANT_STORAGE_KEY = 'signal.activeTenantId';

function readInitialUrlState(): { section: SectionId; projectId: string; tenantId: string } {
  try {
    const params = new URLSearchParams(window.location.search);
    const sec = params.get('section');
    const proj = params.get('project') || window.localStorage.getItem(PROJECT_STORAGE_KEY) || '';
    const tenant = params.get('tenant') || window.localStorage.getItem(TENANT_STORAGE_KEY) || '';
    const validSec: SectionId = sec && sec in SECTION_META ? (sec as SectionId) : 'overview';
    return { section: validSec, projectId: proj, tenantId: tenant };
  } catch {
    return { section: 'overview', projectId: '', tenantId: '' };
  }
}

export function App({ session, activeMembership, signOut }: SessionContextValue) {
  const initialUrl = useMemo(() => readInitialUrlState(), []);
  const initialTenantId = useMemo(() => {
    if (initialUrl.tenantId && session.memberships.some((m) => m.tenantId === initialUrl.tenantId)) {
      return initialUrl.tenantId;
    }
    return activeMembership?.tenantId ?? '';
  }, [initialUrl.tenantId, session.memberships, activeMembership?.tenantId]);

  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [activeSection, setActiveSectionState] = useState<SectionId>(initialUrl.section);
  const [dateRange, setDateRange] = useState<DateRangeKey>('30d');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>(initialUrl.projectId);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusItem[]>([]);
  const [savedViews, setSavedViews] = useState<SavedViewRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [onboardingNotice, setOnboardingNotice] = useState<string | null>(null);
  const [globalQuery, setGlobalQuery] = useState('');
  const [activeTenantId, setActiveTenantId] = useState<string>(initialTenantId);

  // Cross-section handoffs (Opportunity -> Content Editor or Automation Lab)
  const [contentPrefill, setContentPrefill] = useState<{ opportunityId?: string; title: string; targetUrl: string; targetQuery: string; briefNote?: string } | null>(null);
  const [labPrefill, setLabPrefill] = useState<{ query: string; baselineText?: string } | null>(null);

  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const currentMembership = session.memberships.find((m) => m.tenantId === activeTenantId) ?? activeMembership;

  function syncUrl(section: SectionId, projectId: string, tenantId = activeTenantId) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('section', section);
      if (projectId) url.searchParams.set('project', projectId);
      else url.searchParams.delete('project');
      if (tenantId) url.searchParams.set('tenant', tenantId);
      else url.searchParams.delete('tenant');
      window.history.replaceState(null, '', url.toString());
    } catch {
      // ignore in restricted environments
    }
  }

  function setActiveSection(section: SectionId) {
    setActiveSectionState(section);
    syncUrl(section, activeProjectId, activeTenantId);
  }

  function persistProjectSelection(projectId: string, tenantId = activeTenantId) {
    setActiveProjectId(projectId);
    syncUrl(activeSection, projectId, tenantId);
    try {
      if (projectId) window.localStorage.setItem(PROJECT_STORAGE_KEY, projectId);
      else window.localStorage.removeItem(PROJECT_STORAGE_KEY);
    } catch {
      // storage unavailable
    }
  }

  function handleSelectTenant(tenantId: string) {
    setActiveTenant(tenantId);
    setActiveTenantId(tenantId);
    try {
      window.localStorage.setItem(TENANT_STORAGE_KEY, tenantId);
    } catch {
      // storage unavailable
    }
    setOverview(null);
    setProjects([]);
    persistProjectSelection('', tenantId);
    void loadAll(undefined, tenantId);
  }

  async function loadAuxiliary() {
    const [intRes, svRes] = await Promise.all([
      signalApi.getIntegrationsStatus().catch(() => ({ integrations: [] })),
      signalApi.listSavedViews().catch(() => ({ savedViews: [] })),
    ]);
    setIntegrations(intRes.integrations);
    setSavedViews(svRes.savedViews);
  }

  async function loadAll(targetProjectId?: string, tenantOverride?: string) {
    setLoading(true);
    setError(null);
    const effectiveTenant = tenantOverride ?? activeTenantId;
    if (effectiveTenant) setActiveTenant(effectiveTenant);
    try {
      const [list] = await Promise.all([signalApi.listProjects(), loadAuxiliary()]);
      setProjects(list.projects);
      const preferred = targetProjectId ?? activeProjectId;
      const chosen =
        preferred && list.projects.some((p) => p.id === preferred)
          ? preferred
          : list.projects[0]?.id;
      if (chosen) {
        persistProjectSelection(chosen, effectiveTenant);
        const ov = await signalApi.getOverview(chosen);
        setOverview(ov);
      } else {
        setOverview(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach SIGNAL API');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialTenantId) {
      setActiveTenant(initialTenantId);
      try {
        window.localStorage.setItem(TENANT_STORAGE_KEY, initialTenantId);
      } catch {
        // storage unavailable
      }
    }
    void loadAll(initialUrl.projectId || undefined, initialTenantId);
  }, []);

  // Keyboard shortcut: Cmd+K / Ctrl+K focuses universal search/jump
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const input = searchContainerRef.current?.querySelector('input');
        input?.focus();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  async function handleSelectProject(projectId: string) {
    persistProjectSelection(projectId);
    setLoading(true);
    try {
      const ov = await signalApi.getOverview(projectId);
      setOverview(ov);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace');
    } finally {
      setLoading(false);
    }
  }

  async function handlePinCurrentView() {
    const name = `${SECTION_META[activeSection].title} (${dateRange})`;
    try {
      await signalApi.createSavedView({
        projectId: activeProjectId || undefined,
        section: activeSection,
        name,
        filters: { dateRange },
      });
      await loadAuxiliary();
    } catch {
      // ignore
    }
  }

  // Universal search: matches sections, tracked keywords, opportunities, and pages
  const quickMatches = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ key: string; label: string; section: SectionId; meta: string }> = [];
    for (const [id, m] of Object.entries(SECTION_META) as Array<[SectionId, { title: string; subtitle: string }]>) {
      if (m.title.toLowerCase().includes(q) || m.subtitle.toLowerCase().includes(q)) {
        results.push({ key: `sec_${id}`, label: m.title, section: id, meta: 'Section' });
      }
    }
    if (overview) {
      for (const kw of overview.keywords) {
        if (kw.term.toLowerCase().includes(q)) {
          results.push({ key: `kw_${kw.id}`, label: kw.term, section: 'research', meta: 'Keyword' });
        }
      }
      for (const opp of overview.opportunities) {
        if (opp.title.toLowerCase().includes(q)) {
          results.push({ key: `opp_${opp.id}`, label: opp.title, section: 'opportunities', meta: 'Opportunity' });
        }
      }
      for (const p of overview.prompts ?? []) {
        if (p.text.toLowerCase().includes(q)) {
          results.push({ key: `prm_${p.id}`, label: p.text, section: 'visibility', meta: 'Prompt' });
        }
      }
    }
    return results.slice(0, 6);
  }, [globalQuery, overview]);

  const meta = SECTION_META[activeSection];

  const sideNav = (
    <SideNav
      collapsible
      header={
        <Stack direction="horizontal" align="center" justify="between" paddingInline={2} paddingBlock={1}>
          <Stack direction="horizontal" align="center" gap={2}>
            <Icon icon={Radar} size="md" />
            <Text type="large" size="base" weight="semibold">
              SIGNAL
            </Text>
          </Stack>
          <Button
            label="Add"
            variant="ghost"
            size="sm"
            icon={<Icon icon={Plus} size="sm" />}
            onClick={() => setActiveSection('onboarding')}
          />
        </Stack>
      }
      topContent={
        <Stack direction="vertical" gap={2} paddingInline={2}>
          {session.memberships.length > 1 && (
            <Selector
              label="Workspace"
              isLabelHidden
              size="sm"
              value={activeTenantId}
              onChange={(v) => { if (typeof v === 'string') handleSelectTenant(v); }}
              options={session.memberships.map((m) => ({ value: m.tenantId, label: m.tenantName }))}
            />
          )}
          {projects.length > 0 && (
            <Selector
              label="Project"
              isLabelHidden
              size="sm"
              value={activeProjectId}
              onChange={(v) => { if (typeof v === 'string') void handleSelectProject(v); }}
              options={projects.map((p) => ({ value: p.id, label: p.name }))}
            />
          )}
          <Stack ref={searchContainerRef}>
            <TextInput
              label="Universal search"
              isLabelHidden
              size="sm"
              value={globalQuery}
              onChange={setGlobalQuery}
              placeholder="Search or jump (⌘K)…"
            />
          </Stack>
          {quickMatches.length > 0 && (
            <Card padding={1.5}>
              <Stack direction="vertical" gap={0.5}>
                {quickMatches.map((m) => (
                  <Button
                    key={m.key}
                    label={`${m.label.slice(0, 26)} · ${m.meta}`}
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setActiveSection(m.section);
                      setGlobalQuery('');
                    }}
                  />
                ))}
              </Stack>
            </Card>
          )}
        </Stack>
      }
      footer={
        <Stack direction="vertical" gap={1} paddingInline={2} paddingBlock={1}>
          <Stack direction="vertical" gap={0}>
            <Text type="supporting" size="xsm" weight="semibold">
              {session.user.name}
            </Text>
            <Text type="supporting" size="xsm" color="secondary">
              {currentMembership ? `${currentMembership.tenantName} · ${currentMembership.role}` : 'No workspace'}
            </Text>
          </Stack>
          <Stack direction="horizontal" justify="between" align="center">
            <Button label="Sign out" variant="ghost" size="sm" onClick={() => void signOut()} />
            <Button
              label={mode === 'light' ? 'Dark' : 'Light'}
              variant="ghost"
              size="sm"
              icon={<Icon icon={mode === 'light' ? Moon : Sun} size="sm" />}
              onClick={() => setMode((m) => (m === 'light' ? 'dark' : 'light'))}
            />
          </Stack>
        </Stack>
      }
    >
      <SideNavSection title="Intelligence">
        <SideNavItem label="Overview" icon={<Icon icon={Activity} size="sm" />} isSelected={activeSection === 'overview'} onClick={() => setActiveSection('overview')} />
        <SideNavItem label="Research" icon={<Icon icon={Search} size="sm" />} isSelected={activeSection === 'research'} onClick={() => setActiveSection('research')} />
        <SideNavItem label="Visibility" icon={<Icon icon={Compass} size="sm" />} isSelected={activeSection === 'visibility'} onClick={() => setActiveSection('visibility')} />
        <SideNavItem label="Website" icon={<Icon icon={Globe} size="sm" />} isSelected={activeSection === 'website'} onClick={() => setActiveSection('website')} />
      </SideNavSection>

      <SideNavSection title="Execution">
        <SideNavItem
          label="Opportunities"
          icon={<Icon icon={Lightbulb} size="sm" />}
          isSelected={activeSection === 'opportunities'}
          endContent={overview && overview.kpis.openOpportunities > 0 ? <Token label={String(overview.kpis.openOpportunities)} size="sm" /> : undefined}
          onClick={() => setActiveSection('opportunities')}
        />
        <SideNavItem label="Content" icon={<Icon icon={FileEdit} size="sm" />} isSelected={activeSection === 'content'} onClick={() => setActiveSection('content')} />
        <SideNavItem
          label="Automation"
          icon={<Icon icon={Bot} size="sm" />}
          isSelected={activeSection === 'automation'}
          endContent={overview && overview.kpis.pendingApprovals > 0 ? <Token label={String(overview.kpis.pendingApprovals)} size="sm" /> : undefined}
          onClick={() => setActiveSection('automation')}
        />
      </SideNavSection>

      <SideNavSection title="Commercial">
        <SideNavItem label="Reports" icon={<Icon icon={FileBarChart2} size="sm" />} isSelected={activeSection === 'reports'} onClick={() => setActiveSection('reports')} />
        <SideNavItem label="Settings" icon={<Icon icon={Settings} size="sm" />} isSelected={activeSection === 'settings'} onClick={() => setActiveSection('settings')} />
      </SideNavSection>

      {savedViews.length > 0 && (
        <SideNavSection title="Saved views">
          {savedViews.slice(0, 4).map((v) => (
            <SideNavItem
              key={v.id}
              label={v.name}
              icon={<Icon icon={Bookmark} size="sm" />}
              isSelected={false}
              onClick={() => {
                if (v.section in SECTION_META) setActiveSection(v.section as SectionId);
                if (typeof v.filters?.dateRange === 'string') setDateRange(v.filters.dateRange as DateRangeKey);
              }}
            />
          ))}
        </SideNavSection>
      )}
    </SideNav>
  );

  const topNav = (
    <TopNav
      heading={
        <Text type="large" size="lg" weight="medium" as="h1">
          {meta.title}
        </Text>
      }
      endContent={
        <Stack direction="horizontal" gap={1.5} align="center">
          <Selector
            label="Date range"
            isLabelHidden
            size="sm"
            value={dateRange}
            onChange={(v) => { if (typeof v === 'string') setDateRange(v as DateRangeKey); }}
            options={[
              { value: '7d', label: 'Last 7 days' },
              { value: '30d', label: 'Last 30 days' },
              { value: '90d', label: 'Last 90 days' },
              { value: 'all', label: 'All time' },
            ]}
          />
          <Button label="Refresh" variant="secondary" size="sm" onClick={() => void loadAll(activeProjectId)} />
        </Stack>
      }
    />
  );

  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      <AppShell sideNav={sideNav} topNav={topNav} contentPadding={6} height="fill">
        <Stack direction="vertical" gap={5} maxWidth={1480}>
          <Stack direction="horizontal" justify="between" align="center" wrap="wrap" gap={2}>
            <Text type="supporting" size="sm" color="secondary">
              {meta.subtitle}
            </Text>
            <Stack direction="horizontal" gap={1.5} align="center" wrap="wrap">
              {overview && <Token label={overview.project.primaryDomain} size="sm" />}
              <Button label="Save view" variant="ghost" size="sm" icon={<Icon icon={Bookmark} size="sm" />} onClick={() => void handlePinCurrentView()} />
            </Stack>
          </Stack>
          {error && <Banner status="error" title="API connection issue" description={error} />}
          {onboardingNotice && (
            <Banner status="info" title="Workspace onboarding complete" description={onboardingNotice} />
          )}

          {loading && !overview ? (
            <Card padding={6}>
              <Text type="body" size="sm" color="secondary">
                Loading SIGNAL workspace telemetry…
              </Text>
            </Card>
          ) : activeSection === 'onboarding' ? (
            <OnboardingView
              onCancel={projects.length ? () => setActiveSection('overview') : undefined}
              onCreated={(id, result) => {
                setError(null);
                setOnboardingNotice(
                  `Workspace created for ${result.project.name}: ${result.initialAudit.completed} page(s) audited, ${result.portfolio.keywords} keywords & ${result.portfolio.prompts} prompts seeded.${result.monitoring.status === 'needs_provider_key' ? ' Add an AI provider key in Settings → Integrations to enable live AI citation monitoring.' : ''}`,
                );
                setActiveSection('overview');
                void loadAll(id);
              }}
            />
          ) : activeSection === 'settings' ? (
            <SettingsSection
              projects={projects}
              activeProjectId={activeProjectId}
              integrations={integrations}
              savedViews={savedViews}
              onSelectProject={(id) => void handleSelectProject(id)}
              onNavigate={(s) => setActiveSection(s as SectionId)}
              onRefreshAll={() => loadAll(activeProjectId)}
              onRefreshIntegrations={loadAuxiliary}
              onRefreshSavedViews={loadAuxiliary}
            />
          ) : !overview ? (
            error ? null : (
              <EmptyState
                title="No projects yet"
                description="Enter a website address. SIGNAL reads the site, shows what it found, and starts auditing once you confirm."
                actions={<Button label="Add a website" variant="primary" onClick={() => setActiveSection('onboarding')} />}
              />
            )
          ) : (
            <>
              {activeSection === 'overview' && (
                <OverviewSection
                  data={overview}
                  dateRange={dateRange}
                  onNavigate={(s) => setActiveSection(s as SectionId)}
                  onDraftOpportunity={(opp) => {
                    setContentPrefill({
                      opportunityId: opp.id,
                      title: opp.title,
                      targetUrl: opp.targetUrl ?? `https://${overview.project.primaryDomain}/`,
                      targetQuery: opp.targetQuery ?? opp.title,
                      briefNote: opp.proposedSolution ?? opp.summary,
                    });
                    setActiveSection('content');
                  }}
                  onRefresh={() => loadAll(activeProjectId)}
                />
              )}
              {activeSection === 'research' && (
                <ResearchSection
                  data={overview}
                  onRefresh={() => loadAll(activeProjectId)}
                  onNavigate={(s) => setActiveSection(s as SectionId)}
                />
              )}
              {activeSection === 'visibility' && (
                <VisibilitySection
                  data={overview}
                  integrations={integrations}
                  onRefresh={() => loadAll(activeProjectId)}
                  onNavigate={(s) => setActiveSection(s as SectionId)}
                />
              )}
              {activeSection === 'website' && (
                <WebsiteSection data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeSection === 'opportunities' && (
                <OpportunitiesSection
                  data={overview}
                  onRefresh={() => loadAll(activeProjectId)}
                  onDraftInContent={(opp) => {
                    setContentPrefill({
                      opportunityId: opp.id,
                      title: opp.title,
                      targetUrl: opp.targetUrl ?? `https://${overview.project.primaryDomain}/`,
                      targetQuery: opp.targetQuery ?? opp.title,
                      briefNote: opp.proposedSolution ?? opp.summary,
                    });
                    setActiveSection('content');
                  }}
                  onTestInAutomation={(opp) => {
                    setLabPrefill({ query: opp.targetQuery ?? opp.title });
                    setActiveSection('automation');
                  }}
                />
              )}
              {activeSection === 'content' && (
                <ContentSection
                  data={overview}
                  prefill={contentPrefill}
                  onRefresh={() => loadAll(activeProjectId)}
                  onNavigate={(s) => setActiveSection(s as SectionId)}
                />
              )}
              {activeSection === 'automation' && (
                <AutomationSection
                  data={overview}
                  labPrefill={labPrefill}
                  onRefresh={() => loadAll(activeProjectId)}
                  onNavigate={(s) => setActiveSection(s as SectionId)}
                />
              )}
              {activeSection === 'reports' && (
                <ReportsSection data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
            </>
          )}
        </Stack>
      </AppShell>
    </Theme>
  );
}
