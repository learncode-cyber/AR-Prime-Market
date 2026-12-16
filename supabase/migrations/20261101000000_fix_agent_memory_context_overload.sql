-- Fix: two overloads of public.get_agent_memory_context both have only default arguments, so a
-- two-argument call (the app calls it with two arguments) is ambiguous and fails with
-- "function ... is not unique". The 2026-06-10 version is superseded by the 2026-06-13 version,
-- which accepts the same two arguments positionally. Drop the old overload only; the new one stays.
-- Safe to re-run (IF EXISTS).
DROP FUNCTION IF EXISTS public.get_agent_memory_context(integer, integer);
