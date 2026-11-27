# SIGNAL — Search Intelligence Engine

Commercial, self-improving SEO, GEO, AEO, and Search Intelligence platform combining deterministic technical auditing, grounded multi-engine AI visibility measurement, a proprietary Search Knowledge Graph, pre-spend retrieval simulation, controlled adaptive optimisation, and OVELIO revenue attribution in one unified TypeScript + React 19 + Meta Astryx + PostgreSQL application.

## Quick Start (Zero-Config Local Development)

```bash
pnpm install
pnpm dev
```

- **Web App (Astryx Stone UI)**: `http://localhost:5173`
- **Fastify REST API**: `http://localhost:4000` (defaults to embedded real PostgreSQL via `@electric-sql/pglite` persisted under `.signal-data/pglite`, or connects to PostgreSQL 16 when `DATABASE_URL` is set)
- **MCP Server**: `pnpm dev:mcp`

## Docker / Commercial Self-Hosted Deployment

```bash
docker compose up --build
```

Starts PostgreSQL 16 (`postgres:16-alpine`), SIGNAL API (`:4000`), SIGNAL Web (`:5173`), and the isolated Python 3.12 research worker (`workers/python-research`).

## Verification & Benchmarks

```bash
pnpm check            # Typecheck + Vitest unit/integration + Quantitative benchmarks + Python worker tests
pnpm test:benchmarks  # Runs 50-case Brand Detection, 40-case Citation Extraction, 21-defect Technical SEO, and BM25 simulation benchmarks
```

See [docs/benchmarks/BENCHMARK_REPORT.md](docs/benchmarks/BENCHMARK_REPORT.md) for measured precision, recall, accuracy, latency, and compute cost metrics.

## Architecture & Documentation
- [System Architecture](docs/architecture/ARCHITECTURE.md)
- [ADR-001: Foundation Selection (Canonry vs Elmo vs Ansvisor vs OpenSEO)](docs/architecture/ADR-001-foundation-selection.md)
- [ADR-002: Storage, Multi-Tenancy, Durable Jobs & Security](docs/architecture/ADR-002-storage-and-jobs.md)
- [ADR-003: Proprietary SIGNAL Intelligence Core & 10-Stage Loop](docs/architecture/ADR-003-signal-intelligence.md)
- [ADR-004: Meta Astryx Design System & Unslop Direction](docs/architecture/ADR-004-design-system.md)
- [41-Repository Research & Adoption Matrix](docs/research/REPOSITORY_MATRIX.md)
- [REA Competitor Research](docs/research/REA_COMPETITOR_RESEARCH.md)
- [Third-Party License Ledger](docs/research/LICENSES.md)
- [Compact SIGNAL Skill Library](skills/README.md)

## Pilot Workspaces & Provenance Policy
Three pilot workspaces are pre-seeded on initial boot (**SWDR**, **OVELIO**, and **Bang On Entertainment**) and explicitly tagged `Pilot seed` (`dataOrigin: "demo_seed"`). All live URL audits, live BYOK provider probes, and OVELIO webhook events are tagged `Live` (`live_observed`); all retrieval simulations and offline probes without API keys are tagged `Simulated` (`simulated`).
