import { describe, it, expect } from "vitest";
import {
  usdToLocalAmount,
  amountWithinTolerance,
} from "../../../supabase/functions/_shared/payment-amount";

describe("usdToLocalAmount", () => {
  it("converts with the fx rate and rounds to 2 decimals", () => {
    expect(usdToLocalAmount(20, 120.5)).toBe(2410);
    expect(usdToLocalAmount(19.99, 120.5)).toBe(2408.8);
    expect(usdToLocalAmount(0.01, 120.5)).toBe(1.21);
  });
  it.each([
    [0, 120.5],
    [-5, 120.5],
    [20, 0],
    [20, -1],
    [20, NaN],
    [NaN, 120.5],
    [Infinity, 120.5],
  ])("returns null for invalid input (%s, %s)", (usd, rate) => {
    expect(usdToLocalAmount(usd, rate)).toBeNull();
  });
  it("regression: a $20 order must never be charged as 20 BDT", () => {
    expect(usdToLocalAmount(20, 120.5)).not.toBe(20);
  });
});

describe("amountWithinTolerance", () => {
  it("accepts exact and small drift (<=3%)", () => {
    expect(amountWithinTolerance(2410, 2410)).toBe(true);
    expect(amountWithinTolerance(2410.005, 2410)).toBe(true);
    expect(amountWithinTolerance(2470, 2410)).toBe(true); // +2.5%
  });
  it("rejects under-payment and over-payment beyond tolerance", () => {
    expect(amountWithinTolerance(20, 2410)).toBe(false); // the old bug: USD number paid as BDT
    expect(amountWithinTolerance(2500, 2410)).toBe(false); // +3.7%
    expect(amountWithinTolerance(2300, 2410)).toBe(false);
  });
  it.each([
    [NaN, 100],
    [100, NaN],
    [0, 100],
    [100, 0],
    [-100, 100],
    [100, -100],
    [Infinity, 100],
  ])("never matches invalid values (%s, %s)", (paid, expected) => {
    expect(amountWithinTolerance(paid, expected)).toBe(false);
  });
});
