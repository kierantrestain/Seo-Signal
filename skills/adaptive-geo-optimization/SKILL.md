---
name: adaptive-geo-optimization
description: Closed-loop contextual strategy selection and reversible learning.
---

# Adaptive Geo Optimization

> **Provenance**: Conceptually informed by cxcscmu/AutoGEO (MIT) and AIcling/agentic_geo (Apache-2.0).

## Evidence-Led Procedure
1. Execute Observe -> Diagnose -> Select -> Generate -> Simulate -> Validate -> Approve -> Execute -> Measure -> Learn.
2. Select strategies via contextual UCB1 balancing historical lift, engine/intent fit, exploration, and cost.
3. Update Strategy Memory versions ONLY from verified live post-execution outcomes; preserve rollback history.
4. Respect private deployments: share anonymised strategy priors only with explicit opt-in and k >= 5 tenants.
