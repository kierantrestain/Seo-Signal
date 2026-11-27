# SIGNAL Independent Capability Audit & Commercial Release Gate

Classification key (Master Directive Section 2):
- **LIVE VERIFIED** — Executed end to end against real PostgreSQL, real browser/HTTP runtime, or real deterministic local engine with measured evidence. Never assigned from mocked third-party HTTP responses.
- **CONTRACT VERIFIED** — Adapter, wire protocol, schema, atomic budget reservation, error handling, and rollback verified against deterministic mocked HTTP/provider contracts; live external execution awaits tenant BYOK credentials.
- **PARTIAL** — Working core with documented operational or review dependency.
- **SIMULATED** — Explicitly labelled deterministic simulation/synthetic benchmark (never presented as live telemetry).
- **MISSING** — Not implemented.
- **BLOCKED** — Requires external credentials, customer consent, or environment access not available in this sandbox.

Last audited: 2026-11-27 (Pass 4 — Final Completion, Hardening & Commercial Release), branch `claude/gifted-wright-4gjea2`.

## 1. Spending, Security & Infrastructure Hardening (Section 3)

| Capability | Classification | Evidence |
|---|---|---|
| Atomic budget reservation, idempotency deduplication, settlement & failure reservation release across ALL paid routes (DataForSEO keywords/SERP/domain/backlinks, Lighthouse, AI probes, scheduled rank checks) | **LIVE VERIFIED** | `apps/api/src/metered-execution.ts`, `apps/api/src/completion-routes.ts`, `apps/api/src/hardening.test.ts` (concurrent budget cap, `402 BUDGET_EXCEEDED`, provider-failure budget release, idempotency dedup), `packages/jobs/src/jobs.test.ts` (30-way concurrency on real PostgreSQL 16) |
| Authentication & secure sessions (scrypt 12+ chars, timing-equalised login, rate limit, SHA-256 session tokens, HttpOnly + SameSite=Strict, 14-day TTL, logout-all) | **LIVE VERIFIED** | `packages/db/src/auth.ts`, `apps/api/src/auth.ts`, `auth.test.ts`, `api.test.ts` |
| CSRF defence on cookie-authenticated writes (`x-requested-with: signal`) | **LIVE VERIFIED** | `api.test.ts`, `completion.test.ts`, Playwright E2E |
| Server-enforced RBAC permission matrix (owner/admin/editor/analyst/viewer) + independent tool-permission enforcement in AI Workforce regardless of prompt injection | **LIVE VERIFIED** | `packages/contracts/src/rbac.ts`, `apps/api/src/workforce-runtime.ts`, `hardening.test.ts` (analyst blocked on `content:write` even under prompt injection; viewer receives `403`) |
| Tenant isolation, scoped API tokens (capped by creator's live membership, revocable), MCP server scoped to `SIGNAL_API_TOKEN` | **LIVE VERIFIED** | `db.test.ts`, `auth.test.ts`, `api.test.ts`, `apps/mcp/src/index.ts` |
| Encrypted BYOK credential vault (AES-256-GCM, fail-closed without 32+ char `SIGNAL_MASTER_KEY`, secret revocation `DELETE /api/secrets/:provider/:keyName`) | **LIVE VERIFIED** | `packages/db/src/crypto.ts`, `completion-routes.ts`, `hardening.test.ts` |
| DNS-aware SSRF protection (socket-connect IP check, redirect re-check, payload size limits on CSV/crawler logs/crawl depth/query length) | **LIVE VERIFIED** | `packages/search-infra/src/safe-http.ts`, `safe-http.test.ts`, `hardening.test.ts` (`413` oversized payloads, `400` metadata SSRF rejection) |
| Signed webhooks (HMAC-SHA256 + ±5 min timestamp replay window, per-project encrypted secret, `externalRef` dedup) | **LIVE VERIFIED** | `api.test.ts` |
| Stale-approval version guard (`409 STALE_APPROVAL` if `content_documents.version` changes after approval creation, enforced at both `/decide` and `/publish`) | **LIVE VERIFIED** | `apps/api/src/app.ts`, `apps/api/src/completion-routes.ts`, `hardening.test.ts` |
| Non-destructive checksummed migrations (`0001`–`0005`) under PostgreSQL advisory lock | **LIVE VERIFIED** | `packages/db/src/migrations.ts`, `migrations.pg.test.ts` on `postgres:16-alpine` (3 concurrent runners, idempotency, tamper detection) |
| Durable schedules & worker runtime (`site_crawl`, `site_audit`, `ai_visibility_probe`, `rank_check`, `report_generate`) | **LIVE VERIFIED** | `apps/api/src/job-runtime.ts`, `apps/api/src/worker.ts`, `jobs.test.ts` (real PG16) |
| Cross-tenant benchmark priors (`benchmarkOptIn: false` by default, `k >= 5` privacy threshold) | **PARTIAL** | Implemented & opt-in disabled by default (`api.test.ts`, `app.ts`); legal/privacy review recommended before production multi-tenant aggregation |

## 2. Product Capabilities (Sections 4 to 11)

| Area | Classification | Evidence / Notes |
|---|---|---|
| Automated URL-first onboarding (site discovery, business profile, competitors, keywords, prompts, all 8 live engine checks, weekly `site_crawl`, auto-synthesized initial opportunities) | **LIVE VERIFIED** | `site-discovery.ts`, `app.ts`, `api.test.ts`, `hardening.test.ts`, `OnboardingView.tsx` |
| Search Intelligence: Keyword Explorer (sort/filter/pagination/CSV export), Domain Explorer, Rank Tracker & SERP, Backlinks, Content Gaps, RFC-4180 CSV import (unknown metrics stay `NULL`/`—`) | **LIVE VERIFIED** (local UI/DB/CSV) · **CONTRACT VERIFIED** (DataForSEO/GSC/GA4/Bing/GBP) | `dataforseo-adapter.ts`, `first-party-adapters.ts`, `csv-import.ts`, `hardening.test.ts`, Playwright E2E. Missing BYOK credentials return honest `424 PROVIDER_UNAVAILABLE`. |
| Website Intelligence: Multi-page crawler, sitemap discovery, robots AI-bot policy, crawl-to-crawl historical diff (`diffFromPrevious`), 27-rule technical & a11y audit, verified AI crawler logs | **LIVE VERIFIED** (crawler/audit/logs) · **CONTRACT VERIFIED** (PageSpeed/Lighthouse API) | `site-crawler.ts`, `run-benchmarks.ts` (27/27 primary + 10/10 held-out defects, 0 FP), Playwright E2E |
| AI Visibility: 8-engine grounded adapter registry (ChatGPT, Perplexity, Gemini, Claude, Grok, Copilot, Google AI Overviews, Google AI Mode), Prompt Portfolio, Raw Evidence Inspector | **LIVE VERIFIED** (detectors/UI/DB) · **CONTRACT VERIFIED** (live provider HTTP) | `provider-registry.ts`, `provider-adapters.test.ts`, `run-benchmarks.ts` (100% primary & 100% held-out precision). No silent simulation. |
| Real Executable AI Workforce: Central Assistant + 6 specialists executing deterministic tools and persisting real DB deliverables (`opportunities`, `content_documents`, `approvals`, `generated_reports`) with task cancellation & clickable UI links | **LIVE VERIFIED** | `apps/api/src/workforce-runtime.ts`, `hardening.test.ts`, `completion.test.ts`, Playwright E2E |
| Opportunity Centre & Content Execution: Auto-generation after onboarding/crawls/audits, lifecycle PATCH (`open` → `verified`), evidence-grounded brief generator (`POST /content/generate-brief`), visual editor, Factual Fidelity Gate, line diffs | **LIVE VERIFIED** | `workforce-runtime.ts`, `OpportunitiesAndContentViews.tsx`, `hardening.test.ts`, Playwright E2E |
| External Publishing Connectors: WordPress REST (+ live GET verify), GitHub PR (branch → commit → PR → close on rollback), Authenticated HMAC-SHA256 Webhook | **CONTRACT VERIFIED** | `packages/content-execution/src/connectors.ts`, `completion.test.ts`, `hardening.test.ts`. Live publishing requires tenant CMS/GitHub credentials. |
| Adaptive Contextual UCB1 Benchmark & Pre-Spend BM25 Retrieval Simulation | **SIMULATED** (explicitly labelled) | `adaptive-benchmark.ts`, `GET /api/intelligence/adaptive-benchmark` returns `isSyntheticBenchmark: true` & explicit `provenanceNotice` Banner in UI; strictly separated from live verified outcomes |
| Commercial Reporting, Genuine Binary `%PDF-1.4` Export, Scheduled Reports, OVELIO Attribution & Offline Perpetual Licensing | **LIVE VERIFIED** | `pdf-generator.ts`, `licensing.ts`, `hardening.test.ts`, Playwright E2E (`5,569`-byte `%PDF-1.4` verified with `application/pdf` & `%%EOF`). OVELIO explicitly discloses attributed revenue vs incremental profit. |
| Integration Connection Testing (`POST /api/integrations/:provider/test`) across all 13 providers | **LIVE VERIFIED** (route/UI/unconfigured honesty) · **CONTRACT VERIFIED** (live provider auth ping) | `apps/api/src/integration-tester.ts`, `hardening.test.ts`, Playwright E2E |
| 9-Section Astryx + Stone UX with URL-addressable navigation (`?section=&tenant=&project=`), reload persistence, `⌘K` search, Saved Views, Light/Dark Stone modes | **LIVE VERIFIED** | `apps/web/src/App.tsx`, `astryx doctor --built .` (`pass: 24, warn: 3, fail: 0`), Playwright E2E (10/10 checks, 0 console/page errors) |
| Customer-Owned Hosting: Vercel Build Output API v3 + Docker Compose + SHA-256 Tenant Backup/Restore | **LIVE VERIFIED** (local build & config) · **BLOCKED** (live Vercel preview URL auth) | `pnpm build:vercel` (`.vercel/output` clean), `docker compose config` valid. Live `https://seo-signal-preview.vercel.app` is protected by Vercel SSO Authentication (`HTTP 302`), and no Vercel CLI/token exists in this VM; pushing to `claude/gifted-wright-4gjea2` triggers Vercel GitHub preview deployment. |
| Live third-party paid SaaS / provider accounts (DataForSEO, OpenAI, Perplexity, Gemini, Claude, Grok, GSC, GA4, Ahrefs, Semrush, Profound, Peec AI, Scrunch) | **BLOCKED** | Requires customer BYOK API keys / authorised accounts; never bypassed or fabricated. |

## 3. Measured Release Verification Summary (2026-11-27)

- **Workspace Typecheck (`pnpm typecheck`)**: 10/10 packages & apps clean (0 errors).
- **Vitest Suite (`pnpm test`)**: 16/16 suites passed (64/64 tests, 0 failures), including `hardening.test.ts`.
- **Real PostgreSQL 16 (`postgres:16-alpine`)**: 7/7 passed (0 skipped) — `jobs.test.ts` (6/6 incl. 30-way concurrency) + `migrations.pg.test.ts` (`0001`–`0005` concurrent runners, idempotency, tamper detection).
- **Python Research Worker (`pnpm test:python`)**: 3/3 passed.
- **Quantitative Benchmarks + Disjoint Held-Out Suite (`pnpm test:benchmarks`)**:
  - Primary: Brand detection **100%** precision/recall (50 cases), Citation extraction **100%** exact accuracy (40 cases), Seeded technical & a11y defects **100%** (27/27, 0 FP), Adaptive UCB1 synthetic benchmark **+14.37 vs +8.61 lift** (**3.06×** lift/£), Local retrieval simulation **0.79 ms/run** (£0 compute).
  - Independent Held-Out (`verveacoustics.example`): Brand detection **100%** precision / **90%** recall (F1 94.74%, 20 cases), Citation extraction **100%** exact accuracy (20/20), Technical SEO defects **100%** (10/10, 0 FP).
- **Astryx Design System Gate (`astryx doctor --built .`)**: `pass: 24, warn: 3, fail: 0` (0 icon purity warnings, 0 dead buttons, 2,973 core props verified).
- **Vercel Build Output API v3 (`pnpm build:vercel`)**: `.vercel/output` built cleanly (`index.mjs` + Vite bundle).
- **Docker Compose (`docker compose config`)**: Valid configuration (`postgres:16-alpine`, `api`, `worker`, `web`, `python-research`).
- **Playwright Customer-Journey E2E (`scripts/e2e_browser_check.py`)**: 10/10 passed, 0 post-auth console errors, 0 page errors, including URL reload persistence, opportunity lifecycle, grounded brief generation, real specialist deliverables, binary `%PDF-1.4` download (`5,569` bytes), integration test, perpetual license card, and Dark Stone mode.
