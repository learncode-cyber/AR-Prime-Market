import { supabase } from "@/integrations/supabase/client";

/**
 * Product columns the browser may read. Cost and supplier fields (cogs, shipping_cost,
 * supplier_url, source_url, source_product_id, source_provider) are NOT in this list.
 * Admins get them from the admin-only RPC `admin_product_costs`, which returns no rows for others.
 */
export const ADMIN_PRODUCT_COLUMNS =
  "id, title, slug, description, price, compare_at_price, stock_quantity, stock_status, is_active, created_at, updated_at, category_id, gallery_urls, sku, weight_kg, dimensions, currency, rating, review_count, last_stock_sync, external_id, source, tags, status, target_markets";

export interface AdminProductCosts {
  cogs: number | null;
  shipping_cost: number | null;
  supplier_url: string | null;
  source_url: string | null;
  source_provider: string | null;
  source_product_id: string | null;
}

/** Adds admin-only cost fields to product rows. Non-admins receive the rows unchanged. */
export async function mergeAdminCosts<T extends { id: string }>(
  rows: T[],
): Promise<(T & Partial<AdminProductCosts>)[]> {
  if (rows.length === 0) return rows;
  const { data, error } = await supabase.rpc("admin_product_costs");
  if (error || !data) return rows;
  const byId = new Map(data.map((c) => [c.id, c]));
  return rows.map((r) => {
    const c = byId.get(r.id);
    if (!c) return r;
    const { id: _id, ...costs } = c;
    return { ...r, ...costs };
  });
}
