import { buildRegistry } from "./orchestrator";
import { UnitEconomicsAgent } from "./unit-economics-agent";
import { ProductValidationAgent } from "./product-validation-agent";
import { RiskFraudAgent } from "./risk-fraud-agent";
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
  ProductSourcingAgent,
} from "./external-agents";
import type { Agent } from "./contract";

/** The complete set of product-intelligence agents, registered once. */
export const ALL_AGENTS: Agent<any, any>[] = [
  // calculation-only (work from supplied facts)
  UnitEconomicsAgent,
  ProductValidationAgent,
  RiskFraudAgent,
  // market / data-source agents (report BLOCKED until a source is connected)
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
  ProductSourcingAgent,
];

export function agentRegistry() {
  return buildRegistry(ALL_AGENTS);
}
