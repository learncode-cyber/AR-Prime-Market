import { describe, it, expect } from "vitest";
import { agentRegistry, ALL_AGENTS } from "@/lib/agents/registry";
import { simulatePaperSale } from "@/lib/agents/paper-commerce";

describe("agent registry", () => {
  it("registers exactly 13 agents with unique names, each with capabilities", () => {
    expect(ALL_AGENTS).toHaveLength(13);
    const names = ALL_AGENTS.map((a) => a.name);
    expect(new Set(names).size).toBe(names.length);
    for (const a of ALL_AGENTS) expect(a.capabilities.length, a.name).toBeGreaterThan(0);
  });
  it("the registry builds without duplicate-name errors", () => {
    expect(agentRegistry().size).toBe(13);
  });
  it("every sensitive agent is one that can only draft or recommend", () => {
    const sensitive = ALL_AGENTS.filter((a) => a.sensitive)
      .map((a) => a.name)
      .sort();
    expect(sensitive).toEqual(["MarketingAutomationAgent", "PriceOptimizationAgent"]);
  });
});

describe("Paper Commerce (simulation only)", () => {
  const eco = {
    currency: "USD",
    sellingPrice: 40,
    supplierCost: 10,
    shippingCost: 5,
    paymentFeePercent: 0,
    paymentFeeFixed: 0,
    packagingCost: 0,
    fulfilmentCost: 0,
    advertisingCostPerOrder: 0,
    supportCostPerOrder: 0,
    otherVariableCost: 0,
    returnRatePercent: 0,
    refundRatePercent: 0,
    returnShippingCost: 0,
    marketplaceFeePercent: 0,
    importDutiesAndTaxes: 0,
  };
  it("is ALWAYS labelled simulated, even when it computes numbers", () => {
    const r = simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: 10 });
    expect(r.simulated).toBe(true);
    expect(r.label).toMatch(/SIMULATED/);
    expect(r.status).toBe("ok");
  });
  it("multiplies the hand-checked per-order contribution by the hypothetical count", () => {
    const r = simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: 10 });
    expect(r.revenue).toBe(400);
    expect(r.contributionTotal).toBe(250); // 25 per order (see unit-economics tests)
  });
  it("refuses to simulate without verified economics: no revenue invented", () => {
    const r = simulatePaperSale({
      productId: "p",
      economics: { sellingPrice: 40 },
      hypotheticalOrders: 10,
    });
    expect(r.status).toBe("insufficient_data");
    expect(r.revenue).toBeNull();
    expect(r.contributionTotal).toBeNull();
  });
  it("zero, negative and fractional order counts are handled deterministically", () => {
    expect(
      simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: 0 })
        .contributionTotal,
    ).toBeNull();
    expect(
      simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: -5 })
        .contributionTotal,
    ).toBeNull();
    expect(
      simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: 3.9 })
        .hypotheticalOrders,
    ).toBe(3);
    expect(
      simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: NaN })
        .contributionTotal,
    ).toBeNull();
  });
  it("never claims to be a prediction or accuracy figure", () => {
    const r = simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: 10 });
    expect(JSON.stringify(r)).not.toMatch(/forecast|accuracy|predict/i);
  });
});
