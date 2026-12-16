import {
  calculateUnitEconomics,
  type UnitEconomicsInput,
  type UnitEconomicsResult,
} from "@/lib/commerce/unit-economics";
import {
  evidenceFrom,
  type Agent,
  type AgentResult,
  type DataSource,
  type EvidenceItem,
} from "./contract";

export interface UnitEconomicsAgentInput {
  productId: string;
  /** Known facts about the product; any field may be absent. */
  facts: Partial<UnitEconomicsInput>;
}

/** Calculates contribution per order from facts. Never fills a missing cost with a guess. */
export const UnitEconomicsAgent: Agent<UnitEconomicsAgentInput, UnitEconomicsResult> = {
  name: "UnitEconomicsAgent",
  capabilities: ["calculate:unit_economics"],
  sensitive: false,
  async run(input, _data: DataSource): Promise<AgentResult<UnitEconomicsResult>> {
    const f = input.facts ?? {};
    const r = calculateUnitEconomics({
      currency: f.currency ?? "USD",
      sellingPrice: f.sellingPrice ?? null,
      supplierCost: f.supplierCost ?? null,
      shippingCost: f.shippingCost ?? null,
      ...f,
    } as UnitEconomicsInput);

    const evidence: EvidenceItem[] = Object.entries(f)
      .filter(([, v]) => typeof v === "number")
      .map(([k, v]) => evidenceFrom("caller_facts", k, v, null));

    const status =
      r.status === "ok"
        ? "ok"
        : r.status === "partial"
          ? "partial"
          : r.status === "invalid"
            ? "error"
            : "insufficient_data";
    const warnings = [
      ...r.errors,
      ...(r.isUpperBound ? ["figures exclude unknown costs and are an upper bound"] : []),
    ];
    return {
      agent: this.name,
      status,
      output: r,
      evidence,
      missing: [...r.missingRequired, ...r.missingOptional],
      warnings,
      requiresApproval: false,
      simulated: false,
    };
  },
};
