import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const SITE = "https://arprimemarket.shop";
const read = (name: string) => readFileSync(resolve(__dirname, `../../routes/${name}.tsx`), "utf8");

// Indexable static pages must declare a self-referencing canonical + og:url.
const CANONICAL: Record<string, string> = {
  about: "/about",
  careers: "/careers",
  contact: "/contact",
  "cookie-policy": "/cookie-policy",
  press: "/press",
  "privacy-policy": "/privacy-policy",
  "refund-policy": "/refund-policy",
  support: "/support",
  terms: "/terms",
  "products.index": "/products",
};

// Private/utility pages that robots.txt does not already block must be noindex.
const NOINDEX = ["track-order", "wishlist", "raiyan-ai"];

describe("route SEO guard", () => {
  it.each(Object.entries(CANONICAL))(
    "%s has a self-referencing canonical and og:url",
    (name, path) => {
      const src = read(name);
      expect(src).toContain(`rel: "canonical", href: "${SITE}${path}"`);
      expect(src).toContain(`property: "og:url", content: "${SITE}${path}"`);
    },
  );

  it.each(NOINDEX)("%s is noindex", (name) => {
    expect(read(name)).toMatch(/name: "robots",\s*content: "noindex, nofollow"/);
  });

  it("legal/contact pages have a meta description of 100-170 characters", () => {
    for (const name of ["contact", "cookie-policy", "privacy-policy", "refund-policy", "terms"]) {
      const m = read(name).match(/name: "description",\s*content:\s*"([^"]+)"/);
      expect(m, name).toBeTruthy();
      expect(m![1].length, name).toBeGreaterThanOrEqual(100);
      expect(m![1].length, name).toBeLessThanOrEqual(170);
    }
  });
});
