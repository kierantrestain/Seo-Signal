---
name: crawler-log-intelligence
description: Analyze raw server access logs to separate AI search crawlers, training bots, and referrals.
---

# Crawler Log Intelligence

> **Provenance**: Distilled from yaojingang/GEOInflow (MIT), allinurl/goaccess (MIT), and OpenAI Bots Docs.

## Evidence-Led Procedure
1. Classify OAI-SearchBot, Claude-SearchBot, and PerplexityBot as ai_search_indexing (critical for AI citation freshness).
2. Separate GPTBot, ClaudeBot, Google-Extended, Bytespider, and CCBot as ai_training.
3. Track human AI referrals (chatgpt.com, perplexity.ai, claude.ai, gemini.google.com) separately from crawler hits.
4. Alert immediately on 403/429/5xx responses affecting AI search indexing bots on revenue-generating URLs.
