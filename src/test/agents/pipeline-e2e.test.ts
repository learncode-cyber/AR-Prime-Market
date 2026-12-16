import { describe, it, expect } from "vitest";
import { Orchestrator, type PipelineStep } from "@/lib/agents/orchestrator";
import { agentRegistry } from "@/lib/agents/registry";
import { nullSource, type DataSource } from "@/lib/agents/contract";
import { SOURCE_KEYS } from "@/lib/agents/external-agents";
import { simulatePaperSale } from "@/lib/agents/paper-commerce";

const facts = (f: Record<string, unknown>): DataSource => ({
  async get(key) {
    return key in f ? { value: f[key], observedAt: "2026-11-11T00:00:00Z", source: key } : null;
  },
});
const eco = {
  currency: "USD",
  sellingPrice: 40,
  supplierCost: 10,
  shippingCost: 5,
  paymentFeePercent: 0,
  paymentFeeFixed: 0,
  packagingCost: 0,
  fulfilmentCost: 0,
  advertisingCostPerOrder: 0,
  supportCostPerOrder: 0,
  otherVariableCost: 0,
  returnRatePercent: 0,
  refundRatePercent: 0,
  returnShippingCost: 0,
  marketplaceFeePercent: 0,
  importDutiesAndTaxes: 0,
};

/** The pipeline described in the brief, expressed as ordered steps. */
const PIPELINE: PipelineStep[] = [
  { agent: "UnitEconomicsAgent", as: "economics", input: () => ({ productId: "p", facts: eco }) },
  {
    agent: "RiskFraudAgent",
    as: "risk",
    input: () => ({ productId: "p", facts: { chargebacksLast24h: 0 } }),
  },
  { agent: "TrendForecasterAgent", as: "trend", input: () => ({ productId: "p" }) },
  { agent: "CompetitorAnalysisAgent", as: "competition", input: () => ({ productId: "p" }) },
  {
    agent: "ProductValidationAgent",
    as: "validation",
    input: () => ({ productId: "p", signals: { demand: 80, profitMargin: 70, competition: 60 } }),
  },
];

describe("product pipeline end to end", () => {
  it("with NO external sources connected: stops at the first blocked market step, never invents data", async () => {
    const r = await new Orchestrator(agentRegistry(), nullSource()).run(PIPELINE, {});
    expect(r.state).toBe("stopped");
    expect(r.stoppedAt!.agent).toBe("TrendForecasterAgent");
    expect(r.context.trend).toBeUndefined();
    expect(r.context.validation).toBeUndefined();
  });
  it("with sources connected: runs every step, records one audit row each, and keeps evidence", async () => {
    const data = facts({
      [SOURCE_KEYS.trends]: [10, 10, 10, 10, 20, 20, 20, 20],
      [SOURCE_KEYS.competitors]: [{ price: 30, hasDescription: false, shippingDays: 18 }],
    });
    const r = await new Orchestrator(agentRegistry(), data).run(PIPELINE, {});
    expect(r.state).toBe("completed");
    expect(r.audit).toHaveLength(5);
    expect(r.audit.map((a) => a.agent)).toEqual(PIPELINE.map((p) => p.agent));
    expect(
      r.results.find((x) => x.agent === "TrendForecasterAgent")!.evidence.length,
    ).toBeGreaterThan(0);
    expect((r.context.economics as { contributionPerOrder: number }).contributionPerOrder).toBe(25);
  });
  it("a sensitive follow-up (price change) is never run automatically at the end of a full pipeline", async () => {
    const data = facts({
      [SOURCE_KEYS.trends]: [10, 10, 10, 10, 20, 20, 20, 20],
      [SOURCE_KEYS.competitors]: [{ price: 30, hasDescription: true, shippingDays: 3 }],
    });
    const withPrice: PipelineStep[] = [
      ...PIPELINE,
      {
        agent: "PriceOptimizationAgent",
        as: "price",
        input: (c) => ({
          productId: "p",
          unitEconomicsOk: (c.economics as { status: string }).status !== "invalid",
        }),
      },
    ];
    const r = await new Orchestrator(agentRegistry(), data).run(withPrice, {});
    expect(r.state).toBe("awaiting_approval");
    expect(r.pendingApproval!.agent).toBe("PriceOptimizationAgent");
    expect(r.context.price).toBeUndefined();
  });
  it("the paper simulation of the same product is labelled SIMULATED", async () => {
    const sim = simulatePaperSale({ productId: "p", economics: eco, hypotheticalOrders: 20 });
    expect(sim.simulated).toBe(true);
    expect(sim.contributionTotal).toBe(500);
  });
});
