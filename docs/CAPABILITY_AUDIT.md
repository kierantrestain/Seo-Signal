# SIGNAL capability audit and release gate

Status key: **VERIFIED** (tested end to end) · **PARTIAL** · **SIMULATED** (presents output without the real operation) · **MISSING** · **BLOCKED** (needs an external decision, credential or access).

Last updated: 2026-11-27 (pass 2), branch `claude/gifted-wright-4gjea2`.

## Security and infrastructure (Section 4), first release gate

| Capability | Status | Evidence |
|---|---|---|
| Real authentication: scrypt passwords, 12+ chars, timing-equalised login, rate-limited | VERIFIED | `packages/db/src/auth.ts`, `apps/api/src/auth.ts`, `auth.test.ts` |
| Secure sessions: opaque token, only its SHA-256 stored, HttpOnly + SameSite=Strict (+Secure in prod), 14-day TTL, logout / logout-all | VERIFIED | `api.test.ts` |
| CSRF defence on cookie-authenticated writes (`x-requested-with: signal`) | VERIFIED | `api.test.ts` |
| Memberships + server-enforced RBAC through a permission matrix (owner/admin/editor/analyst/viewer) | VERIFIED | `packages/contracts/src/rbac.ts` |
| Client identity, tenant and role headers ignored. `x-signal-tenant` only selects among your own memberships | VERIFIED | `api.test.ts` (a forged role header still gets 403) |
| No default owner. One-time first-owner bootstrap, gated by `SIGNAL_BOOTSTRAP_TOKEN` in production | VERIFIED | `bootstrapFirstOwner` |
| Tenant-bound API tokens, capped by the creator's live membership, revocable, cannot mint more tokens | VERIFIED | `auth.test.ts`, `api.test.ts` |
| MCP server acts only through a tenant-bound `SIGNAL_API_TOKEN`; tool arguments cannot pick a tenant | VERIFIED (typecheck) | `apps/mcp/src/index.ts` |
| No hardcoded encryption key. Production fails closed without a 32+ char `SIGNAL_MASTER_KEY` | VERIFIED | `server.ts`, `api.test.ts` |
| Demo seeding is opt-in, dev-only and fictional (`.example` domains, no accounts) | VERIFIED | `seed.ts`, `server.ts` |
| Backup restore locked to the caller's tenant; every row checked | VERIFIED | `backup.ts`, `db.test.ts`, `api.test.ts` |
| DNS-aware SSRF: IP checked at socket connect (stops rebinding), every redirect re-checked, body size capped | VERIFIED | `packages/search-infra/src/safe-http.ts` + tests |
| Signed webhooks (HMAC-SHA256 + timestamp, ±5 min), per-project encrypted secret, dedup on `externalRef` | VERIFIED | `api.test.ts` |
| CORS limited to an explicit origin list; API listens on loopback by default; Postgres not published | VERIFIED | `server.ts`, `docker-compose.yml` |
| Cross-tenant benchmark priors: opt-in only, k ≥ 5 | PARTIAL | Aggregate endpoint is authenticated. Needs a privacy review before real data is used |
| Durable jobs: atomic budget reservations, SKIP LOCKED claims, lease ownership, settle-once, retries, cancellation, crash recovery | VERIFIED (PostgreSQL 16 + PGlite) | `packages/jobs/src/jobs.test.ts`. With 30 concurrent paid enqueues against a 10-slot budget, exactly 10 are accepted, with no double claims |
| Durable schedules + runners: persistent worker, authenticated bounded `/api/cron/tick` | VERIFIED | `apps/api/src/worker.ts`, `job-runtime.ts`, `api.test.ts` |
| Versioned, checksummed, non-destructive migrations under an advisory lock; pooled/unpooled split | VERIFIED (PostgreSQL 16) | `packages/db/src/migrations.ts`; concurrent runners, tamper detection, in-place upgrade of a populated DB |
| Production setup fails closed without `SIGNAL_BOOTSTRAP_TOKEN` | VERIFIED | `api.test.ts`, Vercel bundle smoke test |
| Vercel deployment (Build Output API v3, build-time migrations, cron) | VERIFIED locally | Built `.vercel/output` ran against Postgres in a browser. **Not yet deployed:** no Vercel access from this environment |
| Neon backups and restore | PARTIAL | Tenant export/restore verified; Neon point-in-time restore is configured in the Neon console |
| Prompt-injection-resistant tool permissions | PARTIAL | Content sanitiser exists; agents do not run tools yet, so there is nothing to scope |

## Product capabilities (Sections 5 to 12)

| Area | Status | Evidence / gap |
|---|---|---|
| Approval → publish | **Was SIMULATED, now honest** | Returned `published: true` with a fabricated reference and checked content against itself. Now reports `awaiting_connector` and requires independent evidence. WordPress, GitHub PR and webhook connectors are MISSING |
| Technical audit | PARTIAL | 18 rules on one page; no multi-page crawl, sitemap/robots ingestion, orphan pages or JS rendering |
| Keyword research | PARTIAL | Intent and clustering are deterministic. No volume, difficulty or CPC provider (no DataForSEO adapter) |
| AI visibility adapters | PARTIAL | Live adapters: Perplexity and ChatGPT, with keys from the encrypted vault. Other engines return `PROVIDER_UNAVAILABLE` with a fix. **No silent simulation.** Pasted answers are stored as `imported`. Deduplicated probes never re-execute |
| Strategy learning | VERIFIED | Learns only from SIGNAL-measured experiments (difference-in-differences on live citations, gated on sample size, once per experiment); caller-supplied lift is rejected |
| URL-first onboarding: evidence-backed discovery → confirm → portfolios, schedules, bounded initial audit | VERIFIED (fixture + browser) | `site-discovery.ts` + tests; `/api/onboarding/*`; wizard in `OnboardingView.tsx`. Competitors come only from the site's own comparison pages or the user; SERP-based discovery needs a provider |
| Keyword metrics | Honest | Volume, difficulty and CPC are nullable. The fabricated defaults (250 / 40 / 38) are removed in API and UI. Volumes come only from a provider or an import |
| GSC / GA4 / Bing / Business Profile connections | MISSING | |
| Rank tracking, backlinks, content gap | MISSING | |
| Navigation reorganised into 9 sections, saved views, shortcuts | MISSING | Still 13 flat modules |
| Reports, PDF/CSV, white-label scheduling | MISSING | |
| Autonomous workforce | SIMULATED | `SIGNAL_WORKFORCE_AGENTS` holds definitions only; no execution |
| Competitor REA benchmarking with screenshots | BLOCKED | Needs authorised competitor accounts |
| Live provider data (DataForSEO, LLM APIs) | BLOCKED | Needs BYOK keys in the vault |
| Pilot data | BLOCKED | The fabricated "SWDR = South West Drain Repair" pilot is removed. SWDR (screenwriting software), OVELIO and Bang On need verified domains and owner consent, then onboarding through the product |

## Next tickets, in dependency order

1. **Deploy to Vercel**: set env vars (below), then push. Then verify `/api/health` and first-owner setup on the preview URL.
2. **DataForSEO adapter** (keyword volume/difficulty/CPC, SERP, competitor discovery) behind a provider interface + CSV import.
3. **Multi-page crawler** on `safeFetch` (sitemap-seeded, incremental hashing, issue grouping across pages) as a `site_crawl` job.
4. **Opportunity generation** from audits, robots AI-crawler blocks and visibility gaps, so the Overview can answer "what to do next".
5. **Navigation IA** (Overview · Research · Visibility · Website · Opportunities · Content · Automation · Reports · Settings), integration centre, members and API-token screens.
6. **Gemini / Claude / Grok adapters**; publishing connectors (WordPress, GitHub PR) with external verification.

## Deployment checklist (Vercel + Neon)

Vercel → Project → Settings → Environment Variables (Production and Preview):

| Variable | Value |
|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Already set by the Neon integration |
| `SIGNAL_MASTER_KEY` | `openssl rand -base64 48`. Store it safely: losing it makes stored provider keys unreadable |
| `SIGNAL_BOOTSTRAP_TOKEN` | `openssl rand -base64 24`. Used once to create the owner; remove it afterwards |
| `CRON_SECRET` | `openssl rand -base64 32` (Vercel Cron sends it automatically) |

The build (`vercel.json` → `scripts/build-vercel.mjs`) runs migrations over `DATABASE_URL_UNPOOLED`, builds the web app and bundles the API function. The Hobby plan allows a daily cron only. For continuous monitoring, use Pro (set `SIGNAL_CRON_SCHEDULE`) or run `docker compose up worker` anywhere with the same `DATABASE_URL`.
