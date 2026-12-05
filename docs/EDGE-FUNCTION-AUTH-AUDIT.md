# Edge function auth audit (rev 13)

Scope: the 25 Supabase edge functions in `supabase/functions/`. Source of truth for `verify_jwt` is `supabase/config.toml`.
**Honesty note:** only the functions marked READ/PARTIAL were actually read. For the rest, only automated grep signals were collected; that is *not* a verification. None of this was tested against a live Supabase / Deno runtime (Deno is not available in this environment); the new shared helpers are covered by Vitest.

| Function | verify_jwt | Assessment |
|---|---|---|
| `ad-performance-monitor` | false | Automated signals only — NOT individually read. |
| `ads-mcp` | true | Automated signals only — NOT individually read. |
| `agent-research-loop` | false | Automated signals only — NOT individually read. |
| `ai-learning-engine` | false | Automated signals only — NOT individually read. |
| `ai-support-chat` | false | READ — FIXED: order lookup used service-role (bypassing orders RLS) with order number alone; now requires matching email. Added message sanitising (no client system/tool turns), 20 req/min/IP per isolate, generic errors. |
| `binance-pay-gateway` | false | READ (webhook path) — FIXED: fail-closed when secret missing, constant-time signature compare, no re-processing of already paid/refunded orders. |
| `bkash-pay` | false | READ (create/execute) — server-to-server execute + amount binding. FIXED latent bug: USD total was sent as BDT (~120x undercharge) and verified against the same wrong number; now converted with fx_rates and verified within 3%. `create` is not initiated by the checkout UI today. |
| `cart-recovery` | false | PARTIAL — has an Authorization/401 branch; not fully read. |
| `chro-orchestrator` | true | Automated signals only — NOT individually read. |
| `cj-proxy` | true | Automated signals only — NOT individually read. |
| `cj-webhook` | false | READ — HMAC-SHA256, constant-time, fails closed (503) if secret missing. No timestamp/replay window. |
| `daily-ceo-report` | false | Automated signals only — NOT individually read. |
| `get-user-geo` | false | READ (IP handling) — public by design. FIXED: header-supplied IP is validated before being placed in the ipapi.co URL path. |
| `import-product` | true | Automated signals only — NOT individually read. |
| `meta-capi` | false | READ (access control + forwarding) — FIXED: the Origin allowlist is not authentication (any client can set Origin); the browser path now has an event-name allowlist, bounded/validated `value`/`currency`/`custom_data`, per-IP rate limit, ignored `test_event_code`, and no Meta error details in responses; internal secret compared in constant time. Admin/internal path unchanged. |
| `meta-insights` | false | READ (full) — `requireAdmin`. OK. |
| `process-order` | true | READ (full) — owner-or-admin JWT, ownership check, idempotency, target-market check. FIXED 3 money/business-logic bugs (see below). Guest orders get 403 (owner/admin only) so they are dispatched by an admin "Push". |
| `send-email` | false | READ (auth + recipients) — cron secret OR admin JWT; sends only queued email_logs rows; HTML escaped. OK. |
| `supplier-sync` | true | Automated signals only — NOT individually read. |
| `telegram-notify` | false | AUTH LINE ONLY — FIXED: cron secret compared with `!==`; now constant-time. |
| `telegram-webhook` | false | READ (auth path, message authorisation, callbacks, setup route; not the 1,000+ lines of bot logic) — FIXED: webhook-secret check was skipped when `TELEGRAM_WEBHOOK_SECRET` was unset (fail-open) and sourcing-callback allowlist authorised everyone when `TELEGRAM_ADMIN_USER_IDS` was empty. Now both fail closed; secrets compared in constant time. **Deployment note below.** |
| `telegram-webhook-handler` | true | Automated signals only — NOT individually read. |
| `test-credentials` | true | Automated signals only — NOT individually read. |
| `translate-content` | false | READ (full) — `requireAdmin`. OK. |
| `webhook-dispatcher` | false | READ (full) — cron secret or admin JWT is correct. FIXED: constant-time secret compare; SSRF guard on `target_url` (https, public hostnames only, no redirects, 10 s timeout). |

## Database check that mattered
RLS replay across all migrations: `public.orders` has exactly two active policies — owners may SELECT their own rows (`authenticated`, `user_id = auth.uid()`), admins may manage all. Anonymous/guest INSERT policies were dropped (orders are created through the `create_order` SECURITY DEFINER function). Anonymous users cannot read orders through PostgREST. The support-chat finding above was a bypass of this protection via the service-role key.

## Shared helpers added (all unit-tested)
- `_shared/safe-compare.ts` — constant-time string compare, used by `cron-secret.ts`, `binance-pay-gateway`, `telegram-notify`.
- `_shared/payment-amount.ts` — USD→local conversion in whole cents + tolerance check.
- `_shared/chat-guard.ts` — message sanitiser, email matcher, sliding-window limiter.

## Still open (not fixed)
1. 18 of the functions were not read line by line. Highest priority next: `process-order`, `telegram-webhook` (1292 lines, bot control), `webhook-dispatcher`, `meta-capi`, `get-user-geo`, `translate-content`, `agent-research-loop`.
2. `cj-webhook`: no timestamp/replay protection (HMAC covers the body only); safe only if its handlers are idempotent — not verified.
3. Binance webhook: no timestamp freshness check, deliberately not added (unknown whether Binance retries reuse the original timestamp; a window could drop real payments). Mitigated by the idempotent paid/refunded guard.
4. The support chat limiter is per isolate (in-memory), not distributed; `Access-Control-Allow-Origin: *` is used by the public functions.
5. Support chat now requires the order email: the AI prompt was updated, but the real conversational behaviour with Gemini was not tested.
6. bKash and Binance flows were not run against sandbox credentials.

## process-order findings (rev 10)
1. **Courier cash collection used the wrong currency.** `cod_amount` was `round(total_amount)`, but orders are stored in USD (`create_order` writes `currency = 'USD'`), so SteadFast would collect ~USD-number taka (a $20 order ⇒ ৳20 instead of ~৳2,410). Likely introduced when `create_order` was changed to store USD totals. Now converted with `fx_rates`; if no rate is available the dispatch is refused (admin note) instead of sending a wrong amount.
2. **Prepaid orders were also sent as COD.** The full total was sent as `cod_amount` regardless of payment method/status, so a customer who already paid online would be charged again at the door. Now `cod_amount = 0` unless the method is COD and the order is not paid.
3. **Supplier orders were placed before payment.** `useCheckout` calls `process-order` immediately after creating the order. For non-BD customers the only visible method is Binance, yet the form default is `paymentMethod = "cod"` and the server accepts any method for any country; in either case CJ `createOrder` ran with no payment check (closing the Binance modal still shipped the goods). Now, unless the caller is an admin, dispatch happens only when `payment_status = paid` or the order is **COD to Bangladesh**; otherwise the function returns `channel: awaiting_payment` without side effects. Fulfilment is requested again after confirmed payment: Binance modal `onPaid` (checkout) and the payment return page (bKash and Binance). Verified in code that the gateway saves `payment_status = paid` *before* answering `paid: true`, so there is no race.
**Not fixed / needs your decision:** (a) `create_order` accepts any payment method for any country; the UI hides COD for non-BD but a crafted request can still create an unpaid "cod" order (now harmless for dispatch, but still creates a pending order). (b) Guests (no account) are never auto-dispatched; an admin must push. (c) Behaviour with real CJ / SteadFast / Binance / bKash accounts was not tested.

## Rev 11 — Telegram, webhooks, Meta CAPI, geo
**Deployment note (behaviour change):** `telegram-webhook` now refuses every update with HTTP 503 until the secret `TELEGRAM_WEBHOOK_SECRET` is set, and the callback buttons require `TELEGRAM_ADMIN_USER_IDS`. If the bot currently works *without* a webhook secret, it will stop until you (1) set `TELEGRAM_WEBHOOK_SECRET` in the Supabase function secrets and (2) re-run the one-shot registration (`GET …/telegram-webhook?setup=1` with your cron secret) so Telegram starts sending the secret header. This is deliberate: `message.from.id` is read from the request body, so without the secret anyone who knows an admin's (non-secret) Telegram ID could impersonate them to a bot that has service-role tools.
**Why the Meta CAPI change is conservative:** the browser legitimately sends `Purchase` and other events, so a secret cannot be required. The guard bounds what an anonymous caller can do (known events, values ≤ 1,000,000, 3-letter currency, small payloads, 120 events/min/IP per isolate) but cannot prove an event is real; fake conversions remain possible at low volume. Server-confirmed purchases (sent with the internal secret) would be the stronger design.
**SSRF guard limits:** validates the URL text only; a public hostname that resolves to a private address (DNS rebinding) is not detected. Mitigated by `redirect: "manual"`, the timeout, and the fact that only admins can create webhooks.
**New helpers (unit-tested):** `_shared/telegram-auth.ts`, `_shared/capi-guard.ts`, `_shared/url-safety.ts` (+ earlier `safe-compare`, `payment-amount`, `chat-guard`, `dispatch-gate`, `fx-bdt`).
**Still not read line by line:** most of `telegram-webhook` (≈1,000 lines of bot/tool logic — what the bot can do once a message is authorised is the next thing to review), `agent-research-loop`, `ai-learning-engine`, `daily-ceo-report`, `ad-performance-monitor`, `cart-recovery` (partial), `cj-proxy`, `import-product`, `supplier-sync`, `r2`-related and others.

## Rev 12 — what the Telegram bot can do once a message is authorised (indirect prompt injection)
**Tools (8):** read-only `sales_report`, `recent_orders`, `low_stock`, `abandoned_carts`, `list_campaigns`/`roas_report`; state-changing `pause_campaign`, `remember_directive`.
**Finding (high):** tool results contain text typed by anonymous third parties (e.g. `customer_name` from the checkout form in `recent_orders`). A model can mistake such text for an instruction and call a write tool. The worst case was `remember_directive`: whatever it stores in `ceo_directives` is injected into the system prompt of *every* agent under "CEO DIRECTIVES (strictly follow)" (`_shared/agent-identity.ts`, `src/lib/agent-brain.server.ts`, `src/lib/ai-memory`), i.e. a persistent, authoritative poisoning from one crafted customer name. *(Correction in rev 13: the customer-facing routes `api/shopping-agent` and `api/chat` use `buildSharedLearningBlock`, which deliberately excludes CEO directives; the readers are the Telegram CEO bot, the autonomous agents that call `loadAgentMemoryContext`, and the admin-side `agent-brain.functions.ts`.)* `pause_campaign` could likewise be triggered without the CEO asking.
**Fix (enforced in code, not by prompting):** (1) a `remember_directive` is saved only if ≥50% of its meaningful words appear in the CEO's own recent messages — tool output never counts as the CEO's words; (2) `pause_campaign` requires an explicit pause/stop request from the CEO in the conversation, a valid UUID, and a currently *active* campaign; (3) at most one state-changing action per message; (4) every tool result is cleaned before the model sees it (control characters/newlines removed, strings capped at 80 characters, arrays/depth bounded). 38 new unit tests including an end-to-end "malicious customer name" scenario.
**Bug found by the tests while building this:** a tokenizer based on `\p{L}` split Bangla words at vowel signs/nukta (they are combining marks, `\p{M}`); fixed — otherwise legitimate Bangla directives would have been rejected.
**Limits (honest):** the grounding check is lexical — if the CEO states a rule in Bangla and the model stores an English paraphrase, it is refused and the model is told to ask the CEO to restate it (safe, slightly less convenient). It cannot stop an attacker who also controls what the CEO types. The same class of risk exists for any agent that reads customer-supplied text and has write tools (`ai-support-chat` has only a read tool and now requires the order email; other agents — `agent-research-loop`, `ai-learning-engine`, `cart-recovery`, `src/lib/agent-brain.server.ts`, `src/routes/api/shopping-agent.ts` — were **not** reviewed for this). Not tested with a real LLM / Telegram.

## Rev 13 — customer-facing AI routes (`src/routes/api/shopping-agent.ts`, `src/routes/api/chat.ts`)
**`api/chat.ts` (Raiyan AI): sound.** Bearer token + `getClaims`, thread ownership check, and its `track_order` tool uses the *user's own* RLS-bound client, so a user can only see their own orders. Only change: `stepCountIs(50)` → `12`.
**`api/shopping-agent.ts` (public, unauthenticated, LLM-backed):** read-only tools (catalogue search with the anon key, static shipping info); client page context was already sanitised; shared memory = locked learnings only (no CEO directives). Fixed:
1. **No rate limit** → per-client limit (20/min, existing gateway `defaultRateLimiter`). Verified live: 21st request ⇒ 429 with `Retry-After`; another client unaffected. In-memory, per Node process (correct for the single-process Hostinger deployment; not a global limit behind a load balancer).
2. **Client-supplied conversation trusted as-is** → the browser could add `system` turns (override the assistant's rules) or forged tool results (e.g. a fake $1 product the model repeats as fact, then screenshot). `sanitizeUiMessages` keeps only user/assistant text parts (≤2000 chars, ≤20 messages), last turn must be the user's. Compatible with the real client (`useChat` + `DefaultChatTransport`, `parts` format) — checked.
3. **`stepCountIs(50)`** → `6`: one request could trigger up to 50 LLM calls.
4. Database error text no longer returned to the model/user.
**Not covered:** abuse from many IPs (needs a CDN/WAF or shared-store limiter); jailbreaks of the user's own session remain possible (only affects that user); no real-LLM test.
**Still not reviewed:** `ai-learning-engine` (does it write "locked" learnings from customer-influenced text?), `agent-research-loop`, `cart-recovery` (full), `cj-proxy`, `import-product`, `supplier-sync`, `daily-ceo-report`, `ad-performance-monitor`, rest of `telegram-webhook` (sourcing/approval logic).
