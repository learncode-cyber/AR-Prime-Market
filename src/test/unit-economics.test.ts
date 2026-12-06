import { describe, it, expect } from "vitest";
import {
  calculateUnitEconomics as calc,
  type UnitEconomicsInput,
} from "@/lib/commerce/unit-economics";

const full: UnitEconomicsInput = {
  currency: "usd",
  sellingPrice: 40,
  supplierCost: 10,
  shippingCost: 5,
  importDutiesAndTaxes: 0,
  paymentFeePercent: 2.9,
  paymentFeeFixed: 0.3,
  marketplaceFeePercent: 0,
  packagingCost: 0.5,
  fulfilmentCost: 1,
  advertisingCostPerOrder: 10,
  supportCostPerOrder: 0.5,
  otherVariableCost: 0,
  returnRatePercent: 0,
  refundRatePercent: 0,
  returnShippingCost: 0,
};

describe("complete inputs", () => {
  it("computes contribution = price - all variable costs (hand-checked)", () => {
    const r = calc(full);
    // fees = 0.029*40 + 0.3 = 1.46 ; costs = 10+5+1.46+0.5+1+0.5 = 18.46 ; minus ads 10 -> 40-28.46
    expect(r.status).toBe("ok");
    expect(r.isUpperBound).toBe(false);
    expect(r.currency).toBe("USD");
    expect(r.contributionPerOrder).toBe(11.54);
    expect(r.contributionMarginPercent).toBe(28.85);
    expect(r.breakEvenAdvertisingCost).toBe(21.54);
    expect(r.isProfitable).toBe(true);
    expect(r.breakdown).toMatchObject({ paymentFees: 1.46, advertising: 10, supplierCost: 10 });
  });

  it("returns reduce revenue; payment fees are not refunded; supplier cost is lost (dropshipping)", () => {
    const r = calc({ ...full, returnRatePercent: 10, returnShippingCost: 6 });
    // revenue kept 36 ; return shipping 0.6 ; costs ex ads = 10+5+1.46+0.5+1+0.5+0.6 = 19.06 ; 36-19.06-10
    expect(r.contributionPerOrder).toBe(6.94);
  });

  it("recovering returned goods raises contribution", () => {
    const lost = calc({ ...full, returnRatePercent: 20 });
    const recovered = calc({ ...full, returnRatePercent: 20, returnedGoodsRecoverable: 1 });
    expect(recovered.contributionPerOrder!).toBeGreaterThan(lost.contributionPerOrder!);
    expect(recovered.breakdown!.supplierCost).toBe(8); // 10 * (1 - 0.2*1)
  });

  it("refunds without return behave like lost revenue only", () => {
    const r = calc({ ...full, refundRatePercent: 5 });
    expect(r.breakdown!.revenueKept).toBe(38);
    expect(r.breakdown!.returnShipping).toBe(0);
  });

  it("marketplace fee applies to the revenue actually kept", () => {
    const r = calc({ ...full, marketplaceFeePercent: 10, returnRatePercent: 50 });
    expect(r.breakdown!.revenueKept).toBe(20);
    expect(r.breakdown!.marketplaceFees).toBe(2);
  });
});

describe("profitability signals", () => {
  it("negative margin is reported, not hidden", () => {
    const r = calc({ ...full, advertisingCostPerOrder: 40 });
    expect(r.contributionPerOrder!).toBeLessThan(0);
    expect(r.isProfitable).toBe(false);
    expect(r.contributionMarginPercent!).toBeLessThan(0);
    expect(r.breakEvenAdvertisingCost).toBe(21.54); // still tells the max affordable ad cost
  });
  it("break-even ad cost is never negative", () => {
    const r = calc({ ...full, supplierCost: 100 });
    expect(r.breakEvenAdvertisingCost).toBe(0);
    expect(r.isProfitable).toBe(false);
  });
  it("zero-cost optional fields are legitimate and give status ok", () => {
    expect(calc({ ...full, advertisingCostPerOrder: 0 }).status).toBe("ok");
  });
});

describe("missing data is never invented", () => {
  it("missing required input => insufficient_data with the field names and no numbers", () => {
    for (const k of ["sellingPrice", "supplierCost", "shippingCost"] as const) {
      const r = calc({ ...full, [k]: null });
      expect(r.status).toBe("insufficient_data");
      expect(r.missingRequired).toEqual([k]);
      expect(r.contributionPerOrder).toBeNull();
      expect(r.isProfitable).toBeNull();
    }
    expect(
      calc({ currency: "USD", sellingPrice: null, supplierCost: null, shippingCost: null })
        .missingRequired,
    ).toHaveLength(3);
  });
  it("missing optional costs => partial, flagged as an upper bound, with the list of unknowns", () => {
    const r = calc({ currency: "USD", sellingPrice: 40, supplierCost: 10, shippingCost: 5 });
    expect(r.status).toBe("partial");
    expect(r.isUpperBound).toBe(true);
    expect(r.missingOptional).toContain("advertisingCostPerOrder");
    expect(r.missingOptional).toContain("paymentFeePercent");
    expect(r.contributionPerOrder).toBe(25); // 40 - 10 - 5 : excludes everything unknown
  });
  it("undefined and null are both 'unknown', 0 is a real value", () => {
    const a = calc({ ...full, advertisingCostPerOrder: undefined });
    const b = calc({ ...full, advertisingCostPerOrder: null });
    const c = calc({ ...full, advertisingCostPerOrder: 0 });
    expect(a.status).toBe("partial");
    expect(b.status).toBe("partial");
    expect(c.status).toBe("ok");
  });
});

describe("validation", () => {
  it.each([
    [{ sellingPrice: 0 }, "sellingPrice must be greater than 0"],
    [{ supplierCost: -1 }, "supplierCost must not be negative"],
    [{ shippingCost: NaN }, "shippingCost is not a finite number"],
    [{ sellingPrice: Infinity }, "sellingPrice is not a finite number"],
    [{ paymentFeePercent: 120 }, "paymentFeePercent must be between 0 and 100"],
    [{ returnedGoodsRecoverable: 2 }, "returnedGoodsRecoverable must be between 0 and 1"],
    [
      { returnRatePercent: 70, refundRatePercent: 40 },
      "return rate + refund rate must not exceed 100",
    ],
  ] as [Partial<UnitEconomicsInput>, string][])("rejects %j", (patch, msg) => {
    const r = calc({ ...full, ...patch });
    expect(r.status).toBe("invalid");
    expect(r.errors).toContain(msg);
    expect(r.contributionPerOrder).toBeNull();
  });
  it("rejects a bad currency code (no silent currency mixing)", () => {
    for (const c of ["", "US", "USDX", "12$", null as unknown as string])
      expect(calc({ ...full, currency: c }).status, String(c)).toBe("invalid");
  });
  it("is deterministic and does not mutate its input", () => {
    const copy = JSON.stringify(full);
    expect(calc(full)).toEqual(calc(full));
    expect(JSON.stringify(full)).toBe(copy);
  });
  it("handles very small prices without NaN", () => {
    const r = calc({ ...full, sellingPrice: 0.01 });
    expect(Number.isFinite(r.contributionPerOrder!)).toBe(true);
    expect(Number.isFinite(r.contributionMarginPercent!)).toBe(true);
  });
});
