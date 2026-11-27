# SIGNAL Measured Quantitative Benchmark Report

Measured on `2026-11-27T01:51:55.046Z` via `pnpm test:benchmarks` (`scripts/run-benchmarks.ts`).

## Summary Against Section 11 Acceptance Targets

| Benchmark | Target | Measured Result | Coverage / Recall | Runtime | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Brand Detection (50 labelled cases: 25 TP / 25 hard negatives) | ≥ 98% precision | **100% precision** (F1 100%) | 100% recall / 100% coverage | 10.48 ms | PASS |
| Citation Extraction (40 labelled grounded outputs) | ≥ 98% accuracy | **100% exact accuracy** (100% precision) | 100% recall / 100% coverage | 1.72 ms | PASS |
| Seeded Technical SEO Defect Detection (21 seeded defect classes + clean control) | ≥ 95% detection | **100% detection** (21/21, 0 FP on clean page) | 100% coverage | 27.93 ms (1.21 ms/page) | PASS |
| Local Retrieval Simulation Throughput (100 candidate runs) | Deterministic, £0 pre-spend | **0.05 ms/simulation** | 100% offline deterministic | 5.32 ms total | PASS (£0 vs ~$1.80 paid LLM eval) |

## Detailed Confusion Matrices & Compute Efficiency
```json
{
  "measuredAt": "2026-11-27T01:51:55.046Z",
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
    "elapsedMs": 10.48,
    "targetMet": true
  },
  "citation": {
    "totalCases": 40,
    "exactMatches": 40,
    "accuracyPct": 100,
    "precisionPct": 100,
    "recallPct": 100,
    "coveragePct": 100,
    "elapsedMs": 1.72,
    "targetMet": true
  },
  "technical": {
    "totalSeededDefects": 21,
    "detected": 21,
    "detectionRatePct": 100,
    "cleanPageFalsePositives": 0,
    "coveragePct": 100,
    "elapsedMs": 27.93,
    "msPerPage": 1.21,
    "targetMet": true
  },
  "simulation": {
    "iterations": 100,
    "elapsedMs": 5.32,
    "msPerSimulation": 0.05,
    "localCostCents": 0,
    "equivalentPaidLlmEvalCostCents": 180
  },
  "allTargetsMet": true
}
```
