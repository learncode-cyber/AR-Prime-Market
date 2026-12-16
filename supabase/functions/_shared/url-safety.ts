// SSRF guard for outbound requests to admin-configured URLs (e.g. webhooks).
// Pure TypeScript (no Deno/Node APIs). NOTE: this validates the URL text only; it cannot
// stop a public hostname that later resolves to a private address (DNS rebinding). Combine
// with `redirect: "manual"` and a timeout at the call site.

export function isSafeWebhookUrl(raw: unknown): { ok: boolean; reason: string } {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048)
    return { ok: false, reason: "invalid url" };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "unparseable url" };
  }
  if (u.protocol !== "https:") return { ok: false, reason: "https required" };
  if (u.username || u.password) return { ok: false, reason: "credentials in url" };
  if (u.port && u.port !== "443") return { ok: false, reason: "non-standard port" };

  // WHATWG URL already normalises decimal/hex/octal IPv4 forms (e.g. 2130706433 -> 127.0.0.1).
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return { ok: false, reason: "no host" };
  if (host.startsWith("[") || host.includes(":"))
    return { ok: false, reason: "ip literal (v6) not allowed" };

  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    const blocked =
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local incl. cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224; // multicast / reserved
    return blocked
      ? { ok: false, reason: "private or reserved ip" }
      : { ok: false, reason: "ip literal not allowed" };
  }

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    host.endsWith(".corp") ||
    !host.includes(".")
  ) {
    return { ok: false, reason: "internal hostname" };
  }
  return { ok: true, reason: "ok" };
}

/** Best-effort IP syntax check (v4 dotted quad or v6 hex/colon). */
export function looksLikeIp(s: unknown): s is string {
  if (typeof s !== "string" || s.length === 0 || s.length > 45) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return s.split(".").every((p) => Number(p) <= 255);
  return /^[0-9a-fA-F:]+$/.test(s) && s.includes(":");
}
