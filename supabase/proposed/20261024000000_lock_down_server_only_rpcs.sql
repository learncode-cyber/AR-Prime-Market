-- =============================================================================
-- PROPOSED (NOT APPLIED) — review, test on a Supabase branch, then apply.
--
-- Purpose: remove EXECUTE on server-only SECURITY DEFINER functions from the browser-facing
-- roles. Supabase grants EXECUTE on new functions to PUBLIC, anon, authenticated and
-- service_role by default, and the anon key is public (it ships in the client bundle), so
-- anyone on the internet could call these through /rest/v1/rpc/<name>:
--
--   upsert_agent_learning     no auth check; can write/overwrite *locked* agent learnings that
--                             are injected into the customer-facing shopping-agent / chat prompts
--   get_agent_memory_context  returns CEO directives, agent research logs and learnings
--   run_stock_sync_cron       lets anyone trigger the supplier stock sync repeatedly
--   log_security_event        lets anyone forge/spam security_events rows
--   run_*_cron (blog, fx, seo, zero-trust)   same pattern as run_stock_sync_cron; created by the
--                             PENDING 2026-07-23/29 migrations without a REVOKE
--   get_user_roles(uuid)      (pending 2026-07-22 migration) readable by anon for ANY user id;
--                             authenticated + service_role keep access (requireRole() calls it)
--
-- ORDER: apply the 8 pending repo migrations first (on a branch), then this file. It skips any
-- function that does not exist yet, so it can safely be re-run after the others are applied.
--
-- Every legitimate caller found in the repo uses the service-role client (supabaseAdmin /
-- `admin` in edge functions) or pg_cron (runs as the function owner), so nothing in the app
-- is expected to break. Verify on a branch first: admin dashboard "agent brain" pages, the
-- Telegram bot, daily CEO report, ai-learning-engine, zero-trust logging, cron stock sync.
--
-- Safe to re-run (checks that each function exists). Non-destructive: only changes privileges.
--
-- ROLLBACK (restores the previous, insecure behaviour — only if something breaks):
--   GRANT EXECUTE ON FUNCTION <signature> TO PUBLIC, anon, authenticated;
-- =============================================================================

DO $$
DECLARE
  sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.upsert_agent_learning(text,text,text,text,integer,text,text,text[],boolean)',
    'public.get_agent_memory_context(integer,integer)',
    'public.get_agent_memory_context(integer,integer,integer,text)',
    'public.run_stock_sync_cron()',
    'public.run_blog_generation_cron()',
    'public.run_fx_rates_sync_cron()',
    'public.run_seo_scan_cron()',
    'public.run_zero_trust_scan_cron()',
    'public.log_security_event(public.security_event_kind,public.security_threat_level,text,text,uuid,text,text,jsonb)'
  ]
  LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', sig);
    ELSE
      RAISE NOTICE 'skipped (not found): %', sig;
    END IF;
  END LOOP;
END
$$;

-- get_user_roles: keep authenticated + service_role, remove anonymous access only.
DO $$
BEGIN
  IF to_regprocedure('public.get_user_roles(uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.get_user_roles(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_user_roles(uuid) TO authenticated, service_role;
  END IF;
END
$$;
