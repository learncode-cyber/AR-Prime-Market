import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("Hostinger runtime guards", () => {
  it("post-build step removes the node:process import (stdin EEXIST)", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.build).toContain("scripts/patch-node-process.mjs");
    expect(read("scripts/patch-node-process.mjs")).toMatch(/no node:process imports remain/);
  });
  it("security overrides pin cross-spawn and undici to patched versions", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.overrides["cross-spawn"]).toBe("7.1.0");
    expect(pkg.overrides["undici"]).toBe("7.30.4");
  });
  it("start script runs the SSR server", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.start).toBe("node start-server.mjs");
  });
});
