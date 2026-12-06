import { describe, it, expect } from "vitest";
import {
  availability,
  buildMerchantFeed,
  escapeXml,
  FEED_COLUMNS,
  htmlToPlainText,
  resolveImage,
  toUsd,
  truncate,
  type FeedProduct,
} from "@/lib/merchant-feed";

const base: FeedProduct = {
  id: "11111111-1111-1111-1111-111111111111",
  title: "Wireless Earbuds",
  description: "<p>Great <b>sound</b> &amp; battery</p>",
  price: 20,
  compare_at_price: null,
  currency: "USD",
  gallery_urls: ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"],
  category_id: "c2",
  slug: "wireless-earbuds",
  stock_quantity: 5,
  stock_status: "in_stock",
};
const cats = [
  { id: "c1", name: "Electronics", parent_id: null },
  { id: "c2", name: "Audio", parent_id: "c1" },
];
const build = (p: Partial<FeedProduct>[], rates = {}) =>
  buildMerchantFeed(
    p.map((x) => ({ ...base, ...x })),
    cats,
    rates,
    new Date("2026-01-01T00:00:00Z"),
  );

function parseXml(xml: string) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.getElementsByTagName("parsererror").length, "XML must be well-formed").toBe(0);
  return doc;
}

describe("merchant feed", () => {
  it("builds a well-formed feed with required Google attributes", () => {
    const r = build([{}]);
    expect(r.included).toBe(1);
    const doc = parseXml(r.xml);
    const item = doc.getElementsByTagName("item")[0];
    const text = (tag: string) => item.getElementsByTagName(tag)[0]?.textContent;
    expect(text("g:id")).toBe(base.id);
    expect(text("title")).toBe("Wireless Earbuds");
    expect(text("description")).toBe("Great sound & battery");
    expect(text("link")).toBe("https://arprimemarket.shop/products/wireless-earbuds");
    expect(text("g:image_link")).toBe("https://cdn.example.com/a.jpg");
    expect(text("g:additional_image_link")).toBe("https://cdn.example.com/b.jpg");
    expect(text("g:availability")).toBe("in_stock");
    expect(text("g:price")).toBe("20.00 USD");
    expect(text("g:condition")).toBe("new");
    expect(text("g:identifier_exists")).toBe("no");
    expect(text("g:product_type")).toBe("Electronics > Audio");
  });

  it("never publishes a SKU as GTIN/MPN and never exposes cost/supplier fields", () => {
    const r = build([{}]);
    expect(r.xml).not.toMatch(/g:gtin|g:mpn|g:currency|g:rating/);
    expect(FEED_COLUMNS).not.toMatch(/cogs|supplier|source_url|external_id|weight/);
  });

  it("converts non-USD prices with amount / rate_per_usd", () => {
    expect(toUsd(1100, "BDT", { BDT: 110 })).toBe(10);
    const r = build([{ price: 1100, currency: "bdt" }], { BDT: 110 });
    expect(parseXml(r.xml).getElementsByTagName("g:price")[0].textContent).toBe("10.00 USD");
  });

  it("skips products whose currency has no FX rate instead of assuming USD", () => {
    const r = build([{ price: 500, currency: "XYZ" }]);
    expect(r.included).toBe(0);
    expect(r.skipped[0].reason).toContain("no FX rate");
  });

  it("uses compare_at_price as price and price as sale_price when discounted", () => {
    const doc = parseXml(build([{ price: 15, compare_at_price: 25 }]).xml);
    expect(doc.getElementsByTagName("g:price")[0].textContent).toBe("25.00 USD");
    expect(doc.getElementsByTagName("g:sale_price")[0].textContent).toBe("15.00 USD");
  });

  it("does not emit sale_price when compare_at_price is not higher", () => {
    expect(build([{ price: 25, compare_at_price: 25 }]).xml).not.toContain("g:sale_price");
    expect(build([{ price: 25, compare_at_price: 10 }]).xml).not.toContain("g:sale_price");
  });

  it.each([
    [{ price: 0 }, "no valid price"],
    [{ price: null }, "no valid price"],
    [{ price: "abc" }, "no valid price"],
    [{ gallery_urls: [] }, "no https image"],
    [{ gallery_urls: ["http://insecure.example.com/a.jpg"] }, "no https image"],
    [{ slug: null }, "missing slug/title"],
    [{ title: "   " }, "missing slug/title"],
  ] as [Partial<FeedProduct>, string][])("skips invalid product %j", (patch, reason) => {
    const r = build([patch]);
    expect(r.included).toBe(0);
    expect(r.skipped[0].reason).toBe(reason);
  });

  it("maps availability from stock_status and quantity", () => {
    expect(availability({ stock_status: "out_of_stock", stock_quantity: 10 })).toBe("out_of_stock");
    expect(availability({ stock_status: "in_stock", stock_quantity: 0 })).toBe("out_of_stock");
    expect(availability({ stock_status: null, stock_quantity: null })).toBe("in_stock");
  });

  it("resolves only absolute https or site-relative images", () => {
    expect(resolveImage("/img/a.jpg")).toBe("https://arprimemarket.shop/img/a.jpg");
    expect(resolveImage("//evil.com/a.jpg")).toBeNull();
    expect(resolveImage("javascript:alert(1)")).toBeNull();
    expect(resolveImage(null)).toBeNull();
  });

  it("escapes XML and strips characters that are illegal in XML 1.0", () => {
    expect(escapeXml(`a & b < c > "d" 'e'`)).toBe(
      "a &amp; b &lt; c &gt; &quot;d&quot; &apos;e&apos;",
    );
    expect(escapeXml("ok\u0000\u0008\u000B\uFFFEend")).toBe("okend");
    expect(escapeXml("lone\uD83D")).toBe("lone");
    const r = build([{ title: "Bad \u0000 <script>alert(1)</script> title & more" }]);
    parseXml(r.xml); // must not throw / produce parsererror
    expect(r.xml).not.toContain("<script>");
  });

  it("keeps Bangla and emoji intact and truncates by code point", () => {
    const t = "মূল্য ৳৫০০ 😀";
    expect(escapeXml(t)).toBe(t);
    expect(truncate("😀".repeat(200), 150)).toBe("😀".repeat(150));
    const r = build([{ title: "😀".repeat(200) }]);
    expect(
      Array.from(parseXml(r.xml).getElementsByTagName("title")[1].textContent ?? "").length,
    ).toBe(150);
  });

  it("falls back to the title when description is empty and caps it at 5000 chars", () => {
    expect(
      parseXml(build([{ description: null }]).xml).getElementsByTagName("description")[1]
        .textContent,
    ).toBe("Wireless Earbuds");
    const long = build([{ description: "x".repeat(6000) }]);
    expect(
      (parseXml(long.xml).getElementsByTagName("description")[1].textContent ?? "").length,
    ).toBe(5000);
  });

  it("strips HTML and decodes entities in descriptions", () => {
    expect(
      htmlToPlainText("<style>p{}</style><p>A&nbsp;&amp;&nbsp;B</p><script>x()</script>"),
    ).toBe("A & B");
  });

  it("limits additional images to 10 and reports skip reasons", () => {
    const urls = Array.from({ length: 15 }, (_, i) => `https://cdn.example.com/${i}.jpg`);
    const doc = parseXml(build([{ gallery_urls: urls }]).xml);
    expect(doc.getElementsByTagName("g:additional_image_link").length).toBe(10);
  });
});
