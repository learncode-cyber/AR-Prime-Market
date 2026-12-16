/**
 * Google Merchant Center product feed (RSS 2.0 + g: namespace) builder.
 *
 * Pure functions only (no I/O) so they are unit-testable. The route
 * `/merchant-feed.xml` fetches rows and calls `buildMerchantFeed`.
 *
 * Rules enforced here (each one prevents a Merchant Center disapproval or a data leak):
 *  - Prices are converted to USD with `amount / rate_per_usd` (same maths as the
 *    DB function `to_usd`). Products in a currency we have no rate for are SKIPPED
 *    instead of being assumed USD.
 *  - Products with no usable price or no absolute https image are skipped.
 *  - `compare_at_price` > price  =>  g:price = compare_at, g:sale_price = price.
 *  - Availability is `in_stock` / `out_of_stock` (underscore form).
 *  - We hold no GTIN/MPN data, so `g:identifier_exists` = no. A SKU is never
 *    published as a GTIN.
 *  - Invalid XML 1.0 characters are stripped, HTML is removed from descriptions.
 *  - Only public storefront fields are ever passed in (see FEED_COLUMNS).
 */

export const SITE_URL = "https://arprimemarket.shop";
export const FEED_BRAND = "AR Prime Market";

/** The ONLY product columns the feed route may select (never cogs / supplier fields). */
export const FEED_COLUMNS =
  "id, title, description, price, compare_at_price, currency, gallery_urls, category_id, slug, stock_quantity, stock_status";

export interface FeedProduct {
  id: string;
  title: string | null;
  description: string | null;
  price: number | string | null;
  compare_at_price: number | string | null;
  currency: string | null;
  gallery_urls: string[] | null;
  category_id: string | null;
  slug: string | null;
  stock_quantity: number | null;
  stock_status: string | null;
}

export interface FeedCategory {
  id: string;
  name: string;
  parent_id: string | null;
}

export type FxRates = Record<string, number>; // currency_code -> units per 1 USD

export interface FeedResult {
  xml: string;
  included: number;
  skipped: { reason: string; id: string }[];
}

// eslint-disable-next-line no-control-regex -- intentionally strips characters that are illegal in XML 1.0
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const LONE_SURROGATES = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

export function escapeXml(input: unknown): string {
  return String(input ?? "")
    .replace(INVALID_XML, "")
    .replace(LONE_SURROGATES, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Truncate by code points so a surrogate pair is never split. */
export function truncate(s: string, max: number): string {
  const chars = Array.from(s);
  return chars.length <= max ? s : chars.slice(0, max).join("").trim();
}

export function toUsd(amount: number, currency: string | null, rates: FxRates): number | null {
  const code = (currency || "USD").toUpperCase();
  if (code === "USD") return amount;
  const rate = rates[code];
  if (!rate || !Number.isFinite(rate) || rate <= 0) return null;
  return amount / rate;
}

export function resolveImage(url: string | null | undefined): string | null {
  if (!url) return null;
  const u = url.trim();
  if (u.startsWith("https://")) return u;
  if (u.startsWith("/") && !u.startsWith("//")) return SITE_URL + u;
  return null;
}

export function categoryPath(id: string | null, byId: Map<string, FeedCategory>): string {
  const names: string[] = [];
  let cur = id ? byId.get(id) : undefined;
  for (let depth = 0; cur && depth < 4; depth++) {
    names.unshift(cur.name);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return names.join(" > ");
}

export function availability(
  p: Pick<FeedProduct, "stock_quantity" | "stock_status">,
): "in_stock" | "out_of_stock" {
  if (p.stock_status === "out_of_stock") return "out_of_stock";
  if (typeof p.stock_quantity === "number" && p.stock_quantity <= 0) return "out_of_stock";
  return "in_stock";
}

const money = (n: number) => `${n.toFixed(2)} USD`;

export function buildMerchantFeed(
  products: FeedProduct[],
  categories: FeedCategory[],
  rates: FxRates,
  now: Date = new Date(),
): FeedResult {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const skipped: FeedResult["skipped"] = [];
  const items: string[] = [];

  for (const p of products) {
    const title = truncate(htmlToPlainText(p.title ?? ""), 150);
    if (!p.slug || !title) {
      skipped.push({ id: p.id, reason: "missing slug/title" });
      continue;
    }
    const rawPrice = Number(p.price);
    if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
      skipped.push({ id: p.id, reason: "no valid price" });
      continue;
    }
    const price = toUsd(rawPrice, p.currency, rates);
    if (price === null || !(price > 0)) {
      skipped.push({ id: p.id, reason: `no FX rate for ${p.currency}` });
      continue;
    }
    const images = (p.gallery_urls ?? []).map(resolveImage).filter((x): x is string => !!x);
    if (images.length === 0) {
      skipped.push({ id: p.id, reason: "no https image" });
      continue;
    }

    let compareUsd: number | null = null;
    if (p.compare_at_price != null) {
      const c = Number(p.compare_at_price);
      if (Number.isFinite(c) && c > 0) compareUsd = toUsd(c, p.currency, rates);
    }
    const onSale = compareUsd !== null && compareUsd > price;
    const description = truncate(htmlToPlainText(p.description ?? ""), 5000) || title;
    const type = categoryPath(p.category_id, byId);

    items.push(
      [
        "    <item>",
        `      <g:id>${escapeXml(p.id)}</g:id>`,
        `      <title>${escapeXml(title)}</title>`,
        `      <description>${escapeXml(description)}</description>`,
        `      <link>${escapeXml(`${SITE_URL}/products/${p.slug}`)}</link>`,
        `      <g:image_link>${escapeXml(images[0])}</g:image_link>`,
        ...images
          .slice(1, 11)
          .map((u) => `      <g:additional_image_link>${escapeXml(u)}</g:additional_image_link>`),
        `      <g:availability>${availability(p)}</g:availability>`,
        `      <g:price>${onSale ? money(compareUsd as number) : money(price)}</g:price>`,
        ...(onSale ? [`      <g:sale_price>${money(price)}</g:sale_price>`] : []),
        "      <g:condition>new</g:condition>",
        `      <g:brand>${escapeXml(FEED_BRAND)}</g:brand>`,
        "      <g:identifier_exists>no</g:identifier_exists>",
        ...(type ? [`      <g:product_type>${escapeXml(type)}</g:product_type>`] : []),
        "    </item>",
      ].join("\n"),
    );
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">',
    "  <channel>",
    `    <title>${escapeXml(FEED_BRAND)}</title>`,
    `    <link>${SITE_URL}</link>`,
    "    <description>AR Prime Market product feed</description>",
    `    <!-- generated ${now.toISOString()}; included ${items.length}; skipped ${skipped.length} -->`,
    ...items,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return { xml, included: items.length, skipped };
}
