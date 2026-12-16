import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { defaultRateLimiter, clientKeyFromRequest } from "@/lib/gateway";
import { buildNotices, WINDOW_MS, type Notice, type RecentOrderRow } from "@/lib/recent-orders";

/**
 * GET /api/public/recent-orders  ->  { notices: Notice[] }
 * Truthful social proof built from REAL orders of the last 24 h (see src/lib/recent-orders.ts).
 * Exposes only product titles/images and order ages — never customer data. The service role is
 * used server-side because the orders table is (correctly) not readable by visitors.
 */
const TTL_MS = 5 * 60_000;
let cache: { at: number; notices: Notice[] } | null = null;

async function load(): Promise<Notice[]> {
  const since = new Date(Date.now() - WINDOW_MS).toISOString();
  const { data: orders, error } = await supabaseAdmin
    .from("orders")
    .select("id, created_at, status, payment_status")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error || !orders?.length) return [];

  const ids = orders.map((o) => o.id);
  const { data: items } = await supabaseAdmin
    .from("order_items")
    .select("order_id, product_id, product_title, title, image_url")
    .in("order_id", ids);

  const productIds = [
    ...new Set((items ?? []).map((i) => i.product_id).filter((x): x is string => !!x)),
  ];
  const slugs = new Map<string, string | null>();
  if (productIds.length) {
    const { data: prods } = await supabaseAdmin
      .from("products")
      .select("id, slug")
      .eq("is_active", true)
      .in("id", productIds);
    for (const p of prods ?? []) slugs.set(p.id, p.slug ?? null);
  }

  const byOrder = new Map(orders.map((o) => [o.id, o]));
  const rows: RecentOrderRow[] = (items ?? []).flatMap((i) => {
    const o = byOrder.get(i.order_id);
    // An order without a timestamp cannot be shown to be "recent": never guess.
    if (!o || !o.created_at) return [];
    return [
      {
        order_id: o.id,
        created_at: o.created_at,
        status: o.status,
        payment_status: o.payment_status,
        product_id: i.product_id,
        product_title: i.product_title ?? i.title,
        image_url: i.image_url,
        slug: i.product_id ? (slugs.get(i.product_id) ?? null) : null,
      },
    ];
  });
  return buildNotices(rows);
}

export const Route = createFileRoute("/api/public/recent-orders")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const headers = {
          "Content-Type": "application/json",
          "Cache-Control": "public, max-age=60",
        };
        if (
          !defaultRateLimiter.check(clientKeyFromRequest(request, "recent-orders"), 60, 60_000)
            .allowed
        ) {
          return new Response(JSON.stringify({ notices: [] }), {
            status: 429,
            headers: { ...headers, "Retry-After": "60" },
          });
        }
        try {
          if (!cache || Date.now() - cache.at > TTL_MS)
            cache = { at: Date.now(), notices: await load() };
          return new Response(JSON.stringify({ notices: cache.notices }), { status: 200, headers });
        } catch (e) {
          console.error("[recent-orders]", e instanceof Error ? e.message : e);
          return new Response(JSON.stringify({ notices: [] }), { status: 200, headers });
        }
      },
    },
  },
});
