import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "../components/AmazonStyleCategories.tsx"), "utf8");

describe("homepage category cards", () => {
  it("the card itself is not a link, so each image can link on its own", () => {
    expect(src).not.toMatch(/<Link\s+key=\{card\.id\}/);
    expect(src).toMatch(/<div\s+key=\{card\.id\}/);
  });
  it("each item image links to its own target, falling back to the card target", () => {
    expect(src).toMatch(/params=\{\{ slug: item\.target_slug \|\| card\.target_slug \}\}/);
  });
});
