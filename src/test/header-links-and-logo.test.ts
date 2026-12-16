import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");

describe("header logo and links", () => {
  it("the navbar logo file exists in public/", () => {
    const src = readFileSync(resolve(root, "src/components/Navbar.tsx"), "utf8");
    const m = src.match(/const primeMarketLogo = "([^"]+)"/);
    expect(m).not.toBeNull();
    expect(existsSync(resolve(root, "public", m![1].replace(/^\//, "")))).toBe(true);
  });
  it("Blog and Login routes are registered in the generated route tree", () => {
    const tree = readFileSync(resolve(root, "src/routeTree.gen.ts"), "utf8");
    expect(tree).toContain("'/blog'");
    expect(tree).toContain("'/login'");
  });
});
