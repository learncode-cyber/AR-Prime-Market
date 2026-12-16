import {
  evidenceFrom,
  type Agent,
  type AgentResult,
  type DataSource,
  type EvidenceItem,
} from "./contract";

/**
 * Agents that need EXTERNAL market data (Google Trends, Meta Ad Library, TikTok, YouTube,
 * competitor pages, supplier catalogues). Each reads its facts only through the injected DataSource.
 *
 * When a source is not connected, the agent returns status `blocked` with the exact source named in
 * `warnings`. It NEVER fabricates market numbers. Connecting a real adapter later changes nothing in
 * these agents — only the DataSource implementation.
 */
export const SOURCE_KEYS = {
  trends: "market.trends",
  metaAds: "market.meta_ads",
  tiktok: "market.tiktok",
  youtube: "market.youtube",
  competitors: "market.competitors",
  supplier: "supplier.catalog",
  reviews: "market.reviews",
} as const;

async function fetchFacts(
  agent: string,
  data: DataSource,
  keys: { key: string; field: string }[],
  productId: string,
): Promise<{
  facts: Record<string, unknown>;
  evidence: EvidenceItem[];
  missing: string[];
  blockedBy: string[];
}> {
  const facts: Record<string, unknown> = {};
  const evidence: EvidenceItem[] = [];
  const missing: string[] = [];
  const blockedBy: string[] = [];
  for (const { key, field } of keys) {
    const got = await data.get(key, productId);
    if (!got) {
      missing.push(field);
      blockedBy.push(key);
      continue;
    }
    facts[field] = got.value;
    evidence.push(evidenceFrom(got.source, field, got.value as never, got.observedAt));
  }
  return { facts, evidence, missing, blockedBy };
}

function finish<T>(
  agent: string,
  output: T | null,
  f: Awaited<ReturnType<typeof fetchFacts>>,
  sensitive = false,
): AgentResult<T> {
  const blocked = f.blockedBy.length > 0 && f.evidence.length === 0;
  return {
    agent,
    status: blocked ? "blocked" : f.missing.length ? "partial" : "ok",
    output: blocked ? null : output,
    evidence: f.evidence,
    missing: f.missing,
    warnings: f.blockedBy.map((k) => `data source not connected: ${k}`),
    requiresApproval: sensitive,
    simulated: false,
  };
}

export interface TrendOutput {
  classification:
    "evergreen" | "seasonal" | "emerging" | "viral" | "declining" | "insufficient_data";
  /** observed history only; the agent never predicts beyond it */
  observedDirection: "up" | "down" | "flat" | "unknown";
}

/** Classifies a product's observed interest trend. Needs an observed series, otherwise blocked. */
export const TrendForecasterAgent: Agent<{ productId: string }, TrendOutput | null> = {
  name: "TrendForecasterAgent",
  capabilities: ["read:trends"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: SOURCE_KEYS.trends, field: "series" }],
      input.productId,
    );
    const series = f.facts.series as number[] | undefined;
    if (!Array.isArray(series) || series.length < 8 || series.some((v) => typeof v !== "number")) {
      return finish(
        this.name,
        { classification: "insufficient_data", observedDirection: "unknown" },
        { ...f, missing: [...f.missing, "series(>=8 points)"] },
      );
    }
    const half = Math.floor(series.length / 2);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const a = avg(series.slice(0, half)),
      b = avg(series.slice(half));
    const change = a === 0 ? (b > 0 ? Infinity : 0) : (b - a) / a;
    const dir = Math.abs(change) < 0.1 ? "flat" : change > 0 ? "up" : "down";
    const spike = Math.max(...series) > 3 * (avg(series) || 1);
    const classification =
      dir === "down" && change < -0.5
        ? "declining"
        : spike && dir !== "down"
          ? "viral"
          : dir === "up"
            ? "emerging"
            : "evergreen";
    return finish(this.name, { classification, observedDirection: dir }, f);
  },
};

export interface AdSignalOutput {
  /** An ad is a MARKET SIGNAL, not proof of sales or profit. */
  activeAdCount: number;
  persistentDays: number | null;
  note: "ad presence is not evidence of sales or profitability";
}

export const MetaAdIntelligenceAgent: Agent<{ productId: string }, AdSignalOutput | null> = {
  name: "MetaAdIntelligenceAgent",
  capabilities: ["read:meta_ads"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: SOURCE_KEYS.metaAds, field: "ads" }],
      input.productId,
    );
    const ads = f.facts.ads as { active: number; persistentDays: number | null } | undefined;
    if (!ads || typeof ads.active !== "number") {
      return finish(this.name, null, f);
    }
    return finish(
      this.name,
      {
        activeAdCount: ads.active,
        persistentDays: ads.persistentDays ?? null,
        note: "ad presence is not evidence of sales or profitability",
      },
      f,
    );
  },
};

export interface CompetitorOutput {
  competitorCount: number;
  priceRange: { min: number; max: number } | null;
  weaknesses: string[];
}

/** Compares VERIFIED competitor records only. Weaknesses are listed only when the data shows them. */
export const CompetitorAnalysisAgent: Agent<{ productId: string }, CompetitorOutput | null> = {
  name: "CompetitorAnalysisAgent",
  capabilities: ["read:competitors"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: SOURCE_KEYS.competitors, field: "competitors" }],
      input.productId,
    );
    const list = f.facts.competitors as
      | { price?: number; ratingCount?: number; shippingDays?: number; hasDescription?: boolean }[]
      | undefined;
    if (!Array.isArray(list)) return finish(this.name, null, f);
    const prices = list
      .map((c) => c.price)
      .filter((p): p is number => typeof p === "number" && p > 0);
    const weaknesses: string[] = [];
    if (list.length && list.every((c) => c.hasDescription === false))
      weaknesses.push("no competitor has a product description");
    if (list.length && list.every((c) => (c.shippingDays ?? 0) > 14))
      weaknesses.push("every competitor ships in more than 14 days");
    return finish(
      this.name,
      {
        competitorCount: list.length,
        priceRange: prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null,
        weaknesses,
      },
      f,
    );
  },
};

export const CompetitorWeaknessAgent: Agent<{ productId: string }, { gaps: string[] } | null> = {
  name: "CompetitorWeaknessAgent",
  capabilities: ["read:competitors"],
  sensitive: false,
  async run(input, data) {
    const r = await CompetitorAnalysisAgent.run(input, data);
    if (!r.output) return { ...r, agent: this.name, output: null };
    return { ...r, agent: this.name, output: { gaps: r.output.weaknesses } };
  },
};

export const CustomerInsightAgent: Agent<
  { productId: string },
  { complaints: string[]; themes: string[] } | null
> = {
  name: "CustomerInsightAgent",
  capabilities: ["read:reviews"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: SOURCE_KEYS.reviews, field: "reviews" }],
      input.productId,
    );
    const rev = f.facts.reviews as { rating: number; text: string }[] | undefined;
    if (!Array.isArray(rev) || rev.length === 0) return finish(this.name, null, f);
    const low = rev.filter((r) => r.rating <= 2).map((r) => r.text);
    return finish(this.name, { complaints: low.slice(0, 20), themes: [] }, f);
  },
};

export const SupplierIntelligenceAgent: Agent<
  { productId: string },
  { reliability: string; priceStable: boolean | null } | null
> = {
  name: "SupplierIntelligenceAgent",
  capabilities: ["read:supplier"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: SOURCE_KEYS.supplier, field: "supplier" }],
      input.productId,
    );
    const s = f.facts.supplier as
      { rating?: number; orders?: number; priceChange30dPercent?: number } | undefined;
    if (!s) return finish(this.name, null, f);
    const reliability =
      (s.rating ?? 0) >= 4.5 && (s.orders ?? 0) >= 100
        ? "strong"
        : (s.rating ?? 0) >= 3.5
          ? "fair"
          : "weak";
    const priceStable =
      typeof s.priceChange30dPercent === "number" ? Math.abs(s.priceChange30dPercent) <= 10 : null;
    return finish(this.name, { reliability, priceStable }, f);
  },
};

export const MarketingAutomationAgent: Agent<{ productId: string }, { plan: string[] } | null> = {
  name: "MarketingAutomationAgent",
  capabilities: ["draft:marketing"],
  sensitive: true, // drafts only; any paid spend or sending is sensitive
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: SOURCE_KEYS.trends, field: "series" }],
      input.productId,
    );
    return finish(this.name, { plan: ["draft-only: no spend, no send without approval"] }, f, true);
  },
};

export const PriceOptimizationAgent: Agent<
  { productId: string; unitEconomicsOk: boolean },
  { note: string } | null
> = {
  name: "PriceOptimizationAgent",
  capabilities: ["recommend:price"],
  sensitive: true, // any price change is a sensitive, approval-gated action
  async run(input) {
    if (!input.unitEconomicsOk) {
      return {
        agent: this.name,
        status: "insufficient_data",
        output: null,
        evidence: [],
        missing: ["verified unit economics"],
        warnings: [],
        requiresApproval: true,
        simulated: false,
      };
    }
    return {
      agent: this.name,
      status: "ok",
      output: { note: "recommendation only; apply requires approval" },
      evidence: [],
      missing: [],
      warnings: [],
      requiresApproval: true,
      simulated: false,
    };
  },
};

export const InventoryManagerAgent: Agent<{ productId: string }, { stock: number } | null> = {
  name: "InventoryManagerAgent",
  capabilities: ["read:inventory"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: "inventory.level", field: "stock" }],
      input.productId,
    );
    const stock = f.facts.stock;
    if (typeof stock !== "number" || stock < 0) return finish(this.name, null, f);
    return finish(this.name, { stock }, f);
  },
};

export const PerformanceOptimizationAgent: Agent<
  { productId: string },
  { recommendations: string[] } | null
> = {
  name: "PerformanceOptimizationAgent",
  capabilities: ["read:performance"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: "store.performance", field: "metrics" }],
      input.productId,
    );
    const m = f.facts.metrics as { views?: number; orders?: number } | undefined;
    if (!m || typeof m.views !== "number" || typeof m.orders !== "number")
      return finish(this.name, null, f);
    const recs: string[] = [];
    if (m.views >= 100 && m.orders / m.views < 0.01)
      recs.push("many views but few orders: review price, images and description");
    return finish(this.name, { recommendations: recs }, f);
  },
};

/**
 * ProductSourcing: ranks supplier candidates for a product from the supplier catalogue.
 * Needs a connected supplier catalogue source; without one it reports BLOCKED (never invents suppliers).
 */
export const ProductSourcingAgent: Agent<
  { productId: string },
  { candidates: number; topSupplier: string | null } | null
> = {
  name: "ProductSourcingAgent",
  capabilities: ["read:supplier"],
  sensitive: false,
  async run(input, data) {
    const f = await fetchFacts(
      this.name,
      data,
      [{ key: SOURCE_KEYS.supplier, field: "catalogue" }],
      input.productId,
    );
    const list = f.facts.catalogue as
      { candidates?: { name: string; rating?: number; orders?: number }[] } | undefined;
    if (!list || !Array.isArray(list.candidates)) return finish(this.name, null, f);
    const ranked = [...list.candidates].sort(
      (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.orders ?? 0) - (a.orders ?? 0),
    );
    return finish(
      this.name,
      { candidates: ranked.length, topSupplier: ranked[0]?.name ?? null },
      f,
    );
  },
};
