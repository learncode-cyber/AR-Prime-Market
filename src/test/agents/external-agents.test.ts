import { describe, it, expect } from "vitest";
import { nullSource, type DataSource } from "@/lib/agents/contract";
import {
  TrendForecasterAgent,
  MetaAdIntelligenceAgent,
  CompetitorAnalysisAgent,
  CompetitorWeaknessAgent,
  CustomerInsightAgent,
  SupplierIntelligenceAgent,
  MarketingAutomationAgent,
  PriceOptimizationAgent,
  InventoryManagerAgent,
  PerformanceOptimizationAgent,
  SOURCE_KEYS,
} from "@/lib/agents/external-agents";

/** A DataSource that serves exactly the given facts (keys not listed are "not connected"). */
const src = (facts: Record<string, unknown>): DataSource => ({
  async get(key) {
    if (!(key in facts)) return null;
    return { value: facts[key], observedAt: "2026-11-11T00:00:00Z", source: key };
  },
});
const P = { productId: "p1" };

describe("disconnected sources are BLOCKED, never guessed", () => {
  const cases: [string, () => Promise<{ status: string; output: unknown; warnings: string[] }>][] =
    [
      ["TrendForecasterAgent", () => TrendForecasterAgent.run(P, nullSource())],
      ["MetaAdIntelligenceAgent", () => MetaAdIntelligenceAgent.run(P, nullSource())],
      ["CompetitorAnalysisAgent", () => CompetitorAnalysisAgent.run(P, nullSource())],
      ["CompetitorWeaknessAgent", () => CompetitorWeaknessAgent.run(P, nullSource())],
      ["CustomerInsightAgent", () => CustomerInsightAgent.run(P, nullSource())],
      ["SupplierIntelligenceAgent", () => SupplierIntelligenceAgent.run(P, nullSource())],
      ["InventoryManagerAgent", () => InventoryManagerAgent.run(P, nullSource())],
      ["PerformanceOptimizationAgent", () => PerformanceOptimizationAgent.run(P, nullSource())],
    ];
  it.each(cases)("%s with no source => blocked, output null, names the source", async (_n, run) => {
    const r = await run();
    expect(r.status).toBe("blocked");
    expect(r.output).toBeNull();
    expect(r.warnings.join(" ")).toMatch(/data source not connected/);
  });
});

describe("TrendForecasterAgent", () => {
  it("needs at least 8 observed points", async () => {
    const r = await TrendForecasterAgent.run(P, src({ [SOURCE_KEYS.trends]: [1, 2, 3] }));
    expect((r.output as { classification: string }).classification).toBe("insufficient_data");
  });
  it("classifies observed direction and never predicts", async () => {
    const up = await TrendForecasterAgent.run(
      P,
      src({ [SOURCE_KEYS.trends]: [10, 10, 10, 10, 20, 20, 20, 20] }),
    );
    expect(up.output).toMatchObject({ classification: "emerging", observedDirection: "up" });
    const down = await TrendForecasterAgent.run(
      P,
      src({ [SOURCE_KEYS.trends]: [40, 40, 40, 40, 5, 5, 5, 5] }),
    );
    expect((down.output as { classification: string }).classification).toBe("declining");
    const flat = await TrendForecasterAgent.run(
      P,
      src({ [SOURCE_KEYS.trends]: [10, 11, 10, 9, 10, 10, 11, 10] }),
    );
    expect((flat.output as { observedDirection: string }).observedDirection).toBe("flat");
  });
  it("rejects non-numeric series", async () => {
    const r = await TrendForecasterAgent.run(
      P,
      src({ [SOURCE_KEYS.trends]: [1, "x", 3, 4, 5, 6, 7, 8] }),
    );
    expect((r.output as { classification: string }).classification).toBe("insufficient_data");
  });
});

describe("MetaAdIntelligenceAgent", () => {
  it("always carries the 'ad is not sales proof' note", async () => {
    const r = await MetaAdIntelligenceAgent.run(
      P,
      src({ [SOURCE_KEYS.metaAds]: { active: 4, persistentDays: 12 } }),
    );
    expect((r.output as { note: string }).note).toMatch(/not evidence of sales/);
    expect((r.output as { activeAdCount: number }).activeAdCount).toBe(4);
  });
});

describe("CompetitorAnalysisAgent / CompetitorWeaknessAgent", () => {
  const comps = [
    { price: 30, hasDescription: false, shippingDays: 20 },
    { price: 45, hasDescription: false, shippingDays: 18 },
  ];
  it("reports verified prices and only weaknesses the data shows", async () => {
    const r = await CompetitorAnalysisAgent.run(P, src({ [SOURCE_KEYS.competitors]: comps }));
    expect(r.output).toEqual({
      competitorCount: 2,
      priceRange: { min: 30, max: 45 },
      weaknesses: [
        "no competitor has a product description",
        "every competitor ships in more than 14 days",
      ],
    });
  });
  it("finds no weakness when competitors are good", async () => {
    const r = await CompetitorAnalysisAgent.run(
      P,
      src({ [SOURCE_KEYS.competitors]: [{ price: 30, hasDescription: true, shippingDays: 5 }] }),
    );
    expect((r.output as { weaknesses: string[] }).weaknesses).toEqual([]);
  });
  it("CompetitorWeaknessAgent exposes the same gaps", async () => {
    const r = await CompetitorWeaknessAgent.run(P, src({ [SOURCE_KEYS.competitors]: comps }));
    expect((r.output as { gaps: string[] }).gaps).toHaveLength(2);
  });
});

describe("CustomerInsightAgent / SupplierIntelligenceAgent / Inventory / Performance", () => {
  it("customer insight keeps only low-rated text", async () => {
    const r = await CustomerInsightAgent.run(
      P,
      src({
        [SOURCE_KEYS.reviews]: [
          { rating: 1, text: "broke" },
          { rating: 5, text: "great" },
        ],
      }),
    );
    expect((r.output as { complaints: string[] }).complaints).toEqual(["broke"]);
  });
  it("supplier reliability and price stability are derived from supplied facts only", async () => {
    const strong = await SupplierIntelligenceAgent.run(
      P,
      src({ [SOURCE_KEYS.supplier]: { rating: 4.8, orders: 500, priceChange30dPercent: 2 } }),
    );
    expect(strong.output).toEqual({ reliability: "strong", priceStable: true });
    const unknownPrice = await SupplierIntelligenceAgent.run(
      P,
      src({ [SOURCE_KEYS.supplier]: { rating: 4, orders: 50 } }),
    );
    expect((unknownPrice.output as { priceStable: unknown }).priceStable).toBeNull();
  });
  it("inventory rejects a negative level", async () => {
    expect((await InventoryManagerAgent.run(P, src({ "inventory.level": -3 }))).output).toBeNull();
    expect((await InventoryManagerAgent.run(P, src({ "inventory.level": 7 }))).output).toEqual({
      stock: 7,
    });
  });
  it("performance flags many views with almost no orders", async () => {
    const r = await PerformanceOptimizationAgent.run(
      P,
      src({ "store.performance": { views: 500, orders: 1 } }),
    );
    expect((r.output as { recommendations: string[] }).recommendations).toHaveLength(1);
  });
});

describe("sensitive agents never act on their own", () => {
  it("MarketingAutomationAgent is marked sensitive and returns a draft plan, not an action", async () => {
    const r = await MarketingAutomationAgent.run(
      P,
      src({ [SOURCE_KEYS.trends]: [1, 2, 3, 4, 5, 6, 7, 8] }),
    );
    expect(MarketingAutomationAgent.sensitive).toBe(true);
    expect(r.requiresApproval).toBe(true);
    expect((r.output as { plan: string[] }).plan[0]).toMatch(/draft-only/);
  });
  it("PriceOptimizationAgent refuses to recommend without verified unit economics", async () => {
    const r = await PriceOptimizationAgent.run(
      { productId: "p", unitEconomicsOk: false },
      nullSource(),
    );
    expect(r.status).toBe("insufficient_data");
    expect(r.output).toBeNull();
    expect(PriceOptimizationAgent.sensitive).toBe(true);
  });
});
