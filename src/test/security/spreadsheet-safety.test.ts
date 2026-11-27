import { describe, it, expect } from "vitest";
import { neutralizeFormula, sanitizeRowsForExport } from "@/lib/spreadsheet-safety";

describe("neutralizeFormula", () => {
  it.each([
    ["=cmd|' /C calc'!A0", "'=cmd|' /C calc'!A0"],
    ['=HYPERLINK("http://evil","x")', '\'=HYPERLINK("http://evil","x")'],
    ["@SUM(1+1)", "'@SUM(1+1)"],
    ["+cmd|' /C calc'!A0", "'+cmd|' /C calc'!A0"],
    ["-2+3+cmd|' /C calc'!A0", "'-2+3+cmd|' /C calc'!A0"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "'\r=1+1"],
  ])("neutralises %j", (input, expected) => {
    expect(neutralizeFormula(input)).toBe(expected);
  });

  it.each([
    "+8801712345678",
    "-5",
    "+880 1712-345678",
    "(02) 555-0100",
    "Rahim Uddin",
    "মূল্য: ৳৫০০",
    "a=b",
    "user@example.com",
    "",
  ])("leaves safe value %j unchanged", (v) => {
    expect(neutralizeFormula(v)).toBe(v);
  });

  it("does not touch non-strings", () => {
    const d = new Date();
    expect(neutralizeFormula(42)).toBe(42);
    expect(neutralizeFormula(-7)).toBe(-7);
    expect(neutralizeFormula(true)).toBe(true);
    expect(neutralizeFormula(null)).toBe(null);
    expect(neutralizeFormula(undefined)).toBe(undefined);
    expect(neutralizeFormula(d)).toBe(d);
  });
});

describe("sanitizeRowsForExport", () => {
  it("neutralises string cells and keeps the rest, without mutating input", () => {
    const rows = [{ name: "=1+1", phone: "+8801712345678", qty: -3, note: "মূল্য ৳৫০০" }];
    const out = sanitizeRowsForExport(rows);
    expect(out).toEqual([{ name: "'=1+1", phone: "+8801712345678", qty: -3, note: "মূল্য ৳৫০০" }]);
    expect(rows[0].name).toBe("=1+1");
  });
});
