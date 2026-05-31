# TaxLayer Launch Readiness Gate

TaxLayer is launch-ready only when every user-visible number can be traced back to a tax year, jurisdiction, formula, assumption set, and source dataset version.

## Current Automated Gate

Run the core gate with:

```bash
npm test
```

Before a production launch candidate, run:

```bash
npm run lint
npm test
npm run build
```

## Phase 1: Critical Routes

Required dashboard routes:

- `/dashboard`
- `/simulations`
- `/tax-returns`
- `/documents`
- `/income`
- `/deductions`
- `/state-compare`
- `/payments`
- `/reports`
- `/settings`
- `/support`

Automated coverage verifies that each route has a Next.js App Router `page.tsx`, is covered by the auth proxy, and is wrapped by the authenticated dashboard layout. Browser smoke tests still need to validate hydration, console errors, blank states, mobile layout, and infinite loading.

## Phase 2: Federal Tax Engine

Automated coverage verifies 2026 federal standard deductions, progressive bracket calculations, one-dollar bracket crossings, marginal rate, effective rate, taxable income, and total federal tax for the supported engine filing statuses:

- Single
- Married Filing Jointly
- Married Filing Separately
- Head of Household

Known launch gap: product schemas mention Qualifying Surviving Spouse, but the engine filing-status model does not yet expose it as a first-class status. It should either be implemented as a federal joint-table equivalent with explicit state handling, or blocked in product entry points until validated.

## Phase 3: Self-Employment Tax

Automated coverage verifies:

- 92.35% net earnings adjustment
- Social Security self-employment tax rate and wage base
- Medicare self-employment tax rate
- Additional Medicare tax threshold
- Income matrix from $25,000 through $500,000

## Phase 4: State Tax Engine

Automated coverage verifies all 50 states plus Washington DC are registered, each jurisdiction has source metadata, and no-income-tax states are modeled without ordinary income tax brackets.

Manual validation is still required for jurisdiction-specific credits, exemptions, local taxes, and state revenue department source reconciliation.

## Phase 5: Deduction Engine

Existing tests cover home office, vehicle, equipment, meals, and standard deduction selection. Launch readiness still requires every deduction to publish eligibility, limit, phase-out, documentation, and tax-impact rules.

## Phase 6: Simulation Engine

Existing tests cover scenario matrix, relocation snapshots, retirement snapshots, contractor vs employee, and S-Corp salary regressions. Launch readiness still requires every simulation UI/report to show inputs, formulas, assumptions, and confidence.

## Phase 7: Reports

Reports now include:

- Tax year
- Generated date
- Data source summary
- Inputs
- Assumptions
- Formula list
- Calculation version
- Federal dataset version
- State dataset version

PDF, print, and download paths still need browser-level validation.

## Phase 8: Dataset Version System

Tax data exposes:

- `IRS 2026.1`
- `<STATE> 2026.1` for all 50 states plus DC
- `TaxLayer Calc 2026.1`

Every dataset version includes source count, retrieved date, source records, tax year, and jurisdiction.

## Phase 9: Billing

Existing tests cover the plan catalog and quota gates. Launch readiness still requires end-to-end billing flow tests for subscribe, upgrade, downgrade, cancel, renew, expired card, and failed payment.

## Phase 10: Security

The dashboard layout and proxy protect product routes. Launch readiness still requires verification of authorization, RLS, API protection, rate limiting, session expiry, and input validation.

## Phase 11: Performance

Existing simulation tests enforce the 200ms tax pipeline target. Launch readiness still requires Lighthouse, LCP, CLS, mobile, and production monitoring validation.

## Phase 12: Fintech Trust

Every number shown to a user must answer:

- Where did it come from?
- Which tax year?
- Which state rules?
- Which formula?
- Which assumptions?
- Can it be reproduced?

Any feature that cannot answer those questions is not production ready.

