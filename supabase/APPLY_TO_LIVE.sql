-- APPLY_TO_LIVE.sql — run in the Supabase SQL Editor AFTER taking a backup.
-- Order: 8 pending migrations, then the lock-down, then page_views. Each part is re-run safe.
-- The get_agent_memory_context fix (20261101) is already on live and is not repeated here.

-- ===== migrations/20260620142349_e5028455-07ac-4bf2-97bc-2015331b7c05.sql =====
REVOKE SELECT (cogs, shipping_cost, supplier_url, source_url, source_product_id, source_provider) ON public.products FROM anon, authenticated;
REVOKE SELECT (cogs) ON public.product_variants FROM anon, authenticated;
-- ===== migrations/20260722090000_a1e4f9b2-get-user-roles-rpc.sql =====
-- Module 3 (Global Authentication — RBAC foundation)
--
-- Adds a get_user_roles() RPC so the client can fetch ALL of a user's roles
-- in one call, instead of calling has_role() once per possible enum value.
-- This is additive only — it does not alter user_roles, app_role, or
-- has_role(), all of which already exist. See
-- docs/architecture/GLOBAL_AUTH_RBAC.md for the full module writeup,
-- including a documented gap this migration does NOT fix: the
-- supabase/migrations/ history has no baseline migration that creates
-- app_role/user_roles (or most other core tables) — they predate this
-- migrations folder. That is a separate, larger reconciliation effort
-- requiring a live `supabase db dump` against the actual project, which
-- cannot be safely done from this sandbox — flagged, not silently patched.

CREATE OR REPLACE FUNCTION public.get_user_roles(p_user uuid)
RETURNS public.app_role[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(array_agg(ur.role ORDER BY ur.role), ARRAY[]::public.app_role[])
  FROM public.user_roles ur
  WHERE ur.user_id = p_user;
$$;

ALTER FUNCTION public.get_user_roles(uuid) OWNER TO postgres;

REVOKE ALL ON FUNCTION public.get_user_roles(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_roles(uuid) TO anon, authenticated, service_role;

-- ===== migrations/20260723090000_b7c1e4a3-fix-cron-domain-and-auth.sql =====
-- Fixes 4 pg_cron jobs discovered pointing at a stale Lovable preview
-- domain (project--0e6af46a-....lovable.app) instead of the confirmed
-- production domain. Left as-is, these would have silently stopped
-- working the moment the app moved off that preview URL: blog
-- auto-generation, dropship stock sync, the agent scheduler tick, and
-- voice-call dispatch would all fail with no visible error anywhere.
--
-- Two of the four (generate-blog, voice/dispatch) were also sending the
-- Supabase anon/publishable key as their auth header instead of a proper
-- cron secret — upgraded here to the same dynamic
-- integration_secrets(provider='cron') lookup the other two jobs already
-- used, matching what the API Gateway's verifyCronRequest() (see
-- src/lib/gateway/cronAuth.ts) actually checks for.
--
-- See docs/devops/CRON_SCHEDULING.md for the full picture, including how
-- to rotate the cron secret if it's ever changed.

-- ---------------------------------------------------------------------
-- 1. Blog generation (was: daily 4am, anon key, stale URL)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_blog_generation_cron()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT api_key INTO v_secret FROM public.integration_secrets WHERE provider = 'cron' LIMIT 1;
  IF v_secret IS NULL THEN
    RAISE LOG 'run_blog_generation_cron: no cron secret configured, skipping';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := 'https://arprimemarket.shop/api/public/cron/generate-blog',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb
  ) INTO v_request_id;
  RETURN v_request_id;
END;
$$;

DO $$ BEGIN
  PERFORM cron.unschedule('ai-seo-blog-daily-4am');
EXCEPTION WHEN OTHERS THEN NULL; END $$;

SELECT cron.schedule(
  'ai-seo-blog-daily-4am',
  '0 4 * * *',
  $$ SELECT public.run_blog_generation_cron(); $$
);

-- ---------------------------------------------------------------------
-- 2. Dropship stock sync (was: hourly, stale URL only — secret handling
--    was already correct via run_stock_sync_cron(), just fixing the URL)
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.run_stock_sync_cron()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT api_key INTO v_secret FROM public.integration_secrets WHERE provider = 'cron' LIMIT 1;
  IF v_secret IS NULL THEN
    RAISE LOG 'run_stock_sync_cron: no cron secret configured, skipping';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := 'https://arprimemarket.shop/api/public/cron/sync-stock',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb
  ) INTO v_request_id;
  RETURN v_request_id;
END;
$$;
-- (job 'sync-dropship-stock-hourly' already calls this function by name,
-- so re-pointing the function body is sufficient — no reschedule needed.)

-- ---------------------------------------------------------------------
-- 3. Agent scheduler tick (was: every minute, stale URL only — secret
--    handling was already correct)
-- ---------------------------------------------------------------------
DO $$
DECLARE jid bigint;
BEGIN
  SELECT jobid INTO jid FROM cron.job WHERE jobname = 'agent-tick-every-minute';
  IF jid IS NOT NULL THEN
    PERFORM cron.unschedule(jid);
  END IF;
END $$;

SELECT cron.schedule(
  'agent-tick-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://arprimemarket.shop/api/public/cron/agent-tick',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', COALESCE(
        (SELECT api_key FROM public.integration_secrets WHERE provider = 'cron' LIMIT 1),
        ''
      )
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ---------------------------------------------------------------------
-- 4. Voice agent dispatch (was: every minute, anon key, stale URL)
-- ---------------------------------------------------------------------
DO $$
DECLARE jid bigint;
BEGIN
  SELECT jobid INTO jid FROM cron.job WHERE jobname = 'voice-agent-dispatch-every-minute';
  IF jid IS NOT NULL THEN
    PERFORM cron.unschedule(jid);
  END IF;
END $$;

SELECT cron.schedule(
  'voice-agent-dispatch-every-minute',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://arprimemarket.shop/api/public/voice/dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', COALESCE(
        (SELECT api_key FROM public.integration_secrets WHERE provider = 'cron' LIMIT 1),
        ''
      )
    ),
    body := '{}'::jsonb
  );
  $$
);

-- ===== migrations/20260723090100_c8d2f5b4-schedule-seo-and-security-scans.sql =====
-- Two routes existed with a working CRON_SECRET auth check but NO
-- scheduler ever calling them: /api/public/seo/cron (re-scans SEO —
-- sitemaps, meta tags, structured data) and
-- /api/public/cron/zero-trust-scan (security posture scan). Neither
-- appeared anywhere in supabase/migrations' cron.schedule calls before
-- this migration — they were dead code from a scheduling standpoint.
--
-- /api/public/seo/post-deploy is deliberately NOT scheduled here — its
-- name and design (accepts an optional deploy_id in the POST body) both
-- indicate it's meant to be called once per deployment by the deploy
-- pipeline (e.g. scripts/hostinger-deploy.mjs, or a CI step), not on a
-- timer. Scheduling it periodically would misrepresent what "post-deploy"
-- means. See docs/devops/CRON_SCHEDULING.md for how to wire that call in.
--
-- Both jobs below respect the same 'seo_auto_rescan' feature flag their
-- routes already check internally, so disabling that flag in the admin
-- panel pauses actual work without needing to unschedule anything.

CREATE OR REPLACE FUNCTION public.run_seo_scan_cron()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT api_key INTO v_secret FROM public.integration_secrets WHERE provider = 'cron' LIMIT 1;
  IF v_secret IS NULL THEN
    RAISE LOG 'run_seo_scan_cron: no cron secret configured, skipping';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := 'https://arprimemarket.shop/api/public/seo/cron',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb
  ) INTO v_request_id;
  RETURN v_request_id;
END;
$$;

DO $$ BEGIN
  PERFORM cron.unschedule('seo-auto-rescan-daily-5am');
EXCEPTION WHEN OTHERS THEN NULL; END $$;

-- Staggered from the 4am blog-generation job so they don't compete for
-- the single Hostinger Node process's resources at the same minute.
SELECT cron.schedule(
  'seo-auto-rescan-daily-5am',
  '0 5 * * *',
  $$ SELECT public.run_seo_scan_cron(); $$
);

CREATE OR REPLACE FUNCTION public.run_zero_trust_scan_cron()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT api_key INTO v_secret FROM public.integration_secrets WHERE provider = 'cron' LIMIT 1;
  IF v_secret IS NULL THEN
    RAISE LOG 'run_zero_trust_scan_cron: no cron secret configured, skipping';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := 'https://arprimemarket.shop/api/public/cron/zero-trust-scan',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb
  ) INTO v_request_id;
  RETURN v_request_id;
END;
$$;

DO $$ BEGIN
  PERFORM cron.unschedule('zero-trust-scan-daily-3am');
EXCEPTION WHEN OTHERS THEN NULL; END $$;

SELECT cron.schedule(
  'zero-trust-scan-daily-3am',
  '0 3 * * *',
  $$ SELECT public.run_zero_trust_scan_cron(); $$
);

-- ===== migrations/20260729080000_d4e8f1a7-fix-create-order-currency.sql =====
-- CRITICAL FIX: the server-side create_order() function — the actual,
-- authoritative order-creation logic, not just the client-side cart
-- display — summed each line item's `unit_price` directly with NO
-- currency conversion, then hardcoded the resulting order's `currency` to
-- 'USD' regardless of what currency the products were actually priced in.
-- For a product priced in any non-USD currency (or a cart mixing
-- currencies), this silently created a wrong `total_amount` on the actual
-- order record — the same bug fixed client-side in the cart/checkout UI
-- (Module 18), but here it's the number that actually gets charged and
-- stored, which the client-side fix alone could never correct.
--
-- Fix: a small `fx_rates` reference table (server-side, since a live HTTP
-- call inside a checkout transaction would be slow and adds an external
-- dependency to the critical path) that create_order() converts every line
-- item into USD through before summing. Kept fresh by a new cron route
-- (see the companion migration + src/routes/api/public/cron/sync-fx-rates.ts)
-- that mirrors the exact same rates the customer-facing CurrencyContext
-- already fetches live — same source, same numbers, just cached
-- server-side for checkout-time reliability.

CREATE TABLE IF NOT EXISTS public.fx_rates (
  currency_code text PRIMARY KEY,
  rate_per_usd numeric NOT NULL, -- units of this currency per 1 USD
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.fx_rates ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  -- Exchange rates are public by design (shown to shoppers); the roles are named explicitly.
  DROP POLICY IF EXISTS "fx_rates readable by everyone" ON public.fx_rates;
CREATE POLICY "fx_rates readable by everyone"
    ON public.fx_rates FOR SELECT
    TO anon, authenticated
    USING (true);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  DROP POLICY IF EXISTS "fx_rates writable by admin only" ON public.fx_rates;
CREATE POLICY "fx_rates writable by admin only"
    ON public.fx_rates FOR ALL
    USING (has_role(auth.uid(), 'admin'::app_role))
    WITH CHECK (has_role(auth.uid(), 'admin'::app_role));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Seed with the same values used as the client-side fallback
-- (src/context/CurrencyContext.tsx's defaultCurrencies) so server-side
-- conversion is sane even before the sync cron has run once.
INSERT INTO public.fx_rates (currency_code, rate_per_usd) VALUES
  ('USD', 1),
  ('AED', 3.6725),
  ('SAR', 3.75),
  ('BDT', 120.5),
  ('INR', 84.3),
  ('EUR', 0.928),
  ('GBP', 0.795),
  ('JPY', 149.4),
  ('CNY', 7.23),
  ('KRW', 1325.0),
  ('CAD', 1.325),
  ('AUD', 1.566),
  ('TRY', 32.53),
  ('BRL', 5.783),
  ('PKR', 279.5),
  ('RUB', 91.57)
ON CONFLICT (currency_code) DO NOTHING;

-- Helper: USD-equivalent of `amount` denominated in `currency`. Unknown
-- currencies fail safe to a 1:1 rate (treated as USD) rather than raising
-- — an order should never hard-fail because a currency code was typo'd or
-- a new currency hasn't been added to fx_rates yet; it should just not
-- silently apply a wrong conversion multiplier either. 1:1 is the least
-- harmful assumption for a currency this table doesn't recognize.
CREATE OR REPLACE FUNCTION public.to_usd(amount numeric, currency text)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT amount / COALESCE(
    (SELECT rate_per_usd FROM public.fx_rates WHERE currency_code = COALESCE(currency, 'USD')),
    1
  );
$$;

-- Re-create create_order with currency-aware totals. Signature is
-- unchanged (drop-in replacement — every existing caller keeps working).
CREATE OR REPLACE FUNCTION public.create_order(p_items jsonb, p_shipping jsonb, p_email text DEFAULT NULL::text, p_coupon_code text DEFAULT NULL::text, p_payment_method text DEFAULT 'cod'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_guest_token text := NULL;
  v_order_id uuid;
  v_order_number text;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_total numeric := 0;
  v_item jsonb;
  v_product record;
  v_variant record;
  v_has_variant boolean;
  v_variant_value text;
  v_unit_price numeric;
  v_unit_price_usd numeric;
  v_qty int;
  v_title text;
  v_image text;
  v_coupon record;
  v_payment_method text;
  v_estimated_delivery timestamptz;
  v_ship_name text;
  v_ship_phone text;
  v_ship_line1 text;
  v_ship_line2 text;
  v_ship_city text;
  v_ship_state text;
  v_ship_postal text;
  v_ship_country text;
  v_ship_country_name text;
  v_ship_notes text;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  IF v_user IS NULL THEN
    v_guest_token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  END IF;

  v_payment_method := lower(coalesce(nullif(trim(p_payment_method), ''), 'cod'));
  IF v_payment_method NOT IN ('cod','bkash','nagad','rocket','binance','bank_transfer','card') THEN
    RAISE EXCEPTION 'Unsupported payment method: %', v_payment_method;
  END IF;

  v_estimated_delivery := now() + INTERVAL '5 days';

  v_ship_name         := COALESCE(p_shipping->>'name', p_shipping->>'full_name', p_shipping->>'customer_name');
  v_ship_phone        := COALESCE(p_shipping->>'phone', p_shipping->>'customer_phone');
  v_ship_line1        := COALESCE(p_shipping->>'line1', p_shipping->>'address', p_shipping->>'address_line1');
  v_ship_line2        := COALESCE(p_shipping->>'line2', p_shipping->>'address_line2');
  v_ship_city         := p_shipping->>'city';
  v_ship_state        := COALESCE(p_shipping->>'state', p_shipping->>'region');
  v_ship_postal       := COALESCE(p_shipping->>'postal_code', p_shipping->>'postal', p_shipping->>'zip');
  v_ship_country      := COALESCE(p_shipping->>'country', p_shipping->>'country_code');
  v_ship_country_name := COALESCE(p_shipping->>'country_name', p_shipping->>'countryName');
  v_ship_notes        := COALESCE(p_shipping->>'notes', p_shipping->>'customer_note');

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := GREATEST(1, COALESCE((v_item->>'quantity')::int, 1));

    SELECT id, title, price, currency, is_active, stock_quantity, gallery_urls
      INTO v_product
      FROM public.products
     WHERE id = (v_item->>'product_id')::uuid
     FOR UPDATE;

    IF v_product.id IS NULL OR NOT v_product.is_active THEN
      RAISE EXCEPTION 'Product unavailable: %', v_item->>'product_id';
    END IF;

    IF v_product.stock_quantity IS NOT NULL AND v_product.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for %', v_product.title;
    END IF;

    v_unit_price := v_product.price;

    IF (v_item->>'variant_id') IS NOT NULL AND length(v_item->>'variant_id') > 0 THEN
      SELECT id, name, value, additional_price, stock_quantity
        INTO v_variant
        FROM public.product_variants
       WHERE id = (v_item->>'variant_id')::uuid
         AND product_id = v_product.id
       FOR UPDATE;

      IF v_variant.id IS NULL THEN
        RAISE EXCEPTION 'Invalid variant';
      END IF;

      IF v_variant.stock_quantity IS NOT NULL AND v_variant.stock_quantity < v_qty THEN
        RAISE EXCEPTION 'Insufficient stock for variant %', v_variant.value;
      END IF;

      -- Variant additional_price is assumed to be in the SAME currency as
      -- the parent product's price (it's a delta, not an independent
      -- price) — this matches how the client-side VariantSelector treats
      -- it (Module 18).
      v_unit_price := v_unit_price + COALESCE(v_variant.additional_price, 0);
    END IF;

    -- THE FIX: convert this line's unit price to USD BEFORE accumulating
    -- into v_subtotal. Previously this summed raw v_unit_price values
    -- regardless of each product's actual currency — meaningless
    -- arithmetic for any cart with a non-USD-priced product, or any mix.
    v_unit_price_usd := public.to_usd(v_unit_price, v_product.currency);
    v_subtotal := v_subtotal + (v_unit_price_usd * v_qty);
  END LOOP;

  IF p_coupon_code IS NOT NULL AND length(trim(p_coupon_code)) > 0 THEN
    SELECT * INTO v_coupon FROM public.coupons
     WHERE code = upper(trim(p_coupon_code)) AND is_active = true LIMIT 1;
    IF v_coupon.id IS NULL THEN RAISE EXCEPTION 'Invalid coupon'; END IF;
    IF v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < now() THEN RAISE EXCEPTION 'Coupon expired'; END IF;
    IF v_coupon.min_order_amount IS NOT NULL AND v_subtotal < v_coupon.min_order_amount THEN RAISE EXCEPTION 'Order below coupon minimum'; END IF;
    IF v_coupon.discount_type = 'percentage' THEN
      v_discount := v_subtotal * COALESCE(v_coupon.discount_value, 0) / 100;
    ELSE
      -- Fixed-amount coupons are assumed to be denominated in USD, matching
      -- v_subtotal now always being USD-pivot. The `coupons` table has no
      -- currency column (a pre-existing gap — see
      -- docs/architecture/OUTSTANDING_ITEMS_REPORT.md item #1) — if your
      -- existing fixed coupons were created assuming BDT amounts, they will
      -- now discount the wrong amount. Verify your coupon data.
      v_discount := COALESCE(v_coupon.discount_value, 0);
    END IF;
  END IF;

  v_total := GREATEST(0, v_subtotal - v_discount);

  INSERT INTO public.orders (
    user_id, guest_token, guest_email, total_amount, subtotal, discount_amount,
    shipping_address, payment_method, status, currency, estimated_delivery,
    customer_name, customer_phone, customer_email, customer_note,
    shipping_line1, shipping_line2, shipping_city, shipping_state,
    shipping_postal_code, shipping_country, shipping_country_name
  ) VALUES (
    v_user, v_guest_token, p_email, v_total, v_subtotal, v_discount,
    p_shipping::text, v_payment_method, 'pending'::order_status, 'USD', v_estimated_delivery,
    v_ship_name, v_ship_phone, COALESCE(p_email, p_shipping->>'email'), v_ship_notes,
    v_ship_line1, v_ship_line2, v_ship_city, v_ship_state,
    v_ship_postal, v_ship_country, v_ship_country_name
  )
  RETURNING id, order_number INTO v_order_id, v_order_number;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := GREATEST(1, COALESCE((v_item->>'quantity')::int, 1));

    SELECT id, title, price, currency, gallery_urls INTO v_product
      FROM public.products WHERE id = (v_item->>'product_id')::uuid;

    v_unit_price := v_product.price;
    v_title := v_product.title;
    v_image := COALESCE((v_item->>'image_url'), (v_product.gallery_urls)[1]);
    v_has_variant := false;
    v_variant_value := NULL;

    IF (v_item->>'variant_id') IS NOT NULL AND length(v_item->>'variant_id') > 0 THEN
      SELECT id, value, additional_price INTO v_variant
        FROM public.product_variants
       WHERE id = (v_item->>'variant_id')::uuid AND product_id = v_product.id;

      IF v_variant.id IS NOT NULL THEN
        v_has_variant := true;
        v_variant_value := v_variant.value;
        v_unit_price := v_unit_price + COALESCE(v_variant.additional_price, 0);
        v_title := v_title || ' (' || COALESCE(v_variant.value, '') || ')';

        UPDATE public.product_variants
           SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 0) - v_qty)
         WHERE id = v_variant.id;
      END IF;
    END IF;

    UPDATE public.products
       SET stock_quantity = GREATEST(0, COALESCE(stock_quantity, 0) - v_qty),
           stock_status = CASE
             WHEN GREATEST(0, COALESCE(stock_quantity, 0) - v_qty) = 0 THEN 'out_of_stock'
             ELSE stock_status
           END,
           updated_at = now()
     WHERE id = v_product.id;

    -- order_items.unit_price is stored in USD (matching orders.currency =
    -- 'USD') so the order-receipt display (Module 19,
    -- formatInCurrency(item.unit_price, order.currency)) is internally
    -- consistent — previously this stored the raw native-currency price
    -- while the order claimed to be in USD, an inconsistency between the
    -- order total and its own line items.
    INSERT INTO public.order_items (
      order_id, product_id, variant_id, title, quantity, unit_price, image_url, variant_label
    ) VALUES (
      v_order_id, v_product.id, NULLIF(v_item->>'variant_id','')::uuid,
      v_title, v_qty, public.to_usd(v_unit_price, v_product.currency), v_image, v_variant_value
    );
  END LOOP;

  INSERT INTO public.email_logs (to_address, subject, body, status)
  VALUES (
    COALESCE(p_email, (p_shipping->>'email')),
    'Order confirmation — ' || v_order_number,
    'Your order ' || v_order_number || ' has been received. Total: ' || v_total::text || ' USD. Payment method: ' || v_payment_method || '. Estimated delivery: ' || to_char(v_estimated_delivery, 'Mon DD, YYYY') || '.',
    'pending'
  );

  RETURN jsonb_build_object(
    'order_id', v_order_id,
    'order_number', v_order_number,
    'guest_token', v_guest_token,
    'total', v_total,
    'subtotal', v_subtotal,
    'discount', v_discount,
    'payment_method', v_payment_method,
    'estimated_delivery', v_estimated_delivery
  );
END;
$function$;

-- ===== migrations/20260729080100_e5f9a2b8-schedule-fx-rates-sync.sql =====
-- Schedules the fx-rates sync route added alongside the create_order
-- currency fix (migration 20260729080000_d4e8f1a7_*.sql). Runs hourly —
-- exchange rates don't need to be fresher than that for a reference table
-- whose main job is being a safe, fast, non-external-dependency source
-- for the create_order() function during checkout.

CREATE OR REPLACE FUNCTION public.run_fx_rates_sync_cron()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_secret text;
  v_request_id bigint;
BEGIN
  SELECT api_key INTO v_secret FROM public.integration_secrets WHERE provider = 'cron' LIMIT 1;
  IF v_secret IS NULL THEN
    RAISE LOG 'run_fx_rates_sync_cron: no cron secret configured, skipping';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := 'https://arprimemarket.shop/api/public/cron/sync-fx-rates',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb
  ) INTO v_request_id;
  RETURN v_request_id;
END;
$$;

DO $$ BEGIN
  PERFORM cron.unschedule('fx-rates-sync-hourly');
EXCEPTION WHEN OTHERS THEN NULL; END $$;

SELECT cron.schedule(
  'fx-rates-sync-hourly',
  '0 * * * *',
  $$ SELECT public.run_fx_rates_sync_cron(); $$
);

-- ===== migrations/20260823-module-23-arq-master-os.sql =====
-- Module 23: ARQ Master OS Agent Tables & Functions
-- Creates all required infrastructure for Apply Flow system

-- Table 1: agent_tasks
CREATE TABLE IF NOT EXISTS public.agent_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_type VARCHAR(50) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending',
  source VARCHAR(20) NOT NULL,
  source_user_id UUID,
  priority INTEGER NOT NULL DEFAULT 3,
  input_data JSONB,
  result JSONB,
  error_message TEXT,
  started_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE,
  execution_time_ms INTEGER,
  retry_count INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
-- Ensure columns exist when the table is already live (IF NOT EXISTS skips it).
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS task_type VARCHAR(50);
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS status VARCHAR(50)  DEFAULT 'pending';
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS source VARCHAR(20);
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS source_user_id UUID;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS priority INTEGER  DEFAULT 3;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS input_data JSONB;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS result JSONB;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS error_message TEXT;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS started_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS execution_time_ms INTEGER;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE  DEFAULT now();
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE  DEFAULT now();

ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS task_type VARCHAR(50);
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS status VARCHAR(50)  DEFAULT 'pending';
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS source VARCHAR(20);
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS source_user_id UUID;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS priority INTEGER  DEFAULT 3;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS input_data JSONB;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS result JSONB;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS error_message TEXT;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS started_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS execution_time_ms INTEGER;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0;
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE  DEFAULT now();
ALTER TABLE public.agent_tasks ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE  DEFAULT now();


CREATE INDEX IF NOT EXISTS idx_agent_tasks_status ON agent_tasks(status);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_created_at ON agent_tasks(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_source ON agent_tasks(source);

ALTER TABLE agent_tasks ENABLE ROW LEVEL SECURITY;

-- Table 2: agent_memory
CREATE TABLE IF NOT EXISTS public.agent_memory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id VARCHAR(50) NOT NULL,
  context_type VARCHAR(50) NOT NULL,
  content JSONB NOT NULL,
  metadata JSONB,
  expires_at TIMESTAMP WITH TIME ZONE,
  retention_days INTEGER DEFAULT 30,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
-- Ensure columns exist when the table is already live (IF NOT EXISTS skips it).
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS agent_id VARCHAR(50);
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS context_type VARCHAR(50);
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS content JSONB;
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS metadata JSONB;
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS retention_days INTEGER DEFAULT 30;
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE  DEFAULT now();
ALTER TABLE public.agent_memory ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE  DEFAULT now();


CREATE INDEX IF NOT EXISTS idx_agent_memory_agent_id ON agent_memory(agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_memory_context_type ON agent_memory(context_type);

ALTER TABLE agent_memory ENABLE ROW LEVEL SECURITY;

-- Table 3: agent_decisions
CREATE TABLE IF NOT EXISTS public.agent_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  agent_id VARCHAR(50) NOT NULL,
  decision_type VARCHAR(50) NOT NULL,
  decision_reasoning JSONB,
  approved_by UUID,
  approval_timestamp TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
-- Ensure columns exist when the table is already live (IF NOT EXISTS skips it).
ALTER TABLE public.agent_decisions ADD COLUMN IF NOT EXISTS task_id UUID  REFERENCES agent_tasks(id) ON DELETE CASCADE;
ALTER TABLE public.agent_decisions ADD COLUMN IF NOT EXISTS agent_id VARCHAR(50);
ALTER TABLE public.agent_decisions ADD COLUMN IF NOT EXISTS decision_type VARCHAR(50);
ALTER TABLE public.agent_decisions ADD COLUMN IF NOT EXISTS decision_reasoning JSONB;
ALTER TABLE public.agent_decisions ADD COLUMN IF NOT EXISTS approved_by UUID;
ALTER TABLE public.agent_decisions ADD COLUMN IF NOT EXISTS approval_timestamp TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.agent_decisions ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE  DEFAULT now();


CREATE INDEX IF NOT EXISTS idx_agent_decisions_task_id ON agent_decisions(task_id);
CREATE INDEX IF NOT EXISTS idx_agent_decisions_created_at ON agent_decisions(created_at DESC);

ALTER TABLE agent_decisions ENABLE ROW LEVEL SECURITY;

-- Table 4: agent_config
CREATE TABLE IF NOT EXISTS public.agent_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_type VARCHAR(50) NOT NULL UNIQUE,
  settings JSONB NOT NULL DEFAULT '{}',
  rate_limit_auto_exec INTEGER DEFAULT 100,
  rate_limit_escalated INTEGER DEFAULT 10,
  enabled BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
-- Ensure columns exist when the table is already live (IF NOT EXISTS skips it).
ALTER TABLE public.agent_config ADD COLUMN IF NOT EXISTS agent_type VARCHAR(50)  UNIQUE;
ALTER TABLE public.agent_config ADD COLUMN IF NOT EXISTS settings JSONB  DEFAULT '{}';
ALTER TABLE public.agent_config ADD COLUMN IF NOT EXISTS rate_limit_auto_exec INTEGER DEFAULT 100;
ALTER TABLE public.agent_config ADD COLUMN IF NOT EXISTS rate_limit_escalated INTEGER DEFAULT 10;
ALTER TABLE public.agent_config ADD COLUMN IF NOT EXISTS enabled BOOLEAN DEFAULT true;
ALTER TABLE public.agent_config ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE  DEFAULT now();
ALTER TABLE public.agent_config ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE  DEFAULT now();


ALTER TABLE agent_config ENABLE ROW LEVEL SECURITY;

INSERT INTO agent_config (agent_type, settings) VALUES (
  'CHRO',
  '{"telegram_bot_token":"SET_VIA_ENV","notification_channels":["telegram"]}'::jsonb
) ON CONFLICT (agent_type) DO NOTHING;

-- Table 5: agent_notifications
CREATE TABLE IF NOT EXISTS public.agent_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES agent_tasks(id) ON DELETE SET NULL,
  notification_type VARCHAR(50) NOT NULL,
  channel VARCHAR(50) NOT NULL,
  recipient VARCHAR(100),
  subject TEXT,
  message TEXT,
  sent_at TIMESTAMP WITH TIME ZONE,
  delivery_status VARCHAR(20) DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
-- Ensure columns exist when the table is already live (IF NOT EXISTS skips it).
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS task_id UUID REFERENCES agent_tasks(id) ON DELETE SET NULL;
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS notification_type VARCHAR(50);
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS channel VARCHAR(50);
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS recipient VARCHAR(100);
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS subject TEXT;
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS message TEXT;
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS sent_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS delivery_status VARCHAR(20) DEFAULT 'pending';
ALTER TABLE public.agent_notifications ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE  DEFAULT now();


CREATE INDEX IF NOT EXISTS idx_agent_notifications_task_id ON agent_notifications(task_id);
CREATE INDEX IF NOT EXISTS idx_agent_notifications_created_at ON agent_notifications(created_at DESC);

ALTER TABLE agent_notifications ENABLE ROW LEVEL SECURITY;

-- Table 6: performance_metrics (Module 24)
CREATE TABLE IF NOT EXISTS public.performance_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stage_name VARCHAR(50) NOT NULL,
  execution_time_ms INTEGER NOT NULL,
  task_type VARCHAR(50) NOT NULL,
  success BOOLEAN NOT NULL DEFAULT true,
  error_message TEXT,
  metadata JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
-- Ensure columns exist when the table is already live (IF NOT EXISTS skips it).
ALTER TABLE public.performance_metrics ADD COLUMN IF NOT EXISTS stage_name VARCHAR(50);
ALTER TABLE public.performance_metrics ADD COLUMN IF NOT EXISTS execution_time_ms INTEGER;
ALTER TABLE public.performance_metrics ADD COLUMN IF NOT EXISTS task_type VARCHAR(50);
ALTER TABLE public.performance_metrics ADD COLUMN IF NOT EXISTS success BOOLEAN  DEFAULT true;
ALTER TABLE public.performance_metrics ADD COLUMN IF NOT EXISTS error_message TEXT;
ALTER TABLE public.performance_metrics ADD COLUMN IF NOT EXISTS metadata JSONB;
ALTER TABLE public.performance_metrics ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE  DEFAULT now();


CREATE INDEX IF NOT EXISTS idx_perf_metrics_stage ON performance_metrics(stage_name);
CREATE INDEX IF NOT EXISTS idx_perf_metrics_created_at ON performance_metrics(created_at DESC);

ALTER TABLE performance_metrics ENABLE ROW LEVEL SECURITY;

-- RPC Functions
CREATE OR REPLACE FUNCTION public.has_role(
  user_id UUID,
  role_name TEXT
) RETURNS BOOLEAN AS $$
BEGIN
  IF role_name = 'admin' THEN
    RETURN user_id::text IN (SELECT id::text FROM auth.users WHERE email LIKE '%@admin%');
  ELSIF role_name = 'agent' THEN
    RETURN TRUE;
  ELSE
    RETURN FALSE;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- ===== migrations/20260823-module-24-phase-1-metrics.sql =====
-- Module 24 Phase 1: Performance Metrics Infrastructure
-- Creates the table (it did not exist) and restricts access to the service role.
-- The previous version had no TO clause, so its USING (true) policy applied to PUBLIC.
CREATE TABLE IF NOT EXISTS public.performance_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_type text NOT NULL,
  execution_time_ms integer NOT NULL CHECK (execution_time_ms >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.performance_metrics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.performance_metrics FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.performance_metrics TO service_role;

DROP POLICY IF EXISTS "Service role can access metrics" ON public.performance_metrics;
CREATE POLICY "Service role can access metrics"
  ON public.performance_metrics FOR ALL TO service_role
  USING (true) WITH CHECK (true);

-- Index for analysis queries
CREATE INDEX IF NOT EXISTS idx_perf_metrics_execution_time ON public.performance_metrics(execution_time_ms DESC);
CREATE INDEX IF NOT EXISTS idx_perf_metrics_task_type ON public.performance_metrics(task_type);

-- ===== proposed/20261024000000_lock_down_server_only_rpcs.sql =====
-- =============================================================================
-- PROPOSED (NOT APPLIED) — review, test on a Supabase branch, then apply.
--
-- Purpose: remove EXECUTE on server-only SECURITY DEFINER functions from the browser-facing
-- roles. Supabase grants EXECUTE on new functions to PUBLIC, anon, authenticated and
-- service_role by default, and the anon key is public (it ships in the client bundle), so
-- anyone on the internet could call these through /rest/v1/rpc/<name>:
--
--   upsert_agent_learning     no auth check; can write/overwrite *locked* agent learnings that
--                             are injected into the customer-facing shopping-agent / chat prompts
--   get_agent_memory_context  returns CEO directives, agent research logs and learnings
--   run_stock_sync_cron       lets anyone trigger the supplier stock sync repeatedly
--   log_security_event        lets anyone forge/spam security_events rows
--   run_*_cron (blog, fx, seo, zero-trust)   same pattern as run_stock_sync_cron; created by the
--                             PENDING 2026-07-23/29 migrations without a REVOKE
--   get_user_roles(uuid)      (pending 2026-07-22 migration) readable by anon for ANY user id;
--                             authenticated + service_role keep access (requireRole() calls it)
--
-- ORDER: apply the 8 pending repo migrations first (on a branch), then this file. It skips any
-- function that does not exist yet, so it can safely be re-run after the others are applied.
--
-- Every legitimate caller found in the repo uses the service-role client (supabaseAdmin /
-- `admin` in edge functions) or pg_cron (runs as the function owner), so nothing in the app
-- is expected to break. Verify on a branch first: admin dashboard "agent brain" pages, the
-- Telegram bot, daily CEO report, ai-learning-engine, zero-trust logging, cron stock sync.
--
-- Safe to re-run (checks that each function exists). Non-destructive: only changes privileges.
--
-- ROLLBACK (restores the previous, insecure behaviour — only if something breaks):
--   GRANT EXECUTE ON FUNCTION <signature> TO PUBLIC, anon, authenticated;
-- =============================================================================

DO $$
DECLARE
  sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.upsert_agent_learning(text,text,text,text,integer,text,text,text[],boolean)',
    'public.get_agent_memory_context(integer,integer)',
    'public.get_agent_memory_context(integer,integer,integer,text)',
    'public.run_stock_sync_cron()',
    'public.run_blog_generation_cron()',
    'public.run_fx_rates_sync_cron()',
    'public.run_seo_scan_cron()',
    'public.run_zero_trust_scan_cron()',
    'public.log_security_event(public.security_event_kind,public.security_threat_level,text,text,uuid,text,text,jsonb)'
  ]
  LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', sig);
    ELSE
      RAISE NOTICE 'skipped (not found): %', sig;
    END IF;
  END LOOP;
END
$$;

-- get_user_roles: keep authenticated + service_role, remove anonymous access only.
DO $$
BEGIN
  IF to_regprocedure('public.get_user_roles(uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.get_user_roles(uuid) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_user_roles(uuid) TO authenticated, service_role;
  END IF;
END
$$;

-- ===== proposed/20261025000000_create_page_views.sql =====
-- =============================================================================
-- PROPOSED (NOT APPLIED) — creates the table the admin "Traffic" page already queries.
--
-- Admin page: src/routes/kali_master.analytics.traffic.tsx -> .from("page_views")
-- Writer:     POST /api/public/pageview (src/routes/api/public/pageview.ts), server-side only.
--
-- Until this exists, that dashboard silently shows zeros (the query error is swallowed).
-- Privacy by design: only the path and a 2-letter country — no IP, user agent, cookie or user id.
-- Additive and non-destructive. Safe to re-run.
--
-- ROLLBACK:  DROP TABLE public.page_views;   (analytics rows only; nothing else depends on it)
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.page_views (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  path       text        NOT NULL CHECK (char_length(path) BETWEEN 1 AND 200),
  country    text        CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS page_views_created_at_idx ON public.page_views (created_at DESC);
CREATE INDEX IF NOT EXISTS page_views_path_idx       ON public.page_views (path, created_at DESC);

ALTER TABLE public.page_views ENABLE ROW LEVEL SECURITY;

-- Admins may read. There is deliberately NO insert/update/delete policy: rows are written only
-- by the server route through the service role (which bypasses RLS), so browsers cannot
-- insert, edit or delete analytics rows directly.
DROP POLICY IF EXISTS "Admins can read page views" ON public.page_views;
CREATE POLICY "Admins can read page views"
  ON public.page_views FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

REVOKE ALL ON public.page_views FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.page_views TO authenticated;      -- still filtered by the RLS policy above
GRANT ALL    ON public.page_views TO service_role;
-- (the identity sequence needs no extra grant: GENERATED ALWAYS inserts are owned by the table)

COMMENT ON TABLE public.page_views IS
  'Anonymous first-party page-view counter (path + country only). Written by /api/public/pageview. Consider purging rows older than ~13 months.';
