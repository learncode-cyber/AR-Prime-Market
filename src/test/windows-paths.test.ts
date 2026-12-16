import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

// Windows breaks `new URL(...).pathname` (it yields "/C:/..."). Config and scripts must use fileURLToPath.
const root = resolve(__dirname, "../..");
const files = [
  resolve(root, "vite.config.ts"),
  ...readdirSync(resolve(root, "scripts"))
    .filter((f) => f.endsWith(".mjs"))
    .map((f) => resolve(root, "scripts", f)),
];

describe("Windows-safe paths in build config and scripts", () => {
  for (const f of files) {
    it(`${f.split(/[\\/]/).pop()} does not derive a file path from URL.pathname`, () => {
      const s = readFileSync(f, "utf8");
      expect(s).not.toMatch(/new URL\([^)]*import\.meta\.url\)\.pathname/);
    });
  }
});
