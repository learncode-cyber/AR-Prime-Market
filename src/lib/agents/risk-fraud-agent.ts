import {
  evidenceFrom,
  type Agent,
  type AgentResult,
  type DataSource,
  type EvidenceItem,
} from "./contract";

export interface RiskInput {
  productId: string;
  /** Facts about the product and supplier. Every field optional. */
  facts: {
    supplierRating?: number | null; // 0..5
    supplierOrderCount?: number | null;
    returnRatePercent?: number | null;
    shippingDays?: number | null;
    priceChange30dPercent?: number | null;
    /** Order-level anomaly counts from the last 24 h (computed upstream). */
    ordersLast24h?: number | null;
    refundsLast24h?: number | null;
    chargebacksLast24h?: number | null;
  };
}

export interface RiskOutput {
  level: "low" | "medium" | "high" | "unknown";
  flags: string[];
  /** Risk is never a reason to buy; high risk always blocks promotion. */
  blocksPromotion: boolean;
}

/** Rule-based risk classification. Unknown facts are reported as unknown, never as safe. */
export const RiskFraudAgent: Agent<RiskInput, RiskOutput> = {
  name: "RiskFraudAgent",
  capabilities: ["assess:risk"],
  sensitive: false,
  async run(input, _data: DataSource): Promise<AgentResult<RiskOutput>> {
    const f = input.facts ?? {};
    const flags: string[] = [];
    const missing: string[] = [];
    const evidence: EvidenceItem[] = [];
    const known = (k: keyof RiskInput["facts"]) => {
      const v = f[k];
      if (typeof v === "number" && Number.isFinite(v)) {
        evidence.push(evidenceFrom("caller_facts", k, v, null));
        return v;
      }
      missing.push(k);
      return null;
    };

    const rating = known("supplierRating");
    const orders = known("supplierOrderCount");
    const ret = known("returnRatePercent");
    const ship = known("shippingDays");
    const pchg = known("priceChange30dPercent");
    const o24 = known("ordersLast24h");
    const r24 = known("refundsLast24h");
    const cb24 = known("chargebacksLast24h");

    if (rating !== null && rating < 3.5) flags.push("low supplier rating");
    if (orders !== null && orders < 20) flags.push("new or thin supplier history");
    if (ret !== null && ret > 15) flags.push("high return rate");
    if (ship !== null && ship > 25) flags.push("long shipping time");
    if (pchg !== null && Math.abs(pchg) > 30) flags.push("unstable supplier price");
    if (o24 !== null && o24 >= 5 && r24 !== null && r24 / o24 > 0.3) flags.push("refund spike");
    if (cb24 !== null && cb24 > 0) flags.push("chargeback received");

    const hard = flags.includes("chargeback received") || flags.includes("refund spike");
    const level: RiskOutput["level"] =
      missing.length === 8
        ? "unknown"
        : hard || flags.length >= 3
          ? "high"
          : flags.length >= 1
            ? "medium"
            : "low";

    return {
      agent: this.name,
      status: level === "unknown" ? "insufficient_data" : missing.length > 0 ? "partial" : "ok",
      output: { level, flags, blocksPromotion: level === "high" },
      evidence,
      missing,
      warnings: level === "unknown" ? ["no risk facts supplied; risk is unknown, not low"] : [],
      requiresApproval: false,
      simulated: false,
    };
  },
};
