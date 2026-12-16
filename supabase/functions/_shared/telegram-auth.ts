// Authorization helpers for the Telegram webhook. Pure TypeScript (no Deno/Node APIs).
import { timingSafeEqualStr } from "./safe-compare.ts";

export type WebhookSecretCheck = "ok" | "not_configured" | "bad";

/**
 * Telegram's X-Telegram-Bot-Api-Secret-Token is the ONLY proof that a POST really comes
 * from Telegram; `message.from.id` is taken from the (forgeable) body and is trusted
 * solely because of this check. So a missing secret must fail CLOSED, never skip the check.
 */
export function checkWebhookSecret(
  configured: string,
  provided: string | null,
): WebhookSecretCheck {
  if (!configured) return "not_configured";
  return timingSafeEqualStr(provided ?? "", configured) ? "ok" : "bad";
}

/** Allowlist check that fails closed: an empty allowlist authorises nobody. */
export function isAllowedAdmin(
  allowedIds: string[],
  userId: string | number | null | undefined,
): boolean {
  if (allowedIds.length === 0) return false;
  const id = String(userId ?? "").trim();
  return id.length > 0 && allowedIds.includes(id);
}
