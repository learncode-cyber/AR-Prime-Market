import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ADMIN_PRODUCT_COLUMNS } from "@/lib/admin-product-costs";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");
const SENSITIVE = [
  "cogs",
  "shipping_cost",
  "supplier_url",
  "source_url",
  "source_product_id",
  "source_provider",
];

describe("product cost fields are admin-only", () => {
  it("the shared public product column list contains no cost or supplier field", () => {
    const cols = ADMIN_PRODUCT_COLUMNS.split(",").map((c) => c.trim());
    for (const f of SENSITIVE) expect(cols).not.toContain(f);
  });
  it("admin products page no longer selects wildcard and merges admin-only costs", () => {
    const s = read("src/routes/kali_master.products.tsx");
    expect(s).not.toMatch(/select\("\*/);
    expect(s).toMatch(/mergeAdminCosts/);
  });
  it("admin dropshipping page no longer selects cogs directly and merges admin-only costs", () => {
    const s = read("src/routes/kali_master.dropshipping.tsx");
    expect(s).not.toMatch(/"id, title, price, cogs/);
    expect(s).toMatch(/mergeAdminCosts/);
  });
});
