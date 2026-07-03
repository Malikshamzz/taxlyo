# TaxLayer State Intelligence Engine

## Purpose

The State Intelligence Engine turns profile, federal, and explicit state facts into state obligations for all 50 states and Washington DC. It is the state-facing intelligence layer for State Compare, Dashboard, Simulations, Reports, and future Tax Returns.

It does not replace state form instructions. It centralizes annual rules, required forms, allocation logic, missing information, confidence scoring, and audit trails so filing functionality can be added without rewriting the intelligence layer.

## Rule Sources

Primary state rule data lives in `src/data/tax/2026/states/income-tax.ts`.

Phase 5 wraps that dataset in `src/engines/states/registry.ts`, which adds:

- Registry version
- Annual tax year
- Filing requirement guidance
- Deduction and credit rule labels
- Required form mapping
- State agency source references

Every annual update should create or update the year-specific tax data first, then update the registry version and tests.

## Engine Responsibilities

`src/engines/states/intelligence.engine.ts` owns:

- Residency detection
- Multi-state income allocation
- Wage reciprocity routing
- State deduction and credit discovery labels
- Local tax detection
- Filing requirement discovery
- Required form mapping
- State validation and missing-information detection
- Relocation projections
- Future state simulations
- Confidence scoring
- Audit records

The engine delegates numeric bracket, local, payroll, and Washington capital gains calculations to the existing state calculator.

## Output Contract

Every state output includes:

- State tax liability
- Effective state tax rate
- Credits applied
- Deductions applied
- Filing requirements
- Required forms
- Confidence score
- Missing information
- Validation status
- Audit trail

Surface outputs are prepared for:

- State Compare
- Dashboard
- Simulations
- Reports
- Tax Returns

## Verification

Coverage is pinned by `tests/state-intelligence-engine.test.ts`.

Required regression areas:

- 51 jurisdictions registered
- No-income-tax states
- New York City local tax
- PA/NJ reciprocity
- Washington capital gains
- Relocation projections
- Missing residency and local jurisdiction data

