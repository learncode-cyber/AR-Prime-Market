import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { executeAgentActionInternal, type AgentActionType } from "@/lib/agent-executor.server";
import { runAgentTick, type DueTask, type TickDb } from "@/lib/agent-tick-core";
import { withGateway } from "@/lib/gateway";

// Runs every minute via pg_cron. Picks up scheduled agent_tasks
// whose scheduled_at <= now() and executes them.
// Each task is CLAIMED (optimistic compare-and-set + lease) before it runs, so overlapping
// ticks cannot execute the same task twice — see src/lib/agent-tick-core.ts.
// Migrated to the API Gateway (Module 2) — see docs/architecture/API_GATEWAY.md.
const db: TickDb = {
  async selectDue(nowIso, limit) {
    const { data } = await supabaseAdmin
      .from("agent_tasks")
      .select("id, task_type, payload, attempts")
      .eq("status", "scheduled")
      .lte("scheduled_at", nowIso)
      .order("scheduled_at", { ascending: true })
      .limit(limit);
    return (data ?? []) as DueTask[];
  },
  async claim(task, leaseUntilIso) {
    let q = supabaseAdmin
      .from("agent_tasks")
      .update({ attempts: (task.attempts ?? 0) + 1, scheduled_at: leaseUntilIso } as never)
      .eq("id", task.id)
      .eq("status", "scheduled");
    q = task.attempts == null ? q.is("attempts", null) : q.eq("attempts", task.attempts);
    const { data, error } = await q.select("id");
    return !error && (data?.length ?? 0) === 1;
  },
  async complete(id, message, nowIso) {
    await supabaseAdmin
      .from("agent_tasks")
      .update({
        status: "completed",
        executed_at: nowIso,
        result: { decision: "scheduled", message },
      } as never)
      .eq("id", id);
  },
  async fail(id, attempts, error, nextAtIso) {
    await supabaseAdmin
      .from("agent_tasks")
      .update({
        status: nextAtIso ? "scheduled" : "failed",
        attempts,
        last_error: error,
        scheduled_at: nextAtIso,
      } as never)
      .eq("id", id);
  },
};

export const Route = createFileRoute("/api/public/cron/agent-tick")({
  server: {
    handlers: {
      POST: withGateway({ routeName: "cron.agent-tick", auth: "cron" }, async () => {
        const results = await runAgentTick(db, (type, payload) =>
          executeAgentActionInternal(type as AgentActionType, payload),
        );
        return new Response(JSON.stringify({ processed: results.length, results }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    },
  },
});
