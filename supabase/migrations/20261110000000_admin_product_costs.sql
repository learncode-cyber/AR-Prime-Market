-- Admin-only read of product cost and supplier fields.
-- Browser clients (logged-in customers included) must not read cogs / shipping_cost / supplier
-- columns directly. Admin pages call this RPC; it returns no rows for non-admins.
-- Applied to the live database in Phase 4 of the live work (project vwnxnpgujxtomkxdxuvg).

CREATE OR REPLACE FUNCTION public.admin_product_costs()
RETURNS TABLE (
  id uuid,
  cogs numeric,
  shipping_cost numeric,
  supplier_url text,
  source_url text,
  source_provider text,
  source_product_id text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.cogs, p.shipping_cost, p.supplier_url, p.source_url, p.source_provider, p.source_product_id
  FROM public.products p
  WHERE public.has_role(auth.uid(), 'admin'::public.app_role);
$$;

REVOKE ALL ON FUNCTION public.admin_product_costs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_product_costs() TO authenticated, service_role;
