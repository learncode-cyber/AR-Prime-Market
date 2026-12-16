/**
 * First-party, privacy-preserving page-view counting for the admin Traffic dashboard.
 * Stores ONLY the page path and an optional 2-letter country — no IP address, user agent,
 * cookie, session or user identifier — so it needs no consent banner entry on its own.
 */
const SKIP_ROOTS = [
  "/kali_master",
  "/api",
  "/health",
  "/.well-known",
  "/login",
  "/signup",
  "/reset-password",
  "/auth",
];
const BOT_UA =
  /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|uptime|curl|wget|python|node-fetch|axios/i;

/** Normalise a client-supplied path; returns null if it must not be recorded. */
export function normalizePageViewPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let p = raw.trim();
  if (!p.startsWith("/") || p.startsWith("//") || p.length > 200) return null;
  p = p.split("#")[0].split("?")[0]; // never store query strings (may contain tokens / emails)
  if (p.length > 1) p = p.replace(/\/+$/, "");
  // eslint-disable-next-line no-control-regex -- reject control characters
  if (!p || /[\u0000-\u001F\u007F\s<>"'\\]/.test(p)) return null;
  // Match whole path segments only: "/login" and "/login/x" are skipped, "/loginhelp" is not.
  if (SKIP_ROOTS.some((r) => p === r || p.startsWith(r + "/"))) return null;
  return p;
}

export function isLikelyBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}

/** ISO-3166 alpha-2 from a CDN header, or null. */
export function parseCountry(value: string | null | undefined): string | null {
  const c = (value ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) && c !== "XX" && c !== "T1" ? c : null;
}
