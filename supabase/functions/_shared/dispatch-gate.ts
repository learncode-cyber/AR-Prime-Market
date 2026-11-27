// Decides whether an order may be pushed to a fulfilment supplier / courier, and how
// much cash the courier should collect. Pure TypeScript (no Deno/Node APIs).
//
// Why this exists: `process-order` is invoked right after the order row is created,
// i.e. BEFORE any online payment. Without a gate, an unpaid Binance/"cod-by-default"
// international order is placed with CJ at the store's expense.

export interface DispatchOrder {
  payment_status?: string | null;
  payment_method?: string | null;
  shipping_country?: string | null;
}

const norm = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

export function dispatchDecision(o: DispatchOrder): { allow: boolean; reason: string } {
  const status = norm(o.payment_status);
  if (status === "paid") return { allow: true, reason: "paid" };
  if (status === "refunded" || status === "failed") {
    return { allow: false, reason: `payment ${status}` };
  }
  // Cash on delivery can only be collected inside Bangladesh (SteadFast courier).
  if (norm(o.payment_method) === "cod" && String(o.shipping_country ?? "").toUpperCase() === "BD") {
    return { allow: true, reason: "cod-bangladesh" };
  }
  return { allow: false, reason: "awaiting payment" };
}

/**
 * Cash the courier must collect, in whole BDT. Zero when the customer already paid
 * online or the method is not COD (never charge a prepaid customer twice).
 */
export function codAmountBdt(o: DispatchOrder, totalInBdt: number | null): number {
  if (norm(o.payment_method) !== "cod" || norm(o.payment_status) === "paid") return 0;
  if (totalInBdt === null || !Number.isFinite(totalInBdt) || totalInBdt <= 0) return 0;
  return Math.round(totalInBdt);
}
