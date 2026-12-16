// Converts an order total to BDT using the server-side fx_rates table.
// Orders are stored in USD (orders.currency = 'USD'); gateways/couriers in Bangladesh work in BDT.
// Returns null (caller must fail closed) for an unusable currency or a missing rate.
import { usdToLocalAmount } from "./payment-amount.ts";

// deno-lint-ignore no-explicit-any
export async function orderTotalInBdt(
  supabase: any,
  totalAmount: unknown,
  currency: unknown,
): Promise<number | null> {
  const total = Number(totalAmount);
  const cur = String(currency || "USD").toUpperCase();
  if (cur === "BDT")
    return Number.isFinite(total) && total > 0 ? Math.round(total * 100) / 100 : null;
  if (cur !== "USD") return null;
  const { data } = await supabase
    .from("fx_rates")
    .select("rate_per_usd")
    .eq("currency_code", "BDT")
    .maybeSingle();
  return usdToLocalAmount(total, Number(data?.rate_per_usd));
}
