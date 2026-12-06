# Agents, database gaps and 24-hour operation — audit (rev 18)

Sources: the repository, the live Supabase project's migration list and security advisor (read-only), and tests run locally.
**Not available to me:** `execute_sql` / `list_tables` on the live project were not approved, so the live tables, live `cron.job` list and edge-function deployment status are **unverified**. Statements about "live" below are inferred from the repo or the migration list and say so.

## 1. What the website uses but the database does not have

| Item | Evidence | Status |
|---|---|---|
| table `page_views` | read by admin Traffic page; **no migration creates it and nothing writes to it** — the dashboard has always shown zeros | **Fixed in code, DB change prepared (not applied):** `supabase/proposed/20261025000000_create_page_views.sql` + writer `POST /api/public/pageview` + `PageViewTracker` |
| tables `fx_rates`, `performance_metrics`; RPC `get_user_roles` | created only by the 8 repo migrations that are **not applied** to the live DB | **Apply the pending migrations** (see `SUPABASE_LIVE_AUDIT.md` §4) |
| RPCs `generate_report`, `send_email`, `cleanup_expired_memory` | called by `supabase/functions/_shared/apply-flow-*.ts`; defined nowhere | the apply-flow `generate_report` / `email_notification` actions **always throw**; `cleanup_expired_memory` silently returns 0. Needs a product decision (build them or remove the actions) — not guessed |
| ~25 core tables (`products`, `orders`, `user_roles`, `profiles` …) | present in `types.ts`, but **no repo migration creates them** (the repo has no baseline) | assumed live; **a clean rebuild of the database from the repo is impossible** until a baseline is dumped (`supabase db dump --schema public`) |
| 4 server-only RPCs callable by anyone | live advisor + function bodies | fix prepared: `supabase/proposed/20261024000000_lock_down_server_only_rpcs.sql` |

Both proposed files were tested on a local PostgreSQL 16 with Supabase-style roles (`service_role` with `BYPASSRLS`): privileges, RLS, constraints and idempotency behave as intended. They have **not** been run against the live project.

## 2. Agents — what exists, what is real, how it is triggered

The 14 agents named in the brief (`ProductSourcingAgent`, `TrendForecasterAgent`, …) **do not exist in the code under those names**. What exists:

| # | Agent / worker | Where | Real? | Trigger | Needs the website up? |
|---|---|---|---|---|---|
| 1 | Telegram CEO bot (8 tools, now injection-hardened) | edge fn `telegram-webhook` | **Yes** (code path complete; never run with real Telegram/LLM here) | Telegram pushes events | **No** (Supabase) |
| 2 | Agent task runner "tick" | route `/api/public/cron/agent-tick` + `agent-executor.server.ts` | **Yes** (now claim-safe) | pg_cron every minute | **YES** – it is a route of the website server |
| 3 | Autonomous brain (Gemini proposes tasks) | `agent-brain.server.ts` | Yes | **admin button only** (`kali_master.ai-agent`) | n/a – not scheduled |
| 4 | Autonomous sourcing (trend → CJ search → auditor) | `autonomous-sourcing.functions.ts` | Yes | **admin button only** | n/a – not scheduled |
| 5 | Voice agent dispatch | route `/api/public/voice/dispatch` | Yes (needs telephony creds) | pg_cron every minute (pending migration) | **YES** |
| 6 | Stock sync | pg_cron → `run_stock_sync_cron` → website route | Yes | hourly (the **only** schedule applied live per migration list) | **YES** |
| 7 | Blog (SEO) generator, SEO scan, zero-trust scan, FX sync | website cron routes | Yes | pg_cron — **pending migrations, not applied live** | **YES** |
| 8 | Customer support chat | edge fn `ai-support-chat` | Yes (order lookup now needs the order email) | user message | No |
| 9 | Shopping assistant / Raiyan AI chat | routes `api/shopping-agent`, `api/chat` | Yes (hardened) | user message | Yes (they *are* the website) |
| 10 | `ai-learning-engine` | edge fn | Yes ("daily cron") | **no schedule in the repo** | No, if scheduled |
| 11 | `agent-research-loop`, `chro-orchestrator`, `daily-ceo-report`, `ad-performance-monitor`("every 2h"), `webhook-dispatcher` | edge fns | Yes | **no schedule in the repo**; could exist only if created in the admin cron manager (live `cron.job` unread) | No, if scheduled |
| 12 | `cart-recovery`, `translate-content`, `meta-insights`, `ads-mcp` | edge fns | Yes | invoked from the app / admin | No |
| – | `advanced-agents/` (chro, financial, inventory, learning, marketing, order-manager, support, master orchestrator) | repo root | **NO – design only**: imported nowhere, its SQL was never in `supabase/migrations` | none | – |

**Honest count:** roughly 12 working AI workers/agents in 3 groups (interactive, event-driven, scheduled-or-manual), plus 8 design-only classes that are not connected.

### Action executor (what an approved task can really do)
Real database effects: `create_coupon`, `update_product_price`, `create_ad_campaign` (**a database row only — no call to Meta/Google; `pause_campaign` likewise only flips the row**, so real ad spend is *not* provably stopped), `import_researched_product`, `send_marketing_email` (all customers), `send_push_notification`, `schedule_task`.
**Stubs that did nothing but report success** (now say `[NO-OP — not implemented yet]`): `flash_sale`, `low_stock_report`, `sales_report`, `roas_report`, `research_products` — note the brain **auto-executes** the last four, so they previously appeared as "completed".

## 3. Supervision — what actually supervises the agents

Good:
- Autonomous brain output is gated: only `priority = low` **and** an allow-listed task type (reports/research/import) runs by itself; ads, coupons, e-mail, price changes and campaign pauses are `proposed` and wait for an admin. The allow-list check means a model that mislabels priority still cannot auto-run a dangerous action.
- Telegram bot: write tools now need content/intent traceable to the CEO's own words, one change per message, tool output sanitised.
- Retry policy: 3 attempts, 5-minute back-off, then `failed` with `last_error`.

Fixed in this revision:
- **Duplicate execution** — the tick selected due tasks and ran them with no claim; any tick slower than the 1-minute cron period re-ran the same tasks (double e-mails/price changes). Proven with a model, fixed with an atomic claim + 10-minute lease (`src/lib/agent-tick-core.ts`), 9 tests incl. 8 simultaneous ticks, crash recovery and a retry cap; mutation-checked (removing the claim fails 4 tests).
- **Nonsense values** — price ≤ 0 or 1e9, a 100% coupon, a $1,000,000/day ad budget would be written verbatim. `agent-action-guard.ts` rejects them in the executor (21 tests). Limits are in one `LIMITS` object — tune to your business.

Still missing (not built):
- **No watchdog.** Nothing alerts you when `agent-tick` stops (website down, secret rotated, cron removed). Recommended: an external uptime monitor on `/health` plus a heartbeat row written by each tick and an alert when it is older than ~5 minutes (needs a small new table — proposal only).
- No kill-switch / daily spend cap enforced in code; the `autonomy` mentioned in prompts is prompt text, not a setting the executor checks.
- Ad campaign status is not reconciled with Meta/Google.

## 4. "Agents stay live 24 h even if the website is down" — current answer: **NO**
Everything that runs unattended and is *defined in the repo* goes through the **website's Node server**: `agent-tick` (every minute), voice dispatch, stock sync, blog/SEO/zero-trust/FX jobs all call `https://arprimemarket.shop/api/public/...` from pg_cron. If that server is down, they stop. Only the Telegram bot and edge-function workers live on Supabase, and the repo does not schedule those.
To get genuine independence (design, not implemented — needs a Supabase branch and Deno testing):
1. **Quick option (no code):** run a second copy of the same Node build on a different always-on host (e.g. a small VPS) used only for `/api/public/cron/*`, and point the cron functions at that hostname (make the host a database setting instead of a hard-coded URL).
2. **Proper option:** move the task runner into a Supabase Edge Function. `runAgentTick` is already dependency-free and portable; the executor's DB-only actions (coupon, price, campaign row, schedule, import) can run there; e-mail/push need the Node libraries and would stay on the website tick (partition by task type so nothing runs twice).
3. Add the watchdog from §3.
4. Read the live `cron.job` table to learn what is *really* scheduled today (SQL in `SUPABASE_LIVE_AUDIT.md` §5 can be extended with `select jobid, jobname, schedule, active, command from cron.job;`).

## 5. `FakeOrderPopup` — resolved (rev 16)
It invented a customer name, district and product with `Math.random` ("… just purchased … a few seconds ago"): fabricated social proof, sanctionable as a misleading commercial practice in most of the ten target markets and against Google Merchant Center's misrepresentation policy.
**Replaced by `RecentOrdersNotice`** (`src/components/RecentOrdersNotice.tsx`, `GET /api/public/recent-orders`, `src/lib/recent-orders.ts`): the same pop-up idea, but built only from **real** orders of the last 24 hours — cancelled/refunded/failed-payment orders are excluded; the text shows the real product and the real age rounded **down** ("A customer ordered Phone Stand — 1 hour ago"); no name, district or any customer data; nothing is shown unless the store really has ≥ 3 such orders; one notice per product; the notice says "Based on real recent orders". The admin on/off switch and timings still work; the page was renamed "Recent Order Notifications" and states that the old names/districts lists are no longer used. The old component is archived (not deleted) in `docs/legacy/`. 12 unit tests; live-tested through the built server against a mock database containing a cancelled and a failed-payment order — neither leaked.
Not changed: tables `fake_order_settings` / `fake_order_events` (kept so no data is lost; rename later if you wish).

## 6. Commerce calculation engines (new, rev 16) — the first concrete pieces of the "master prompt"
Pure TypeScript, no AI and no network, therefore fully unit-tested (49 tests, mutation-checked):
- `src/lib/commerce/unit-economics.ts` — contribution per order in one currency, hand-checked ($40 product: contribution $11.54). Returns/refunds, payment fees, marketplace fees, shipping, duties, fulfilment, advertising, support. **Unknown inputs are never invented:** missing required inputs ⇒ `insufficient_data`; missing optional costs ⇒ `partial` and flagged as an **upper bound**; only `ok` means every cost was given. Rejects negative/NaN/impossible values and mixed/invalid currencies.
- `src/lib/commerce/product-score.ts` — weighted score, bands (90/80/70), confidence, evidence count, missing signals and reasons. **Fewer than 60% of the weight backed by data ⇒ `insufficient_data`**, never a flattering score. `autoPurchaseAllowed` is always `false`.
- **OPEN DECISION for you:** the weight table in your brief says "Total = 100" but its ten numbers add up to **95**. I used the numbers exactly as given and divide by the real total, so results are correct either way. Tell me whether to add 5 points to a signal or rescale; a test (`OPEN DECISION …`) will fail when that is resolved, as a reminder to update this note.
Not yet connected to any page, agent or table.

## 7. Technology stack
Already modern: React 19, TanStack Start/Router 1.167, Vite 7.3, Tailwind 4, TypeScript 5.9, Supabase JS 2, Vitest 4, ESLint 9. In rev 16 I applied **minor/patch** updates only, each ≥ 14 days old, tested in an isolated copy first (32 packages, e.g. React 19.3.1, Tailwind 4.3.3, Prettier 3.9.10): typecheck, 444 tests, build and lint all passed before taking them. Deliberately **not** done: TanStack Start ≥ 1.169 (requires Vite 8; an earlier attempt to force a newer `start-server-core` broke the build), TypeScript 7, Zod 4, Vitest 5, ESLint 10, AI SDK 7, and packages released < 14 days ago (`ai`, `@ai-sdk/*`, `@tanstack/react-query`, `react-hook-form`). Major upgrades need their own branch and approval.

## 8. Status of the large "master prompt" (honest checklist)
| Item | Status |
|---|---|
| Audit of the repo and live Supabase | **Done** (read-only; live tables/cron unread — approvals missing) |
| Missing DB objects | **Prepared** (3 SQL files, tested locally) — **not applied** |
| RLS / privilege review | **Done** for the RPC surface and key tables; fixes prepared |
| Fixes to existing agents (supervision, duplicate execution, injection, nonsense values, stubs) | **Done** |
| Unit-economics engine, product scoring engine | **Done** (this revision) — not wired to UI/agents/DB |
| The 14 named agents (ProductSourcing … CompetitorWeakness) | **NOT built** |
| Prime Commerce Orchestrator (multi-agent routing, retries, approvals ledger) | **NOT built** (only the existing task runner + brain) |
| Product Intelligence card UI, evidence/provenance tables | **NOT built** |
| Paper Commerce (simulation) | **NOT built** |
| External integrations (Google Trends, Meta Ad Library, TikTok, YouTube …) | **NOT built** — each needs credentials/terms review |
| Independent 24-hour operation (scheduler off the website) | **NOT done** — design written |
| Watchdog / kill-switch / spend cap | **NOT built** |


## 9. Storefront: floating buttons and a second compliance finding (rev 17)
### Floating buttons (Ask AI pill, avatar/contact button, scroll-to-top) — fixed and measured
Problem (reproduced in headless Chromium 141 at 265–1280 px wide, before changing anything): three different sizes (44 / 48 / 56 px, and a 24 px greeting-close target), three different right offsets, ~0 px gap between two buttons on desktop, and the greeting bubble (z-index 21) covering the buttons above it — its "×" overlapped the scroll button by 41 px on phones and 22 px on desktop, and it also covered the avatar button on desktop.
Fix: one set of CSS tokens in `src/styles.css` (`--fab-size` 48 px phones / 56 px ≥ 640 px, `--fab-gap` 12 px, one right edge, device safe-area aware) and three fixed slots (Ask AI at the bottom, avatar above it, scroll-to-top on top). The greeting bubble now opens to the LEFT of the pill and hides when there is no room (< 340 px). The recent-orders notice is capped so it cannot run under the pill.
Measured after the change (same browser, five widths, cookie banner dismissed, greeting bubble open): all three buttons exactly 48 × 48 px (phones) / 56 × 56 px (desktop), one right edge (16 / 24 px), 12 px gaps, **no overlaps**; checked by eye on screenshots at 390 px and 1280 px. A mistake I made on the way and fixed after measuring: my first version centred the pill inside a flex row, which lifted it 25 px whenever the taller bubble was showing — now bottom-aligned. 6 regression tests (`src/test/floating-buttons.test.ts`).
Not changed: the cookie-consent banner (z-index 50) covers the two lower buttons until it is accepted or declined; the unused duplicate `src/components/ScrollToTop.tsx` is not mounted anywhere and was left alone.

### HIGH — hard-coded "customer reviews" presented as real (needs your decision)
`src/components/CustomerReviews.tsx` renders four reviews (Sarah K., Ahmed R., Priya M., Tanvir H.) that are **written into the source code**, under the heading **"Real reviews from real customers"** (`LanguageContext`). They are not read from any database. On the screenshot supplied, the same page says "No products yet", i.e. these testimonials exist while no product has been sold.
This is fabricated testimonials marketed as genuine — the same class of problem as the former fake purchase pop-up, and arguably worse: prohibited as fake reviews/testimonials by the US FTC's 2024 rule on reviews and testimonials, the UK DMCC Act 2024, the EU Omnibus/UCPD rules, the Australian Consumer Law and Canadian law, and against Google Merchant Center's misrepresentation policy. Nothing has been changed yet.
Options: (a) remove the section; (b) show real, approved product reviews from the database (a `reviews` table and a rating-sync trigger exist) and hide the section when there are none; (c) keep it only if you can supply genuine, consented testimonials and relabel them accurately. Recommended: (b).
Also seen in the screenshots, not investigated: the header logo image is broken on localhost (likely data/storage dependent).

## 10. Rev 18 — dependency security (critical advisories)
Three critical advisories appeared in npm audit on 11 Nov 2026 (TanStack Start serve XSS, TanStack Start server-function deserialisation, DOMPurify template-bypass). Closed by pinning `@tanstack/react-start` 1.168.60 and `dompurify` 3.4.17 (both > 14 days old) and adapting 3 source files to the router's `error: unknown` typing. Details in `VERIFICATION-REPORT.md` §13. The unrelated `vite` 7.3.2 and the other high/moderate findings are still open.
