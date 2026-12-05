/**
 * Sanity limits for actions executed by AI agents (agent-executor.server.ts).
 *
 * The brain / Telegram bot / chat propose actions as free-form JSON produced by an LLM, and the
 * executor used to apply them verbatim: a negative or 0.01 price, a 100% coupon or a $1,000,000
 * daily ad budget would go straight into the database. A human approves most actions, but the
 * approval screen shows only a summary — these checks are the deterministic last line of defence.
 *
 * They reject NONSENSE, not strategy: the numbers are deliberately wide. Tune them in one place.
 */
export const LIMITS = {
  PRICE_MAX_USD: 100_000,
  COUPON_PERCENT_MAX: 90,
  COUPON_FIXED_MAX: 10_000,
  AD_DAILY_BUDGET_MIN: 1,
  AD_DAILY_BUDGET_MAX: 500,
  SUBJECT_MAX: 200,
  SCHEDULE_MAX_DAYS: 365,
} as const;

export const KNOWN_ACTIONS = [
  "create_ad_campaign",
  "pause_campaign",
  "import_researched_product",
  "update_product_price",
  "create_coupon",
  "send_email_blast",
  "send_marketing_email",
  "send_push_notification",
  "schedule_task",
  "flash_sale",
  "low_stock_report",
  "sales_report",
  "roas_report",
  "research_products",
] as const;

export type ValidationResult = { ok: true } | { ok: false; error: string };
const bad = (error: string): ValidationResult => ({ ok: false, error });
const GOOD: ValidationResult = { ok: true };

const num = (v: unknown): number => (typeof v === "string" && v.trim() === "" ? NaN : Number(v));
const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

export function validateAgentAction(
  action: string,
  payload: Record<string, unknown>,
  now: number = Date.now(),
): ValidationResult {
  if (!(KNOWN_ACTIONS as readonly string[]).includes(action))
    return bad(`unknown action "${action}"`);
  const p = payload ?? {};

  switch (action) {
    case "update_product_price": {
      const price = num(p.new_price_usd ?? p.new_price);
      if (!Number.isFinite(price) || price <= 0) return bad("new price must be a positive number");
      if (price > LIMITS.PRICE_MAX_USD) return bad(`new price exceeds ${LIMITS.PRICE_MAX_USD}`);
      if (!str(p.product_id ?? p.product_title)) return bad("product_id or product_title required");
      return GOOD;
    }
    case "create_coupon": {
      const type = str(p.discount_type ?? "percentage");
      const value = num(p.discount_value ?? 10);
      if (type !== "percentage" && type !== "fixed")
        return bad('discount_type must be "percentage" or "fixed"');
      if (!Number.isFinite(value) || value <= 0) return bad("discount_value must be positive");
      if (type === "percentage" && value > LIMITS.COUPON_PERCENT_MAX)
        return bad(`percentage discount above ${LIMITS.COUPON_PERCENT_MAX}% is not allowed`);
      if (type === "fixed" && value > LIMITS.COUPON_FIXED_MAX)
        return bad(`fixed discount above ${LIMITS.COUPON_FIXED_MAX} is not allowed`);
      if (p.code != null && !/^[A-Za-z0-9_-]{3,32}$/.test(str(p.code)))
        return bad("coupon code must be 3-32 letters/digits/-/_");
      if (p.min_order_amount != null && !(num(p.min_order_amount) >= 0))
        return bad("min_order_amount must be >= 0");
      if (p.expires_at != null && Number.isNaN(Date.parse(str(p.expires_at))))
        return bad("expires_at is not a valid date");
      return GOOD;
    }
    case "create_ad_campaign": {
      const b = num(p.daily_budget ?? 10);
      if (!Number.isFinite(b) || b < LIMITS.AD_DAILY_BUDGET_MIN || b > LIMITS.AD_DAILY_BUDGET_MAX)
        return bad(
          `daily_budget must be between ${LIMITS.AD_DAILY_BUDGET_MIN} and ${LIMITS.AD_DAILY_BUDGET_MAX}`,
        );
      return GOOD;
    }
    case "pause_campaign": {
      const ident = str(p.campaign_id ?? p.campaign_name);
      if (!ident || ident.length > 120) return bad("campaign_id or campaign_name required");
      return GOOD;
    }
    case "send_email_blast":
    case "send_marketing_email":
    case "send_push_notification": {
      const subject = str(p.subject ?? p.title);
      if (action !== "send_push_notification" && subject.length > LIMITS.SUBJECT_MAX)
        return bad("subject too long");
      if (action === "send_push_notification" && !str(p.body ?? p.message))
        return bad("body required");
      return GOOD;
    }
    case "schedule_task": {
      const when = Date.parse(str(p.scheduled_at));
      if (Number.isNaN(when)) return bad("scheduled_at must be an ISO timestamp");
      if (when < now - 60_000) return bad("scheduled_at is in the past");
      if (when > now + LIMITS.SCHEDULE_MAX_DAYS * 86_400_000)
        return bad("scheduled_at is too far in the future");
      const inner = str(p.action_type);
      if (inner === "schedule_task") return bad("a scheduled task cannot schedule another task");
      if (!(KNOWN_ACTIONS as readonly string[]).includes(inner))
        return bad(`unknown inner action "${inner}"`);
      // The inner action runs later with no further review, so it must pass the same checks now.
      return validateAgentAction(inner, (p.inner_payload as Record<string, unknown>) ?? {}, now);
    }
    default:
      return GOOD;
  }
}
