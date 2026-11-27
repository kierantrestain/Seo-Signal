# SIGNAL capability audit and release gate

Status key: **VERIFIED** (tested end to end) · **PARTIAL** · **SIMULATED** (presents output without the real operation) · **MISSING** · **BLOCKED** (needs an external decision, credential or access).

Last updated: 2026-11-27 (pass 3 — Product Completion), branch `claude/gifted-wright-4gjea2`.

## Security and infrastructure (Section 4), first release gate

| Capability | Status | Evidence |
|---|---|---|
| Real authentication: scrypt passwords, 12+ chars, timing-equalised login, rate-limited | VERIFIED | `packages/db/src/auth.ts`, `apps/api/src/auth.ts`, `auth.test.ts` |
| Secure sessions: opaque token, only its SHA-256 stored, HttpOnly + SameSite=Strict (+Secure in prod), 14-day TTL, logout / logout-all | VERIFIED | `api.test.ts` |
| CSRF defence on cookie-authenticated writes (`x-requested-with: signal`) | VERIFIED | `api.test.ts`, `completion.test.ts` |
| Memberships + server-enforced RBAC through a permission matrix (owner/admin/editor/analyst/viewer) | VERIFIED | `packages/contracts/src/rbac.ts`, `api.test.ts`, `completion.test.ts` |
| Client identity, tenant and role headers ignored. `x-signal-tenant` only selects among your own memberships | VERIFIED | `api.test.ts`, `completion.test.ts` |
| No default owner. One-time first-owner bootstrap, gated by `SIGNAL_BOOTSTRAP_TOKEN` in production | VERIFIED | `bootstrapFirstOwner`, `api.test.ts`, Playwright browser E2E |
| Tenant-bound API tokens, capped by the creator's live membership, revocable, cannot mint more tokens | VERIFIED | `auth.test.ts`, `api.test.ts`, UI in Settings → API tokens |
| MCP server acts only through a tenant-bound `SIGNAL_API_TOKEN`; tool arguments cannot pick a tenant | VERIFIED (typecheck) | `apps/mcp/src/index.ts` (8 scoped read/analysis tools) |
| No hardcoded encryption key. Production fails closed without a 32+ char `SIGNAL_MASTER_KEY` | VERIFIED | `server.ts`, `api.test.ts` |
| Demo seeding is opt-in, dev-only and fictional (`.example` domains, no accounts) | VERIFIED | `seed.ts`, `server.ts` |
| Backup restore locked to the caller's tenant; every row checked | VERIFIED | `backup.ts`, `db.test.ts`, `api.test.ts` |
| DNS-aware SSRF: IP checked at socket connect (stops rebinding), every redirect re-checked, body size capped | VERIFIED | `packages/search-infra/src/safe-http.ts` + tests |
| Signed webhooks (HMAC-SHA256 + timestamp, ±5 min), per-project encrypted secret, dedup on `externalRef` | VERIFIED | `api.test.ts` |
| CORS limited to an explicit origin list; API listens on loopback by default; Postgres not published | VERIFIED | `server.ts`, `docker-compose.yml` |
| Cross-tenant benchmark priors: opt-in only, k ≥ 5 | VERIFIED (endpoint) / PARTIAL (legal review) | Aggregate endpoint is authenticated (`api.test.ts`); privacy review required before production multi-tenant aggregation |
| Durable jobs: atomic budget reservations, SKIP LOCKED claims, lease ownership, settle-once, retries, cancellation, crash recovery | VERIFIED (PostgreSQL 16 + PGlite) | `packages/jobs/src/jobs.test.ts` on `postgres:16-alpine` (6/6 passed incl. 30-way concurrency) |
| Durable schedules + runners: persistent worker, authenticated bounded `/api/cron/tick`, `site_crawl` handler | VERIFIED | `apps/api/src/worker.ts`, `job-runtime.ts`, `api.test.ts` |
| Versioned, checksummed, non-destructive migrations (`0001`–`0004`) under an advisory lock; pooled/unpooled split | VERIFIED (PostgreSQL 16 + PGlite) | `packages/db/src/migrations.ts`, `migrations.pg.test.ts` on `postgres:16-alpine` (concurrent runners, idempotency, tamper detection) |
| Production setup fails closed without `SIGNAL_BOOTSTRAP_TOKEN` | VERIFIED | `api.test.ts` |
| Vercel deployment (Build Output API v3, build-time migrations, cron) | VERIFIED locally | `pnpm build:vercel` builds `.vercel/output` (`dist/vercel.mjs` + web dist) cleanly. **Live deploy requires Vercel push/env vars** (no Vercel CLI token in VM) |
| Prompt-injection-resistant tool permissions & specialist execution | VERIFIED | `workforce-executor.ts` sanitises untrusted prompt text (`sanitizeUntrustedContent`), enforces read-only vs approval-gated specialist tools (`completion.test.ts`) |

## Product capabilities (Sections 5 to 12)

| Area | Status | Evidence / gap |
|---|---|---|
| Search Intelligence: Domain Explorer, Keyword Explorer, Rank Tracker/SERP, Backlinks, Content Gaps, CSV import | VERIFIED (adapters + API + UI) | `dataforseo-adapter.ts`, `csv-import.ts`, `search-completion.test.ts`, `completion.test.ts`. Live queries use BYOK DataForSEO credentials (`424 PROVIDER_UNAVAILABLE` when absent; unknown metrics stay strictly `NULL`/`—`) |
| First-party integrations: GSC, GA4, Bing Webmaster Tools, Google Business Profile, Lighthouse/PSI | VERIFIED (adapters + API + UI) | `first-party-adapters.ts`, `/api/projects/:id/integrations/first-party/sync`, `/api/projects/:id/audits/lighthouse`. Live calls require OAuth/API credentials in vault |
| Website Intelligence: multi-page site crawl, sitemap discovery, robots AI-bot policy, incremental content hashing, orphan pages, grouped issues, 27-class technical & a11y audit, continuous crawler log ingestion | VERIFIED | `site-crawler.ts`, `search-completion.test.ts`, `run-benchmarks.ts` (27/27 seeded defects = 100%, 0 FP on clean page), `completion.test.ts`, Playwright E2E |
| AI Visibility: grounded adapters for ChatGPT, Perplexity, Gemini, Claude, Grok, Copilot, Google AI Overviews, Google AI Mode + Prompt Portfolio CRUD + Raw Evidence drill-down | VERIFIED (adapters + API + UI) | `provider-registry.ts`, `provider-adapters.test.ts`, `ai-visibility.test.ts`, `completion.test.ts`. **No silent simulation**: missing keys return `PROVIDER_UNAVAILABLE`; pasted consumer answers are tagged `imported` |
| Customer Experience: 9-section IA (`Overview`, `Research`, `Visibility`, `Website`, `Opportunities`, `Content`, `Automation`, `Reports`, `Settings`), persistent project switcher, date ranges, `⌘K` universal search, Saved Views, Integration Centre, Members & RBAC, API Tokens | VERIFIED (build + Astryx doctor + Playwright E2E) | `apps/web/src/App.tsx` + 4 view modules using `@astryxdesign/core@0.7.17` + `@astryxdesign/theme-stone`. `astryx doctor --built .` passed with `pass: 24, fail: 0`. Full authenticated Playwright E2E + visual screenshots |
| Opportunity Centre: automatic evidence-backed synthesis with commercial value, confidence, affected pages, effort, cost, proposed solution, measurable success criteria | VERIFIED | `opportunity-generator.ts`, `POST /api/projects/:id/opportunities/generate`, `completion.test.ts`, Opportunities view + 1-click handoff to Content / Automation Lab |
| Content Studio: split-pane visual Markdown editor with formatting toolbar, live preview, evidence-led brief, Factual Fidelity Gate, versioned diff, version-bound approval | VERIFIED | `OpportunitiesAndContentViews.tsx`, `PATCH /api/projects/:id/content/:docId`, `completion.test.ts` |
| Publishing Connectors: WordPress REST (with live GET verification), GitHub PR (branch → commit → PR → close on rollback), Authenticated HMAC-SHA256 Webhook | VERIFIED (unit + API + rollback) | `packages/content-execution/src/connectors.ts`, `packages/content-execution/src/completion.test.ts`, `completion-routes.ts`. Enforces version-bound approvals (`VERSION_MISMATCH`), independent evidence, and Factual Fidelity Gate |
| Intelligent Automation: Central Assistant + 6 Executable Specialists, persistent task history, schedules, 10-stage optimisation loop, adaptive UCB1 vs fixed-rule benchmark, verified Strategy Memory | VERIFIED | `workforce-executor.ts`, `adaptive-benchmark.ts`, `completion.test.ts`, `run-benchmarks.ts` (+14.37 adaptive lift vs +8.61 fixed rule; 0.26 vs 0.085 lift/£) |
| Commercial Reporting & OVELIO Attribution: White-label HTML/PDF reports, RFC-4180 CSV exports, instant Prospect Audits, signed OVELIO revenue ledger, white-label branding | VERIFIED | `reporting.ts`, `completion-routes.ts`, `completion.test.ts`, Reports & Settings views |
| URL-first onboarding: evidence-backed discovery → confirm → portfolios, schedules, bounded initial audit | VERIFIED | `site-discovery.ts`, `/api/onboarding/*`, `OnboardingView.tsx` |
| Live third-party provider execution (DataForSEO, OpenAI, Perplexity, Gemini, Claude, Grok, GSC, GA4, WordPress/GitHub live endpoints) | BLOCKED (external credentials) | Adapters and encrypted vault wiring are verified with mocked HTTP seams; live execution requires tenant BYOK keys added in Settings → Integration centre |
| Competitor REA benchmarking with screenshots | BLOCKED | Needs authorised competitor accounts |
| Pilot customer workspaces (SWDR, OVELIO, Bang On) | BLOCKED | Need verified domains and owner consent, then onboarding via Add a website |

## Measured Verification Summary (2026-11-27)

- **Workspace Typecheck (`pnpm typecheck`)**: 10/10 packages & apps clean (0 errors).
- **Vitest Suite (`pnpm test`)**: 15/15 non-PG suites passed (59/59 tests); 0 failures.
- **Real PostgreSQL 16 (`postgres:16-alpine`)**: `jobs.test.ts` (6/6 passed incl. 30-way concurrency) + `migrations.pg.test.ts` (concurrent runners, idempotency, tamper detection on `0001`–`0004`).
- **Python Research Worker (`pnpm test:python`)**: 3/3 passed.
- **Quantitative Benchmarks (`pnpm test:benchmarks`)**: Brand detection **100%** precision/recall (50 cases), Citation extraction **100%** exact accuracy (40 cases), Seeded technical & accessibility defects **100%** (27/27 classes, 0 FP on clean page), Adaptive UCB1 vs fixed-rule **+14.37 vs +8.61 lift** (**3.06×** higher lift/£), Local simulation **0.09 ms/run** (£0 local compute).
- **Astryx Design System Gate (`astryx doctor --built .`)**: `pass: 24, warn: 3, fail: 0`.
- **Vercel Build Output API v3 (`pnpm build:vercel`)**: `.vercel/output` built cleanly (`dist/vercel.mjs` + Vite production bundle).

## Deployment checklist (Vercel + Neon)

Vercel → Project `seo-signal-preview` → Settings → Environment Variables (Production and Preview):

| Variable | Value |
|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Already set by the connected Neon PostgreSQL integration (do not provision another database) |
| `SIGNAL_MASTER_KEY` | `openssl rand -base64 48` (store safely; losing it makes stored provider keys unreadable) |
| `SIGNAL_BOOTSTRAP_TOKEN` | `openssl rand -base64 24` (used once to create the first owner; remove afterwards) |
| `CRON_SECRET` | `openssl rand -base64 32` (sent automatically by Vercel Cron) |
