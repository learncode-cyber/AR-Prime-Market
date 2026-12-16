/**
 * Unit-economics engine: contribution per order for ONE product, in ONE currency.
 *
 *   contribution per order = revenue kept after returns/refunds − every applicable variable cost
 *
 * This is CONTRIBUTION margin (before fixed overheads such as software, salaries, rent) — it is
 * not net business profit. Rules:
 *  - Unknown inputs are NEVER invented. If a required input is missing the result is
 *    `insufficient_data`. If only optional costs are missing the result is `partial` and the
 *    figures are an UPPER BOUND (optimistic) — they exclude costs we know nothing about.
 *  - Only `ok` means every cost input was provided.
 *  - Money is handled in one currency; mixed currencies are rejected (convert before calling).
 *
 * Modelling assumptions (documented, adjustable through inputs):
 *  - Returned / refunded orders give back the full selling price.
 *  - Payment-processor fees are NOT refunded (percentage fee on the price + fixed fee).
 *  - Shipping out, fulfilment, packaging, support and advertising cost are spent even if the
 *    order is later returned. Return shipping is paid per returned order.
 *  - The supplier cost of a returned order is lost unless `returnedGoodsRecoverable` > 0
 *    (fraction of the supplier cost recovered; dropshipping default 0).
 */
export interface UnitEconomicsInput {
  currency: string;
  sellingPrice: number | null;
  supplierCost: number | null;
  shippingCost: number | null; // outbound, landed per order
  importDutiesAndTaxes?: number | null; // per order
  paymentFeePercent?: number | null; // e.g. 2.9
  paymentFeeFixed?: number | null; // e.g. 0.30
  marketplaceFeePercent?: number | null;
  packagingCost?: number | null;
  fulfilmentCost?: number | null;
  advertisingCostPerOrder?: number | null; // acquisition cost per order
  supportCostPerOrder?: number | null;
  otherVariableCost?: number | null;
  returnRatePercent?: number | null; // % of orders returned
  refundRatePercent?: number | null; // % refunded without return
  returnShippingCost?: number | null; // per returned order
  returnedGoodsRecoverable?: number | null; // 0..1, fraction of supplier cost recovered
}

export type EconomicsStatus = "ok" | "partial" | "insufficient_data" | "invalid";

export interface UnitEconomicsResult {
  status: EconomicsStatus;
  currency: string;
  /** true when `partial`: the numbers exclude unknown costs and can only be optimistic */
  isUpperBound: boolean;
  missingRequired: string[];
  missingOptional: string[];
  errors: string[];
  contributionPerOrder: number | null;
  contributionMarginPercent: number | null;
  breakEvenAdvertisingCost: number | null; // max ad cost per order that still breaks even
  isProfitable: boolean | null;
  breakdown: Record<string, number> | null;
}

const REQUIRED = ["sellingPrice", "supplierCost", "shippingCost"] as const;
const OPTIONAL = [
  "importDutiesAndTaxes",
  "paymentFeePercent",
  "paymentFeeFixed",
  "marketplaceFeePercent",
  "packagingCost",
  "fulfilmentCost",
  "advertisingCostPerOrder",
  "supportCostPerOrder",
  "otherVariableCost",
  "returnRatePercent",
  "refundRatePercent",
  "returnShippingCost",
] as const;

const known = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const r2 = (n: number) => Math.round(n * 100) / 100;

export function calculateUnitEconomics(input: UnitEconomicsInput): UnitEconomicsResult {
  const base: UnitEconomicsResult = {
    status: "insufficient_data",
    currency: input.currency,
    isUpperBound: false,
    missingRequired: [],
    missingOptional: [],
    errors: [],
    contributionPerOrder: null,
    contributionMarginPercent: null,
    breakEvenAdvertisingCost: null,
    isProfitable: null,
    breakdown: null,
  };
  const rec = input as unknown as Record<string, unknown>;

  if (typeof input.currency !== "string" || !/^[A-Za-z]{3}$/.test(input.currency)) {
    return { ...base, status: "invalid", errors: ["currency must be a 3-letter ISO code"] };
  }
  base.currency = input.currency.toUpperCase();

  const errors: string[] = [];
  for (const k of [...REQUIRED, ...OPTIONAL]) {
    const v = rec[k];
    if (v == null) continue;
    if (!known(v)) errors.push(`${k} is not a finite number`);
    else if (v < 0) errors.push(`${k} must not be negative`);
  }
  for (const k of [
    "paymentFeePercent",
    "marketplaceFeePercent",
    "returnRatePercent",
    "refundRatePercent",
  ]) {
    const v = rec[k];
    if (known(v) && v > 100) errors.push(`${k} must be between 0 and 100`);
  }
  const rg = input.returnedGoodsRecoverable;
  if (rg != null && (!known(rg) || rg < 0 || rg > 1))
    errors.push("returnedGoodsRecoverable must be between 0 and 1");
  if (
    known(input.returnRatePercent) &&
    known(input.refundRatePercent) &&
    input.returnRatePercent + input.refundRatePercent > 100
  ) {
    errors.push("return rate + refund rate must not exceed 100");
  }
  if (known(input.sellingPrice) && input.sellingPrice === 0)
    errors.push("sellingPrice must be greater than 0");
  if (errors.length) return { ...base, status: "invalid", errors };

  const missingRequired = REQUIRED.filter((k) => !known(rec[k]));
  if (missingRequired.length) return { ...base, missingRequired: [...missingRequired] };
  const missingOptional = OPTIONAL.filter((k) => !known(rec[k]));

  const n = (k: string) => (known(rec[k]) ? (rec[k] as number) : 0);
  const price = input.sellingPrice as number;
  const pReturn = n("returnRatePercent") / 100;
  const pRefund = n("refundRatePercent") / 100;
  const pLoss = pReturn + pRefund; // share of orders whose revenue is given back
  const recover = known(rg) ? (rg as number) : 0;

  const revenueKept = price * (1 - pLoss);
  const supplier = (input.supplierCost as number) * (1 - pReturn * recover);
  const paymentFee = (n("paymentFeePercent") / 100) * price + n("paymentFeeFixed");
  const marketplaceFee = (n("marketplaceFeePercent") / 100) * revenueKept;
  const breakdown: Record<string, number> = {
    revenueKept: r2(revenueKept),
    supplierCost: r2(supplier),
    shipping: r2(input.shippingCost as number),
    importDutiesAndTaxes: r2(n("importDutiesAndTaxes")),
    paymentFees: r2(paymentFee),
    marketplaceFees: r2(marketplaceFee),
    packaging: r2(n("packagingCost")),
    fulfilment: r2(n("fulfilmentCost")),
    support: r2(n("supportCostPerOrder")),
    other: r2(n("otherVariableCost")),
    returnShipping: r2(pReturn * n("returnShippingCost")),
    advertising: r2(n("advertisingCostPerOrder")),
  };
  const { revenueKept: _rk, advertising, ...costsWithoutAds } = breakdown;
  void _rk;
  const costsExAds = Object.values(costsWithoutAds).reduce((a, b) => a + b, 0);
  const contribution = r2(revenueKept - costsExAds - advertising);

  const partial = missingOptional.length > 0;
  return {
    ...base,
    status: partial ? "partial" : "ok",
    isUpperBound: partial,
    missingOptional: [...missingOptional],
    contributionPerOrder: contribution,
    contributionMarginPercent: r2((contribution / price) * 100),
    breakEvenAdvertisingCost: Math.max(0, r2(revenueKept - costsExAds)),
    isProfitable: contribution > 0,
    breakdown,
  };
}
