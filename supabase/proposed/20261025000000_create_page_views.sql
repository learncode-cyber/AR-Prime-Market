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
