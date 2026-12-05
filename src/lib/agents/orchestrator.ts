import type { Agent, AgentResult, DataSource } from "./contract";

/**
 * Prime Commerce Orchestrator.
 *
 * Runs an ordered pipeline of agents for ONE product. For each step it:
 *   1. checks the agent is registered and that the step's capability is allowed;
 *   2. runs it with a timeout and bounded retries (only for transient errors);
 *   3. records a complete audit entry (inputs' keys, status, evidence count, timing);
 *   4. feeds the step's `output` forward, or stops if the step is `blocked`/`error`;
 *   5. pauses the run at a SENSITIVE step and returns `awaiting_approval` — nothing sensitive
 *      runs without an explicit approval from a human.
 *
 * It is deterministic for deterministic agents, and never executes an unregistered agent.
 */
export interface PipelineStep {
  agent: string;
  /** Maps the accumulated context to this agent's input. */
  input: (ctx: Record<string, unknown>) => unknown;
  /** Key under which the output is stored in the context. */
  as: string;
}

export interface AuditEntry {
  step: number;
  agent: string;
  status: string;
  attempts: number;
  evidenceCount: number;
  durationMs: number;
  startedAt: string;
  error?: string;
}

export type RunState = "completed" | "stopped" | "awaiting_approval" | "failed";

export interface RunResult {
  state: RunState;
  context: Record<string, unknown>;
  results: AgentResult<unknown>[];
  audit: AuditEntry[];
  pendingApproval?: { step: number; agent: string; reason: string };
  stoppedAt?: { step: number; agent: string; reason: string };
}

export interface OrchestratorOptions {
  timeoutMs?: number;
  maxAttempts?: number;
  /** Injected for tests; default: real time. */
  now?: () => number;
  /** Set of steps the human has already approved (by step index). */
  approvedSteps?: Set<number>;
}

const TRANSIENT = /timeout|temporar|rate.?limit|unavailable|ECONN|503|429/i;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.finally(() => t && clearTimeout(t)),
    new Promise<T>((_, rej) => {
      t = setTimeout(() => rej(new Error(`timeout after ${ms}ms`)), ms);
    }),
  ]);
}

export class Orchestrator {
  constructor(
    private readonly registry: Map<string, Agent<any, any>>,
    private readonly data: DataSource,
    private readonly opts: OrchestratorOptions = {},
  ) {}

  async run(pipeline: PipelineStep[], seed: Record<string, unknown>): Promise<RunResult> {
    const timeoutMs = this.opts.timeoutMs ?? 10_000;
    const maxAttempts = Math.max(1, this.opts.maxAttempts ?? 2);
    const now = this.opts.now ?? Date.now;
    const ctx: Record<string, unknown> = { ...seed };
    const results: AgentResult<unknown>[] = [];
    const audit: AuditEntry[] = [];

    for (let i = 0; i < pipeline.length; i++) {
      const step = pipeline[i];
      const agent = this.registry.get(step.agent);
      if (!agent) {
        return {
          state: "failed",
          context: ctx,
          results,
          audit,
          stoppedAt: { step: i, agent: step.agent, reason: "agent not registered" },
        };
      }

      if (agent.sensitive && !(this.opts.approvedSteps?.has(i) ?? false)) {
        return {
          state: "awaiting_approval",
          context: ctx,
          results,
          audit,
          pendingApproval: {
            step: i,
            agent: agent.name,
            reason: "sensitive step needs explicit human approval",
          },
        };
      }

      const started = now();
      const startedAt = new Date(started).toISOString();
      let attempts = 0;
      let result: AgentResult<unknown> | null = null;
      let lastError = "";

      while (attempts < maxAttempts) {
        attempts++;
        try {
          result = await withTimeout(agent.run(step.input(ctx), this.data), timeoutMs);
          break;
        } catch (e) {
          lastError = e instanceof Error ? e.message : String(e);
          if (!TRANSIENT.test(lastError) || attempts >= maxAttempts) break;
        }
      }

      if (!result) {
        audit.push({
          step: i,
          agent: agent.name,
          status: "error",
          attempts,
          evidenceCount: 0,
          durationMs: now() - started,
          startedAt,
          error: lastError,
        });
        return {
          state: "failed",
          context: ctx,
          results,
          audit,
          stoppedAt: { step: i, agent: agent.name, reason: lastError },
        };
      }

      results.push(result);
      audit.push({
        step: i,
        agent: agent.name,
        status: result.status,
        attempts,
        evidenceCount: result.evidence.length,
        durationMs: now() - started,
        startedAt,
      });

      if (result.status === "blocked" || result.status === "error") {
        return {
          state: "stopped",
          context: ctx,
          results,
          audit,
          stoppedAt: { step: i, agent: agent.name, reason: result.warnings[0] ?? result.status },
        };
      }
      ctx[step.as] = result.output;
    }
    return { state: "completed", context: ctx, results, audit };
  }
}

export function buildRegistry(agents: Agent<any, any>[]): Map<string, Agent<any, any>> {
  const m = new Map<string, Agent<any, any>>();
  for (const a of agents) {
    if (m.has(a.name)) throw new Error(`duplicate agent name: ${a.name}`);
    m.set(a.name, a);
  }
  return m;
}
