export type ProjectRecord = {
  id: string;
  tenantId: string;
  slug: string;
  name: string;
  primaryDomain: string;
  additionalDomains: string[];
  brandAliases: string[];
  competitors: Array<{ name: string; domain: string }>;
  market: string;
  language: string;
  currency: string;
  monthlyBudgetCents: number;
  monthlySpendCents: number;
  benchmarkOptIn: boolean;
  dataOrigin: 'live_observed' | 'simulated' | 'demo_seed';
  createdAt: string;
};

export interface OverviewResponse {
  project: ProjectRecord;
  kpis: {
    mentionRatePct: number;
    citationRatePct: number;
    mentionCI: { rate: number; low: number; high: number; successes: number; trials: number; sufficientSample: boolean };
    citationCI: { rate: number; low: number; high: number; successes: number; trials: number; sufficientSample: boolean };
    avgReadinessScore: number;
    openOpportunities: number;
    pendingApprovals: number;
    activeExperiments: number;
    attributedRevenueCents: number;
    monthlySpendCents: number;
    monthlyBudgetCents: number;
  };
  visibilitySummary: {
    totalObservations: number;
    avgSentimentScore: number;
    shareOfVoiceByDomain: Array<{ domain: string; citations: number; sharePct: number; isBrand: boolean }>;
    byEngine: Array<{ engine: string; observations: number; mentionRate: number; citationRate: number; avgCostCents: number }>;
  };
  keywordClusters: Array<{
    cluster: string;
    keywordCount: number;
    totalMonthlyVolume: number | null;
    avgDifficulty: number | null;
    avgRank: number | null;
    aiOverviewRate: number;
    terms: string[];
  }>;
  keywords: Array<{
    id: string;
    term: string;
    cluster: string;
    intent: string;
    market: string;
    monthlyVolume: number | null;
    difficulty: number;
    currentRank: number | null;
    previousRank: number | null;
    cpcPence: number | null;
    targetUrl: string | null;
    aiOverviewPresent: boolean;
    dataOrigin: string;
  }>;
  observations: Array<{
    id: string;
    query: string;
    engine: string;
    collectionMethod: string;
    providerVersion: string;
    market: string;
    dataOrigin: string;
    rawResponseText: string;
    mentioned: boolean;
    recommended: boolean;
    cited: boolean;
    sentiment: string;
    sentimentScore: number;
    positionRank: number | null;
    citations: Array<{
      url: string;
      normalizedDomain: string;
      position: number;
      belongsToBrand: boolean;
      belongsToCompetitor: string | null;
      domainCategory: string;
    }>;
    costCents: number;
    observedAt: string;
  }>;
  audits: Array<{
    id: string;
    url: string;
    statusCode: number;
    responseTimeMs: number;
    title: string | null;
    metaDescription: string | null;
    canonicalUrl: string | null;
    wordCount: number;
    readinessScore: number;
    structuredDataTypes: string[];
    defects: Array<{
      code: string;
      category: string;
      severity: string;
      message: string;
      evidence: string;
      recommendation: string;
    }>;
    dataOrigin: string;
    fetchedAt: string;
  }>;
  opportunities: Array<{
    id: string;
    title: string;
    summary: string;
    category: string;
    priorityScore: number;
    estimatedMonthlyValueCents: number;
    evidenceStrength: number;
    confidence: number;
    estimatedCostCents: number;
    effortLevel: string;
    riskLevel: string;
    targetUrl: string | null;
    targetQuery: string | null;
    linkedDiagnosisStage: string | null;
    status: string;
    dataOrigin: string;
  }>;
  experiments: Array<{
    id: string;
    name: string;
    hypothesis: string;
    strategyKey: string;
    targetEngine: string;
    targetUrl: string;
    status: string;
    controlQueries: string[];
    treatmentQueries: string[];
    holdoutQueries: string[];
    baselineMetric: number;
    simulatedMetric: number;
    observedLiveMetric: number | null;
    confidenceInterval: { low: number; high: number } | null;
    dataOrigin: string;
  }>;
  approvals: Array<{
    id: string;
    entityType: string;
    entityId: string;
    title: string;
    summary: string;
    status: string;
    requestedBy: string;
    decidedBy: string | null;
    decisionNotes: string | null;
    beforeSnapshot: Record<string, unknown> | null;
    afterSnapshot: Record<string, unknown> | null;
    createdAt: string;
  }>;
  revenueEvents: Array<{
    id: string;
    sourceChannel: string;
    crmAdapter: string;
    externalRef: string | null;
    landingUrl: string;
    eventType: string;
    valueCents: number;
    dataOrigin: string;
    occurredAt: string;
  }>;
  strategies: Array<{
    id: string;
    strategyKey: string;
    version: number;
    name: string;
    description: string;
    applicableEngines: string[];
    applicableIntents: string[];
    successes: number;
    failures: number;
    avgLift: number;
    avgCostCents: number;
    confidence: number;
    limitations: string;
    status: string;
  }>;
  jobs: Array<{
    id: string;
    type: string;
    status: string;
    attempts: number;
    estimatedCostCents: number;
    actualCostCents: number;
    createdAt: string;
  }>;
  knowledgeGraph: {
    nodes: Array<{ id: string; type: string; label: string }>;
    edges: Array<{ from: string; to: string; relation: string; weight: number; provenance?: string }>;
    stats: { nodeCount: number; edgeCount: number; byType: Record<string, number> };
  };
  workforce: Array<{
    id: string;
    name: string;
    role: string;
    skills: string[];
    defaultScheduleCron: string;
    requiresApprovalForWrites: boolean;
    maxCostCentsPerRun: number;
    status: string;
  }>;
  engines: Array<{
    engine: string;
    displayName: string;
    pricingKey: string;
    collectionMethod: string;
    requiredSecretKey: string;
  }>;
}

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

/** Active workspace selector. The server validates it against the user's memberships. */
let activeTenantId: string | null = null;
export function setActiveTenant(tenantId: string | null) {
  activeTenantId = tenantId;
}

/** Notified when the session is missing or expires, so the UI can return to sign-in. */
let onUnauthenticated: (() => void) | null = null;
export function setUnauthenticatedHandler(handler: (() => void) | null) {
  onUnauthenticated = handler;
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      // Required by the API for cookie-authenticated writes (CSRF defence).
      'x-requested-with': 'signal',
      ...(activeTenantId ? { 'x-signal-tenant': activeTenantId } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: { error?: string } = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: `Unexpected response (${res.status})` };
  }
  if (res.status === 401 && !path.startsWith('/api/auth/')) onUnauthenticated?.();
  if (!res.ok) {
    throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export interface MembershipRecord {
  tenantId: string;
  tenantName: string;
  role: 'owner' | 'admin' | 'editor' | 'analyst' | 'viewer';
}

export interface SessionRecord {
  user: { id: string; email: string; name: string };
  memberships: MembershipRecord[];
}

export const authApi = {
  status: () => apiFetch<{ needsBootstrap: boolean; bootstrapTokenRequired: boolean; setupBlocked?: boolean }>('/api/auth/status'),
  me: () => apiFetch<SessionRecord>('/api/auth/me'),
  login: (email: string, password: string) =>
    apiFetch<SessionRecord>('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  bootstrap: (payload: { email: string; name: string; password: string; workspaceName: string; bootstrapToken?: string }) =>
    apiFetch<SessionRecord>('/api/auth/bootstrap', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => apiFetch<{ signedOut: boolean }>('/api/auth/logout', { method: 'POST' }),
};

export interface DiscoveryEvidence { url: string; source: string; snippet: string }
export interface DiscoveryFinding<T = string> { value: T; confidence: 'high' | 'medium' | 'low'; evidence: DiscoveryEvidence[] }
export interface SiteDiscovery {
  finalUrl: string;
  reachable: boolean;
  identity: { name: DiscoveryFinding | null; description: DiscoveryFinding | null };
  businessTypes: DiscoveryFinding[];
  offerings: DiscoveryFinding[];
  pricing: { pageUrl: string | null; offers: DiscoveryFinding<{ name: string | null; price: string; currency: string | null }>[] };
  audiences: DiscoveryFinding[];
  buyerQuestions: DiscoveryFinding[];
  language: { declared: string | null; alternates: string[] };
  structure: { pageCount: number | null; sections: Array<{ path: string; count: number }>; samplePages: string[] };
  robots: { fetched: boolean; blockedAiCrawlers: string[]; disallowAll: boolean };
  competitorCandidates: DiscoveryFinding[];
  seedKeywords: Array<{ term: string; source: string }>;
  seedPrompts: Array<{ text: string; source: string }>;
  gaps: string[];
}
export interface OnboardingPayload {
  url: string; name: string; market: string; language: string; objective: string;
  mode: 'essentials' | 'professional' | 'autonomous'; monthlyBudgetCents: number;
  description: string; offerings: string[]; audiences: string[];
  competitors: Array<{ name: string; domain: string }>; keywords: string[]; prompts: string[]; pages: string[];
}
export interface OnboardingResult {
  project: ProjectRecord;
  portfolio: { keywords: number; prompts: number };
  schedules: number;
  monitoring: { status: 'scheduled' | 'not_in_plan' | 'needs_provider_key'; engines: string[]; prompts: number };
  initialAudit: { pages: number; completed: number; queued: number };
}

export const signalApi = {
  discoverSite: (url: string, language: string) =>
    apiFetch<{ discovery: SiteDiscovery }>('/api/onboarding/discover', { method: 'POST', body: JSON.stringify({ url, language }) }),
  completeOnboarding: (payload: OnboardingPayload) =>
    apiFetch<OnboardingResult>('/api/onboarding/complete', { method: 'POST', body: JSON.stringify(payload) }),
  getTenant: () => apiFetch<{ tenant: { id: string; name: string; slug: string; licenseTier: string; licenseKeyMasked: string; whiteLabelBrand?: { brandName?: string; reportFooter?: string } } }>('/api/tenant'),
  listProjects: () => apiFetch<{ projects: ProjectRecord[] }>('/api/projects'),
  createProject: (payload: { name: string; primaryDomain: string; market: string; monthlyBudgetCents: number; benchmarkOptIn: boolean }) =>
    apiFetch<{ project: ProjectRecord }>('/api/projects', { method: 'POST', body: JSON.stringify(payload) }),
  getOverview: (projectId: string) => apiFetch<OverviewResponse>(`/api/projects/${projectId}/overview`),
  addKeyword: (projectId: string, payload: { term: string; cluster: string; monthlyVolume?: number; currentRank: number | null }) =>
    apiFetch(`/api/projects/${projectId}/keywords`, { method: 'POST', body: JSON.stringify(payload) }),
  runAudit: (projectId: string, payload: { url: string; html?: string }) =>
    apiFetch<{ audit: OverviewResponse['audits'][number]; agentCommerce: { score: number; checks: Array<{ code: string; label: string; passed: boolean; evidence: string; recommendation: string }> } | null }>(
      `/api/projects/${projectId}/audits`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),
  analyzeCrawlerLogs: (projectId: string, rawLogs: string) =>
    apiFetch<{
      summary: {
        totalLines: number;
        parsedLines: number;
        byBot: Record<string, { vendor: string; botClass: string; hits: number; errors: number }>;
        byClass: Record<string, number>;
        aiReferrals: Record<string, number>;
        blockedOrErrorPaths: Array<{ path: string; statusCode: number; botName: string; count: number }>;
      };
    }>(`/api/projects/${projectId}/crawler-logs/analyze`, { method: 'POST', body: JSON.stringify({ rawLogs }) }),
  runVisibilityProbe: (projectId: string, payload: { query: string; engine: string; replayText?: string }) =>
    apiFetch(`/api/projects/${projectId}/visibility/probe`, { method: 'POST', body: JSON.stringify(payload) }),
  runOptimisationLoop: (
    projectId: string,
    payload: { query: string; engine: string; intent: string; baselineText: string; candidateText: string; sourceEvidenceText: string },
  ) =>
    apiFetch<{
      trace: {
        loopId: string;
        readyForApproval: boolean;
        diagnosis: { primaryStage: string; confidence: number; observableEvidence: string[]; caveat: string };
        selectedStrategy: { selected: { name: string; version: number }; ucbScore: number; rationale: string };
        simulation: { baselineBrandScore: number; candidateBrandScore: number; predictedRelativeLift: number; passedSimulationGate: boolean; dataOrigin: string; caveat: string };
        factualGate: { passed: boolean; score: number; issues: Array<{ code: string; message: string; excerpt: string }> };
        stages: Array<{ stage: string; status: string; summary: string; dataOrigin: string }>;
      };
      approvalId: string | null;
    }>(`/api/projects/${projectId}/intelligence/run-loop`, { method: 'POST', body: JSON.stringify(payload) }),
  listContent: (projectId: string) =>
    apiFetch<{
      documents: Array<{
        id: string;
        title: string;
        targetUrl: string;
        targetQuery: string;
        version: number;
        status: string;
        bodyMarkdown: string;
        previousBodyMarkdown: string | null;
        factualGateReport: { passed: boolean; score: number; issues: Array<{ code: string; message: string }> } | null;
        briefJson: { requiredSections?: string[]; requiredSchemaTypes?: string[]; evidenceRules?: string[] } | null;
        diff: Array<{ type: 'unchanged' | 'added' | 'removed'; text: string }>;
      }>;
    }>(`/api/projects/${projectId}/content`),
  createContent: (projectId: string, payload: { title: string; targetUrl: string; targetQuery: string; bodyMarkdown: string; sourceEvidenceText: string }) =>
    apiFetch(`/api/projects/${projectId}/content`, { method: 'POST', body: JSON.stringify(payload) }),
  decideApproval: (approvalId: string, decision: 'approved' | 'rejected' | 'rolled_back', notes: string) =>
    apiFetch(`/api/approvals/${approvalId}/decide`, { method: 'POST', body: JSON.stringify({ decision, notes }) }),
  learnStrategy: (strategyId: string, payload: { verifiedLiveLift: number; actualCostCents: number; succeeded: boolean }) =>
    apiFetch(`/api/strategies/${strategyId}/learn`, { method: 'POST', body: JSON.stringify(payload) }),
  getBenchmarkNetwork: () =>
    apiFetch<{
      minKThreshold: number;
      optedInTenantCount: number;
      priors: Array<{ strategyKey: string; contributingTenants: number; medianLift: number; avgSuccessRate: number; avgCostCents: number }>;
      privacyGuarantee: string;
    }>('/api/benchmarks/network'),
  ingestOvelioEvent: (
    projectId: string,
    payload: { externalRef: string; eventType: 'referral' | 'enquiry' | 'qualified_lead' | 'conversion'; referrer: string; landingUrl: string; valuePence: number },
  ) => apiFetch(`/api/projects/${projectId}/integrations/ovelio/events`, { method: 'POST', body: JSON.stringify(payload) }),
  listSecrets: () => apiFetch<{ secrets: Array<{ id: string; provider: string; keyName: string; updatedAt: string }> }>('/api/secrets'),
  storeSecret: (payload: { provider: string; keyName: string; value: string }) =>
    apiFetch('/api/secrets', { method: 'POST', body: JSON.stringify(payload) }),
  exportBackup: () => apiFetch<Record<string, unknown>>('/api/admin/backup'),
  listAuditLogs: () =>
    apiFetch<{ auditLogs: Array<{ id: string; actorId: string; action: string; resourceType: string; resourceId: string; createdAt: string }> }>('/api/audit-logs'),
};

export function formatMoneyGbp(cents: number): string {
  return `£${Math.round(cents / 100).toLocaleString('en-GB')}`;
}

export function formatCostPence(cents: number): string {
  return `£${(cents / 100).toFixed(2)}`;
}
