# Commercial licence audit

**Release clearance: NO.** The checks below apply to the candidate source tree. A verified commercial package and complete release-specific inventory are pending.

## Candidate and evidence

- Default branch and PR base `main` at [`dd54b17dcb0600b6901db580063e6196ec676a7f`](https://github.com/kierantrestain/Seo-Signal/tree/dd54b17dcb0600b6901db580063e6196ec676a7f).
- Compliance candidate inspected at [`3bd85ee0764ec59ed0dffc54dd828bb52e069d03`](https://github.com/kierantrestain/Seo-Signal/tree/3bd85ee0764ec59ed0dffc54dd828bb52e069d03), [PR #2](https://github.com/kierantrestain/Seo-Signal/pull/2).
- Candidate source version `1.0.0`.
- [Earlier release audit](COMMERCIAL-RELEASE-AUDIT.md) and [product licensing policy](PRODUCT-LICENSING.md).

[Existing research licence ledger](docs/research/LICENSES.md), [skill lock](skills-lock.json), [pnpm lockfile](pnpm-lock.yaml) and [deployment guide](docs/DEPLOYMENT_GUIDE.md). Customer-provided keys are documented for DataForSEO and AI providers.

[CycloneDX lockfile inventory](sbom.pnpm-lock.cdx.json) records the production package resolution. Coverage of optional platform packages, operating system and native libraries, build inputs, bundled assets and actual release files still requires artifact reconciliation.

[Installed npm licence evidence](NPM-LICENCE-EVIDENCE.md) records 236 package and version entries, including local notice hashes and packages absent from the audit installation.

## Commercial distribution permissions

| Hosted SaaS | Paid licence | Private deployment | White-label | Required notices | Overall |
| --- | --- | --- | --- | --- | --- |
| NO | NO | NO | NO | NO | NO |

Engineering must match the existing ledger and skill lock to the shipped skills, assets and transitive packages. Business/legal must map SIGNAL’s SERP display, caching, exports and white-label flows to the applicable customer accounts, DataForSEO Section 7.1 and the originating search providers’ terms. DataForSEO describes paid in-product analytics and dashboards as within standard terms subject to Section 7.1. Standalone raw data feeds, raw API resale or white-label API access require separate written permission. Engineering must identify which exports or endpoints expose raw or near-raw data, and disable those delivery paths where the permission is absent. [DataForSEO terms](https://dataforseo.com/terms-of-service), [DataForSEO legal FAQ](https://dataforseo.com/help-center/quick-answers-to-frequently-asked-legal-questions).
