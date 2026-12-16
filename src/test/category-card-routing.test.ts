import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const route = readFileSync(resolve(__dirname, "../routes/categories.$slug.tsx"), "utf8");

describe("homepage category cards", () => {
  it("category route accepts any category that exists in the database", () => {
    expect(route).toMatch(/if \(!curated && !data\) throw notFound\(\)/);
  });
  it("category route no longer rejects slugs that only the hardcoded map lacks", () => {
    expect(route).not.toMatch(/if \(!seo\) throw notFound\(\)/);
  });
});
