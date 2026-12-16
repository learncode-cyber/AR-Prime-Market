import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");

describe("language switching", () => {
  it("email and password have both English and Bangla translations", () => {
    const ctx = read("src/context/LanguageContext.tsx");
    expect((ctx.match(/\n\s+email: "/g) ?? []).length).toBe(2);
    expect((ctx.match(/\n\s+password: "/g) ?? []).length).toBe(2);
  });
  it("navbar Blog link uses the translation function", () => {
    expect(read("src/components/Navbar.tsx")).toMatch(/label: t\("blog"\)/);
  });
  it("blog page and login page read labels through the translation function", () => {
    expect(read("src/routes/blog.index.tsx")).toMatch(/\{t\("blog"\)\}/);
    expect(read("src/routes/login.tsx")).toMatch(/\{t\("email"\)\}/);
    expect(read("src/routes/login.tsx")).toMatch(/\{t\("password"\)\}/);
  });
});
