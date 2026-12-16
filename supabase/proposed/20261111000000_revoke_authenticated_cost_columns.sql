-- POST-DEPLOY STEP (do NOT apply before the admin pages that use admin_product_costs() are live).
-- Removes direct browser read of cost / supplier columns for logged-in customers.
-- Admin reads go through public.admin_product_costs() (migration 20261110000000).
--
-- A column-level REVOKE does nothing while a table-level SELECT grant exists (the Supabase default),
-- so the table grant is removed first and the safe column list is re-granted.
-- Column list = ADMIN_PRODUCT_COLUMNS in src/lib/admin-product-costs.ts (no cost or supplier fields).

REVOKE SELECT ON public.products FROM authenticated;
GRANT SELECT (id, title, slug, description, price, compare_at_price, stock_quantity, stock_status, is_active,
  created_at, updated_at, category_id, gallery_urls, sku, weight_kg, dimensions, currency, rating, review_count,
  last_stock_sync, external_id, source, tags, status, target_markets) ON public.products TO authenticated;

REVOKE SELECT ON public.product_variants FROM authenticated;
GRANT SELECT (id, product_id, name, value, additional_price, stock_quantity, sku, created_at, title,
  option1_name, option1_value, option2_name, option2_value, retail_price, image_url, external_variant_id,
  is_available) ON public.product_variants TO authenticated;

-- ROLLBACK (only if an admin page breaks):
--   GRANT SELECT ON public.products TO authenticated;
--   GRANT SELECT ON public.product_variants TO authenticated;
