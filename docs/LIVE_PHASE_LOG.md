# Live database — phase log (project vwnxnpgujxtomkxdxuvg)

Executed under the owner's permission to migrate live. Each phase was verified with a read-only query.

| Phase | Change | How applied | Verified |
|---|---|---|---|
| 1 | Server-only functions closed to anon/authenticated: upsert_agent_learning, get_agent_memory_context, log_security_event, run_*_cron. get_user_roles closed to anon (authenticated kept). | apply_migration `lock_down_server_only_rpcs` | anon cannot execute the 3 key functions; service_role can |
| 2 | page_views table (admin Traffic page). RLS on, admin-only read, service-role write. | apply_migration `create_page_views` | anon cannot read; service_role can insert |
| 3 | fx_rates table + to_usd(); create_order USD-pivot replacement; hourly FX sync cron. | apply_migration `fx_rates_table_and_to_usd`, `create_order_currency_usd`, `schedule_fx_rates_sync` | to_usd(120.5,'BDT') = 1.0; create_order: 1 overload, SECURITY DEFINER, expected signature |
| 4 | Agent tables: agent_tasks.source column and index; agent_memory, agent_decisions, agent_notifications, performance_metrics (service-role only). | execute_sql (apply_migration timed out repeatedly) | all tables present; agent_tasks.source present |

## Safety fix found during Phase 4
The module-23 migration contained a redefinition of `public.has_role(uuid, text)` that treated any email with "@admin" as admin and returned TRUE for role "agent" for everyone. Nothing in the repo calls that overload, and it has been removed from the migration and was NOT applied live.

## Not done here (owner action)
- Live database backup: confirm in Supabase Dashboard -> Database -> Backups before any further change.
- Enable leaked-password protection: Dashboard -> Authentication.
- Place one test COD order on the site and confirm: stock decreases, email_logs row created, total in USD.
- Migration history: Phases 1-3 are recorded in migration history; Phase 4 statements ran as plain SQL and are NOT in migration history. The repo files are the source of truth.
- Still open: agent_tasks has extra columns from module-23 that the live tick runner does not use (harmless); the live runner's own columns are unchanged.

## Phase 4b — admin cost access (repo-side done; live steps pending)
- Repo: `admin_product_costs()` RPC (admin-only, returns no rows for others), admin products and dropshipping pages now read cost fields only through it, and regression tests cover this.
- Live: the RPC itself was applied and verified (non-admin caller gets 0 rows). The restriction on direct authenticated reads is NOT applied yet: `supabase/proposed/20261111000000_revoke_authenticated_cost_columns.sql` must run only after the v31 admin pages are deployed.
- Orphan cron job `daily-image-optimization` (placeholder URL, not in the repo) is to be removed with `supabase/proposed/20261112000000_remove_orphan_image_job.sql`.
- Documented residual risk: `has_role` is callable by anon (needed by an anon-evaluated RLS policy).
