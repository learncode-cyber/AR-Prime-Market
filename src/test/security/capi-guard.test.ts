import { describe, it, expect } from "vitest";
import {
  isAllowedPublicEvent,
  sanitizeCustomData,
  PUBLIC_EVENTS,
  MAX_VALUE,
} from "../../../supabase/functions/_shared/capi-guard";

describe("isAllowedPublicEvent", () => {
  it("accepts every event the storefront sends", () => {
    for (const e of [
      "PageView",
      "AddToCart",
      "InitiateCheckout",
      "AddPaymentInfo",
      "Purchase",
      "CompletePayment",
      "ViewContent",
      "Search",
      "CompleteRegistration",
    ]) {
      expect(isAllowedPublicEvent(e), e).toBe(true);
    }
  });
  it.each([
    "",
    "purchase",
    "PURCHASE",
    "Custom_Junk",
    "__proto__",
    "Purchase ",
    null,
    undefined,
    5,
    {},
  ])("rejects %j", (e) => {
    expect(isAllowedPublicEvent(e)).toBe(false);
  });
  it("has no duplicates / empty names", () => {
    expect([...PUBLIC_EVENTS].every((e) => e.length > 0)).toBe(true);
  });
});

describe("sanitizeCustomData", () => {
  it("keeps a normal purchase payload", () => {
    expect(
      sanitizeCustomData({
        value: 49.99,
        currency: "usd",
        content_ids: ["p1", 2],
        content_type: "product",
        num_items: 2,
        order_id: "ORD-1",
        contents: [{ id: "p1", quantity: 2, item_price: 24.99 }],
      }),
    ).toEqual({
      value: 49.99,
      currency: "USD",
      content_ids: ["p1", "2"],
      content_type: "product",
      num_items: 2,
      order_id: "ORD-1",
      contents: [{ id: "p1", quantity: 2, item_price: 24.99 }],
    });
  });
  it("drops absurd, negative, NaN and non-numeric values but keeps the rest", () => {
    for (const v of [-1, MAX_VALUE + 1, NaN, Infinity, "abc", null, {}, []]) {
      const out = sanitizeCustomData({ value: v, content_type: "product" });
      expect(out.value, String(v)).toBeUndefined();
      expect(out.content_type).toBe("product");
    }
  });
  it("accepts a numeric-string value", () => {
    expect(sanitizeCustomData({ value: "12.5" }).value).toBe(12.5);
  });
  it("drops invalid currency codes", () => {
    for (const c of ["US", "USDX", "12$", "", 5, null])
      expect(sanitizeCustomData({ currency: c }).currency).toBeUndefined();
  });
  it("drops nested objects, junk keys and prototype tricks", () => {
    const out = sanitizeCustomData({
      nested: { a: 1 },
      list: [1, 2],
      "bad key!": "x",
      __proto__: { polluted: true },
      ok: "yes",
    });
    expect(out).toEqual({ ok: "yes" });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it("bounds sizes: 30 keys, 200-char strings, 50 ids, 50 contents", () => {
    const many: Record<string, unknown> = {};
    for (let i = 0; i < 100; i++) many[`k${i}`] = i;
    expect(Object.keys(sanitizeCustomData(many)).length).toBe(30);
    expect((sanitizeCustomData({ s: "x".repeat(1000) }).s as string).length).toBe(200);
    expect(
      (
        sanitizeCustomData({ content_ids: Array.from({ length: 200 }, (_, i) => `p${i}`) })
          .content_ids as string[]
      ).length,
    ).toBe(50);
    expect(
      (
        sanitizeCustomData({
          contents: Array.from({ length: 200 }, () => ({ id: "a", quantity: 1 })),
        }).contents as unknown[]
      ).length,
    ).toBe(50);
  });
  it("sanitises contents entries", () => {
    expect(
      sanitizeCustomData({
        contents: [{ id: "a", quantity: -5, item_price: 1e12 }, null, "x", { evil: 1 }],
      }).contents,
    ).toEqual([{ id: "a" }]);
  });
  it("returns {} for non-objects", () => {
    for (const v of [null, undefined, "x", 5, [], [1]]) expect(sanitizeCustomData(v)).toEqual({});
  });
});
