import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { defaultRateLimiter, clientKeyFromRequest } from "@/lib/gateway";
import { isLikelyBot, normalizePageViewPath, parseCountry } from "@/lib/pageview";

/**
 * POST /api/public/pageview  { "path": "/products/x" }
 * Public by design (a visitor's browser calls it), so it is validated, rate-limited, never
 * trusts the client beyond a bounded path, and always answers 204 so tracking can never
 * break a page. Storage: public.page_views (path, country, created_at) — no personal data.
 */
export const Route = createFileRoute("/api/public/pageview")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const done = () => new Response(null, { status: 204 });
        try {
          if (isLikelyBot(request.headers.get("user-agent"))) return done();
          if (
            !defaultRateLimiter.check(clientKeyFromRequest(request, "pageview"), 120, 60_000)
              .allowed
          )
            return done();
          const ct = request.headers.get("content-type") ?? "";
          const text = await request.text();
          if (text.length > 1024) return done();
          let body: { path?: unknown } = {};
          try {
            body = ct.includes("json") || text.startsWith("{") ? JSON.parse(text) : {};
          } catch {
            return done();
          }
          const path = normalizePageViewPath(body.path);
          if (!path) return done();
          const country = parseCountry(
            request.headers.get("cf-ipcountry") ?? request.headers.get("x-vercel-ip-country"),
          );
          const { error } = await (
            supabaseAdmin as unknown as {
              from: (t: string) => {
                insert: (v: unknown) => Promise<{ error: { message: string } | null }>;
              };
            }
          )
            .from("page_views")
            .insert({ path, country });
          if (error) console.error("[pageview] insert failed:", error.message);
        } catch (e) {
          console.error("[pageview]", e instanceof Error ? e.message : e);
        }
        return done();
      },
    },
  },
});
