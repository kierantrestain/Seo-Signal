# SIGNAL Measured Quantitative Benchmark Report

Measured on `2026-11-27T03:08:25.086Z` via `pnpm test:benchmarks` (`scripts/run-benchmarks.ts`).

## Summary Against Acceptance Targets

| Benchmark | Target | Measured Result | Coverage / Recall | Runtime | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Brand Detection (50 labelled cases: 25 TP / 25 hard negatives) | ≥ 98% precision | **100% precision** (F1 100%) | 100% recall / 100% coverage | 28.84 ms | PASS |
| Citation Extraction (40 labelled grounded outputs) | ≥ 98% accuracy | **100% exact accuracy** (100% precision) | 100% recall / 100% coverage | 5.64 ms | PASS |
| Seeded Technical SEO & A11y Defect Detection (27 seeded classes + clean control) | ≥ 95% detection | **100% detection** (27/27, 0 FP on clean page) | 100% coverage | 104.41 ms (3.6 ms/page) | PASS |
| Adaptive Contextual UCB1 vs Fixed-Rule Strategy (48 rounds) | Outperform fixed baseline | **+14.37 lift (0.26 lift/£)** vs fixed +8.61 (0.09 lift/£) | 100% deterministic | < 5 ms | PASS |
| Local Retrieval Simulation Throughput (100 candidate runs) | Deterministic, £0 pre-spend | **0.09 ms/simulation** | 100% offline deterministic | 9.21 ms total | PASS (£0 vs ~$1.80 paid LLM eval) |

## Detailed Confusion Matrices & Compute Efficiency
```json
{
  "measuredAt": "2026-11-27T03:08:25.086Z",
  "brand": {
    "totalCases": 50,
    "tp": 25,
    "fp": 0,
    "tn": 25,
    "fn": 0,
    "precisionPct": 100,
    "recallPct": 100,
    "f1Pct": 100,
    "coveragePct": 100,
    "elapsedMs": 28.84,
    "targetMet": true
  },
  "citation": {
    "totalCases": 40,
    "exactMatches": 40,
    "accuracyPct": 100,
    "precisionPct": 100,
    "recallPct": 100,
    "coveragePct": 100,
    "elapsedMs": 5.64,
    "targetMet": true
  },
  "technical": {
    "totalSeededDefects": 27,
    "detected": 27,
    "detectionRatePct": 100,
    "cleanPageFalsePositives": 0,
    "coveragePct": 100,
    "elapsedMs": 104.41,
    "msPerPage": 3.6,
    "targetMet": true
  },
  "simulation": {
    "iterations": 100,
    "elapsedMs": 9.21,
    "msPerSimulation": 0.09,
    "localCostCents": 0,
    "equivalentPaidLlmEvalCostCents": 180
  },
  "adaptive": {
    "rounds": 48,
    "adaptiveCumulativeLift": 14.37,
    "fixedRuleCumulativeLift": 8.61,
    "adaptiveAvgCostCents": 115,
    "fixedRuleAvgCostCents": 210,
    "adaptiveLiftPerPound": 0.26,
    "fixedRuleLiftPerPound": 0.085,
    "adaptiveOutperformedFixed": true,
    "finalStrategyWeights": [
      {
        "strategyKey": "answer_first_pricing_table",
        "trials": 34,
        "avgLift": 0.286,
        "confidence": 0.97
      },
      {
        "strategyKey": "verifiable_statistics_citations",
        "trials": 2,
        "avgLift": 0.15,
        "confidence": 0.5
      },
      {
        "strategyKey": "validated_service_offer_schema",
        "trials": 18,
        "avgLift": 0.291,
        "confidence": 0.97
      },
      {
        "strategyKey": "entity_disambiguation_corroboration",
        "trials": 2,
        "avgLift": 0.15,
        "confidence": 0.5
      }
    ]
  },
  "allTargetsMet": true
}
```
