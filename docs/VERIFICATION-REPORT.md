# AR Prime Market — Baseline Verification Report (rev 18)

Baseline: `AR-Prime-Market-main.zip` (valid archive, 691 files). Verified in a Linux sandbox
(Node 22.22.2, ~4 GB RAM) with **no live Supabase and no third-party credentials**.
Labels: PASS / FAIL / BLOCKED / NOT TESTED. Nothing is claimed beyond what was actually run.

## 1. Results

| Check | Status | Evidence |
|---|---|---|
| Archive integrity, no secrets/.env/node_modules inside | PASS | testzip clean |
| `npm ci` | PASS | exit 0 |
| TypeScript `tsc --noEmit` | PASS | 0 errors |
| Tests (`vitest run`) | PASS | 19 files, 135/135 (baseline was 131/132) |
| ESLint | PASS | **0 errors** (baseline: 1555). 534 warnings remain (500 are `no-explicit-any`) |
| Production build `build:node` (SSR) | PASS | exit 0, `.output/server/index.mjs` produced, rebuilt after dependency updates |
| SSR smoke test (dummy env) | PARTIAL | `/ /about /cart /health /sitemap.xml` 200, unknown path 404, HSTS etc. present on SSR routes |
| Homepage SEO tags | PASS | title, description, canonical, og, twitter, JSON-LD |
| Static build `build:hostinger` | BLOCKED (inconclusive in sandbox) | See 3.1. Not a confirmed project bug |
| `npm audit` (production deps) | PARTIAL | 32 → **18** issues; **critical 2 → 0**; high 17 → 10; moderate 10 → 6 (see 3.4 and section 7) |
| Secret scan | PASS | only 4 Supabase **anon** (public) JWTs; no service-role/private keys |
| Supabase migrations (108), RLS, edge functions (Deno) | NOT TESTED | no database / Deno runtime available |
| Login, signup, checkout, payments, orders, admin flows | BLOCKED | need a live Supabase project + sandbox payment credentials |
| Integrations (CJ, bKash, Binance Pay, Telegram, Meta CAPI, Gemini, R2, email) | NOT CONFIGURED / BLOCKED | no credentials; none verified |
| Browser, responsive, accessibility, Lighthouse | NOT TESTED | no browser run |

## 2. Changes made (no feature, route, table or config removed)

1. `supabase/config.toml`: registered `telegram-webhook-handler` with `verify_jwt = true` (fixed the failing auth-guard test).
2. Baseline HTTP security headers (HSTS, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy) via TanStack request middleware + the Express shims; 3 new tests. Camera/microphone stay available to same origin (AR try-on, voice).
3. Added `.env.example` (names only) — the README referenced it but it did not exist.
4. Lint cleanup: Prettier on 13 files (formatting only); 34 behaviour-neutral fixes (documented empty `catch`, redundant regex escapes — proven equivalent, `let`→`const`, `case` block scoping); ESLint config: `ban-ts-comment` off for Deno edge functions, `no-explicit-any` downgraded to **warn (temporary, tracked)**.
5. Dependencies (lockfile only, `package.json` unchanged): in-range updates of `seroval`, `proxy-addr` (both critical), `postcss`, `nanoid`, `js-yaml`, `braces`, `browserslist`, `source-map-js`, `compression`, `basic-ftp` and related. Re-verified afterwards: tsc, tests, lint, SSR build, smoke test.

## 3. Open items

1. **`npm run build:hostinger` (static shell) could not be verified here — BLOCKED, not a confirmed bug.** In my sandbox it fails at the prerender step with `listen EAFNOSUPPORT ::` (the sandbox has no IPv6; Vite preview binds to `::`). *Correction:* an earlier revision of this report blamed `vite-plugin-pwa`; that was wrong (an artifact of how I reproduced it with `node -e`). With the preview temporarily forced to 127.0.0.1 (a patch in `node_modules`, since reverted and not part of the delivery), the prerender step succeeded (`/` prerendered, `dist/client/_shell.html` written), but the `vite build` process then did not exit within ~9 minutes, so the final `hostinger-postbuild.mjs` step never ran. Cause of the hang not determined (may be sandbox-related). Re-run `npm run build:hostinger` on a normal machine/CI with IPv6 or `localhost` support before relying on the static target. The SSR target (`build:node` + `start:node`) is verified and unaffected.
2. **`npm start` runs `hostinger-server.js` (static server)**, which needs `index.html`; the SSR build has none. For SSR use `npm run start:node`.
3. **Build needs ~2.9 GB RAM** (a 4 GB heap setting was OOM-killed in the sandbox; 3 GB worked). Build in CI/locally and upload `.output`; the Hostinger Business plan will likely not build it.
4. **22 production audit findings remain (0 critical, 10 high):** `xlsx` (no upstream fix; used for spreadsheet import/export — treat uploads as untrusted), `miniflare/sharp/undici/ws` (need a major bump of `nitro`), and build-tool chain (`vite`, `@tanstack/router-plugin`, `chokidar`, `braces`) which is not part of the runtime bundle. `npm audit fix` itself crashes on this tree (npm bug), so updates were applied individually.
5. ~500 legacy `any` usages (warnings). Restore the rule to `error` after burn-down.
6. Security headers do not cover static assets (e.g. `robots.txt`) or 404 pages; no CSP yet (roll out Report-Only first).
7. `telegram-webhook-handler` is a stub (logs only; no approval logic) although docs describe a working CEO approval flow.
8. `hreflang`: not a defect. The site is a single English/USD domain with no localized URLs, so hreflang alternates would only self-reference. Real multi-country SEO (DE/FR/IT/ES/NL) needs translated, separately-addressable pages — a content/architecture decision for you, not a quick fix. (Earlier revisions listed this as a gap; corrected.)
9. `/kali_master` (admin) serves its HTML shell to anonymous visitors; real protection depends on client guards + Supabase RLS — BLOCKED until tested against a real project.
10. Supabase anon key is hardcoded in 2 source files and 2 migrations (public by design; hurts portability).
11. Earlier planning notes in this project mention Prisma, Stripe, "229 tests", "100/100", Three.js. None of these match this repo (135 tests; `three` is not a dependency). Treat those notes as unverified.

## 4. Go-live verdict (honest)
- **Code-level:** typecheck, lint, tests and SSR build pass; security headers added; critical dependency issues cleared.
- **Not certifiable as "100% verified"** without: a Supabase project (migrations + RLS + edge functions), sandbox payment/supplier credentials, and a browser pass. Those are BLOCKED, not passed.
- **Minimum before live:** set real env vars on the host (see `.env.example`), apply migrations to the target Supabase project, deploy via SSR (`build:node` → upload `.output` → `start:node`), run a manual smoke test of signup → cart → checkout (sandbox) → admin order view.

## 5. Reproduce
```
npm ci
npx tsc --noEmit && npx vitest run && npx eslint .
DEPLOY_TARGET=node NODE_OPTIONS=--max-old-space-size=3072 npx vite build
npm run start:node
```

## 6. files.zip merge log
**Merged (1 item):** *Spreadsheet export formula-injection protection* — new `src/lib/spreadsheet-safety.ts`, wired into the CSV and XLSX exports in `src/routes/kali_master.data-export.tsx`; 18 new tests. Source idea: files.zip `spreadsheet-validation.ts` (Sprint-3), **rewritten, not copied**.
**Rejected:** `spreadsheet-validation.ts` as shipped. Reasons (verified): it sanitises *after* parsing, but the `xlsx` advisories (prototype pollution, ReDoS) trigger *during* `XLSX.read`; and its value filter `[^\w\s\-.,]` destroys non-Latin text — `মূল্য: ৳৫০০, Name=Ali@x.com` became ` , NameAlix.com`.
**Finding:** the baseline uses `xlsx` only to *write* (`json_to_sheet` / `writeFile` in the admin data-export page) and never parses uploaded files, so the two high `xlsx` advisories are not reachable from the app as it stands. Re-check this if an import feature is added.
**Gates after merge:** tsc 0 errors · vitest 20 files / 153 tests PASS · changed files lint 0 errors · `build:node` PASS · smoke test PASS.
Detailed analysis of everything else in files.zip: see `FILES-ZIP-MERGE-PLAN.md`.

**Merged (item 2) — SEO fixes from a server-rendered audit** (not copied from files.zip):
Audited the SSR HTML of 23 routes. Found and fixed: 10 indexable static pages had **no canonical** (about, careers, contact, cookie-policy, press, privacy-policy, refund-policy, support, terms, products) → added self-referencing canonical + `og:url`; `/track-order`, `/wishlist`, `/raiyan-ai` were indexable and not blocked by robots.txt → `noindex, nofollow`; five legal/contact pages had 20–47 character descriptions → 121–131 characters. Re-audited after rebuild: no remaining issues in the checked set. 14 new guard tests (`src/test/seo/route-seo-guard.test.ts`).
**Rejected from files.zip:** `ai-search-optimization.ts`, `seo-optimization.ts`, `page-metadata.ts`. They mutate `document.head` client-side (invisible to non-JS crawlers; the app already renders head server-side) and e.g. `optimizeForChatGPT()` only sets a made-up `chatgpt-optimized` flag that no AI search engine reads.
**Not covered by this audit:** dynamic pages (product/blog/category/collection, canonical present in code but not rendered without data), sitemap contents (need data), `h1` is missing in server HTML on private pages (client-rendered; low impact), and real-world ranking/AI-citation effects (cannot be verified here).
**Gates after item 2:** tsc 0 errors · vitest 21 files / 167 tests PASS · lint 0 errors · `build:node` PASS · SSR re-audit PASS.

**Rejected (item 3) — coupon/currency migrations from files.zip.** Verified by diffing function bodies: the candidate `create_order` is an older, less complete version (loses stock handling, variant pricing, USD conversion, guest token, shipping mapping) and would add a conflicting overload. Nothing applied; no code changed. **Rejected (item 4)** — lineage A API routes duplicate existing CJ/affiliate/subscription features and lack caller authentication. No source change in these two steps, so the tested build is unchanged from item 2. Full table: `docs/FILES-ZIP-MERGE-PLAN.md`.

**Merged (item 5) — Google Merchant Center feed** (new code, not copied): public read-only `GET /merchant-feed.xml`, same access pattern as `/sitemap-products.xml`. Prices converted to USD with the DB's own maths (`amount / rate_per_usd`); products with an unknown currency, no valid price or no https image are skipped (never guessed); sale_price from `compare_at_price`; `in_stock`/`out_of_stock`; no GTIN/MPN invented (`identifier_exists=no`); only public columns selected (never `cogs`/supplier fields); XML-illegal characters stripped; Bangla/emoji preserved. 20 tests, 4 deliberate-bug mutation checks all caught. End-to-end run against a **mock** PostgREST server: HTTP 200, well-formed XML, 2 of 4 sample products included, correct skips, conversion and sale logic, security headers present.
**Merchant Center status: NOT TESTED against real data or Google.** Still required from you: a Merchant Center account with the website claimed/verified; account-level shipping and tax settings for US, CA, GB, AU, DE, FR, IT, ES, NL, AE (the feed intentionally does not hard-code shipping); a scheduled fetch of the feed URL; real brand/GTIN data where available (without it Google may limit approval); then fix whatever Merchant Center Diagnostics reports.
**Rejected:** `email-marketing`, `sms-marketing` (unauthenticated relays — see plan).
**Gates after item 5:** tsc 0 errors · vitest 22 files / 187 tests PASS · lint 0 errors · `build:node` PASS (route tree regenerated: +21 lines, 0 removed).

**files.zip review — outcome.** Everything in files.zip has now been examined. **Merged (all rewritten or independently built, none copied as-is):** export formula-injection protection, SSR SEO fixes, Google Merchant Center feed, security.txt. **Rejected:** spreadsheet-validation, client-side SEO/AI-search modules, coupon/currency migrations (older `create_order` would drop stock/variant/USD logic), lineage-A API routes, email/SMS/merchant edge functions, loyalty, LiveChat, auth/gateway/memory/plugin/devops abstractions (baseline already has real equivalents). Full evidence: `docs/FILES-ZIP-MERGE-PLAN.md`.
**Gates after security.txt:** tsc 0 errors · vitest 23 files / 192 tests PASS · lint 0 errors · `build:node` PASS · live check of `/.well-known/security.txt`, `/`, `/about`, `/health`, `/sitemap.xml`, `/robots.txt` = 200.

## 7. Dependency security triage (rev 8)
Final audit: **critical 0** in both production and dev trees. Production: 18 findings (10 high, 6 moderate, 2 low); full tree: 23.
**Fixed (pinned, each version ≥14 days old, checked against its advisory):** `dompurify` 3.4.16 (blog sanitiser; XSS advisories), `qs` 6.16.0 (DoS), `seroval` + `seroval-plugins` 1.6.5 (critical memory-exhaustion; 1.6.2 re-tested as still flagged, 1.6.5 clean), `shell-quote` 1.11.0 (critical command injection, dev server only), plus earlier in-range updates (`proxy-addr`, `postcss`, `nanoid`, `js-yaml`, `braces`, …). Implemented via `package.json` `overrides` (+ `dompurify` pinned exactly); lockfile regenerated with npm 11.6.2 because npm 10.9.7 crashes on this dependency tree (`audit fix`, `install` with overrides).
**Attempted and REVERTED:** overriding `@tanstack/start-server-core` to 1.167.30 (advisory GHSA-9m65-766c-r333, moderate). It broke the production build (`getStylesheetHref is not exported by @tanstack/router-core`, version skew with `react-start-server`, which pins 1.167.19). tsc, lint and unit tests were all green — only the build caught it. The proper fix is upgrading TanStack Start to ≥1.169, which requires **vite ≥ 8** (a toolchain major upgrade) — deferred, needs your approval. Exposure: the advisory concerns inbound server-function deserialization; the app's server functions use the auth middleware, but this has not been tested end-to-end.
**Remaining, by relevance:**
- Runtime: `xlsx` (high, no upstream fix) — the app only *writes* spreadsheets (admin export), so the read-time advisories (prototype pollution, ReDoS) are not reachable; re-check if an import feature is added. `@tanstack/start-server-core` (moderate, above).
- Build/dev tooling only, not shipped (the SSR output is self-contained: only `tslib` is external): `vite`, `chokidar`, `braces`, `@tanstack/router-plugin`, `@tanstack/start-plugin-core`, `wrangler`, `miniflare`, `sharp`, `undici`, `ws`, `esbuild`, `@babel/core`, `@cloudflare/vite-plugin`. Several need `nitro` 3 beta (major) — not touched.
**New guard:** `src/test/security/dompurify-xss.test.ts` (11 tests: 9 XSS payloads incl. mXSS, rich-text preserved incl. Bangla, `IN_PLACE` option unused).
**Gates:** tsc 0 errors · vitest **24 files / 203 tests PASS** · lint 0 errors · `build:node` PASS · live smoke (`/ /about /faq /blog /health /sitemap.xml /merchant-feed.xml /.well-known/security.txt`) 200, unknown path 404.

## 8. Edge function security audit (rev 9) — details in `docs/EDGE-FUNCTION-AUTH-AUDIT.md`
25 edge functions; 18 have `verify_jwt = false` (public by design: webhooks, cron, storefront). **7 were actually read** (full or the relevant path); the other 18 only have automated signals — not verified. Not tested at runtime (no Deno / live Supabase here).
**Fixed (all with unit tests, 38 new):**
1. **Support chat bypassed order privacy.** `ai-support-chat` used the service-role key to return status, tracking number/URL, ship-to city/country and items for *any* order number to anonymous visitors, defeating the `orders` RLS (only owners/admins can read). Now requires the order number **and** the email on the order; mismatch returns the same "not found" as a missing order. Also: client-supplied `system`/`tool` turns are dropped, 20 messages × 2000 chars max, 20 requests/min/IP (per isolate), internal error text no longer returned.
2. **bKash amount bug (latent).** The order total is stored in USD, but bKash `create` sent it as BDT, so a $20 order would charge ৳20 (~120× too little) and `execute` verified against the same wrong number. Now converted with `fx_rates` (whole-cent arithmetic) and verified within 3%. Currently dormant: checkout does not initiate bKash. **Not tested against bKash sandbox.**
3. **Binance webhook:** fail-closed (503) if the secret is missing instead of relying on the runtime to reject an empty HMAC key; constant-time signature compare; an already `paid`/`refunded` order is not re-processed.
4. **Timing-safe secret comparison** for the shared cron secret (`verifyCronSecret`, used by many public cron functions) and `telegram-notify`.
**Checked and fine:** `orders` RLS (owner SELECT + admin only; guest INSERT dropped); `cj-webhook` signature handling; `send-email` (cron secret or admin JWT, queue-only, escaped HTML).
**Gates:** tsc 0 errors · vitest 27 files / 249 tests PASS · lint 0 errors. (Edge functions are not part of the Vite bundle, so the last SSR build/smoke result stands.)

**Rev 10 — `process-order` (checkout → supplier/courier) fixes.** Courier COD amount was sent in the wrong currency (USD number as BDT) and also for prepaid orders; supplier orders were placed before online payment (and for default-"cod" international orders). Added a server-side dispatch gate (paid, or COD to BD; admins exempt), correct BDT COD amount (0 when prepaid), and a second fulfilment request after confirmed payment (Binance modal, payment return page). 12 new unit tests (`dispatch-gate`, `fx-bdt`). **Gates:** tsc 0 errors · vitest 28 files / 261 tests PASS · lint 0 errors · `build:node` PASS · live smoke incl. `/checkout`, `/payment/return` 200. **Not tested against real CJ / SteadFast / bKash / Binance accounts** — treat the new gate as code-reviewed and unit-tested, not integration-tested. Details: `docs/EDGE-FUNCTION-AUTH-AUDIT.md`.

**Rev 11 — Telegram bot, outbound webhooks, Meta CAPI, geo.** (1) Telegram webhook secret was optional (fail-open) and the sourcing-approval callback allowed everyone when the admin list was empty: both now fail closed — **this can stop an existing bot until `TELEGRAM_WEBHOOK_SECRET` is set and the webhook is re-registered (see audit doc)**. (2) `webhook-dispatcher` could POST to any admin-configured URL incl. internal addresses and show the response: SSRF guard + no redirects + timeout. (3) `meta-capi` trusted the spoofable Origin header as if it were authentication: browser path now bounded (event allowlist, value/currency/payload limits, rate limit, no Meta details returned). (4) `get-user-geo`: IP validated before use in a URL. 69 new unit tests. **Gates:** tsc 0 errors · vitest 31 files / 337 tests PASS · lint 0 errors · syntax check of all 9 patched edge functions OK. Not run against Deno / live Supabase / Telegram / Meta.

**Rev 12 — Telegram bot tools: prompt-injection hardening.** A crafted customer name could have made the CEO bot memorise a permanent "CEO directive" (fed to every agent as "strictly follow") or pause ad campaigns. Now enforced in code: write tools need content/intent traceable to the CEO's own words, one change per message, only active campaigns, UUID-checked, and tool output is cleaned/bounded. 38 new tests (incl. a Bangla tokenizer bug the tests caught). **Gates:** tsc 0 · vitest 32 files / 368 tests PASS · lint 0 errors · patched function syntax OK. Other agents with write tools were not reviewed for the same risk (listed in the audit doc). Not tested with a real LLM/Telegram.

**Rev 13 — public AI routes.** `api/chat.ts` verified sound (authenticated, ownership-checked, RLS-bound order lookup). `api/shopping-agent.ts` (public LLM endpoint) had no rate limit, trusted the browser's conversation (could inject `system` turns / forged tool results) and allowed 50 LLM steps per request: now rate-limited (verified live: 429 after 20/min), client messages reduced to bounded user/assistant text, 6 steps max, no DB error text. Also corrected an earlier statement: customer-facing routes do **not** read CEO directives. 9 new tests. **Gates:** tsc 0 · vitest 33 files / 377 tests PASS · lint 0 errors · `build:node` PASS · live smoke PASS.

## 9. Live Supabase audit (rev 14) — details in `docs/SUPABASE_LIVE_AUDIT.md`
First time the real database was inspected (read-only; nothing written; one `execute_sql` call was not approved and was not worked around).
- **Live DB is behind the repo:** 100 migrations applied, 8 repo migrations not applied (incl. the `create_order` currency fix, FX sync, `get_user_roles`, cron-domain fix, module-23/24). The repo code and the live schema must be deployed in the right order (see the audit doc) — **do not deploy this code before applying/validating those migrations.**
- **Security advisor:** no RLS-disabled / always-true-policy findings; leaked-password protection is off (owner switch).
- **Four real RPC exposures** (callable by anyone with the public anon key): `upsert_agent_learning` (persistent poisoning of the customer-facing AI prompts and overwrite of locked learnings), `get_agent_memory_context` (leaks CEO directives/research), `run_stock_sync_cron`, `log_security_event`; plus `verify_api_key` (body unknown). The advisor's other flagged admin functions are **false alarms** (they check `has_role` internally) — confirmed by reading their definitions.
- **Fix prepared, not applied:** `supabase/proposed/20261024000000_lock_down_server_only_rpcs.sql` (privilege-only, idempotent; tested on local PostgreSQL 16). New CI guard `rpc-exposure-guard.test.ts` (6 tests, mutation-checked).
- **Gates:** tsc 0 errors · vitest 34 files / 383 tests PASS · lint 0 errors. No application runtime code changed in this step.
- **Not verified:** live function bodies, live per-table RLS, edge-function list, performance advisor, whether the live `create_order` already converts to USD, and the new migration against the real Supabase stack.

## 10. Agents, database gaps, 24-hour operation (rev 15) — details in `docs/AGENT_AND_DATABASE_AUDIT.md`
- **Database gaps found:** `page_views` (no migration, no writer — Traffic dashboard always zero) → table prepared + privacy-preserving writer route built; `fx_rates`/`performance_metrics`/`get_user_roles` exist only in the 8 unapplied migrations; 3 RPCs used by the apply-flow code exist nowhere. Nothing applied to the live database (the live read tools were not approved).
- **Agents:** the 14 agents named in the brief do not exist under those names; ~12 working AI workers exist; `advanced-agents/` (8 classes) is not wired anywhere. The brain, sourcing and voice agents run only on admin click; the per-minute task runner depends on the website being up. **"Live 24 h without the website" is currently NOT true.**
- **Fixed:** duplicate task execution (atomic claim + lease; 9 tests, mutation-checked); executor accepting nonsense values (guard, 21 tests); stub actions that reported success now say `[NO-OP]`; new anonymous page-view counter (19 tests; live-tested through the built server against a mock database).
- **Flagged, not changed:** `FakeOrderPopup` fabricates "just purchased" notifications (legal and Merchant Center risk).
- **Gates:** tsc 0 errors · vitest 37 files / 432 tests PASS · lint 0 errors · `build:node` PASS · live smoke (pageview behaviours, agent-tick 401/401/200) PASS.
- **Not verified:** live tables, live `cron.job`, deployed edge functions, any real LLM/Telegram/Meta/CJ/Gemini run, Deno runtime.

## 11. Rev 16
- **Replaced the fake-purchase pop-up** with real-order social proof (see `AGENT_AND_DATABASE_AUDIT.md` §5).
- **Safe dependency refresh:** 32 minor/patch updates (≥ 14 days old) applied after testing in an isolated copy; all security pins kept.
- **Two commerce engines** (unit economics, product score) with 49 tests, mutation-checked. Found that the brief's weight table sums to 95, not 100 (open decision).
- **Gates:** tsc 0 · vitest 40 files / 493 tests PASS · lint 0 errors · `build:node` PASS · live test of `/api/public/recent-orders`, `/api/public/pageview`, `agent-tick` auth and 7 regression routes PASS (mock database).
- Still **not** done: the 14 agents, orchestrator, Paper Commerce, evidence tables, external data integrations, independent scheduler, applying any SQL to the live database.

## 12. Rev 17
- **Floating buttons fixed and measured in a real browser** (Chromium 141, 265–1280 px): identical sizes, one right edge, 12 px gaps, no overlaps; before/after numbers in `AGENT_AND_DATABASE_AUDIT.md` §9. 6 new tests.
- **New HIGH finding, not changed:** four hard-coded testimonials shown as "Real reviews from real customers" (`CustomerReviews.tsx`) — fabricated social proof; decision requested.
- **Gates:** tsc 0 errors · vitest 41 files / 499 tests PASS · lint 0 errors · `build:node` PASS.
- Housekeeping note: the working sandbox was reset twice during this session; the project was rebuilt from the previous ZIP and every change re-applied and re-verified before packaging.

## 13. Rev 18 — critical advisories closed by upgrading TanStack Start and DOMPurify
Advisories (npm audit, 11 Nov 2026): **critical** `@tanstack/react-start` (unauthenticated reflected XSS in the serve path), **critical** `@tanstack/start-server-core` (inbound server-function deserialisation), **critical** `dompurify` (SAFE_FOR_TEMPLATES bypass; used to sanitise blog HTML).
Change (pinned exactly, both released more than 14 days before the change): `@tanstack/react-start` 1.167.39 → **1.168.60** (resolves start-server-core 1.169.39, router 1.170.41), `dompurify` 3.4.16 → **3.4.17**.
The upgrade is a major-version step for the router: 22 type errors (`errorComponent` now receives `error: unknown`). Fixed in source: `AdminErrorComponent` and the default router error component accept `unknown`; the collection page uses a new `errorMessage()` helper. No behaviour change for valid errors.
**Gates:** tsc 0 errors · vitest 41 files / 499 tests PASS · lint 0 errors · `build:node` PASS · live server (mock DB): 12 routes return the expected status, security headers present, cron auth 401/200, homepage renders in Chromium with no page errors, unknown collection shows the not-found page.
**Not verified:** the admin pages and checkout flows under the new router version in a real browser against a real database; the blog sanitiser behaviour with real admin-authored content.
