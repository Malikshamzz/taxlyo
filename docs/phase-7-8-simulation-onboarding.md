# Phase 7-8: Simulation Engine and Global Tax Profile

## Phase 7 Implemented Systems

- Scenario matrix engine that runs baseline, income growth, relocation, deduction optimization, retirement, quarterly, business structure, and contractor-vs-employee scenarios from one normalized tax profile.
- Scenario snapshots that store profile input, AI-ready tax output, deltas from baseline, assumptions, warnings, and comparison rows.
- Retirement contribution impact modeling through the comprehensive federal tax engine so contribution limits and federal AGI effects are not treated as arbitrary UI deductions.
- Simulation API route at `POST /api/simulations` with authenticated, Zod-validated scenario requests.
- Enterprise scenario persistence action that writes completed matrices to `simulation_scenarios` and creates an active `tax_profiles` row when needed.
- Dashboard simulation UI now supports comparison modes, relocation target state, income growth, deduction optimization, retirement contribution, snapshot saving, and offline scenario caching.

## Phase 8 Implemented Systems

- Central tax profile state provider for dashboard modules, hydrated server-side from Supabase profile and onboarding progress.
- State-aware default builder that normalizes state names to postal codes, infers income, deductions, prior-year tax liability, local tax review needs, and quarterly preferences.
- Onboarding now collects filing status, city/locality, retirement plan, annual retirement contribution, healthcare deductions, and quarterly payment preference.
- Onboarding completion syncs legacy `profiles`, enterprise `tax_profiles`, and enterprise `onboarding_sessions`.
- Simulation modules consume the centralized tax profile and push live scenario changes back into the shared profile state.
- Intelligent profile recommendations identify local tax review, S-Corp modeling, retirement contribution planning, and quarterly safe-harbor needs.

## Created Files

- `src/entities/tax-profile/defaults.ts`
- `src/entities/tax-profile/provider.tsx`
- `src/entities/tax-profile/server.ts`
- `src/features/simulations/types.ts`
- `src/features/simulations/schemas/scenario-matrix.schema.ts`
- `src/features/simulations/services/scenario-matrix-engine.ts`
- `src/features/simulations/server/actions.ts`
- `src/features/onboarding/server/tax-profile-sync.ts`
- `src/app/api/simulations/route.ts`
- `tests/scenario-matrix.test.ts`

## Updated Files

- `src/app/(dashboard)/layout.tsx`
- `src/features/simulations/components/simulation-form.tsx`
- `src/features/simulations/components/simulation-results.tsx`
- `src/features/simulations/schemas/simulation-form.schema.ts`
- `src/features/simulations/utils/profile.ts`
- `src/lib/cache/simulation-cache.ts`
- `src/features/onboarding/schemas/index.ts`
- `src/features/onboarding/types.ts`
- `src/features/onboarding/components/OnboardingFlow.tsx`
- `src/features/onboarding/components/steps/StateStep.tsx`
- `src/features/onboarding/components/steps/IncomeStep.tsx`
- `src/features/onboarding/actions/finalize.ts`

## API Contracts

- `POST /api/simulations`
  - Requires authenticated Supabase user.
  - Accepts `baseProfile` and optional scenario matrix options.
  - Returns a `ScenarioMatrixResult` with snapshots, best outcomes, and comparison rows.
- `saveScenarioMatrixAction(matrix)`
  - Requires authenticated user.
  - Persists a completed matrix to `simulation_scenarios`.

## Database Tables Used

- `profiles`
- `onboarding_progress`
- `tax_profiles`
- `onboarding_sessions`
- `simulation_scenarios`

## Calculation Notes

- Scenario calculations reuse `runTaxCalculationPipeline`, which orchestrates federal income tax, state income tax, self-employment tax, projections, comparisons, risk analysis, and recommendations.
- Retirement scenarios use `calculateComprehensiveFederalTax` for the federal contribution delta, then combine the delta with the existing state and self-employment outputs.
- Relocation scenarios keep federal income facts constant while recalculating state tax in the target state.
- Contractor-vs-employee scenarios convert income to W-2 and entity type to `other` so self-employment tax is removed by the calculation pipeline.

## Assumptions

- State conformity for retirement contribution adjustments remains unchanged unless state-specific conformity inputs are provided.
- Onboarding income bands create planning defaults, not filing-grade income records.
- Local tax collection starts with city/locality capture and review flags; exact local tables still require Phase 10 hardening and state/local adapter depth.
