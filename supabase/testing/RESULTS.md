# Free database test — results (rev 22)

Local PostgreSQL 16, Supabase-like roles and shims (see README). Run: `bash supabase/testing/run-free-db-test.sh`.

| Step | Result |
|---|---|
| 8 pending migrations, in order | PASS (after 3 real fixes, below) |
| `20261101000000_fix_agent_memory_context_overload` | PASS (new) |
| Live server-only functions present before pending migrations | yes (stand-ins with live signatures) |
| Lock-down SQL, applied twice | PASS, idempotent |
| `page_views` SQL, applied twice | PASS, idempotent |
| Role matrix (11 checks) | 11 PASS, 0 FAIL |
| Probe: anon may execute server-only functions | no (before: yes for 4 functions, after: no); `create_order` stays public |

## Real defects found and fixed in the pending migrations
1. **module-23** `agent_tasks` exists live without a `source` column; `CREATE TABLE IF NOT EXISTS` does not add it, so the `source` index would have failed on live. Fixed with `ADD COLUMN IF NOT EXISTS` for every table in the file.
2. **module-24** `performance_metrics` did not exist, and its policy had no `TO` clause, so `USING (true)` applied to PUBLIC. Rewritten: table created, RLS on, grants revoked from PUBLIC/anon/authenticated, policy `TO service_role`.
3. **`get_agent_memory_context`** has two overloads that both only have defaults; the 2-argument call the app makes is ambiguous ("function is not unique"). The old overload was never dropped. Fixed by the new migration (drops the 2-argument overload only).
4. **`fx_rates`** public-read policy named no roles. Same access; roles now explicit (`anon, authenticated`).

## Known limits
- The real live baseline (about 25 core tables) is not in the repo, so the schema is a stub from the generated types.
- Live-only functions are stand-ins with the same signatures.
- cron and net are stubs; schedules are recorded but not run.
- `fx_rates` primary key and `agent_tasks` other columns are unverified against live.
- A pass proves the SQL is internally consistent and the privileges behave as designed. It does not prove the live database is in that state.
