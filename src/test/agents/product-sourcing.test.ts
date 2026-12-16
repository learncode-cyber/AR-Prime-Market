import { describe, it, expect } from "vitest";
import { nullSource, type DataSource } from "@/lib/agents/contract";
import { ProductSourcingAgent, SOURCE_KEYS } from "@/lib/agents/external-agents";
import { ALL_AGENTS } from "@/lib/agents/registry";

const src = (facts: Record<string, unknown>): DataSource => ({
  async get(key) {
    if (!(key in facts)) return null;
    return { value: facts[key], observedAt: "2026-11-11T00:00:00Z", source: key };
  },
});
const P = { productId: "p1" };

describe("ProductSourcingAgent", () => {
  it("is registered with the other agents", () => {
    expect(ALL_AGENTS.map((a) => a.name)).toContain("ProductSourcingAgent");
  });
  it("is BLOCKED when no supplier catalogue is connected (never invents suppliers)", async () => {
    const r = await ProductSourcingAgent.run(P, nullSource());
    expect(r.status).toBe("blocked");
    expect(r.output).toBeNull();
  });
  it("ranks supplied candidates by rating then orders", async () => {
    const r = await ProductSourcingAgent.run(
      P,
      src({
        [SOURCE_KEYS.supplier]: {
          candidates: [
            { name: "B", rating: 4.2, orders: 900 },
            { name: "A", rating: 4.8, orders: 50 },
            { name: "C", rating: 4.8, orders: 300 },
          ],
        },
      }),
    );
    expect(r.output).toEqual({ candidates: 3, topSupplier: "C" });
  });
});
