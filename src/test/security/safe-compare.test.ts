import { describe, it, expect } from "vitest";
import { timingSafeEqualStr } from "../../../supabase/functions/_shared/safe-compare";

describe("timingSafeEqualStr", () => {
  it.each([
    ["abc", "abc", true],
    ["", "", true],
    ["মূল্য৳", "মূল্য৳", true],
    ["abc", "abd", false],
    ["abc", "ab", false],
    ["ab", "abc", false],
    ["abc", "", false],
    ["", "abc", false],
    ["ABC", "abc", false],
    ["a\u0000", "a", false],
  ])("compare(%j, %j) = %s", (a, b, expected) => {
    expect(timingSafeEqualStr(a, b)).toBe(expected);
  });

  it("does not short-circuit: result is identical regardless of where the first difference is", () => {
    const base = "x".repeat(64);
    for (const i of [0, 31, 63]) {
      const other = base.slice(0, i) + "y" + base.slice(i + 1);
      expect(timingSafeEqualStr(base, other)).toBe(false);
    }
  });
});
