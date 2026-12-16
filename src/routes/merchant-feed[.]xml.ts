import { createFileRoute } from "@tanstack/react-router";
import { getSitemapClient } from "@/lib/sitemap-utils";
import {
  buildMerchantFeed,
  FEED_COLUMNS,
  type FeedCategory,
  type FeedProduct,
  type FxRates,
} from "@/lib/merchant-feed";

/**
 * Public, read-only Google Merchant Center feed: https://arprimemarket.shop/merchant-feed.xml
 * Same access pattern as /sitemap-products.xml. Only public storefront columns are selected.
 */
export const Route = createFileRoute("/merchant-feed.xml")({
  server: {
    handlers: {
      GET: async () => {
        const headers = {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=900, s-maxage=3600",
          "X-Robots-Tag": "noindex",
        };
        const admin = getSitemapClient();
        if (!admin) {
          return new Response("Feed temporarily unavailable", {
            status: 503,
            headers: { "Retry-After": "300" },
          });
        }
        try {
          const [prod, cat, fx] = await Promise.all([
            admin
              .from("products")
              .select(FEED_COLUMNS)
              .eq("is_active", true)
              .order("created_at", { ascending: false })
              .limit(50000),
            admin.from("categories").select("id, name, parent_id"),
            admin.from("fx_rates").select("currency_code, rate_per_usd"),
          ]);
          if (prod.error) throw prod.error;
          const rates: FxRates = {};
          for (const r of fx.data ?? [])
            rates[String(r.currency_code).toUpperCase()] = Number(r.rate_per_usd);
          const { xml } = buildMerchantFeed(
            (prod.data ?? []) as unknown as FeedProduct[],
            (cat.data ?? []) as FeedCategory[],
            rates,
          );
          return new Response(xml, { status: 200, headers });
        } catch (e) {
          console.error("[merchant-feed]", e);
          return new Response("Feed generation failed", {
            status: 500,
            headers: { "Retry-After": "300" },
          });
        }
      },
    },
  },
});
