import { describe, it, expect } from "vitest";
import { SECURITY_HEADERS, securityHeadersMiddleware } from "../../../scripts/security-headers.mjs";

describe("baseline security headers", () => {
  it("defines the expected headers", () => {
    for (const h of [
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "X-Frame-Options",
      "Referrer-Policy",
      "Permissions-Policy",
    ]) {
      expect(SECURITY_HEADERS[h], h).toBeTruthy();
    }
    expect(SECURITY_HEADERS["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("middleware sets every header and calls next()", () => {
    const set: Record<string, string> = {};
    let called = false;
    securityHeadersMiddleware(
      {},
      { setHeader: (k: string, v: string) => (set[k] = v) },
      () => (called = true),
    );
    expect(called).toBe(true);
    expect(set).toEqual({ ...SECURITY_HEADERS });
  });

  it("does not block camera/microphone (AR try-on, voice) for same origin", () => {
    expect(SECURITY_HEADERS["Permissions-Policy"]).toContain("camera=(self)");
  });
});
