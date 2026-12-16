# files.zip — Analysis & Merge Plan (read-only phase, nothing merged yet)

Baseline = verified project (`ar-prime-market-VERIFIED-v2.zip`). Labels: PASS / FAIL / BLOCKED / NOT TESTED.

## 1. What files.zip contains
419 entries, 276 MB: 52 nested ZIPs, 275 `.md` status/"delivery" docs, 36 `.ts`, 2 `.tar.gz`, 2 `.sql`. All candidate archives extracted here passed CRC (unlike the 9 truncated ZIPs uploaded earlier). Nested archives contain a `.env` file — **values were not read**; rotate those secrets if they were ever real and keep `.env` out of every deliverable.
Docs named "HONEST/VERIFIED/100%" are self-reported checkmark lists, not evidence; they were not used as proof.

## 2. Key finding: advanced agents are already in the baseline
`ar-prime-market-WITH-ADVANCED-AGENTS.zip` is identical to the baseline in 690 of 693 files (only `routeTree.gen.ts` differs; the rest is `.env`/`.env.example`). The two `.tar.gz` agent bundles are the same agent family. So the "multiple AI agents" are not new.

## 3. What is actually new
**Lineage A** (`WITH-SE-AGENT`, `DEPLOYMENT-READY`; 30 usable new src files + 3 migrations + 3 edge functions): affiliate system, subscription billing, CJ API routes (search/import/recharge/sync), LiveChat, VideoPlayer, loyalty, analytics, push notifications, rate limiter, search, software-engineer agent, email/SMS marketing and merchant-center-sync functions, admin products route.
**Lineage B** (`SPRINT-3-SOURCE-ONLY`; 33 new src files, 17 modified existing files): auth-system, ai-memory-system, plugin-system, api-gateway, devops-pipeline, ai-search-optimization, seo-optimization, page-metadata, core-web-vitals, sentry, lazy components, spreadsheet-validation (+test), robots/security.txt routes. Modifies existing routes (index, cart, checkout, __root, CurrencyContext, sitemap, blog, faq) by small additions.
**Coupon/currency**: `CouponManager.tsx`, `admin-coupons.ts`, `currency.ts`, 2 migrations (baseline already has 11 files mentioning currency — overlap must be checked).

## 4. Test results in isolated copies (baseline untouched)
| Check | Result |
|---|---|
| Lineage A new files typecheck | **FAIL** — 32 errors in 19 files (missing `@tanstack/start`, `web-vitals`, `algoliasearch`; type errors) |
| Lineage B new files typecheck | **FAIL** — 103 errors in 12 files (missing `web-vitals`, `@sentry/react`; lazy-route modules reference non-existent exports) |
| A: API route authentication | **FAIL (security)** — affiliates, payouts, subscriptions (incl. billing/cancel) and several CJ routes use a service-role Supabase client with **no caller authentication**; they also import `@tanstack/start`, which is not this project's route API, so they would not register as routes anyway |
| A: migrations | Not applied. No DROP/TRUNCATE/DELETE-from. They reference `users` and `customers` tables I could not confirm exist in the baseline schema (quick text search; needs a real schema check). Filenames lack timestamps (baseline already has 2 such files — ordering risk) |
| Runtime behaviour of any new feature | NOT TESTED |

Conclusion: nothing here can be copied in as-is. "Code exists" ≠ "feature works".

## 5. Merge rules (each item must pass all, else it is rewritten or skipped)
1. Compiles with the baseline toolchain; no new dependency without your approval.
2. Every endpoint uses the project's existing auth middleware + role check + input validation (Zero Trust). No service-role client in request handlers without a verified admin caller.
3. Additive, reversible migrations with proper timestamps and RLS; reviewed before any apply; never run on production without your approval.
4. Wired into the real app (not dead library code) and covered by at least one test.
5. After each item: tsc, lint (0 errors), vitest, `build:node`, smoke test. Failure ⇒ revert that item.

## 6. Proposed order
1. **spreadsheet-validation + tests** (directly mitigates the unfixable `xlsx` audit finding) — if it compiles and tests pass.
2. **ai-search-optimization / seo-optimization / page-metadata** → fixes the missing `hreflang` and AI-search gaps, wired into the existing SEO layer.
3. **Coupon + currency** after checking overlap with the baseline's existing currency migrations.
4. **Lineage A features one at a time** (subscription → affiliate → CJ), each rewritten onto the project's auth pattern, with migrations reviewed.
5. **auth-system / ai-memory / plugin-system / api-gateway / devops-pipeline**: evaluate whether they add anything beyond Supabase Auth and existing code; skip anything that duplicates or weakens it.
Skipped for now: `.BEFORE-SEO-FIXES/.original/.FIXED` backup copies, duplicate `security-headers` (baseline already has it), `.env` files, 275 status docs.

---
## Progress log (updated)
| # | Item | Decision | Why |
|---|---|---|---|
| 1 | spreadsheet-validation | **Rejected**; replaced by new `spreadsheet-safety.ts` (export formula-injection fix, 18 tests) | Validated after parse (too late for xlsx advisories); regex deletes Bangla/Unicode. App only *writes* xlsx. |
| 2 | ai-search-optimization / seo-optimization / page-metadata | **Rejected**; replaced by SSR SEO audit + fixes (canonicals, noindex, descriptions, 14 guard tests) | Client-side `document.head` mutation; `optimizeForChatGPT()` sets a fake flag. |
| 3 | Coupon + currency (2 migrations, CouponManager, admin-coupons, currency.ts) | **Rejected, nothing applied** | Migration 2 replaces `create_order` with an *older, less complete* body: drops guest-token generation, shipping/customer field mapping, `to_usd` conversion, variant price + stock decrement, product stock decrement / out_of_stock, estimated delivery; adds a `p_currency` parameter that would create a second overload; file has no closing `$function$`. Front-end files depend on the non-existent `discount_currency` column and `convert_currency()`. Baseline coupons are USD and `create_order` already converts prices with `to_usd`. Multi-currency fixed coupons = future, DB-tested change. |
| 4 | Lineage A API routes (affiliates, CJ, subscriptions, admin products) | **Rejected** | Baseline already has CJ (`cj-proxy`, `cj-webhook`, `import-product`, `supplier-sync`), affiliate, subscription and push features; the candidates are unauthenticated service-role endpoints in an incompatible route API. |
| 5a | `merchant-center-sync` edge function | **Rejected; replaced by a new, tested public feed route `/merchant-feed.xml`** (`src/lib/merchant-feed.ts`, 20 tests, mutation-checked, run end-to-end against a mock PostgREST) | Candidate queried columns that do not exist in this schema (`image`, `category`, `brand_name`) so it would fail on every run; published SKU as GTIN, used non-spec `g:currency`/rating tags and `in stock` wording, ignored stock and per-product currency, needs a non-existent `feeds` bucket, unauthenticated trigger. |
| 5b | `email-marketing` edge function | **Rejected** | Unauthenticated POST sends email from `noreply@arprimemarket.shop` to any address with caller-supplied HTML (open relay / phishing). Baseline already has `cart-recovery` and `send-email`. |
| 5c | `sms-marketing` edge function | **Rejected** | Unauthenticated POST sends Twilio SMS to any caller-supplied number (cost abuse), no consent / opt-out handling (required for marketing SMS in the US/UK/EU). |
| 6a | `loyalty.ts` | **Rejected** | Verified by running it: `getTierFromPoints()` calls `LOYALTY_TIERS.reverse()` (mutates the global array) so the same input alternates `platinum -> bronze -> platinum…`; `redeemPoints` has no balance check; all maths client-side (forgeable); no DB tables/RLS/server functions/order hooks. A real loyalty programme needs those — future, separately specified feature. |
| 6b | `LiveChat.tsx` | **Rejected (duplicate)** | Second chat UI posting to `/api/chat`, which the baseline already serves for its existing `ChatWidget`. |
| 7 | `auth-system`, `api-gateway`, `ai-memory-system`, `plugin-system`, `devops-pipeline` ("Global Auth / API Gateway / Shared AI Memory / Plugin System / DevOps") | **Rejected** | Baseline already has all of them in real form: Supabase Auth + `auth-middleware`; `src/lib/gateway` (`withGateway`, rate limiter, cron/user auth, tests; used by 8 routes); `ai-learning-engine` + memory tables; `.github/workflows/ci.yml`. Candidates are client-side abstractions (localStorage state, simulated pipeline jobs with `Math.random`/TODO). A second auth layer would also break the single-source-of-truth principle of Zero Trust. |
| 8 | `security.txt` route | **Merged, rewritten** (`src/routes/[.]well-known.security[.]txt.ts`, 5 tests, verified live) | Original used an unconfirmed mailbox, a non-existent `/security-policy` page and a rolling `Expires` (never expires). Corrected version: Contact = existing `/support` page, fixed `Expires` 2027-06-30 (test fails once expired = renewal reminder). |
| 9 | Remaining A/B files (VideoPlayer, analytics.ts, subscription/affiliate admin UIs, CategoryGrid, performance/web-vitals, sentry, rate-limiter, search, lazy-components, SE agent, testing-infrastructure, robots route, etc.) | **Triaged only — not merged** | Missing dependencies (`web-vitals`, `@sentry/*`, `@upstash/*`, `algoliasearch`, `@jest/globals`), wrong framework API (`@tanstack/start`), type errors, or duplicates of existing features. See table in report. Any can be revisited individually on request (new dependencies need your approval). |
