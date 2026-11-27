# SIGNAL capability audit and release gate

Status key: **VERIFIED** (tested end to end) · **PARTIAL** · **SIMULATED** (presents output without the real operation) · **MISSING** · **BLOCKED** (needs an external decision, credential or access).

Last updated: 2026-11-27, branch `claude/gifted-wright-4gjea2`.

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
| Durable jobs: idempotency, budget reservation, lease recovery, cancellation | PARTIAL | `packages/jobs` tested; no scheduler or worker loop runs jobs on a timetable yet |
| Real PostgreSQL migrations, backups and restoration | PARTIAL | Idempotent DDL + v1.1 `ALTER`s on PGlite; not yet run against Postgres 16 in CI; no versioned migration ledger |
| Prompt-injection-resistant tool permissions | PARTIAL | Content sanitiser exists; agents do not run tools yet, so there is nothing to scope |

## Product capabilities (Sections 5 to 12)

| Area | Status | Evidence / gap |
|---|---|---|
| Approval → publish | **Was SIMULATED, now honest** | Returned `published: true` with a fabricated reference and checked content against itself. Now reports `awaiting_connector` and requires independent evidence. WordPress, GitHub PR and webhook connectors are MISSING |
| Technical audit | PARTIAL | 18 rules on one page; no multi-page crawl, sitemap/robots ingestion, orphan pages or JS rendering |
| Keyword research | PARTIAL | Intent and clustering are deterministic. No volume, difficulty or CPC provider (no DataForSEO adapter) |
| AI visibility adapters | PARTIAL | 10 engines declared; live calls only for Perplexity and OpenAI (`provider-registry.ts`). Default `collectionMethod = 'simulation'`: still need to confirm there is no silent substitution |
| Strategy learning | PARTIAL, integrity risk | `POST /api/strategies/:id/learn` accepts a caller-supplied `verifiedLiveLift`. Must learn only from linked, independently measured outcomes |
| Onboarding discovery (identity, offers, competitors from a URL) | MISSING | |
| GSC / GA4 / Bing / Business Profile connections | MISSING | |
| Rank tracking, backlinks, content gap | MISSING | |
| Navigation reorganised into 9 sections, saved views, shortcuts | MISSING | Still 13 flat modules |
| Reports, PDF/CSV, white-label scheduling | MISSING | |
| Autonomous workforce | SIMULATED | `SIGNAL_WORKFORCE_AGENTS` holds definitions only; no execution |
| Competitor REA benchmarking with screenshots | BLOCKED | Needs authorised competitor accounts |
| Live provider data (DataForSEO, LLM APIs) | BLOCKED | Needs BYOK keys in the vault |
| Pilot data | BLOCKED | The fabricated "SWDR = South West Drain Repair" pilot is removed. SWDR (screenwriting software), OVELIO and Bang On need verified domains and owner consent, then onboarding through the product |

## Next tickets, in dependency order

1. **Strategy learning integrity.** Reject caller-supplied lift; learn only from `experiments` outcomes measured by SIGNAL.
2. **AI visibility truthfulness.** Unsupported or failed engines return `unavailable`, never a simulation; add Gemini, Claude and Grok adapters.
3. **Scheduler + worker loop** on the durable queue (recurring audits and probes, crash recovery).
4. **Multi-page crawler** on `safeFetch` (sitemap/robots, incremental hashing, issue grouping across pages).
5. **URL-first onboarding** with evidence-backed discovery and confirm/correct.
6. **Publishing connectors** (WordPress app password, GitHub PR) with external verification and real rollback.
7. **Navigation IA** (Overview · Research · Visibility · Website · Opportunities · Content · Automation · Reports · Settings) and a Members & API tokens screen (the API is already done).
8. **Postgres 16 CI job** and a versioned migration ledger.
