import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Pending (not yet on live) migrations must not create PUBLIC-wide permissive policies. */
const LIVE_MAX = "20260620142346";
const dir = resolve(__dirname, "../../../supabase/migrations");
const pending = readdirSync(dir)
  .filter((f) => f.endsWith(".sql"))
  .filter(
    (f) =>
      f.slice(0, 14) > LIVE_MAX.slice(0, 14) ||
      (f.slice(0, 8) === LIVE_MAX.slice(0, 8) && f > LIVE_MAX),
  )
  .sort();

describe("pending migrations: RLS policies", () => {
  it("finds the pending set (sanity)", () => {
    expect(pending.length).toBeGreaterThanOrEqual(8);
  });
  it("no pending policy uses USING (true) or WITH CHECK (true) without a TO clause", () => {
    const offenders: string[] = [];
    for (const f of pending) {
      const s = readFileSync(resolve(dir, f), "utf8");
      for (const m of s.matchAll(/CREATE POLICY[\s\S]*?;/gi)) {
        const stmt = m[0];
        if (/\bTO\b/i.test(stmt)) continue;
        if (/(USING|WITH CHECK)\s*\(\s*true\s*\)/i.test(stmt)) offenders.push(f);
      }
    }
    expect(offenders, `PUBLIC-wide policies in: ${offenders.join(", ")}`).toEqual([]);
  });
  it("module-24 performance_metrics is service-role only", () => {
    const s = readFileSync(resolve(dir, "20260823-module-24-phase-1-metrics.sql"), "utf8");
    expect(s).toMatch(/CREATE POLICY[\s\S]*?TO service_role/i);
    expect(s).toMatch(/REVOKE ALL ON public\.performance_metrics FROM PUBLIC, anon, authenticated/);
  });
  it("the get_agent_memory_context overload fix is present", () => {
    const s = readFileSync(
      resolve(dir, "20261101000000_fix_agent_memory_context_overload.sql"),
      "utf8",
    );
    expect(s).toMatch(
      /DROP FUNCTION IF EXISTS public\.get_agent_memory_context\(integer, integer\)/,
    );
  });
});
