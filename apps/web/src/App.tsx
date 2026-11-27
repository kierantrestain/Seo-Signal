import React, { useEffect, useMemo, useState } from 'react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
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
  Bot,
  Briefcase,
  Building2,
  Compass,
  FileEdit,
  FlaskConical,
  Globe,
  Link2,
  Moon,
  Radar,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { setActiveTenant, signalApi, type OverviewResponse, type ProjectRecord } from './api.js';
import type { SessionContextValue } from './AuthGate.js';
import { OnboardingView } from './views/OnboardingView.js';
import {
  AiVisibilityView,
  CommandCentreView,
  CompetitorAndCitationView,
  SeoIntelligenceView,
  WebsiteIntelligenceView,
} from './views/PrimaryViews.js';
import {
  AgencyWorkspaceView,
  AiWorkforceView,
  BrandAndCommerceView,
  ContentStudioView,
  ExperimentationLabView,
  RevenueIntelligenceView,
} from './views/ExecutionViews.js';

type ModuleId =
  | 'command'
  | 'seo'
  | 'ai_visibility'
  | 'competitors'
  | 'citations'
  | 'website'
  | 'content'
  | 'experiments'
  | 'workforce'
  | 'brand'
  | 'commerce'
  | 'revenue'
  | 'agency'
  | 'onboarding';

const MODULE_META: Record<ModuleId, { title: string; subtitle: string }> = {
  command: { title: 'Command centre', subtitle: 'Performance, opportunities, approvals, and spend at a glance' },
  seo: { title: 'SEO intelligence', subtitle: 'Keyword demand, intent segmentation, rankings, and topical clusters' },
  ai_visibility: { title: 'AI visibility', subtitle: 'Grounded mentions, citations, recommendations, and Wilson confidence intervals' },
  competitors: { title: 'Competitor intelligence', subtitle: 'Share of voice, displacement pressure, and rival domain coverage' },
  citations: { title: 'Citation intelligence', subtitle: 'Source graph, publisher authority, and observable citation gaps' },
  website: { title: 'Website intelligence', subtitle: 'Deterministic technical auditing, Schema.org validation, and verified crawler logs' },
  content: { title: 'Content studio', subtitle: 'Evidence-led briefs, version diffs, and deterministic factual fidelity gates' },
  experiments: { title: 'Experimentation lab', subtitle: '10-stage adaptive loop, BM25 retrieval simulation, holdouts, and rollback' },
  workforce: { title: 'AI workforce', subtitle: 'Specialist agents, human approval gates, Strategy Memory, and benchmarking' },
  brand: { title: 'Brand intelligence', subtitle: 'Entity aliases, sentiment polarity, and recommendation ranking' },
  commerce: { title: 'Agent commerce', subtitle: 'Offer schema, machine-readable pricing, quotation flows, and WebMCP/UCP hooks' },
  revenue: { title: 'Revenue intelligence', subtitle: 'OVELIO CRM attribution across AI search and organic channels' },
  onboarding: { title: 'Add a website', subtitle: 'Evidence-backed discovery, confirmed by you' },
  agency: { title: 'Agency workspace', subtitle: 'Client onboarding, encrypted BYOK vault, perpetual licensing, and backups' },
};

const ICON_PROPS = { size: 16, strokeWidth: 1.5 };

export function App({ session, activeMembership, signOut }: SessionContextValue) {
  const [mode, setMode] = useState<'light' | 'dark'>('light');
  const [activeModule, setActiveModule] = useState<ModuleId>('command');
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [globalQuery, setGlobalQuery] = useState('');
  const [activeTenantId, setActiveTenantId] = useState<string>(activeMembership?.tenantId ?? '');
  const currentMembership = session.memberships.find((m) => m.tenantId === activeTenantId) ?? activeMembership;

  function handleSelectTenant(tenantId: string) {
    setActiveTenant(tenantId);
    setActiveTenantId(tenantId);
    setOverview(null);
    setProjects([]);
    setActiveProjectId('');
    void loadAll();
  }

  async function loadAll(targetProjectId?: string) {
    setLoading(true);
    setError(null);
    try {
      const list = await signalApi.listProjects();
      setProjects(list.projects);
      const chosen = targetProjectId ?? (list.projects.some((p) => p.id === activeProjectId) ? activeProjectId : list.projects[0]?.id);
      if (chosen) {
        setActiveProjectId(chosen);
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
    void loadAll();
  }, []);

  async function handleSelectProject(projectId: string) {
    setActiveProjectId(projectId);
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

  // Global quick navigation filter (⌘K / search input)
  const quickMatches = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    return (Object.entries(MODULE_META) as Array<[ModuleId, { title: string; subtitle: string }]>).filter(
      ([, m]) => m.title.toLowerCase().includes(q) || m.subtitle.toLowerCase().includes(q),
    );
  }, [globalQuery]);

  const meta = MODULE_META[activeModule];

  const sideNav = (
    <SideNav
      header={
        <Stack direction="horizontal" align="center" justify="between" paddingInline={2} paddingBlock={1}>
          <Stack direction="horizontal" align="center" gap={2}>
            <Radar size={18} strokeWidth={1.75} />
            <Text type="large" size="base" weight="semibold">
              SIGNAL
            </Text>
          </Stack>
          <Token label="v1.0" size="sm" />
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
          <TextInput
            label="Quick jump"
            isLabelHidden
            size="sm"
            value={globalQuery}
            onChange={setGlobalQuery}
            placeholder="Jump to module..."
          />
          {quickMatches.length > 0 && (
            <Card padding={1.5}>
              <Stack direction="vertical" gap={0.5}>
                {quickMatches.slice(0, 5).map(([id, m]) => (
                  <Button
                    key={id}
                    label={m.title}
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setActiveModule(id);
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
            icon={mode === 'light' ? <Moon {...ICON_PROPS} /> : <Sun {...ICON_PROPS} />}
            onClick={() => setMode((m) => (m === 'light' ? 'dark' : 'light'))}
          />
          </Stack>
        </Stack>
      }
    >
      <SideNavSection title="Intelligence">
        <SideNavItem label="Command centre" icon={<Activity {...ICON_PROPS} />} isSelected={activeModule === 'command'} onClick={() => setActiveModule('command')} />
        <SideNavItem label="SEO intelligence" icon={<Search {...ICON_PROPS} />} isSelected={activeModule === 'seo'} onClick={() => setActiveModule('seo')} />
        <SideNavItem label="AI visibility" icon={<Compass {...ICON_PROPS} />} isSelected={activeModule === 'ai_visibility'} onClick={() => setActiveModule('ai_visibility')} />
        <SideNavItem label="Competitors" icon={<TrendingUp {...ICON_PROPS} />} isSelected={activeModule === 'competitors'} onClick={() => setActiveModule('competitors')} />
        <SideNavItem label="Citations" icon={<Link2 {...ICON_PROPS} />} isSelected={activeModule === 'citations'} onClick={() => setActiveModule('citations')} />
        <SideNavItem label="Website intelligence" icon={<Globe {...ICON_PROPS} />} isSelected={activeModule === 'website'} onClick={() => setActiveModule('website')} />
      </SideNavSection>

      <SideNavSection title="Execution and learning">
        <SideNavItem label="Content studio" icon={<FileEdit {...ICON_PROPS} />} isSelected={activeModule === 'content'} onClick={() => setActiveModule('content')} />
        <SideNavItem label="Experimentation lab" icon={<FlaskConical {...ICON_PROPS} />} isSelected={activeModule === 'experiments'} onClick={() => setActiveModule('experiments')} />
        <SideNavItem
          label="AI workforce"
          icon={<Bot {...ICON_PROPS} />}
          isSelected={activeModule === 'workforce'}
          endContent={overview && overview.kpis.pendingApprovals > 0 ? <Token label={String(overview.kpis.pendingApprovals)} size="sm" /> : undefined}
          onClick={() => setActiveModule('workforce')}
        />
      </SideNavSection>

      <SideNavSection title="Commercial">
        <SideNavItem label="Brand intelligence" icon={<ShieldCheck {...ICON_PROPS} />} isSelected={activeModule === 'brand'} onClick={() => setActiveModule('brand')} />
        <SideNavItem label="Agent commerce" icon={<ShoppingBag {...ICON_PROPS} />} isSelected={activeModule === 'commerce'} onClick={() => setActiveModule('commerce')} />
        <SideNavItem label="Revenue intelligence" icon={<Briefcase {...ICON_PROPS} />} isSelected={activeModule === 'revenue'} onClick={() => setActiveModule('revenue')} />
        <SideNavItem label="Agency workspace" icon={<Building2 {...ICON_PROPS} />} isSelected={activeModule === 'agency'} onClick={() => setActiveModule('agency')} />
      </SideNavSection>
    </SideNav>
  );

  const topNav = (
    <TopNav
      heading={
        <Stack direction="vertical" gap={0.5}>
          <Text type="large" size="lg" weight="medium" as="h1">
            {meta.title}
          </Text>
          <Text type="supporting" size="xsm" color="secondary">
            {meta.subtitle}
          </Text>
        </Stack>
      }
      endContent={
        <Stack direction="horizontal" gap={2} align="center">
          {overview && (
            <Token label={overview.project.primaryDomain} size="sm" />
          )}
          <Button label="Refresh" variant="secondary" size="sm" onClick={() => void loadAll(activeProjectId)} />
        </Stack>
      }
    />
  );

  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      <AppShell sideNav={sideNav} topNav={topNav} contentPadding={6} height="fill">
        <Stack direction="vertical" gap={5} maxWidth={1480}>
          {error && <Banner status="error" title="API connection issue" description={error} />}

          {loading && !overview ? (
            <Card padding={6}>
              <Text type="body" size="sm" color="secondary">
                Loading SIGNAL workspace telemetry...
              </Text>
            </Card>
          ) : activeModule === 'onboarding' ? (
            <OnboardingView
              onCancel={projects.length ? () => setActiveModule('command') : undefined}
              onCreated={(id) => {
                setActiveModule('command');
                void loadAll(id);
              }}
            />
          ) : !overview && activeModule === 'agency' ? (
                <AgencyWorkspaceView
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={(id) => void handleSelectProject(id)}
                  onProjectCreated={(id) => loadAll(id)}
                />
          ) : !overview ? (
            error ? null : (
              <EmptyState
                title="No projects yet"
                description="Enter a website address. SIGNAL reads the site, shows what it found, and starts auditing once you confirm."
                actions={<Button label="Add a website" variant="primary" onClick={() => setActiveModule('onboarding')} />}
              />
            )
          ) : (
            <>
              {activeModule === 'command' && (
                <CommandCentreView data={overview} onNavigate={(m) => setActiveModule(m as ModuleId)} />
              )}
              {activeModule === 'seo' && (
                <SeoIntelligenceView data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeModule === 'ai_visibility' && (
                <AiVisibilityView data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeModule === 'competitors' && (
                <CompetitorAndCitationView data={overview} mode="competitors" />
              )}
              {activeModule === 'citations' && (
                <CompetitorAndCitationView data={overview} mode="citations" />
              )}
              {activeModule === 'website' && (
                <WebsiteIntelligenceView data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeModule === 'content' && (
                <ContentStudioView data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeModule === 'experiments' && (
                <ExperimentationLabView data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeModule === 'workforce' && (
                <AiWorkforceView data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeModule === 'brand' && (
                <BrandAndCommerceView data={overview} mode="brand" />
              )}
              {activeModule === 'commerce' && (
                <BrandAndCommerceView data={overview} mode="commerce" />
              )}
              {activeModule === 'revenue' && (
                <RevenueIntelligenceView data={overview} onRefresh={() => loadAll(activeProjectId)} />
              )}
              {activeModule === 'agency' && (
                <AgencyWorkspaceView
                  projects={projects}
                  activeProjectId={activeProjectId}
                  onSelectProject={(id) => void handleSelectProject(id)}
                  onProjectCreated={(id) => loadAll(id)}
                />
              )}
            </>
          )}
        </Stack>
      </AppShell>
    </Theme>
  );
}
