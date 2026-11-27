import { describe, it, expect } from "vitest";
import { SECURITY_TXT } from "../../routes/[.]well-known.security[.]txt";

const field = (name: string) => SECURITY_TXT.split("\n").filter((l) => l.startsWith(`${name}:`));

describe("security.txt (RFC 9116)", () => {
  it("has at least one Contact and exactly one Expires", () => {
    expect(field("Contact").length).toBeGreaterThanOrEqual(1);
    expect(field("Expires")).toHaveLength(1);
  });

  it("Contact uses https or mailto only", () => {
    for (const l of field("Contact")) expect(l).toMatch(/^Contact: (https:\/\/|mailto:)\S+$/);
  });

  it("Expires is a valid date in the future (renew it when this fails)", () => {
    const d = new Date(field("Expires")[0].replace("Expires: ", ""));
    expect(Number.isNaN(d.getTime())).toBe(false);
    expect(d.getTime()).toBeGreaterThan(Date.now());
  });

  it("is plain ASCII and ends with a newline", () => {
    expect(SECURITY_TXT).toMatch(/^[\x20-\x7E\n]+$/);
    expect(SECURITY_TXT.endsWith("\n")).toBe(true);
  });

  it("Canonical points at the well-known path", () => {
    expect(field("Canonical")[0]).toBe(
      "Canonical: https://arprimemarket.shop/.well-known/security.txt",
    );
  });
});
