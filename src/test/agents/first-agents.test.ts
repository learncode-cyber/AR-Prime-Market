import { describe, it, expect } from "vitest";
import { Orchestrator, buildRegistry, type PipelineStep } from "@/lib/agents/orchestrator";
import { nullSource, type Agent, type AgentResult } from "@/lib/agents/contract";
import { UnitEconomicsAgent } from "@/lib/agents/unit-economics-agent";
import { ProductValidationAgent } from "@/lib/agents/product-validation-agent";
import { RiskFraudAgent } from "@/lib/agents/risk-fraud-agent";

const fullFacts = { currency: "USD", sellingPrice: 40, supplierCost: 10, shippingCost: 5 };

describe("UnitEconomicsAgent", () => {
  it("returns the hand-checked contribution from supplied facts", async () => {
    const r = await UnitEconomicsAgent.run(
      { productId: "p", facts: { ...fullFacts } },
      nullSource(),
    );
    expect(r.status).toBe("partial"); // optional costs unknown => upper bound
    expect(r.output!.contributionPerOrder).toBe(25);
    expect(r.warnings.join(" ")).toMatch(/upper bound/);
    expect(r.simulated).toBe(false);
  });
  it("reports missing required inputs and never invents a profit", async () => {
    const r = await UnitEconomicsAgent.run(
      { productId: "p", facts: { currency: "USD", sellingPrice: 40 } },
      nullSource(),
    );
    expect(r.status).toBe("insufficient_data");
    expect(r.output!.contributionPerOrder).toBeNull();
    expect(r.missing).toEqual(expect.arrayContaining(["supplierCost", "shippingCost"]));
  });
  it("maps invalid input to an error status, not to a number", async () => {
    const r = await UnitEconomicsAgent.run(
      {
        productId: "p",
        facts: { currency: "USD", sellingPrice: -1, supplierCost: 1, shippingCost: 1 },
      },
      nullSource(),
    );
    expect(r.status).toBe("error");
    expect(r.output!.contributionPerOrder).toBeNull();
  });
});

describe("ProductValidationAgent", () => {
  it("scores strong, multi-signal evidence and recommends investigation, never purchase", async () => {
    const s = Object.fromEntries(
      [
        "demand",
        "advertisingPersistence",
        "multiCompetitorEvidence",
        "trend",
        "competition",
        "profitMargin",
        "customerPain",
        "supplierReliability",
        "shippingAndReturnRisk",
        "creativePotential",
      ].map((k) => [k, 95]),
    );
    const r = await ProductValidationAgent.run({ productId: "p", signals: s }, nullSource());
    expect(r.status).toBe("ok");
    expect(r.output!.recommendation).toBe("investigate");
    expect(r.output!.score.autoPurchaseAllowed).toBe(false);
  });
  it("thin evidence is insufficient_data, not a flattering score", async () => {
    const r = await ProductValidationAgent.run(
      { productId: "p", signals: { demand: 100, trend: 100 } },
      nullSource(),
    );
    expect(r.status).toBe("insufficient_data");
    expect(r.output!.recommendation).toBe("watchlist");
  });
});

describe("RiskFraudAgent", () => {
  it("unknown facts are 'unknown', never 'low'", async () => {
    const r = await RiskFraudAgent.run({ productId: "p", facts: {} }, nullSource());
    expect(r.output!.level).toBe("unknown");
    expect(r.status).toBe("insufficient_data");
    expect(r.warnings.join(" ")).toMatch(/unknown, not low/);
  });
  it("a chargeback or refund spike is high risk and blocks promotion", async () => {
    const r = await RiskFraudAgent.run(
      { productId: "p", facts: { ordersLast24h: 10, refundsLast24h: 5, chargebacksLast24h: 0 } },
      nullSource(),
    );
    expect(r.output!.level).toBe("high");
    expect(r.output!.blocksPromotion).toBe(true);
    const cb = await RiskFraudAgent.run(
      { productId: "p", facts: { chargebacksLast24h: 1 } },
      nullSource(),
    );
    expect(cb.output!.flags).toContain("chargeback received");
  });
  it("clean, complete facts are low risk", async () => {
    const r = await RiskFraudAgent.run(
      {
        productId: "p",
        facts: {
          supplierRating: 4.8,
          supplierOrderCount: 500,
          returnRatePercent: 3,
          shippingDays: 12,
          priceChange30dPercent: 2,
          ordersLast24h: 0,
          refundsLast24h: 0,
          chargebacksLast24h: 0,
        },
      },
      nullSource(),
    );
    expect(r.output!.level).toBe("low");
    expect(r.status).toBe("ok");
  });
});

// --- orchestrator behaviour -------------------------------------------------------------
const stub = (
  name: string,
  over: Partial<Agent<any, any>> & {
    result?: Partial<AgentResult<any>>;
    fn?: () => Promise<any>;
  } = {},
): Agent<any, any> => ({
  name,
  capabilities: [],
  sensitive: false,
  async run(input) {
    if (over.fn) return over.fn();
    return {
      agent: name,
      status: "ok",
      output: { echo: input },
      evidence: [],
      missing: [],
      warnings: [],
      requiresApproval: false,
      simulated: false,
      ...over.result,
    } as AgentResult<any>;
  },
  ...over,
});

const steps = (...names: string[]): PipelineStep[] =>
  names.map((n) => ({ agent: n, as: n, input: (ctx) => ctx }));

describe("Orchestrator", () => {
  it("runs steps in order, feeds outputs forward and records an audit entry per step", async () => {
    const reg = buildRegistry([stub("A"), stub("B")]);
    const orch = new Orchestrator(reg, nullSource());
    const r = await orch.run(steps("A", "B"), { seed: 1 });
    expect(r.state).toBe("completed");
    expect(r.audit.map((a) => a.agent)).toEqual(["A", "B"]);
    expect(r.context.B).toBeDefined();
  });
  it("an unregistered agent fails the run instead of being guessed", async () => {
    const r = await new Orchestrator(buildRegistry([stub("A")]), nullSource()).run(
      steps("A", "Ghost"),
      {},
    );
    expect(r.state).toBe("failed");
    expect(r.stoppedAt!.reason).toMatch(/not registered/);
  });
  it("a blocked or error step stops the run and downstream agents do not run", async () => {
    let ran = false;
    const reg = buildRegistry([
      stub("A", { result: { status: "blocked", warnings: ["supplier banned"] } }),
      stub("B", { fn: async () => ((ran = true), null) }),
    ]);
    const r = await new Orchestrator(reg, nullSource()).run(steps("A", "B"), {});
    expect(r.state).toBe("stopped");
    expect(ran).toBe(false);
    expect(r.stoppedAt!.reason).toBe("supplier banned");
  });
  it("a SENSITIVE step pauses for approval and does not execute", async () => {
    let executed = false;
    const reg = buildRegistry([
      stub("Safe"),
      stub("Buy", { sensitive: true, fn: async () => ((executed = true), null) }),
    ]);
    const r = await new Orchestrator(reg, nullSource()).run(steps("Safe", "Buy"), {});
    expect(r.state).toBe("awaiting_approval");
    expect(r.pendingApproval!.agent).toBe("Buy");
    expect(executed).toBe(false);
  });
  it("the same sensitive step runs once a human has approved that exact step", async () => {
    let executed = 0;
    const reg = buildRegistry([
      stub("Buy", {
        sensitive: true,
        fn: async () => (
          executed++,
          {
            agent: "Buy",
            status: "ok",
            output: 1,
            evidence: [],
            missing: [],
            warnings: [],
            requiresApproval: true,
            simulated: false,
          }
        ),
      }),
    ]);
    const r = await new Orchestrator(reg, nullSource(), { approvedSteps: new Set([0]) }).run(
      steps("Buy"),
      {},
    );
    expect(r.state).toBe("completed");
    expect(executed).toBe(1);
  });
  it("retries a transient failure and then succeeds; does not retry a permanent one", async () => {
    let n = 0;
    const flaky = stub("Flaky", {
      fn: async () => {
        n++;
        if (n === 1) throw new Error("rate limit 429");
        return {
          agent: "Flaky",
          status: "ok",
          output: 1,
          evidence: [],
          missing: [],
          warnings: [],
          requiresApproval: false,
          simulated: false,
        };
      },
    });
    const r = await new Orchestrator(buildRegistry([flaky]), nullSource(), { maxAttempts: 3 }).run(
      steps("Flaky"),
      {},
    );
    expect(r.state).toBe("completed");
    expect(r.audit[0].attempts).toBe(2);

    let m = 0;
    const broken = stub("Broken", {
      fn: async () => {
        m++;
        throw new Error("schema mismatch");
      },
    });
    const b = await new Orchestrator(buildRegistry([broken]), nullSource(), { maxAttempts: 3 }).run(
      steps("Broken"),
      {},
    );
    expect(b.state).toBe("failed");
    expect(m).toBe(1); // permanent error is not retried
  });
  it("a hung agent is cut off by the timeout and the run fails", async () => {
    const hang = stub("Hang", { fn: () => new Promise(() => {}) });
    const r = await new Orchestrator(buildRegistry([hang]), nullSource(), {
      timeoutMs: 30,
      maxAttempts: 1,
    }).run(steps("Hang"), {});
    expect(r.state).toBe("failed");
    expect(r.stoppedAt!.reason).toMatch(/timeout/);
  });
  it("duplicate agent names are rejected at registration", () => {
    expect(() => buildRegistry([stub("X"), stub("X")])).toThrow(/duplicate/);
  });
  it("the full product pipeline runs end to end: economics -> risk -> validation", async () => {
    const reg = buildRegistry([UnitEconomicsAgent, RiskFraudAgent, ProductValidationAgent]);
    const pipeline: PipelineStep[] = [
      {
        agent: "UnitEconomicsAgent",
        as: "economics",
        input: () => ({ productId: "p", facts: fullFacts }),
      },
      {
        agent: "RiskFraudAgent",
        as: "risk",
        input: () => ({ productId: "p", facts: { chargebacksLast24h: 0 } }),
      },
      {
        agent: "ProductValidationAgent",
        as: "validation",
        input: () => ({ productId: "p", signals: { demand: 80, profitMargin: 70 } }),
      },
    ];
    const r = await new Orchestrator(reg, nullSource()).run(pipeline, {});
    expect(r.state).toBe("completed");
    expect(r.audit).toHaveLength(3);
    expect((r.context.economics as { contributionPerOrder: number }).contributionPerOrder).toBe(25);
    expect(r.audit.every((a) => a.evidenceCount >= 0 && a.startedAt)).toBe(true);
  });
});
