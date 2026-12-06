// Deterministic guards against indirect prompt injection for LLM agents that can call tools.
// Pure TypeScript (no Deno/Node APIs).
//
// Threat: tool results contain text written by anonymous third parties (customer names, order
// notes, product titles). A model may treat that text as an instruction and call a state-changing
// tool (pause a campaign, memorise a "CEO directive" that is later injected into every agent's
// system prompt). These helpers make the decision in CODE rather than trusting the model:
//   * state-changing content must be traceable to what the admin actually typed;
//   * tool output is shortened / stripped before it goes back to the model.

// \p{M} is required: Indic scripts (Bangla, Hindi, ...) write vowel signs, virama and nukta as
// combining marks, so \p{L} alone would split every Bangla word in the middle.
const TOKEN_RE = /[\p{L}\p{M}\p{N}]+/gu;

/** Lower-cased words of length >= 3 (letters/digits in any script, e.g. Bangla). */
export function significantTokens(s: unknown): string[] {
  if (typeof s !== "string") return [];
  return (s.toLowerCase().match(TOKEN_RE) ?? []).filter((t) => [...t].length >= 3);
}

/**
 * True when at least `threshold` (default 50%) of the candidate's significant tokens occur in
 * the admin's own messages. An empty candidate is never grounded.
 */
export function isGrounded(candidate: unknown, adminTexts: string[], threshold = 0.5): boolean {
  const cand = significantTokens(candidate);
  if (cand.length === 0) return false;
  const known = new Set(adminTexts.flatMap((t) => significantTokens(t)));
  let hit = 0;
  for (const t of cand) if (known.has(t)) hit++;
  return hit / cand.length >= threshold;
}

const PAUSE_INTENT =
  /\b(pause|paused|stop|halt|disable|turn\s*off|shut\s*off|switch\s*off|deactivate)\b|বন্ধ|থামা|থামান|থামাও|পজ|স্টপ|অফ\s*কর/i;

/** Did the admin themselves ask to pause/stop something? */
export function hasPauseIntent(adminTexts: string[]): boolean {
  return adminTexts.some((t) => typeof t === "string" && PAUSE_INTENT.test(t));
}

export const isUuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// eslint-disable-next-line no-control-regex -- intentionally matches control characters to strip them
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g;

/** Strip control characters / newlines, collapse whitespace, cap length. */
export function cleanUntrustedText(s: string, max = 80): string {
  const t = s.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  return [...t].length > max ? [...t].slice(0, max).join("") + "…" : t;
}

/** Deep copy of a tool result with every string cleaned and bounded (depth/size limited). */
export function sanitizeToolResult(value: unknown, depth = 0): unknown {
  if (depth > 6) return null;
  if (typeof value === "string") return cleanUntrustedText(value);
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeToolResult(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>).slice(0, 40)) {
      out[k] = sanitizeToolResult(v, depth + 1);
    }
    return out;
  }
  return value;
}

export type WriteDecision = { allow: true } | { allow: false; error: string; hint: string };

/** One state-changing tool call per admin message. */
export function takeWriteSlot(state: { writes: number }): WriteDecision {
  if (state.writes >= 1) {
    return {
      allow: false,
      error: "one_change_per_message",
      hint: "Only one state-changing action is allowed per message. Ask the CEO to confirm the next one separately.",
    };
  }
  state.writes++;
  return { allow: true };
}
