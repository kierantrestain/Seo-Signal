---
name: citation-failure-diagnosis
description: 5-stage observable root-cause classification for missing AI citations.
---

# Citation Failure Diagnosis

> **Provenance**: Distilled from Canonry/canonry causes.ts (MIT) and aigclink/geolook (MIT).

## Evidence-Led Procedure
1. Stage 1 (Discovery): inspect server logs for 403/429 blocks against OAI-SearchBot, PerplexityBot, Claude-SearchBot.
2. Stage 2 (Crawl/Index): check page audit for HTTP 4xx/5xx, noindex, or cross-domain canonical errors.
3. Stage 3 (Retrieval): measure local BM25 + passage extractability score against displacing competitor pages.
4. Stage 4 (Relevance/Structure): inspect missing answer-first leads, comparison tables, or Schema.org markup.
5. Stage 5 (Authority/Displacement): identify exact displacing domains and publisher categories.
6. Always include an explicit caveat: proprietary search engine internal weights are not directly observable.
