import { describe, it, expect } from "vitest";
import {
  runAgentTick,
  MAX_ATTEMPTS,
  LEASE_MS,
  RETRY_DELAY_MS,
  type DueTask,
  type TickDb,
} from "@/lib/agent-tick-core";

type Row = {
  id: string;
  task_type: string;
  payload: unknown;
  status: string;
  scheduled_at: number | null;
  attempts: number | null;
  last_error?: string;
  result?: string;
};

/** In-memory table whose claim() is a true compare-and-set, like the SQL UPDATE ... WHERE. */
function makeDb(rows: Row[], clock: { now: number }): TickDb & { rows: Row[] } {
  return {
    rows,
    async selectDue(nowIso, limit) {
      const now = Date.parse(nowIso);
      await Promise.resolve();
      return rows
        .filter((r) => r.status === "scheduled" && r.scheduled_at !== null && r.scheduled_at <= now)
        .sort((a, b) => a.scheduled_at! - b.scheduled_at!)
        .slice(0, limit)
        .map((r): DueTask => ({
          id: r.id,
          task_type: r.task_type,
          payload: r.payload,
          attempts: r.attempts,
        }));
    },
    async claim(task, leaseUntilIso) {
      await Promise.resolve();
      const r = rows.find((x) => x.id === task.id);
      if (!r || r.status !== "scheduled" || r.attempts !== task.attempts) return false;
      r.attempts = (task.attempts ?? 0) + 1;
      r.scheduled_at = Date.parse(leaseUntilIso);
      return true;
    },
    async complete(id, message) {
      const r = rows.find((x) => x.id === id)!;
      r.status = "completed";
      r.result = message;
    },
    async fail(id, attempts, error, nextAtIso) {
      const r = rows.find((x) => x.id === id)!;
      r.attempts = attempts;
      r.last_error = error;
      r.status = nextAtIso ? "scheduled" : "failed";
      r.scheduled_at = nextAtIso ? Date.parse(nextAtIso) : null;
    },
  };
}

const mk = (n: number, now: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `t${i}`,
    task_type: "send_marketing_email",
    payload: { i },
    status: "scheduled",
    scheduled_at: now - 1000,
    attempts: 0,
  }));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("runAgentTick — concurrency (regression for duplicate execution)", () => {
  it("two overlapping ticks execute every task exactly once", async () => {
    const clock = { now: Date.now() };
    const db = makeDb(mk(10, clock.now), clock);
    const runs: Record<string, number> = {};
    const execute = async (_t: string, p: Record<string, unknown>) => {
      await sleep(5); // slow action (email / API call)
      const k = `t${p.i}`;
      runs[k] = (runs[k] ?? 0) + 1;
      return "ok";
    };
    const [a, b] = await Promise.all([
      runAgentTick(db, execute, () => clock.now),
      runAgentTick(db, execute, () => clock.now),
    ]);
    expect(Object.keys(runs)).toHaveLength(10);
    expect(Object.values(runs).every((n) => n === 1)).toBe(true);
    expect(db.rows.every((r) => r.status === "completed")).toBe(true);
    // the losers report "claimed by another tick" instead of running
    expect([...a, ...b].filter((r) => r.skipped).length).toBeGreaterThan(0);
  });

  it("eight simultaneous ticks still execute each task exactly once", async () => {
    const clock = { now: Date.now() };
    const db = makeDb(mk(25, clock.now), clock);
    const runs: Record<string, number> = {};
    const execute = async (_t: string, p: Record<string, unknown>) => {
      await sleep(1);
      runs[`t${p.i}`] = (runs[`t${p.i}`] ?? 0) + 1;
      return "ok";
    };
    await Promise.all(Array.from({ length: 8 }, () => runAgentTick(db, execute, () => clock.now)));
    expect(Object.values(runs).every((n) => n === 1)).toBe(true);
    expect(Object.keys(runs)).toHaveLength(25);
  });

  it("a task that is already leased is invisible to the next tick", async () => {
    const clock = { now: Date.now() };
    const db = makeDb(mk(1, clock.now), clock);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let count = 0;
    const slow = async () => {
      count++;
      await gate;
      return "done";
    };
    const first = runAgentTick(db, slow, () => clock.now);
    await sleep(5);
    expect(await runAgentTick(db, slow, () => clock.now)).toEqual([]); // nothing due while leased
    release();
    await first;
    expect(count).toBe(1);
  });
});

describe("runAgentTick — failures, retries, crashes", () => {
  it("retries a failing task after 5 minutes and fails it permanently after 3 attempts", async () => {
    const clock = { now: Date.now() };
    const db = makeDb(mk(1, clock.now), clock);
    const boom = async () => {
      throw new Error("supplier api down");
    };
    await runAgentTick(db, boom, () => clock.now);
    expect(db.rows[0]).toMatchObject({
      status: "scheduled",
      attempts: 1,
      last_error: "supplier api down",
    });
    expect(db.rows[0].scheduled_at).toBe(clock.now + RETRY_DELAY_MS);

    expect(await runAgentTick(db, boom, () => clock.now)).toEqual([]); // not due yet
    clock.now += RETRY_DELAY_MS + 1;
    await runAgentTick(db, boom, () => clock.now);
    expect(db.rows[0]).toMatchObject({ status: "scheduled", attempts: 2 });
    clock.now += RETRY_DELAY_MS + 1;
    await runAgentTick(db, boom, () => clock.now);
    expect(db.rows[0]).toMatchObject({
      status: "failed",
      attempts: MAX_ATTEMPTS,
      scheduled_at: null,
    });
    clock.now += 10 * RETRY_DELAY_MS;
    expect(await runAgentTick(db, boom, () => clock.now)).toEqual([]); // never picked up again
  });

  it("recovers a task whose worker crashed, but only after the lease expires", async () => {
    const clock = { now: Date.now() };
    const db = makeDb(mk(1, clock.now), clock);
    // simulate a crash: claim succeeded, process died before complete()/fail()
    const [t] = await db.selectDue(new Date(clock.now).toISOString(), 5);
    await db.claim(t, new Date(clock.now + LEASE_MS).toISOString());
    expect(db.rows[0]).toMatchObject({ status: "scheduled", attempts: 1 });
    expect(
      await runAgentTick(
        db,
        async () => "ok",
        () => clock.now + 1000,
      ),
    ).toEqual([]); // still leased
    clock.now += LEASE_MS + 1;
    const r = await runAgentTick(
      db,
      async () => "ok",
      () => clock.now,
    );
    expect(r).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ status: "completed" });
  });

  it("a task that keeps crashing workers is failed instead of re-running forever", async () => {
    const clock = { now: Date.now() };
    const rows = mk(1, clock.now);
    rows[0].attempts = MAX_ATTEMPTS; // already claimed 3 times, never finished
    const db = makeDb(rows, clock);
    let ran = 0;
    const res = await runAgentTick(
      db,
      async () => (ran++, "ok"),
      () => clock.now,
    );
    expect(ran).toBe(0);
    expect(res[0].ok).toBe(false);
    expect(db.rows[0].status).toBe("failed");
    expect(db.rows[0].last_error).toMatch(/exceeded max attempts/);
  });

  it("handles attempts = null (legacy rows) and passes payloads through", async () => {
    const clock = { now: Date.now() };
    const rows = mk(1, clock.now);
    rows[0].attempts = null;
    const db = makeDb(rows, clock);
    let seen: unknown;
    await runAgentTick(
      db,
      async (_t, p) => ((seen = p), "ok"),
      () => clock.now,
    );
    expect(seen).toEqual({ i: 0 });
    expect(db.rows[0]).toMatchObject({ status: "completed", attempts: 1 });
  });

  it("processes at most 25 tasks per tick, oldest first", async () => {
    const clock = { now: Date.now() };
    const rows = mk(40, clock.now);
    rows.forEach((r, i) => (r.scheduled_at = clock.now - 100_000 + i));
    const db = makeDb(rows, clock);
    const order: string[] = [];
    await runAgentTick(
      db,
      async (_t, p) => (order.push(`t${p.i}`), "ok"),
      () => clock.now,
    );
    expect(order).toHaveLength(25);
    expect(order[0]).toBe("t0");
    expect(order[24]).toBe("t24");
    expect(db.rows.filter((r) => r.status === "scheduled")).toHaveLength(15);
  });

  it("a successful task keeps its result message", async () => {
    const clock = { now: Date.now() };
    const db = makeDb(mk(1, clock.now), clock);
    await runAgentTick(
      db,
      async () => "Coupon created",
      () => clock.now,
    );
    expect(db.rows[0].result).toBe("Coupon created");
  });
});
