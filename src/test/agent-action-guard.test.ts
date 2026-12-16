import { describe, it, expect } from "vitest";
import { validateAgentAction as v, LIMITS, KNOWN_ACTIONS } from "@/lib/agent-action-guard";

const NOW = Date.parse("2026-10-25T00:00:00Z");
const day = 86_400_000;

describe("update_product_price", () => {
  it("accepts a normal price (either key)", () => {
    expect(v("update_product_price", { product_id: "p1", new_price_usd: 24.99 }).ok).toBe(true);
    expect(v("update_product_price", { product_title: "Mug", new_price: "12.5" }).ok).toBe(true);
  });
  it.each([0, -5, NaN, "abc", "", null, Infinity, LIMITS.PRICE_MAX_USD + 1])(
    "rejects price %j",
    (price) => {
      expect(v("update_product_price", { product_id: "p1", new_price_usd: price }).ok).toBe(false);
    },
  );
  it("requires a product", () => {
    expect(v("update_product_price", { new_price_usd: 10 }).ok).toBe(false);
  });
});

describe("create_coupon", () => {
  it("accepts typical coupons", () => {
    expect(
      v("create_coupon", { code: "FLASH30", discount_type: "percentage", discount_value: 30 }).ok,
    ).toBe(true);
    expect(v("create_coupon", { discount_type: "fixed", discount_value: 5 }).ok).toBe(true);
    expect(v("create_coupon", {}).ok).toBe(true); // defaults: 10% generated code
  });
  it("blocks 100%+ and absurd discounts", () => {
    expect(v("create_coupon", { discount_type: "percentage", discount_value: 100 }).ok).toBe(false);
    expect(v("create_coupon", { discount_type: "percentage", discount_value: 91 }).ok).toBe(false);
    expect(v("create_coupon", { discount_type: "fixed", discount_value: 1e9 }).ok).toBe(false);
    expect(v("create_coupon", { discount_value: -10 }).ok).toBe(false);
    expect(v("create_coupon", { discount_value: 0 }).ok).toBe(false);
  });
  it("rejects bad type, code, dates, minimums", () => {
    expect(v("create_coupon", { discount_type: "free" }).ok).toBe(false);
    expect(v("create_coupon", { code: "a b!" }).ok).toBe(false);
    expect(v("create_coupon", { code: "X" }).ok).toBe(false);
    expect(v("create_coupon", { expires_at: "not a date" }).ok).toBe(false);
    expect(v("create_coupon", { min_order_amount: -1 }).ok).toBe(false);
  });
});

describe("create_ad_campaign / pause_campaign", () => {
  it("bounds the daily budget", () => {
    expect(v("create_ad_campaign", { daily_budget: 25 }).ok).toBe(true);
    expect(v("create_ad_campaign", {}).ok).toBe(true); // default 10
    for (const b of [0, -1, 0.5, 501, 1e6, NaN, "x"])
      expect(v("create_ad_campaign", { daily_budget: b }).ok, String(b)).toBe(false);
  });
  it("needs a campaign identifier", () => {
    expect(v("pause_campaign", { campaign_id: "abc" }).ok).toBe(true);
    expect(v("pause_campaign", {}).ok).toBe(false);
    expect(v("pause_campaign", { campaign_name: "x".repeat(500) }).ok).toBe(false);
  });
});

describe("messaging", () => {
  it("limits subject length and requires a push body", () => {
    expect(v("send_marketing_email", { subject: "Sale!" }).ok).toBe(true);
    expect(v("send_marketing_email", { subject: "x".repeat(201) }).ok).toBe(false);
    expect(v("send_push_notification", { title: "Hi", body: "Hello" }).ok).toBe(true);
    expect(v("send_push_notification", { title: "Hi" }).ok).toBe(false);
  });
});

describe("schedule_task", () => {
  const at = (ms: number) => new Date(NOW + ms).toISOString();
  it("accepts a future task whose inner action is valid", () => {
    expect(
      v(
        "schedule_task",
        {
          scheduled_at: at(day),
          action_type: "create_coupon",
          inner_payload: { discount_value: 20 },
        },
        NOW,
      ).ok,
    ).toBe(true);
  });
  it("validates the inner action NOW (it runs later with no review)", () => {
    const r = v(
      "schedule_task",
      {
        scheduled_at: at(day),
        action_type: "create_coupon",
        inner_payload: { discount_value: 100 },
      },
      NOW,
    );
    expect(r.ok).toBe(false);
    expect(
      v(
        "schedule_task",
        {
          scheduled_at: at(day),
          action_type: "update_product_price",
          inner_payload: { product_id: "p", new_price_usd: -1 },
        },
        NOW,
      ).ok,
    ).toBe(false);
  });
  it("rejects past, far-future, invalid dates, unknown and recursive inner actions", () => {
    expect(
      v("schedule_task", { scheduled_at: at(-day), action_type: "sales_report" }, NOW).ok,
    ).toBe(false);
    expect(
      v("schedule_task", { scheduled_at: at(400 * day), action_type: "sales_report" }, NOW).ok,
    ).toBe(false);
    expect(v("schedule_task", { scheduled_at: "soon", action_type: "sales_report" }, NOW).ok).toBe(
      false,
    );
    expect(
      v("schedule_task", { scheduled_at: at(day), action_type: "drop_database" }, NOW).ok,
    ).toBe(false);
    expect(
      v("schedule_task", { scheduled_at: at(day), action_type: "schedule_task" }, NOW).ok,
    ).toBe(false);
  });
});

describe("general", () => {
  it("rejects unknown actions and accepts every known action with a minimal safe payload", () => {
    expect(v("delete_everything", {}).ok).toBe(false);
    for (const a of [
      "low_stock_report",
      "sales_report",
      "roas_report",
      "research_products",
      "flash_sale",
      "import_researched_product",
    ]) {
      expect(v(a, {}).ok, a).toBe(true);
    }
    expect(KNOWN_ACTIONS).toHaveLength(14);
  });
  it("tolerates a missing payload", () => {
    expect(v("sales_report", undefined as unknown as Record<string, unknown>).ok).toBe(true);
  });
});
