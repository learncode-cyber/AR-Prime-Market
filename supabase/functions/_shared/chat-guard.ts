// Guards for the anonymous support chat endpoint. Pure TypeScript (no Deno/Node APIs)
// so it is shared by the edge function and the Vitest suite.

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export const MAX_MESSAGES = 20;
export const MAX_CONTENT_CHARS = 2000;

/**
 * The browser sends the conversation. Never trust it: keep only user/assistant text
 * messages (a client must not be able to inject `system` or `tool` turns or forged
 * tool results), cap the count and the length (LLM cost), and require that the
 * final turn is from the user. Returns null when nothing usable remains.
 */
export function sanitizeChatMessages(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw)) return null;
  const cleaned: ChatMessage[] = [];
  for (const m of raw) {
    if (!m || typeof m !== "object") continue;
    const { role, content } = m as { role?: unknown; content?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") continue;
    const text = content.trim().slice(0, MAX_CONTENT_CHARS);
    if (text) cleaned.push({ role, content: text });
  }
  const recent = cleaned.slice(-MAX_MESSAGES);
  if (recent.length === 0 || recent[recent.length - 1].role !== "user") return null;
  return recent;
}

/** Case-insensitive, whitespace-trimmed email equality. Empty values never match. */
export function emailsMatch(a: unknown, b: unknown): boolean {
  const x = typeof a === "string" ? a.trim().toLowerCase() : "";
  const y = typeof b === "string" ? b.trim().toLowerCase() : "";
  return x.length > 0 && x === y;
}

/**
 * Per-key sliding-window limiter. In an edge function this lives in one isolate's
 * memory, so it blunts casual abuse but is NOT a distributed limit.
 */
export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>();
  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly maxKeys = 5000,
  ) {}

  allow(key: string, now: number = Date.now()): boolean {
    const from = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((t) => t > from);
    if (recent.length >= this.max) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > this.maxKeys) {
      for (const [k, v] of this.hits) {
        if (v.every((t) => t <= from)) this.hits.delete(k);
      }
    }
    return true;
  }
}

/** First client IP from standard proxy headers, else "unknown". */
export function clientKey(headers: { get(name: string): string | null }): string {
  const fwd = headers.get("cf-connecting-ip") || headers.get("x-forwarded-for") || "";
  return fwd.split(",")[0].trim() || "unknown";
}
