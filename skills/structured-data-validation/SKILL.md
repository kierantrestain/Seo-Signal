---
name: structured-data-validation
description: Schema.org JSON-LD authoring and deterministic validation.
---

# Structured Data Validation

> **Provenance**: Distilled from google/schema-dts (Apache-2.0) and AgriciDaniel/claude-seo (MIT).

## Evidence-Led Procedure
1. Require valid JSON syntax, https://schema.org @context, and explicit @type on every entity.
2. Use Service + Offer + AreaServed for commercial service pages; Product + Offer for catalogues; Article + FAQPage for guides.
3. Verify parity: every price, rating, and service area in JSON-LD MUST appear visibly in page HTML.
