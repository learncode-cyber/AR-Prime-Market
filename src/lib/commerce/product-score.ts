/**
 * Product scoring engine. Configurable business rules — NOT a scientifically validated
 * predictor of sales.
 *
 * Weights: the brief's table summed to 95, not 100. They are scaled proportionally to exactly
 * 100.00 (demand : creative potential stays 3.00 : 1 within 0.02%). WEIGHT_TOTAL is still
 * computed from the table, so every calculation stays correct if the weights are edited again.
 *
 * Guarantees:
 *  - Unknown signals are never invented: a missing signal contributes nothing and is listed.
 *  - Too little evidence => the band is `insufficient_data`, never a flattering score.
 *  - A high score NEVER triggers a purchase: `autoPurchaseAllowed` is always false and every
 *    recommendation `requiresApproval`.
 *  - Deterministic: the same input always gives the same output.
 */
export const SIGNAL_WEIGHTS = {
  demand: 15.79,
  advertisingPersistence: 15.79,
  multiCompetitorEvidence: 10.53,
  trend: 10.53,
  competition: 10.53, // higher = LESS competition / better opportunity
  profitMargin: 15.79,
  customerPain: 5.26,
  supplierReliability: 5.26,
  shippingAndReturnRisk: 5.26, // higher = LOWER risk
  creativePotential: 5.26,
} as const;

export const WEIGHT_TOTAL: number = Object.values(SIGNAL_WEIGHTS).reduce((a, b) => a + b, 0);

export type SignalName = keyof typeof SIGNAL_WEIGHTS;
export type SignalInput = Partial<Record<SignalName, number | null | undefined>>; // each 0..100

export type Band =
  | "strong_candidate"
  | "controlled_test"
  | "watchlist"
  | "reject_or_investigate"
  | "insufficient_data";

export const BANDS = {
  strong_candidate: { min: 90, label: "Strong candidate for review" },
  controlled_test: { min: 80, label: "Consider controlled testing" },
  watchlist: { min: 70, label: "Watchlist" },
  reject_or_investigate: { min: 0, label: "Reject or investigate further" },
} as const;

/** Share of the total weight that must be known before a band is assigned. */
export const MIN_COVERAGE = 0.6;

export interface ScoreResult {
  /** weighted average of the KNOWN signals on a 0..100 scale; null when nothing is known */
  score: number | null;
  band: Band;
  bandLabel: string;
  /** known weight / total weight */
  confidence: number;
  evidenceCount: number;
  knownSignals: SignalName[];
  missingSignals: SignalName[];
  /** points each known signal contributed to the score, largest first */
  breakdown: { signal: SignalName; value: number; weight: number; points: number }[];
  reasons: string[];
  autoPurchaseAllowed: false;
  requiresApproval: true;
}

const names = Object.keys(SIGNAL_WEIGHTS) as SignalName[];
const clamp = (n: number) => Math.min(100, Math.max(0, n));
const r1 = (n: number) => Math.round(n * 10) / 10;

export function bandFor(score: number): Exclude<Band, "insufficient_data"> {
  if (score >= BANDS.strong_candidate.min) return "strong_candidate";
  if (score >= BANDS.controlled_test.min) return "controlled_test";
  if (score >= BANDS.watchlist.min) return "watchlist";
  return "reject_or_investigate";
}

export function scoreProduct(signals: SignalInput, extraEvidenceCount = 0): ScoreResult {
  const known: SignalName[] = [];
  const missing: SignalName[] = [];
  const values: Partial<Record<SignalName, number>> = {};
  for (const n of names) {
    const v = signals[n];
    if (typeof v === "number" && Number.isFinite(v)) {
      known.push(n);
      values[n] = clamp(v);
    } else missing.push(n);
  }
  const knownWeight = known.reduce((a, n) => a + SIGNAL_WEIGHTS[n], 0);
  const confidence = knownWeight / WEIGHT_TOTAL;
  const breakdown = known
    .map((n) => ({
      signal: n,
      value: values[n] as number,
      weight: SIGNAL_WEIGHTS[n],
      points: r1(((values[n] as number) * SIGNAL_WEIGHTS[n]) / WEIGHT_TOTAL),
    }))
    .sort((a, b) => b.points - a.points);
  const evidenceCount =
    known.length +
    (Number.isFinite(extraEvidenceCount) && extraEvidenceCount > 0
      ? Math.floor(extraEvidenceCount)
      : 0);

  const base = {
    confidence: Math.round(confidence * 100) / 100,
    evidenceCount,
    knownSignals: known,
    missingSignals: missing,
    breakdown,
    autoPurchaseAllowed: false as const,
    requiresApproval: true as const,
  };

  if (known.length === 0) {
    return {
      ...base,
      score: null,
      band: "insufficient_data",
      bandLabel: "Insufficient data",
      reasons: ["No signals were provided."],
    };
  }
  const score = r1(
    known.reduce((a, n) => a + (values[n] as number) * SIGNAL_WEIGHTS[n], 0) / knownWeight,
  );

  if (confidence < MIN_COVERAGE) {
    return {
      ...base,
      score,
      band: "insufficient_data",
      bandLabel: "Insufficient data",
      reasons: [
        `Only ${Math.round(confidence * 100)}% of the scoring weight is backed by data (minimum ${Math.round(MIN_COVERAGE * 100)}%).`,
        `Missing: ${missing.join(", ")}.`,
      ],
    };
  }
  const band = bandFor(score);
  const top = breakdown.slice(0, 3).map((b) => `${b.signal} ${b.value}/100 (${b.points} pts)`);
  const weak = [...breakdown]
    .sort((a, b) => a.value - b.value)
    .slice(0, 2)
    .filter((b) => b.value < 50)
    .map((b) => `${b.signal} ${b.value}/100`);
  const reasons = [`Strongest signals: ${top.join(", ")}.`];
  if (weak.length) reasons.push(`Weak signals: ${weak.join(", ")}.`);
  if (missing.length)
    reasons.push(`Score is based on partial data; missing: ${missing.join(", ")}.`);
  reasons.push(
    "A high score is a reason to review or run a controlled test — it never authorises a purchase.",
  );
  return { ...base, score, band, bandLabel: BANDS[band].label, reasons };
}
