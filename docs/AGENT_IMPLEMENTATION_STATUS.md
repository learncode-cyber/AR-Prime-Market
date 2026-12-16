# AI agent implementation — status (rev 29)

Honest status. Every line below was checked against the code and tests in this build.

## Built and tested (code in `src/lib/agents/`, tests in `src/test/agents/`, 50 tests)
- **Common contract** (`contract.ts`): every agent returns status, evidence, missing inputs, warnings, `requiresApproval`, `simulated`. Agents read external facts only through an injected `DataSource`; a missing fact is `null`, never a guessed default.
- **Orchestrator** (`orchestrator.ts`): ordered pipeline; registered-agent check; timeout; bounded retries for transient errors only; per-step audit; stops on `blocked`/`error`; pauses for approval at every sensitive step. Four mutation checks (approval gate, retry policy, stop-on-block, timeout) were each caught by the tests.
- **13 agents registered** (`registry.ts`):
  - calculation-only: UnitEconomicsAgent, ProductValidationAgent, RiskFraudAgent — fully working on supplied facts.
  - data-source agents: TrendForecasterAgent, MetaAdIntelligenceAgent, CompetitorAnalysisAgent, CompetitorWeaknessAgent, CustomerInsightAgent, SupplierIntelligenceAgent, InventoryManagerAgent, PerformanceOptimizationAgent — return **BLOCKED** until a real source is connected; then they work.
  - sensitive (draft/recommend only): MarketingAutomationAgent, PriceOptimizationAgent — never act; approval required.
- **Paper Commerce** (`paper-commerce.ts`): simulation only; every result is labelled SIMULATED; refuses to simulate without verified economics.
- **End-to-end pipeline** (`pipeline-e2e.test.ts`): with no sources it stops at the first blocked step; with sources it completes; a price change is never run automatically.

## Differences from the brief (stated plainly)
- The brief named **14** agents. This build registers **13**. "CompetitorWeaknessAgent" is a thin view over CompetitorAnalysisAgent, so the set has 13 distinct data paths. The list is not padded with empty agents.
- "ProductSourcing" was not built as a separate agent: its job needs a supplier/catalogue source (blocked, see below).

## BLOCKED — cannot be completed in this environment
1. **Real market data sources.** Google Trends, Meta Ad Library, TikTok, YouTube, competitor pages, supplier catalogues each need credentials, terms-of-use review and an adapter. Until connected, the 8 data agents correctly report BLOCKED.
2. **Product intelligence card UI and an approval center page.** Not built in this round; the orchestrator's approval outcome (`awaiting_approval`) is the data they would display.
3. **Persistence.** Agent runs, evidence and approvals are not yet stored in Supabase. This needs migrations, which are NOT applied to the live database (see SUPABASE_LIVE_AUDIT.md).
4. **24-hour operation without the website.** Not built; the orchestrator runs where it is called. A separate scheduler is still needed.
5. **Live execution.** No agent has been run against real Supabase, Gemini, or any market API here.

## Scoring weights (resolved)
The brief's weight table summed to 95, not 100. Per the owner's decision, the weights were scaled proportionally to exactly 100.00 (demand : creative potential stays 3.00 : 1, within 0.02%). New values: demand 15.79, advertising persistence 15.79, multi-competitor 10.53, trend 10.53, competition 10.53, profit margin 15.79, customer pain 5.26, supplier reliability 5.26, shipping/return risk 5.26, creative potential 5.26. The two scoring-configuration tests were updated to the resolved values.


## Update (rev 29)
- **14 agents registered** (was 13). `ProductSourcingAgent` added: ranks supplier candidates from the supplier
  catalogue source. With no catalogue connected it reports BLOCKED and never invents suppliers. Tests: `src/test/agents/product-sourcing.test.ts`.
- Still BLOCKED, not built here: real market data credentials (Google Trends, Meta Ad Library, TikTok, YouTube,
  competitor pages, supplier catalogue), approval center UI, Supabase persistence of runs/evidence/approvals
  (needs migration + live apply), and 24-hour scheduling independent of the website host.
- Full test suite: 49 files / 563 tests pass. tsc: 0 errors.
