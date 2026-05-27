# Phase 4-5 Tax Engine Implementation

## Phase 4: Federal Tax Engine

Federal rule data is versioned in `src/data/tax/federal-rules.ts` for tax years 2024, 2025, and 2026. The default calculation year is 2026, but calculators accept a tax year so simulations can run historical and future scenarios without changing UI code.

Implemented federal calculations:

- Progressive ordinary income tax brackets by filing status.
- Standard deductions by filing status.
- W-2 payroll Social Security, Medicare, and Additional Medicare tax.
- Self-employment tax using the 92.35% net earnings multiplier, Social Security wage base, Medicare tax, Additional Medicare tax, and W-2 wage-base offsets.
- Long-term capital gain and qualified dividend stacking at 0%, 15%, and 20%.
- Net investment income tax.
- Child tax credit and other dependent credit phaseout.
- Earned income tax credit formula using IRS maximum credit, earned-income, phaseout, and investment-income limits.
- Section 199A QBI deduction with taxable-income limits, threshold phase-in, W-2 wage/UBIA limit, and SSTB handling.
- AMT base calculation with exemption, phaseout, 26%/28% tentative minimum tax, and additional AMT.
- Traditional 401(k), IRA, SEP IRA, and Solo 401(k) retirement deduction limits.

Primary sources:

- IRS Rev. Proc. 2023-34 for 2024 inflation adjustments.
- IRS Rev. Proc. 2024-40 for 2025 inflation adjustments.
- IRS Rev. Proc. 2025-32 and IRS 2026 inflation-adjustment release for 2026 OBBBA updates.
- SSA contribution and benefit base tables for Social Security wage bases.
- IRS retirement contribution limit announcements for annual plan limits.

## Phase 5: State Tax Engine

State rule data for all 50 states plus Washington DC is centralized in `src/data/tax/2026/states/income-tax.ts`. The calculator layer consumes that data through pure functions in `src/features/tax-engine/calculators/state`.

Implemented state capabilities:

- Every state plus DC resolves from a rule registry.
- Progressive, flat, and no-income-tax structures.
- Local income tax hooks for states and cities where local tax is common in planning workflows.
- Washington capital gains excise handling when long-term capital gains are provided.
- California mental health services tax on taxable income above $1 million.
- State credits input, payroll tax hooks, state standard deduction/exemption metadata, capital gains treatment metadata, and retirement treatment metadata.
- Multi-state allocation calculations for resident, part-year resident, nonresident, and remote-work scenarios.
- Reciprocity resolver for common wage reciprocity agreements.
- State comparison engine across all 51 jurisdictions.

State data assumptions:

- The default state calculator expects state taxable income. If `inputIsPreDeductionIncome` is passed, available state standard deduction and personal exemption metadata is applied first.
- State-specific credits, retirement exclusions, and nonresident resident-state credit mechanics require explicit inputs before they alter liability.
- Local taxes vary at county and municipal granularity; built-in local rules are planning hooks, and exact filing workflows should provide the jurisdiction-specific rate or table.
- States are marked partial in the rule registry until each state adapter is backed by direct state revenue-department source tables for every credit and deduction.

Verification:

- `npm test` covers federal golden cases, self-employment tax, comprehensive federal calculations, all-state registration, Washington capital gains, reciprocity, multi-state allocation, and all-state comparisons.
- `npm run build` passes with Next.js 16 production type-checking.
