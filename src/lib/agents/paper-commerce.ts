import { calculateUnitEconomics, type UnitEconomicsInput } from "@/lib/commerce/unit-economics";

/**
 * Paper Commerce: a SIMULATION of listing and selling a product. Nothing here touches a real
 * store, supplier, ad account, payment or customer. Every record carries `simulated: true`, so a
 * simulated order can never be mistaken for a real one (see the UI rule in docs).
 *
 * Outputs are arithmetic on the supplied assumptions — NOT a forecast and NOT an accuracy claim.
 */
export interface SimulationInput {
  productId: string;
  /** Assumptions the caller supplies. Missing economics => the simulation reports insufficient data. */
  economics: Partial<UnitEconomicsInput>;
  /** Hypothetical orders to simulate (a count, not a prediction). */
  hypotheticalOrders: number;
}

export interface SimulatedOutcome {
  simulated: true;
  label: "SIMULATED — not a real order";
  hypotheticalOrders: number;
  status: "ok" | "partial" | "insufficient_data";
  revenue: number | null;
  contributionTotal: number | null;
  isUpperBound: boolean;
  assumptions: Partial<UnitEconomicsInput>;
}

export function simulatePaperSale(input: SimulationInput): SimulatedOutcome {
  const orders = Math.floor(input.hypotheticalOrders);
  const base = {
    simulated: true as const,
    label: "SIMULATED — not a real order" as const,
    hypotheticalOrders: orders,
    assumptions: input.economics,
  };
  if (!Number.isFinite(orders) || orders <= 0) {
    return {
      ...base,
      status: "insufficient_data",
      revenue: null,
      contributionTotal: null,
      isUpperBound: false,
    };
  }
  const u = calculateUnitEconomics({
    currency: "USD",
    sellingPrice: null,
    supplierCost: null,
    shippingCost: null,
    ...input.economics,
  } as UnitEconomicsInput);
  if (
    u.status === "insufficient_data" ||
    u.status === "invalid" ||
    u.contributionPerOrder === null
  ) {
    return {
      ...base,
      status: "insufficient_data",
      revenue: null,
      contributionTotal: null,
      isUpperBound: u.isUpperBound,
    };
  }
  const price = input.economics.sellingPrice as number;
  return {
    ...base,
    status: u.status === "ok" ? "ok" : "partial",
    revenue: Math.round(price * orders * 100) / 100,
    contributionTotal: Math.round(u.contributionPerOrder * orders * 100) / 100,
    isUpperBound: u.isUpperBound,
  };
}
