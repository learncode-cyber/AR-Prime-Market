import { describe, it, expect } from "vitest";
import { dispatchDecision, codAmountBdt } from "../../../supabase/functions/_shared/dispatch-gate";
import { orderTotalInBdt } from "../../../supabase/functions/_shared/fx-bdt";

describe("dispatchDecision", () => {
  it("allows paid orders for any country/method", () => {
    expect(
      dispatchDecision({
        payment_status: "paid",
        payment_method: "binance",
        shipping_country: "US",
      }).allow,
    ).toBe(true);
    expect(
      dispatchDecision({ payment_status: "PAID", payment_method: "bkash", shipping_country: "BD" })
        .allow,
    ).toBe(true);
  });
  it("allows COD only for Bangladesh", () => {
    expect(
      dispatchDecision({ payment_status: "pending", payment_method: "cod", shipping_country: "BD" })
        .allow,
    ).toBe(true);
    expect(
      dispatchDecision({ payment_status: "pending", payment_method: "cod", shipping_country: "bd" })
        .allow,
    ).toBe(true);
  });
  it("blocks the default-'cod' international order (the revenue leak)", () => {
    for (const c of ["US", "GB", "DE", "AE", "CA", "", null, undefined]) {
      expect(
        dispatchDecision({ payment_status: "pending", payment_method: "cod", shipping_country: c })
          .allow,
        String(c),
      ).toBe(false);
    }
  });
  it("blocks unpaid Binance / bKash orders until payment is confirmed", () => {
    for (const s of ["pending", "processing", null, undefined, ""]) {
      expect(
        dispatchDecision({ payment_status: s, payment_method: "binance", shipping_country: "US" })
          .allow,
        String(s),
      ).toBe(false);
      expect(
        dispatchDecision({ payment_status: s, payment_method: "bkash", shipping_country: "BD" })
          .allow,
        String(s),
      ).toBe(false);
    }
  });
  it("blocks refunded / failed payments even for BD COD", () => {
    expect(
      dispatchDecision({
        payment_status: "refunded",
        payment_method: "cod",
        shipping_country: "BD",
      }).allow,
    ).toBe(false);
    expect(
      dispatchDecision({ payment_status: "failed", payment_method: "cod", shipping_country: "BD" })
        .allow,
    ).toBe(false);
  });
});

describe("codAmountBdt", () => {
  it("collects the BDT total for unpaid COD, rounded to whole taka", () => {
    expect(codAmountBdt({ payment_method: "cod", payment_status: "pending" }, 2408.79)).toBe(2409);
  });
  it("collects nothing when already paid or not COD", () => {
    expect(codAmountBdt({ payment_method: "cod", payment_status: "paid" }, 2410)).toBe(0);
    expect(codAmountBdt({ payment_method: "bkash", payment_status: "pending" }, 2410)).toBe(0);
    expect(codAmountBdt({ payment_method: "binance", payment_status: "pending" }, 2410)).toBe(0);
  });
  it("collects nothing when the conversion failed (never a wrong amount)", () => {
    expect(codAmountBdt({ payment_method: "cod" }, null)).toBe(0);
    expect(codAmountBdt({ payment_method: "cod" }, NaN)).toBe(0);
    expect(codAmountBdt({ payment_method: "cod" }, -5)).toBe(0);
  });
  it("regression: a $20 USD order is NOT collected as 20 BDT", () => {
    expect(codAmountBdt({ payment_method: "cod" }, 2410)).toBe(2410);
    expect(codAmountBdt({ payment_method: "cod" }, 2410)).not.toBe(20);
  });
});

describe("orderTotalInBdt", () => {
  const db = (rate: unknown) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: rate === undefined ? null : { rate_per_usd: rate } }),
        }),
      }),
    }),
  });
  it("converts USD totals with the BDT rate", async () => {
    expect(await orderTotalInBdt(db(120.5), 20, "USD")).toBe(2410);
    expect(await orderTotalInBdt(db(120.5), "20", null)).toBe(2410);
  });
  it("passes BDT totals through and rejects other currencies", async () => {
    expect(await orderTotalInBdt(db(undefined), 2410, "BDT")).toBe(2410);
    expect(await orderTotalInBdt(db(120.5), 20, "EUR")).toBeNull();
  });
  it("fails closed when the rate is missing or invalid", async () => {
    expect(await orderTotalInBdt(db(undefined), 20, "USD")).toBeNull();
    expect(await orderTotalInBdt(db(0), 20, "USD")).toBeNull();
    expect(await orderTotalInBdt(db("abc"), 20, "USD")).toBeNull();
  });
});
