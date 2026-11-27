---
name: experimentation-protocol
description: Controlled SEO/GEO experiments with holdouts, pre-spend simulation, and rollback.
---

# Experimentation Protocol

> **Provenance**: Distilled from parameterlab/c-seo-bench (MIT) and GoogleChrome/lighthouse-ci (Apache-2.0).

## Evidence-Led Procedure
1. Define explicit hypothesis, treatment queries, control queries, and untouched holdout queries.
2. Run local BM25 + extractability retrieval simulation (£0 pre-spend) and mark output origin=simulated.
3. Store complete before_snapshot for deterministic one-click rollback before submitting to approval.
4. Verify post-deployment outcomes with two-proportion testing; never claim significance below n=10/arm.
