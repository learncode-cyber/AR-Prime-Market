/**
 * Truthful "recent orders" social proof.
 *
 * Replaces the old FakeOrderPopup, which invented a customer name, district and product with
 * Math.random — fabricated social proof is a misleading commercial practice in most target
 * markets (EU UCPD, UK DMCC Act, Australian Consumer Law, Canada, US FTC Act) and violates
 * Google Merchant Center's misrepresentation policy.
 *
 * Rules enforced here (pure functions, unit-tested):
 *  - only REAL orders (not cancelled / refunded / payment failed) from the last 24 hours;
 *  - the product and the real age of the order, never a name, district or any customer data;
 *  - nothing is shown unless the store really has at least MIN_ORDERS_TO_SHOW such orders;
 *  - one notice per product, ages are rounded DOWN (never made to look fresher than they are).
 */
export const WINDOW_MS = 24 * 60 * 60 * 1000;
export const MIN_ORDERS_TO_SHOW = 3;
export const MIN_AGE_MS = 2 * 60_000; // avoid "0 minutes ago" on an order that is still being placed
export const MAX_NOTICES = 8;

export interface RecentOrderRow {
  /** Id of the order (several rows may share one order, one per item). */
  order_id?: string | null;
  created_at: string;
  status?: string | null;
  payment_status?: string | null;
  product_id?: string | null;
  product_title?: string | null;
  image_url?: string | null;
  slug?: string | null;
}

export interface Notice {
  kind: "count" | "product";
  text: string;
  productTitle?: string;
  slug?: string | null;
  image?: string | null;
}

const EXCLUDED_STATUS = new Set(["cancelled", "canceled", "refunded", "failed", "rejected"]);
const EXCLUDED_PAYMENT = new Set(["failed", "refunded", "cancelled", "canceled"]);

export function isCountableOrder(o: Pick<RecentOrderRow, "status" | "payment_status">): boolean {
  const s = (o.status ?? "").toLowerCase();
  const p = (o.payment_status ?? "").toLowerCase();
  return !EXCLUDED_STATUS.has(s) && !EXCLUDED_PAYMENT.has(p);
}

/** English relative age, rounded DOWN. */
export function relativeAge(ms: number): string {
  const m = Math.floor(ms / 60_000);
  if (m < 60) return `${Math.max(m, 1)} minute${m <= 1 ? "" : "s"} ago`;
  const h = Math.floor(m / 60);
  return `${h} hour${h === 1 ? "" : "s"} ago`;
}

export function buildNotices(rows: RecentOrderRow[], now: number = Date.now()): Notice[] {
  const real = rows
    .filter((r) => isCountableOrder(r))
    .map((r) => ({ r, age: now - Date.parse(r.created_at) }))
    .filter(({ age }) => Number.isFinite(age) && age >= 0 && age <= WINDOW_MS);

  // Rows are one per order ITEM: count distinct orders (by id when available).
  const distinctOrders = new Set(real.map(({ r }) => r.order_id ?? r.created_at)).size;
  if (distinctOrders < MIN_ORDERS_TO_SHOW) return [];

  const notices: Notice[] = [
    { kind: "count", text: `${distinctOrders} orders placed in the last 24 hours` },
  ];

  const seen = new Set<string>();
  for (const { r, age } of real.sort((a, b) => a.age - b.age)) {
    if (notices.length >= MAX_NOTICES) break;
    const title = (r.product_title ?? "").trim();
    const key = r.product_id ?? title;
    if (!title || !key || seen.has(key) || age < MIN_AGE_MS) continue;
    seen.add(key);
    notices.push({
      kind: "product",
      text: `A customer ordered ${title} — ${relativeAge(age)}`,
      productTitle: title,
      slug: r.slug ?? null,
      image: r.image_url ?? null,
    });
  }
  return notices;
}
