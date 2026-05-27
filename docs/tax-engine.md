# Tax Engine Architecture

TaxLayer separates the product app from the marketing and SEO surface. The product app consumes the tax engine through `src/services/tax-engine`, while marketing calculators and retrieval snippets use the SEO adapter in `seo-calculator-support.ts`.

## Flow

Input validation -> calculation -> projection -> recommendation -> structured output.

The AI-ready output shape is:

```ts
{
  taxLiability,
  estimatedSavings,
  confidence,
  riskLevel,
  recommendations,
  projections,
  comparisonData
}
```

Recommendations are structured objects. The engine does not return unstructured advice strings from the pipeline.

## Layers

- `src/data/tax/2026`: canonical, versioned tax constants.
- `src/features/tax-engine/calculators`: pure synchronous calculators.
- `src/services/tax-engine/profile.ts`: centralized `TaxProfile` source of truth.
- `src/services/tax-engine/pipeline.ts`: AI-ready orchestration pipeline.
- `src/services/tax-engine/recommendations`: deduction, optimization, and risk systems.
- `src/services/tax-engine/cache`: React cache, deterministic hashing, and memoization helpers.
- `src/services/tax-engine/report-generator.ts`: structured JSON report output.
- `src/services/tax-engine/seo-calculator-support.ts`: marketing/SEO calculator adapter.

## Extension Strategy

Add new tax years under `src/data/tax/<year>`, then point calculators or service selection logic to the chosen year. Keep calculators pure: no database calls, no async work, and no UI imports.

Phase 4/5 federal and state implementation details live in `docs/phase-4-5-tax-engine.md`.

Phase 6 business, creator, payroll, S-Corp, quarterly, and sales-tax nexus implementation details live in `docs/phase-6-business-tax-systems.md`.

## Testing

Vitest covers golden cases for federal tax, state tax, deductions, projections, simulations, invalid inputs, and cache behavior. Financial logic should ship with tests before it is exposed to dashboards, reports, AI insights, or SEO calculators.

## Performance Targets

- Simulation pipeline: under 200ms.
- Cached comparison or memoized calculation: under 100ms.
- Lighthouse target for app and marketing surfaces: 95+.
