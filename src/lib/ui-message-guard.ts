import type { UIMessage } from "ai";

/**
 * The browser sends the whole conversation to public AI endpoints, so it is untrusted input.
 * Without this, a client can inject `system` turns (override the assistant's instructions),
 * forge tool results (e.g. a fake product at a fake price that the model then repeats as fact)
 * or send an unbounded transcript (LLM cost).
 *
 * Keeps only user/assistant TEXT parts, bounded in number and size, and requires the final turn
 * to be from the user. Returns null when nothing usable remains.
 */
export const MAX_UI_MESSAGES = 20;
export const MAX_UI_TEXT_CHARS = 2000;

export function sanitizeUiMessages(raw: unknown): UIMessage[] | null {
  if (!Array.isArray(raw)) return null;
  const out: UIMessage[] = [];
  raw.forEach((m, i) => {
    if (!m || typeof m !== "object") return;
    const { id, role, parts } = m as { id?: unknown; role?: unknown; parts?: unknown };
    if ((role !== "user" && role !== "assistant") || !Array.isArray(parts)) return;
    const textParts = parts.flatMap((p) => {
      if (!p || typeof p !== "object") return [];
      const { type, text } = p as { type?: unknown; text?: unknown };
      if (type !== "text" || typeof text !== "string") return [];
      const t = text.trim().slice(0, MAX_UI_TEXT_CHARS);
      return t ? [{ type: "text" as const, text: t }] : [];
    });
    if (textParts.length === 0) return;
    out.push({
      id: typeof id === "string" && id.length > 0 && id.length <= 100 ? id : `msg-${i}`,
      role,
      parts: textParts,
    });
  });
  const recent = out.slice(-MAX_UI_MESSAGES);
  if (recent.length === 0 || recent[recent.length - 1].role !== "user") return null;
  return recent;
}
