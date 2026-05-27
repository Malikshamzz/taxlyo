# Phase 6: Business and Creator Tax Systems

Phase 6 adds business-specific tax infrastructure on top of the federal and state engines built in phases 4 and 5.

## Implemented Systems

- Business profile engine: normalizes business model, entity type, home state, gross receipts, expenses, owner role, employees, prior-year tax, and state sales data.
- Expense categorization engine: maps expenses to Schedule C-style categories, applies deductibility percentages, flags missing substantiation, and separates deductible from disallowed expenses.
- Payroll estimator: calculates employer Social Security, Medicare, FUTA, state unemployment, and employee FICA withholding components.
- S-Corp owner compensation model: uses benchmark-based reasonable compensation, owner service hours, payroll tax calculations, distributions, and risk levels.
- Entity comparison engine: compares sole proprietor, disregarded LLC, S-Corp, and C-Corp outcomes using the federal and state tax engines.
- Quarterly planner: applies federal estimated-tax safe harbor logic using 90% current-year tax and 100%/110% prior-year tax.
- Sales tax nexus engine: evaluates economic nexus thresholds, approaching-threshold states, local-only states, and digital/SaaS taxability review status.
- Deduction recommendation engine: surfaces measurable business deduction opportunities from profile data without inventing unsupported deductions.

## Created Files

- `src/data/tax/2026/business/rules.ts`
- `src/features/business-tax/types.ts`
- `src/features/business-tax/calculators/expense-categorization.ts`
- `src/features/business-tax/calculators/payroll-estimator.ts`
- `src/features/business-tax/calculators/s-corp-compensation.ts`
- `src/features/business-tax/calculators/sales-tax-nexus.ts`
- `src/features/business-tax/calculators/quarterly-planner.ts`
- `src/features/business-tax/calculators/entity-comparison.ts`
- `src/features/business-tax/calculators/deduction-optimizer.ts`
- `src/features/business-tax/services/business-profile-engine.ts`
- `src/features/business-tax/services/business-simulation-engine.ts`
- `tests/business-tax.test.ts`

## Methodology Notes

- S-Corp salary is not optimized by an arbitrary 60/40 split. The model starts with a market compensation benchmark, adjusts for owner service hours, limits salary by available business profit, and flags risk when salary is below benchmark while distributions remain.
- Sales tax nexus is separate from income tax nexus. The engine checks remote-seller economic nexus thresholds and marks SaaS/digital product states as `mixed` or `review_required` where taxability depends on product details or state interpretation.
- The entity comparison uses federal self-employment, payroll, QBI, corporate, dividend, and state income tax calculations. State corporate/franchise taxes remain explicit inputs or future state-business adapters.
- Expense deductions are conservative: unknown, personal, owner draw, federal income tax, penalties, entertainment, and political contributions are excluded unless recategorized under a valid deductible category.

## Primary Sources

- IRS Publication 334: small business income and expenses.
- IRS Publication 463: travel, gift, car, meal, and entertainment rules.
- IRS Publication 587: business use of home and simplified home office method.
- IRS Publication 15: employer payroll tax rules.
- IRS Publication 505: estimated tax safe harbor rules.
- IRS S corporation compensation guidance: shareholder-employees must receive reasonable compensation before non-wage distributions.
- IRS Publication 542: C corporations use the 21% corporate income tax rate.
- IRS 2026 standard mileage announcement: 72.5 cents per business mile.
- Sales Tax Institute and TaxJar 2026 economic nexus state guides for threshold monitoring.
- BLS OEWS wage tables for market compensation benchmarks.

## Assumptions

- Reasonable compensation benchmarks are planning defaults. Filing-grade S-Corp salary studies should use role, region, hours, duties, profitability, and comparable compensation evidence.
- State unemployment tax uses a default rate and wage base unless employer-specific state rates are supplied.
- Product taxability for SaaS and digital goods is intentionally marked review-heavy because taxability varies by state, buyer type, marketplace facilitation, and product bundle.
- State corporate tax, franchise tax, and gross receipts tax adapters are queued for deeper Phase 7/10 hardening unless already represented as expenses.
