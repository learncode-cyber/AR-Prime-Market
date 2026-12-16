import { scoreProduct, type ScoreResult, type SignalInput } from "@/lib/commerce/product-score";
import {
  evidenceFrom,
  type Agent,
  type AgentResult,
  type DataSource,
  type EvidenceItem,
} from "./contract";

export interface ProductValidationInput {
  productId: string;
  /** Signals the upstream agents produced (0..100 each). Absent signals stay absent. */
  signals: SignalInput;
  /** Number of independent source records behind the signals. */
  extraEvidenceCount?: number;
}

export interface ValidationOutput {
  score: ScoreResult;
  /** A recommendation only — never a purchase. */
  recommendation: "investigate" | "controlled_test" | "watchlist" | "reject";
}

const RECOMMEND: Record<ScoreResult["band"], ValidationOutput["recommendation"]> = {
  strong_candidate: "investigate",
  controlled_test: "controlled_test",
  watchlist: "watchlist",
  reject_or_investigate: "reject",
  insufficient_data: "watchlist",
};

/** Combines independent signals into a validation score. Uses only the scoring engine. */
export const ProductValidationAgent: Agent<ProductValidationInput, ValidationOutput> = {
  name: "ProductValidationAgent",
  capabilities: ["validate:product"],
  sensitive: false,
  async run(input, _data: DataSource): Promise<AgentResult<ValidationOutput>> {
    const score = scoreProduct(input.signals ?? {}, input.extraEvidenceCount ?? 0);
    const evidence: EvidenceItem[] = score.knownSignals.map((s) =>
      evidenceFrom("upstream_signals", s, input.signals[s] ?? null, null),
    );
    const status = score.band === "insufficient_data" ? "insufficient_data" : "ok";
    return {
      agent: this.name,
      status,
      output: { score, recommendation: RECOMMEND[score.band] },
      evidence,
      missing: score.missingSignals.map(String),
      warnings: score.reasons.filter((r) => /Only|partial/.test(r)),
      requiresApproval: false,
      simulated: false,
    };
  },
};
