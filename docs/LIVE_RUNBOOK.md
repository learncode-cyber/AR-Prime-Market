# Live database runbook (rev 24)

Goal: bring the live Supabase project up to the repo's migrations and the security lock-down.
Nothing has been applied to live by this runbook. Do the steps in order.

## 0. What the file does
`supabase/APPLY_TO_LIVE.sql` (977 lines) = 8 pending migrations, then the server-only lock-down, then `page_views`.
Tested on a local PostgreSQL 16 stub: one pass PASS, second pass PASS (re-run safe), role matrix 11/11 PASS.
Stub limits: see `supabase/testing/RESULTS.md`.

## 1. Backup (required, before anything else)
Supabase Dashboard -> Project -> Database -> Backups. Confirm a recent backup exists, or take a manual one.
Keep the project's create_order definition: it is replaced by migration 20260729080000 (same signature).
Rollback = restore the backup. Partial rollback of individual functions needs their previous definitions.

## 2. Apply
Dashboard -> SQL Editor -> paste the whole `APPLY_TO_LIVE.sql` -> Run once.
If it fails, read the first ERROR line, do NOT retry blindly; the file is re-run safe, so after a fix you may run it again.

## 3. Verify (read-only queries, run after step 2)
    select to_regclass('public.fx_rates') is not null as fx_rates,
           to_regprocedure('public.get_user_roles(uuid)') is not null as get_user_roles,
           to_regclass('public.page_views') is not null as page_views,
           to_regclass('public.performance_metrics') is not null as performance_metrics,
           exists(select 1 from information_schema.columns where table_schema='public' and table_name='agent_tasks' and column_name='source') as agent_tasks_source;
    select has_function_privilege('anon','public.get_agent_memory_context(integer,integer,integer,text)','EXECUTE') as anon_memory_ctx,
           has_function_privilege('anon','public.create_order(jsonb,jsonb,text,text,text)','EXECUTE') as anon_create_order;
    select jobname, schedule, active from cron.job order by 1;
Expected: all five objects true; anon_memory_ctx false; anon_create_order true; cron jobs listed.
Send me the output and I will check it.

## 4. Functional checks (in the browser)
- Admin login and an admin-only page (was failing without get_user_roles).
- Storefront checkout, Cash on Delivery (needs fx_rates).
- Product page: submit a review while logged in, approve it in Admin -> Reviews, then see it on the homepage.
- Admin AI brain / agent memory page (was failing on the ambiguous overload; fixed in step 0 of the earlier change).

## 5. Known risks
- `create_order` changes the stored currency and total logic. Test one order end to end before real traffic.
- Cron jobs are re-scheduled by the cron migration; check cron.job after step 3.
- Old cron domain (project--...lovable.app) is replaced by arprimemarket.shop; confirm the new domain answers.
