# SIGNAL — System Architecture

```mermaid
flowchart LR
  Web["apps/web\nReact 19 + Meta Astryx (Stone)"] --> API["apps/api\nFastify REST + RBAC + Vault"]
  MCP["apps/mcp\nModel Context Protocol Server"] --> DB["packages/db\nDrizzle PostgreSQL / PGlite"]
  API --> DB
  API --> Jobs["packages/jobs\nDurable Queue + Idempotency"]
  API --> Search["packages/search-infra\n18-Rule Auditor + Crawler Logs"]
  API --> AIVis["packages/ai-visibility\nBrand Detector + Citations + Wilson CI"]
  API --> Intel["packages/intelligence\nKnowledge Graph + Diagnosis + BM25 Sim + Adaptive Loop"]
  API --> Content["packages/content-execution\nStudio + Factual Gate + OVELIO + Agent Commerce"]
  Intel --> PyWorker["workers/python-research\nPython 3.12 Extraction & Power Analysis"]
  Search --> Contracts["packages/contracts\nZod + SSRF Guard + Prompt Sanitizer + Cost Metering"]
  AIVis --> Contracts
  Intel --> Contracts
```

## Module Ownership & Boundaries
- `@signal/contracts`: Frozen shared schemas, domain matching, SSRF outbound URL guard, prompt-injection sanitizer, and cost/budget metering.
- `@signal/db`: Single Drizzle PostgreSQL schema supporting `node-postgres` (Docker/Production PostgreSQL 16) and `@electric-sql/pglite` (in-process PostgreSQL for zero-config local/CI), AES-256-GCM credential vault, tenant isolation, audit logging, and SHA-256 checksummed tenant backup/restore.
- `@signal/jobs`: Durable PostgreSQL job queue with per-tenant idempotency keys (preventing duplicate paid API charges), monthly budget caps, lease-expiry crash recovery, exponential backoff, and cancellation.
- `@signal/search-infra`: Deterministic 18-rule HTML & Schema.org auditor, site-level duplicate detector, AI crawler server log analyzer, and deterministic keyword intent/clustering engine.
- `@signal/ai-visibility`: Compliant multi-engine provider registry, ≥98% precision brand detector, ≥98% accuracy citation extractor, Wilson 95% confidence intervals, and honest small-sample gating.
- `@signal/intelligence`: Proprietary SIGNAL Core — Search Knowledge Graph, 5-stage Observable Citation Failure Diagnosis, Opportunity Engine, local BM25+Extractability Retrieval Simulation Engine, UCB1 Contextual Adaptive Strategy Selector, Factual Fidelity Gate, Versioned Strategy Memory, Opt-in k-Anonymised Benchmarking Network, and 10-stage Closed Optimisation Loop.
- `@signal/content-execution`: Content Studio brief/diff engine, approval/rollback execution gateway, OVELIO CRM revenue adapter, Agent Commerce readiness auditor, and AI Workforce registry.
