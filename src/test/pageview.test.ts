import { describe, it, expect } from "vitest";
import { normalizePageViewPath as n, isLikelyBot, parseCountry } from "@/lib/pageview";

describe("normalizePageViewPath", () => {
  it("keeps clean paths and strips query/hash/trailing slash", () => {
    expect(n("/")).toBe("/");
    expect(n("/products/wireless-earbuds")).toBe("/products/wireless-earbuds");
    expect(n("/products/x?utm=1&email=a@b.com#top")).toBe("/products/x");
    expect(n("/about/")).toBe("/about");
    expect(n("/blog/মূল্য-তালিকা")).toBe("/blog/মূল্য-তালিকা");
  });
  it.each([
    "",
    "about",
    "//evil.com/x",
    "https://evil.com",
    "/a b",
    "/a\nb",
    '/a"b',
    "/<script>",
    "/a\\b",
    null,
    undefined,
    5,
    {},
    "/" + "x".repeat(300),
  ])("rejects %j", (v) => expect(n(v)).toBeNull());
  it("never records admin, api, auth or health pages", () => {
    for (const p of [
      "/kali_master",
      "/kali_master/orders",
      "/api/chat",
      "/health",
      "/login",
      "/signup",
      "/reset-password",
      "/auth/callback",
      "/.well-known/security.txt",
    ]) {
      expect(n(p), p).toBeNull();
    }
  });
  it("does not over-block similar public paths", () => {
    expect(n("/loginhelp")).toBe("/loginhelp");
    expect(n("/blog/api-guide")).toBe("/blog/api-guide");
  });
});

describe("isLikelyBot / parseCountry", () => {
  it("flags crawlers, tools and missing user agents", () => {
    for (const ua of [
      "Googlebot/2.1",
      "Mozilla/5.0 (compatible; bingbot)",
      "curl/8.0",
      "python-requests/2",
      "HeadlessChrome",
      null,
      undefined,
      "",
    ]) {
      expect(isLikelyBot(ua), String(ua)).toBe(true);
    }
    expect(
      isLikelyBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/604.1"),
    ).toBe(false);
  });
  it("accepts only real two-letter country codes", () => {
    expect(parseCountry("us")).toBe("US");
    expect(parseCountry(" bd ")).toBe("BD");
    for (const c of ["XX", "T1", "USA", "1", "", null, undefined, "U$"])
      expect(parseCountry(c as string)).toBeNull();
  });
});
