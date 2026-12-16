import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

describe("server-function CSRF protection", () => {
  it("start.ts applies the CSRF middleware to server functions only", () => {
    const s = read("src/start.ts");
    expect(s).toContain("createCsrfMiddleware");
    expect(s).toMatch(/filter:\s*\(ctx\)\s*=>\s*ctx\.handlerType === "serverFn"/);
    expect(s).toMatch(/requestMiddleware:\s*\[csrfMiddleware,\s*securityHeaders\]/);
  });
});

describe("navbar logo", () => {
  it("does not depend on the Lovable-only storage URL", () => {
    const n = read("src/components/Navbar.tsx");
    expect(n).not.toContain("assets/ar-prime-market-logo.png.asset.json");
    expect(n).toMatch(/"\/ar-prime-market-logo\.(png|jpg)"/);
    expect(n).toMatch(/onError=/);
  });
});

describe("product card price row", () => {
  it("prices may wrap and never get truncated under the buttons", () => {
    const c = read("src/components/ProductCard.tsx");
    expect(c).toContain("flex-wrap");
    expect(c).toMatch(/line-through whitespace-nowrap/);
    expect(c).not.toMatch(/line-through truncate/);
  });
});
