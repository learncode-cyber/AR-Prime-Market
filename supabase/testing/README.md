# Free local database test (no Supabase branch, no cost)

Runs the pending migrations against a local PostgreSQL 16 that imitates Supabase:
roles `anon`/`authenticated`/`service_role` (BYPASSRLS), `auth.uid()`, `cron`/`net` stubs,
default EXECUTE privileges, and a schema built from `src/integrations/supabase/types.ts`.

Run on a machine with PostgreSQL 16 (Linux or WSL):
    sudo -u postgres true   # needs a postgres OS user
    bash supabase/testing/run-free-db-test.sh

Limits (honest): the real live baseline is not in the repo, so the schema is a stub built from the
generated types; live-only functions are stand-ins with the same signatures; cron and net are stubs.
A pass here proves the SQL is consistent and the privileges behave as designed. It does NOT prove
the live database is in that state. Apply to a Supabase branch or live only after review.
