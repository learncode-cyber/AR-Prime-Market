import { describe, it, expect } from "vitest";
import {
  scoreProduct,
  bandFor,
  SIGNAL_WEIGHTS,
  WEIGHT_TOTAL,
  MIN_COVERAGE,
  type SignalInput,
  type SignalName,
} from "@/lib/commerce/product-score";

const all = (v: number): SignalInput =>
  Object.fromEntries(Object.keys(SIGNAL_WEIGHTS).map((k) => [k, v])) as SignalInput;

describe("configuration", () => {
  it("WEIGHT_TOTAL is the real sum of the weights and there are ten signals", () => {
    expect(WEIGHT_TOTAL).toBe(Object.values(SIGNAL_WEIGHTS).reduce((a, b) => a + b, 0));
    expect(Object.keys(SIGNAL_WEIGHTS)).toHaveLength(10);
  });
  it("RESOLVED: the weights total exactly 100 (scaled from the brief's 95)", () => {
    expect(WEIGHT_TOTAL).toBeCloseTo(100, 5);
  });
  it("uses the proportionally scaled weights (brief total 95 -> 100)", () => {
    expect(SIGNAL_WEIGHTS).toEqual({
      demand: 15.79,
      advertisingPersistence: 15.79,
      multiCompetitorEvidence: 10.53,
      trend: 10.53,
      competition: 10.53,
      profitMargin: 15.79,
      customerPain: 5.26,
      supplierReliability: 5.26,
      shippingAndReturnRisk: 5.26,
      creativePotential: 5.26,
    });
    // relative importance preserved: demand is still 3x creative potential (within rounding)
    expect(SIGNAL_WEIGHTS.demand / SIGNAL_WEIGHTS.creativePotential).toBeCloseTo(3, 1);
  });
});

describe("bands", () => {
  it.each([
    [100, "strong_candidate"],
    [90, "strong_candidate"],
    [89.9, "controlled_test"],
    [80, "controlled_test"],
    [79.9, "watchlist"],
    [70, "watchlist"],
    [69.9, "reject_or_investigate"],
    [0, "reject_or_investigate"],
  ])("score %s -> %s", (s, b) => {
    expect(bandFor(s)).toBe(b);
  });
  it("a uniform 95 on every signal is a strong candidate with full confidence", () => {
    const r = scoreProduct(all(95));
    expect(r.score).toBe(95);
    expect(r.band).toBe("strong_candidate");
    expect(r.confidence).toBe(1);
    expect(r.missingSignals).toEqual([]);
    expect(r.evidenceCount).toBe(10);
  });
  it("uniform 85 / 75 / 40", () => {
    expect(scoreProduct(all(85)).band).toBe("controlled_test");
    expect(scoreProduct(all(75)).band).toBe("watchlist");
    expect(scoreProduct(all(40)).band).toBe("reject_or_investigate");
  });
});

describe("weighted maths (hand-checked against a 95 total)", () => {
  it("weights matter: demand (15) outweighs creativePotential (5)", () => {
    const base = all(50);
    const a = scoreProduct({ ...base, demand: 100 }).score!; // 50 + 50*15/95 = 57.9
    const b = scoreProduct({ ...base, creativePotential: 100 }).score!; // 50 + 50*5/95 = 52.6
    expect(a).toBe(57.9);
    expect(b).toBe(52.6);
    expect(a).toBeGreaterThan(b);
  });
  it("opposite moves of equal weight cancel exactly", () => {
    expect(scoreProduct({ ...all(50), demand: 100, profitMargin: 0 }).score).toBe(50);
  });
  it("breakdown points add up to the score and are sorted largest first", () => {
    const r = scoreProduct({ ...all(60), demand: 100 });
    const sum = r.breakdown.reduce((a, b) => a + b.points, 0);
    expect(Math.abs(sum - r.score!)).toBeLessThan(0.6);
    expect(r.breakdown[0].signal).toBe("demand");
    for (let i = 1; i < r.breakdown.length; i++) {
      expect(r.breakdown[i - 1].points).toBeGreaterThanOrEqual(r.breakdown[i].points);
    }
  });
});

describe("missing data is never invented", () => {
  it("no signals => insufficient_data and a null score", () => {
    const r = scoreProduct({});
    expect(r.score).toBeNull();
    expect(r.band).toBe("insufficient_data");
    expect(r.missingSignals).toHaveLength(10);
  });
  it("great values on too few signals do NOT earn a strong band", () => {
    const r = scoreProduct({ demand: 100, trend: 100, profitMargin: 100 }); // 40 of 95 = 42%
    expect(r.confidence).toBe(0.42);
    expect(r.band).toBe("insufficient_data");
    expect(r.reasons.join(" ")).toMatch(/Only 42%/);
    expect(r.reasons.join(" ")).toContain("Missing:");
  });
  it("coverage exactly at / just over / just under the minimum", () => {
    expect(MIN_COVERAGE).toBe(0.6);
    const over: SignalInput = {
      demand: 95,
      advertisingPersistence: 95,
      profitMargin: 95,
      trend: 95,
      customerPain: 95,
    }; // 60 of 95 = 63%
    expect(scoreProduct(over).confidence).toBe(0.63);
    expect(scoreProduct(over).band).not.toBe("insufficient_data");
    const under: SignalInput = {
      demand: 95,
      advertisingPersistence: 95,
      profitMargin: 95,
      trend: 95,
    }; // 55 of 95 = 58%
    expect(scoreProduct(under).confidence).toBe(0.58);
    expect(scoreProduct(under).band).toBe("insufficient_data");
  });
  it("missing signals are excluded from the average, not treated as zero or as 100", () => {
    const r = scoreProduct({
      demand: 80,
      advertisingPersistence: 80,
      profitMargin: 80,
      trend: 80,
      multiCompetitorEvidence: 80,
      competition: 80,
    });
    expect(r.score).toBe(80);
    expect(r.missingSignals).toContain("customerPain");
    expect(r.reasons.join(" ")).toContain("partial data");
  });
  it("null, undefined, NaN, Infinity and strings count as unknown", () => {
    const r = scoreProduct({
      demand: null,
      trend: undefined,
      competition: NaN,
      profitMargin: Infinity,
      customerPain: "x" as unknown as number,
    });
    expect(r.knownSignals).toEqual([]);
    expect(r.band).toBe("insufficient_data");
  });
  it("0 is a real value (a terrible signal), not 'unknown'", () => {
    const r = scoreProduct({ ...all(100), profitMargin: 0 });
    expect(r.knownSignals).toContain("profitMargin");
    expect(r.score).toBe(84.2); // 100 * 80/95
  });
  it("out-of-range inputs are clamped to 0..100", () => {
    expect(scoreProduct(all(250)).score).toBe(100);
    expect(scoreProduct(all(-40)).score).toBe(0);
  });
});

describe("safety: a score never authorises spending", () => {
  it("autoPurchaseAllowed is always false and approval is always required", () => {
    for (const v of [0, 50, 70, 80, 90, 100]) {
      const r = scoreProduct(all(v));
      expect(r.autoPurchaseAllowed).toBe(false);
      expect(r.requiresApproval).toBe(true);
    }
    expect(scoreProduct({}).autoPurchaseAllowed).toBe(false);
    expect(scoreProduct(all(100)).reasons.join(" ")).toContain("never authorises a purchase");
  });
  it("is deterministic, order-independent and does not mutate the input", () => {
    const input: SignalInput = {
      demand: 70,
      trend: 90,
      profitMargin: 60,
      competition: 55,
      advertisingPersistence: 80,
      multiCompetitorEvidence: 75,
      customerPain: 40,
    };
    const copy = JSON.stringify(input);
    const reversed = Object.fromEntries(Object.entries(input).reverse()) as SignalInput;
    expect(scoreProduct(input)).toEqual(scoreProduct(reversed));
    expect(JSON.stringify(input)).toBe(copy);
  });
  it("extra evidence only raises the evidence count, never the score", () => {
    const a = scoreProduct(all(80));
    const b = scoreProduct(all(80), 25);
    expect(b.score).toBe(a.score);
    expect(b.evidenceCount).toBe(a.evidenceCount + 25);
    expect(scoreProduct(all(80), -5).evidenceCount).toBe(10);
  });
  it("lists weak signals as reasons", () => {
    const r = scoreProduct({ ...all(80), customerPain: 20 });
    expect(r.reasons.join(" ")).toContain("Weak signals: customerPain 20/100");
  });
  it("covers every signal name", () => {
    expect(scoreProduct(all(70)).knownSignals).toEqual(Object.keys(SIGNAL_WEIGHTS) as SignalName[]);
  });
});
