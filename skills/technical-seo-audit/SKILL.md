---
name: technical-seo-audit
description: Deterministic 18-rule technical SEO and crawlability audit.
---

# Technical Seo Audit

> **Provenance**: Distilled from StJudeWasHere/seonaut (MIT), cucuwang/geoptimize (MIT), and AgriciDaniel/claude-seo (MIT).

## Evidence-Led Procedure
1. Verify HTTP status (200), single-hop canonical redirects, and TTFB <= 600ms.
2. Audit metadata: unique 35–65 char <title>, factual 120–158 char meta description, explicit self-referencing HTTPS canonical.
3. Verify indexability: no accidental noindex/nofollow directives or cross-domain canonical conflicts.
4. Check semantic outline: single H1, sequential heading nesting (no skipped levels), <html lang>, viewport meta, image alt text.
5. Flag thin content (<200 words), duplicate titles/content hashes, and empty/javascript: links.
6. Never claim speculative files like llms.txt as proven ranking factors.
