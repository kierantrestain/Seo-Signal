# SIGNAL Third-Party License & Commercial Rights Ledger

Last verified: 2026-11-30 (SIGNAL V1.0.0). All runtime dependencies are commercially permissive (MIT / Apache-2.0 / ISC / BSD). Unused `@fastify/static` was removed in V1.0.0 and `drizzle-orm` was upgraded to `>=0.45.2`.

| Component / Authority | Origin | Pinned Version / SHA | License | Commercial Use | Usage Type |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Meta Astryx (`@astryxdesign/core`, `theme-stone`, `cli`) | `meta/astryx` | `0.7.17` | MIT | Permitted | Direct dependency (exclusive design system) |
| React & React DOM (`react`, `react-dom`) | `facebook/react` | `^19.1.0` | MIT | Permitted | Direct frontend runtime |
| Vite & `@vitejs/plugin-react` | `vitejs/vite` | `^6.3.5` / `^4.4.1` | MIT | Permitted | Build tool (devDependency) |
| Fastify (`fastify`, `@fastify/cors`, `@fastify/helmet`, `@fastify/rate-limit`) | `fastify/fastify` | `^5.3.2` / `^11` / `^13` / `^10` | MIT | Permitted | Direct API runtime |
| Drizzle ORM (`drizzle-orm`) | `drizzle-team/drizzle-orm` | `^0.45.2` | Apache-2.0 | Permitted | Direct DB ORM |
| node-postgres (`pg`) | `brianc/node-postgres` | `^8.14.1` | MIT | Permitted | Production PostgreSQL driver |
| PGlite (`@electric-sql/pglite`) | `electric-sql/pglite` | `^0.2.17` | Apache-2.0 | Permitted | Dev/CI in-process PostgreSQL (forbidden in prod) |
| Zod (`zod`) | `colinhacks/zod` | `^3.24.4` | MIT | Permitted | Schema validation |
| Cheerio (`cheerio`) | `cheeriojs/cheerio` | `^1.0.0` | MIT | Permitted | Deterministic HTML parsing |
| Schema.org TypeScript Types (`schema-dts`) | `google/schema-dts` | `1.1.5` | Apache-2.0 | Permitted | JSON-LD type definitions |
| Recharts (`recharts`) & Lucide (`lucide-react`) | npm registry | Pinned in `pnpm-lock.yaml` | MIT / ISC | Permitted | Charts & icons |
| Model Context Protocol SDK (`@modelcontextprotocol/sdk`) | `modelcontextprotocol/typescript-sdk` | Pinned in `pnpm-lock.yaml` | MIT | Permitted | MCP server transport |
| TypeScript, Vitest, esbuild, tsx | npm registry | Pinned in `pnpm-lock.yaml` | Apache-2.0 / MIT | Permitted | Build & test tooling |
| Unslop Design Refinement Skill | `heydamir/unslop` | `620163eedb35` | CC-BY-4.0 | Permitted with attribution | Dev skill in `.agents/skills/unslop` (Credit: Damir Sokolovsky `@heydamir`) |
| Matt Pocock Engineering Skills | `mattpocock/skills` | `6f7f7831a625` | MIT | Permitted | Dev skills in `.agents/skills/` |
| REA Methodology | `morluto/rea` | `68e66e3c1f34` | MIT | Permitted | UX research methodology |
| Canonry domain matching & cause attribution concepts | `Canonry/canonry` | `0b21ab58661c` | MIT | Permitted | Clean-room adapted patterns |
| Elmo crypto/cost/citation-category concepts | `elmohq/elmo` | `d8dda67d28bd` | MIT | Permitted | Clean-room adapted patterns |
| GEOInflow AI crawler taxonomy | `yaojingang/GEOInflow` | `7007a2f533e6` | MIT | Permitted | Clean-room adapted bot registry |
| Seonaut & Geoptimize deterministic audit rules | `StJudeWasHere/seonaut`, `cucuwang/geoptimize` | `a67387fe63a2`, `33d7655a3329` | MIT | Permitted | Clean-room adapted audit rules |
| MAGEO (`Wu-beining/MAGEO`) | `Wu-beining/MAGEO` | `71c0a547e7f1` | **Unlicensed (None)** | **Code reuse FORBIDDEN** | Strictly conceptual reference only; zero code copied |
