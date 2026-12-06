/**
 * Baseline HTTP security headers shared by every production entry point
 * (Nitro SSR via vite.config.ts routeRules, and the static Express shim).
 *
 * Deliberately NOT included: Content-Security-Policy. The storefront loads
 * GA / Meta Pixel / Supabase / R2 / Gemini and uses camera (AR try-on), so a
 * CSP must be rolled out in Report-Only mode first and tuned against real
 * traffic. Tracked as a follow-up in the verification report.
 */
export const SECURITY_HEADERS = Object.freeze({
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(self), payment=(self)",
});

/** Express/Connect-style middleware. */
export function securityHeadersMiddleware(_req, res, next) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  next();
}
