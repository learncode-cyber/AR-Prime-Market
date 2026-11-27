/**
 * Core of the per-minute agent task runner (src/routes/api/public/cron/agent-tick.ts).
 * Kept free of I/O imports so the concurrency behaviour can be unit-tested.
 *
 * Problem this solves: the old loop did SELECT due tasks -> execute -> UPDATE with no claim.
 * pg_cron fires every minute; if a tick takes longer than that (25 tasks x email/API calls),
 * the next tick selected the SAME rows and ran them again (duplicate emails, price changes,
 * campaigns). Now every task is claimed first with an optimistic compare-and-set that also
 * moves `scheduled_at` into the future (a lease), so only one tick can win a task, and a
 * crashed worker's task becomes visible again only after the lease expires.
 */
export const MAX_ATTEMPTS = 3;
export const LEASE_MS = 10 * 60_000;
export const RETRY_DELAY_MS = 5 * 60_000;
export const BATCH_SIZE = 25;

export interface DueTask {
  id: string;
  task_type: string;
  payload: unknown;
  attempts: number | null;
}

export interface TickDb {
  /** status = 'scheduled' AND scheduled_at <= now, oldest first. */
  selectDue(nowIso: string, limit: number): Promise<DueTask[]>;
  /**
   * Atomically take the task: succeeds only if the row is still 'scheduled' with the same
   * `attempts` value we read; then sets attempts+1 and scheduled_at = leaseUntil.
   * Returns true only for the single caller that won.
   */
  claim(task: DueTask, leaseUntilIso: string): Promise<boolean>;
  complete(id: string, message: string, nowIso: string): Promise<void>;
  /** nextAtIso = null means permanently failed. */
  fail(id: string, attempts: number, error: string, nextAtIso: string | null): Promise<void>;
}

export interface TickResult {
  id: string;
  ok: boolean;
  message: string;
  skipped?: boolean;
}

export async function runAgentTick(
  db: TickDb,
  execute: (type: string, payload: Record<string, unknown>) => Promise<string>,
  now: () => number = Date.now,
): Promise<TickResult[]> {
  const results: TickResult[] = [];
  const due = await db.selectDue(new Date(now()).toISOString(), BATCH_SIZE);

  for (const t of due) {
    const won = await db.claim(t, new Date(now() + LEASE_MS).toISOString());
    if (!won) {
      results.push({ id: t.id, ok: true, skipped: true, message: "claimed by another tick" });
      continue;
    }
    const attempts = (t.attempts ?? 0) + 1;

    // A worker that crashed/timed out mid-task leaves attempts incremented but the row
    // 'scheduled'; stop re-running it forever.
    if (attempts > MAX_ATTEMPTS) {
      const msg = "exceeded max attempts (worker crashed or timed out while running this task)";
      await db.fail(t.id, attempts, msg, null);
      results.push({ id: t.id, ok: false, message: msg });
      continue;
    }

    try {
      const msg = await execute(t.task_type, (t.payload as Record<string, unknown>) ?? {});
      await db.complete(t.id, msg, new Date(now()).toISOString());
      results.push({ id: t.id, ok: true, message: msg });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const permanent = attempts >= MAX_ATTEMPTS;
      await db.fail(
        t.id,
        attempts,
        message,
        permanent ? null : new Date(now() + RETRY_DELAY_MS).toISOString(),
      );
      results.push({ id: t.id, ok: false, message });
    }
  }
  return results;
}
