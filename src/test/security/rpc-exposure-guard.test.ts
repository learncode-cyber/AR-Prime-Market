import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Supabase exposes every function in `public` as /rest/v1/rpc/<name> and (by default) grants
 * EXECUTE to PUBLIC/anon/authenticated. The anon key ships in the browser bundle, so a
 * SECURITY DEFINER function without its own authorisation check — or an explicit REVOKE —
 * is callable by anyone on the internet.
 *
 * This guard fails when a NEW unguarded SECURITY DEFINER RPC appears. A function is accepted if:
 *   - its body checks the caller (has_role / auth.uid / jwt / service_role), or
 *   - a migration REVOKEs EXECUTE from anon, or
 *   - it is listed in PUBLIC_BY_DESIGN (documented reason), or
 *   - it is listed in PENDING_LOCKDOWN and the proposed lock-down migration covers it.
 * PENDING_LOCKDOWN must only ever shrink: once the proposed migration is applied and moved
 * into supabase/migrations/, delete the names here.
 */
const ROOT = resolve(__dirname, "../../../supabase");

const PUBLIC_BY_DESIGN: Record<string, string> = {
  create_order: "checkout RPC; validates input and prices server-side",
  has_role:
    "RLS predicate (returns a boolean for a given uuid). Anon-evaluated policy payment_methods deny uses it, so anon EXECUTE is kept. Residual low risk: a caller who already knows a user uuid can test admin membership. Revisit if that policy is reworked.",
  get_guest_order: "guest order lookup; requires the unguessable guest token",
  get_active_dynamic_ui_settings: "public storefront UI settings",
  get_active_marketing_trackers: "public tracking ids used by the storefront",
};

const PENDING_LOCKDOWN = [
  "upsert_agent_learning",
  "get_agent_memory_context",
  "run_stock_sync_cron",
  "log_security_event",
  "run_blog_generation_cron",
  "run_fx_rates_sync_cron",
  "run_seo_scan_cron",
  "run_zero_trust_scan_cron",
  "get_user_roles",
];

function readSql(dir: string): { file: string; sql: string }[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((file) => ({ file, sql: readFileSync(resolve(dir, file), "utf8") }));
}

const migrations = readSql(resolve(ROOT, "migrations"));
const proposed = readSql(resolve(ROOT, "proposed"));

function latestDefinitions() {
  const defs = new Map<string, { head: string; body: string }>();
  const re =
    /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+public\.(\w+)\s*\((.*?)\)\s*(.*?)(\$[a-z_]*\$)(.*?)\4/gis;
  for (const { sql } of migrations) {
    for (const m of sql.matchAll(re)) defs.set(m[1], { head: m[3], body: m[5] });
  }
  return defs;
}

function revokedFromAnon(name: string): boolean {
  const re = new RegExp(
    `REVOKE\\s+(?:ALL|EXECUTE)[^;]*?FUNCTION\\s+public\\.${name}\\b[^;]*?\\banon\\b[^;]*;`,
    "is",
  );
  return migrations.some(({ sql }) => re.test(sql));
}

describe("SECURITY DEFINER RPC exposure guard", () => {
  const defs = latestDefinitions();
  const unguarded = [...defs.entries()]
    .filter(([, d]) => /SECURITY\s+DEFINER/i.test(d.head))
    .filter(([, d]) => !/RETURNS\s+trigger/i.test(d.head))
    .filter(
      ([, d]) =>
        !/has_role\s*\(|auth\.uid\(\)|auth\.role\(\)|request\.jwt|service_role|is_admin/i.test(
          d.body,
        ),
    )
    .map(([name]) => name)
    .filter((name) => !revokedFromAnon(name));

  it("finds the definitions (sanity check for the parser)", () => {
    expect(defs.size).toBeGreaterThan(20);
    expect(defs.has("create_order")).toBe(true);
    expect(defs.has("upsert_agent_learning")).toBe(true);
  });

  it("every unguarded, anon-executable SECURITY DEFINER RPC is accounted for", () => {
    const unknown = unguarded.filter(
      (n) => !(n in PUBLIC_BY_DESIGN) && !PENDING_LOCKDOWN.includes(n),
    );
    expect(
      unknown,
      `New SECURITY DEFINER function(s) callable by anyone via /rest/v1/rpc: ${unknown.join(", ")}.\n` +
        `Add an authorisation check inside the function, or REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated ` +
        `and GRANT to service_role (see get_cj_api_key), or document it in PUBLIC_BY_DESIGN.`,
    ).toEqual([]);
  });

  it("the proposed lock-down migration covers every pending function", () => {
    const sql = proposed.map((p) => p.sql).join("\n");
    for (const name of PENDING_LOCKDOWN) expect(sql, name).toContain(name);
  });

  it("PENDING_LOCKDOWN contains no stale names (shrink it once fixed)", () => {
    for (const name of PENDING_LOCKDOWN) {
      const stillOpen = unguarded.includes(name) || !defs.has(name);
      expect(stillOpen, `${name} no longer needs to be pending — remove it`).toBe(true);
    }
  });

  it("the CJ key helpers stay locked to service_role (reference pattern)", () => {
    expect(revokedFromAnon("get_cj_api_key")).toBe(true);
    expect(revokedFromAnon("set_cj_api_key")).toBe(true);
  });

  it("public-by-design entries are real functions", () => {
    for (const name of Object.keys(PUBLIC_BY_DESIGN)) expect(defs.has(name), name).toBe(true);
  });
});
