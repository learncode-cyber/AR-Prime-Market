/**
 * Common contract for every product-intelligence agent.
 *
 * An agent is a PURE function of its input plus an injected `DataSource`. It never talks to the
 * network or the database itself, so it can be unit-tested and so every external dependency is
 * explicit. An agent returns a result that always carries:
 *   - `status`:  ok | partial | insufficient_data | blocked | error
 *   - `evidence`: the concrete facts it used (source, timestamp, value) — never invented
 *   - `missing`:  the inputs it did not have
 *   - `requiresApproval`: true whenever the result could trigger money or a public change
 */
export type AgentStatus = "ok" | "partial" | "insufficient_data" | "blocked" | "error";

export interface EvidenceItem {
  source: string; // e.g. "cj_catalog", "fx_rates", "manual_input"
  field: string; // e.g. "supplierCost"
  value: string | number | boolean | null;
  observedAt: string | null; // ISO timestamp of the observation, null if unknown
}

export interface AgentResult<T> {
  agent: string;
  status: AgentStatus;
  output: T | null;
  evidence: EvidenceItem[];
  missing: string[];
  warnings: string[];
  requiresApproval: boolean;
  /** true for SIMULATED data (Paper Commerce); a result must never be shown as a real order */
  simulated: boolean;
}

/** Read-only access to external facts. Implementations decide what is live and what is mocked. */
export interface DataSource {
  /** Returns `null` when the fact is not available — never a guessed default. */
  get(
    key: string,
    productId: string,
  ): Promise<{ value: unknown; observedAt: string | null; source: string } | null>;
}

export interface Agent<I, O> {
  name: string;
  /** Tasks this agent is allowed to do (used by the orchestrator's permission check). */
  capabilities: readonly string[];
  /** true if the output can lead to money being spent or a public change. */
  sensitive: boolean;
  run(input: I, data: DataSource): Promise<AgentResult<O>>;
}

export function evidenceFrom(
  source: string,
  field: string,
  value: unknown,
  observedAt: string | null,
): EvidenceItem {
  const v =
    typeof value === "number" || typeof value === "string" || typeof value === "boolean"
      ? value
      : value == null
        ? null
        : String(value);
  return { source, field, value: v, observedAt };
}

export function nullSource(): DataSource {
  return { get: async () => null };
}
