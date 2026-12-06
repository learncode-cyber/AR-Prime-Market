// Input hardening for the PUBLIC (browser/Origin) path of the meta-capi function.
// An Origin header is not authentication (any HTTP client can set it), so events arriving
// on that path are treated as untrusted: only known event names, bounded values, no nested
// junk. Pure TypeScript (no Deno/Node APIs).

export const PUBLIC_EVENTS = new Set([
  // events the storefront actually sends
  "PageView",
  "ViewContent",
  "Search",
  "AddToCart",
  "InitiateCheckout",
  "AddPaymentInfo",
  "Purchase",
  "CompletePayment",
  "CompleteRegistration",
  // other Meta standard events
  "AddToWishlist",
  "Lead",
  "Contact",
  "Subscribe",
  "CustomizeProduct",
  "FindLocation",
]);

export const MAX_VALUE = 1_000_000;

export function isAllowedPublicEvent(name: unknown): name is string {
  return typeof name === "string" && PUBLIC_EVENTS.has(name);
}

const isPrimitive = (v: unknown): v is string | number | boolean =>
  typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));

/**
 * Bounded copy of custom_data. Keeps primitives (strings capped), `content_ids` and
 * `contents` (bounded arrays); drops any other nested object/array. `value` must be a
 * finite number in [0, MAX_VALUE] and `currency` a 3-letter code, otherwise they are dropped
 * (the event itself is still forwarded).
 */
export function sanitizeCustomData(input: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  let kept = 0;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (kept >= 30) break;
    if (!/^[A-Za-z0-9_]{1,50}$/.test(k)) continue;
    if (k === "value") {
      const n = typeof v === "string" ? Number(v) : v;
      if (typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_VALUE) {
        out.value = n;
        kept++;
      }
    } else if (k === "currency") {
      if (typeof v === "string" && /^[A-Za-z]{3}$/.test(v)) {
        out.currency = v.toUpperCase();
        kept++;
      }
    } else if (k === "content_ids") {
      if (Array.isArray(v)) {
        out.content_ids = v
          .filter((x) => typeof x === "string" || typeof x === "number")
          .slice(0, 50)
          .map((x) => String(x).slice(0, 100));
        kept++;
      }
    } else if (k === "contents") {
      if (Array.isArray(v)) {
        out.contents = v.slice(0, 50).flatMap((c) => {
          if (!c || typeof c !== "object") return [];
          const o = c as Record<string, unknown>;
          const item: Record<string, unknown> = {};
          if (typeof o.id === "string" || typeof o.id === "number")
            item.id = String(o.id).slice(0, 100);
          const q = Number(o.quantity);
          if (Number.isFinite(q) && q >= 0 && q <= 1000) item.quantity = q;
          const p = Number(o.item_price);
          if (Number.isFinite(p) && p >= 0 && p <= MAX_VALUE) item.item_price = p;
          return Object.keys(item).length ? [item] : [];
        });
        kept++;
      }
    } else if (isPrimitive(v)) {
      out[k] = typeof v === "string" ? v.slice(0, 200) : v;
      kept++;
    }
  }
  return out;
}
