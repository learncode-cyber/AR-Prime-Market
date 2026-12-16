# Supabase live audit (read-only) — rev 14

Project: `AR Prime Market Project` (ref `vwnxnpgujxtomkxdxuvg`, ap-south-1, ACTIVE_HEALTHY, Postgres 17). It is the only project in the connected organisation; it is assumed to be production (**not confirmed by the owner**).
**Nothing was written to this database.** Only these read-only calls were made: list projects, list migrations, security advisors. One further read-only SQL call (`execute_sql`) was **not approved**, so it was not run and was not worked around.

## 1. What was verified against the live project
| Item | Result | Evidence / limit |
|---|---|---|
| Applied migrations | 100, latest version `20260620142346` | `list_migrations`. Names are empty and timestamps differ by seconds from repo filenames, so matching to the repo is by **date and count** (100 repo files ≤ that date = 100 applied), not by identity |
| Repo migrations NOT applied live | **8** | `20260620142349` (2 lines), `20260722090000` get_user_roles RPC, `20260723090000` fix cron domain/auth, `20260723090100` schedule SEO/security scans, `20260729080000` **fix create_order currency** (creates `fx_rates`, `to_usd`…), `20260729080100` schedule FX sync, `20260823` module-23 ARQ Master OS, `20260823` module-24 |
| Security advisor | 3 lint types only | No "RLS disabled" and no "policy always true" findings. (The advisor does not cover everything — table-by-table policies were not individually read from the live DB.) |
| Auth: leaked-password protection | **disabled** | Dashboard switch — owner action |
| Extension in public schema | `pg_net` | low |
| SECURITY DEFINER RPCs executable by `anon` | 23 (26 by `authenticated`) | advisor |
| Edge functions list, per-table RLS from the live DB, performance advisor, live function bodies | **NOT retrieved** | not done / blocked by the unapproved `execute_sql` |

## 2. The advisor's 23 "anon can execute" functions — classification from the repo definitions
(The first 100 repo migrations match the live history by count, so these definitions are *expected* to equal live. Confirm with the read-only query in section 5.)
- **Advisor false alarms (function checks the caller itself):** `admin_upsert_cron_job`, `admin_delete_cron_job`, `admin_set_cron_job_active`, `admin_trigger_cron_job`, `set_integration_secret`, `delete_integration_secret`, `get_cron_jobs_status`, `get_dynamic_ui_settings_admin` — each contains `has_role(auth.uid(),'admin')` + `RAISE EXCEPTION`. (Note `admin_upsert_cron_job` accepts a SQL command string: an admin account is a database-level code-execution capability by design.)
- **Intentionally public:** `create_order`, `get_guest_order` (token), `get_active_dynamic_ui_settings`, `get_active_marketing_trackers`, `has_role` (RLS helper; lets anyone test whether a UUID is an admin — low).
- **Trigger functions** (`handle_new_user`, `broadcast_*`, `notify_telegram_event`, `queue_voice_call_for_order`, `sync_product_rating`): cannot be invoked as RPC; harmless.
- **REAL FINDINGS (no caller check, no REVOKE):**
  | Function | Impact for any internet user (anon key is public) |
  |---|---|
  | `upsert_agent_learning(..., p_lock)` | writes **locked** agent learnings — which `buildSharedLearningBlock` injects into the customer-facing `shopping-agent` / `chat` system prompts — and `ON CONFLICT DO UPDATE SET value = EXCLUDED.value` also **overwrites existing locked entries**. Persistent prompt poisoning of customer-facing AI. **High** |
  | `get_agent_memory_context` | returns active **CEO directives**, agent research logs and learnings. Business-strategy disclosure. **High** |
  | `run_stock_sync_cron` | triggers the supplier stock-sync HTTP call on demand (cost / DoS); the cron secret is not returned. Medium |
  | `log_security_event` | forge or spam `security_events`, polluting the monitoring data. Medium |
  | `verify_api_key` | no definition in the repo (only an `ALTER … SET search_path`), no callers; body unknown. **Needs the live body read** |
- Also pending (unapplied migrations): `run_blog_generation_cron`, `run_fx_rates_sync_cron`, `run_seo_scan_cron`, `run_zero_trust_scan_cron` (same pattern, no REVOKE) and `get_user_roles(uuid)` (granted to `anon`, returns the roles of **any** user id).
- Reference for the correct pattern already in the repo: `get_cj_api_key` / `set_cj_api_key` → `REVOKE ALL … FROM PUBLIC, anon, authenticated; GRANT EXECUTE … TO service_role;`.

All legitimate callers of the four real findings use the service-role client (`supabaseAdmin` / edge-function `admin`) or pg_cron (owner), so revoking from `anon`/`authenticated` is not expected to break the app.

## 3. Proposed fix (NOT applied): `supabase/proposed/20261024000000_lock_down_server_only_rpcs.sql`
Privilege-only, idempotent, skips functions that do not exist yet. Tested on a local PostgreSQL 16 with Supabase-style roles and default privileges: before = anon/authenticated/service_role can execute; after = anon and authenticated get `permission denied for function`, `service_role` works, `create_order` and `get_cj_api_key` unchanged, `get_user_roles` keeps `authenticated`; applied twice without error. **Limits:** stub function bodies, not the real Supabase/PostgREST/pg_cron stack.
A CI guard (`src/test/security/rpc-exposure-guard.test.ts`, mutation-checked) fails when any new unguarded `SECURITY DEFINER` RPC is added without a check, a REVOKE, or a documented exception.

## 4. Deployment order (important)
The repository code and the live database are out of sync in **both** directions:
- Repo code calls `get_user_roles` (admin `requireRole`) and relies on `create_order` storing **USD totals** with `fx_rates`/`to_usd` (my `process-order` COD and bKash amount fixes divide/multiply by the BDT rate). Neither exists live until the pending migrations are applied. Deploying the code first ⇒ admin server functions fail closed (403) and BD COD dispatch refuses (no FX rate); if live `create_order` still stores unconverted totals, a BDT conversion would be wrong.
- The live `run_stock_sync_cron` (and other cron helpers) still post to the old `project--…lovable.app` domain; the pending 2026-07-23 migration moves them to `https://arprimemarket.shop`. Whether the old domain still answers was not checked.
Recommended order: (1) back up (PITR / `supabase db dump`); (2) create a Supabase **branch** (cost — needs owner approval) and apply the 8 pending migrations there; (3) apply the proposed lock-down; (4) run the app against the branch and test checkout (COD BD, Binance), admin login/roles, cron endpoints, Telegram bot, AI agents; (5) repeat on production in the same order; (6) deploy the code; (7) enable leaked-password protection. Rollback: privilege grants can be restored with the `GRANT` lines noted in the proposed file; the 8 pending migrations include DDL and need their own review before production.

## 5. Read-only query to confirm the live state (needs owner approval, or run in the Supabase SQL editor)
```sql
select
  to_regclass('public.fx_rates') is not null                       as fx_rates_exists,
  to_regprocedure('public.to_usd(numeric,text)') is not null       as to_usd_exists,
  (select pg_get_functiondef(p.oid) like '%to_usd%'
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='create_order' limit 1) as create_order_uses_to_usd,
  (select count(*) from public.orders)                             as orders_total;

-- who can execute the flagged functions (live)
select p.proname, pg_get_function_identity_arguments(p.oid) args,
       has_function_privilege('anon', p.oid, 'EXECUTE')          as anon,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authed
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in
 ('upsert_agent_learning','get_agent_memory_context','run_stock_sync_cron','log_security_event','verify_api_key','get_user_roles');

-- live body of verify_api_key
select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='verify_api_key';
```

## 6. Known structural gap (stated in the repo's own migration header)
`supabase/migrations/20260722090000_…get-user-roles-rpc.sql` notes the repo has **no baseline migration** creating `app_role`, `user_roles` and most core tables (they predate the folder). The migration history alone therefore **cannot rebuild the database from scratch**; a clean-database migration test is impossible until a baseline is captured (`supabase db dump --schema public` against the live project — needs DB credentials, not available here).
