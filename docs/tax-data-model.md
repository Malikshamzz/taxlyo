# TaxLayer Enterprise Tax Data Model

Phase 3 introduces an additive normalized schema for enterprise tax operations. Existing dashboard tables remain intact while the new model provides durable structures for organizations, tax profiles, business entities, multi-state residency, tax-year metadata, simulations, calculation history, reports, AI recommendations, and document evidence.

## ER Diagram

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : has
  ORGANIZATIONS ||--o{ TAX_PROFILES : owns
  ORGANIZATIONS ||--o{ BUSINESS_ENTITIES : owns
  TAX_YEARS ||--o{ TAX_PROFILES : configures
  TAX_YEARS ||--o{ TAX_RULE_SETS : versions
  TAX_PROFILES ||--o{ TAX_PROFILE_RESIDENCIES : has
  TAX_PROFILES ||--o{ INCOME_RECORDS : has
  TAX_PROFILES ||--o{ DEDUCTION_RECORDS : has
  TAX_PROFILES ||--o{ RETIREMENT_ACCOUNTS : has
  TAX_PROFILES ||--o{ QUARTERLY_TAX_PAYMENTS : has
  TAX_PROFILES ||--o{ SIMULATION_SCENARIOS : runs
  TAX_PROFILES ||--o{ CALCULATION_RUNS : records
  TAX_PROFILES ||--o{ AI_RECOMMENDATIONS : receives
  TAX_PROFILES ||--o{ REPORT_EXPORTS : exports
  TAX_PROFILES ||--o{ TAX_DOCUMENT_LINKS : links
  BUSINESS_ENTITIES ||--o{ INCOME_RECORDS : earns
  BUSINESS_ENTITIES ||--o{ DEDUCTION_RECORDS : claims
  BUSINESS_ENTITIES ||--o{ RETIREMENT_ACCOUNTS : sponsors
  INCOME_RECORDS ||--o{ TAX_PROFILE_STATE_ALLOCATIONS : allocates
  SIMULATION_SCENARIOS ||--o{ CALCULATION_RUNS : produces
  CALCULATION_RUNS ||--o{ AI_RECOMMENDATIONS : explains
  CALCULATION_RUNS ||--o{ REPORT_EXPORTS : supports
  DOCUMENTS ||--o{ TAX_DOCUMENT_LINKS : evidences
```

## Table Strategy

- `organizations`: Enterprise account container for individuals, teams, and enterprise customers.
- `organization_members`: Role-based multi-user membership with owner/admin/member/viewer/advisor roles.
- `tax_years`: Tax-year metadata with separate federal and state rule availability statuses.
- `tax_rule_sets`: Rule source/version metadata for federal, state, and local tax domains.
- `business_entities`: LLC, S-Corp, C-Corp, partnership, sole proprietorship, and other business entities.
- `tax_profiles`: One normalized tax profile per user, organization, and tax year.
- `onboarding_sessions`: Versioned onboarding payloads linked to a user and optional tax profile.
- `tax_profile_residencies`: Multi-state residency periods and allocations.
- `income_records`: Normalized W-2, 1099, investment, rental, and other income sources.
- `tax_profile_state_allocations`: State/local income allocation for residency, source, payroll, reciprocity, and manual overrides.
- `deduction_records`: Deduction facts linked to profiles, businesses, states, and evidence documents.
- `retirement_accounts`: IRA, SEP IRA, Solo 401(k), employer 401(k), SIMPLE IRA, and other retirement contribution records.
- `quarterly_tax_payments`: Federal, state, and local estimated payment plan and payment history.
- `simulation_scenarios`: Scenario inputs and snapshots for forecast, relocation, business structure, retirement, and deduction optimization simulations.
- `calculation_runs`: Immutable calculation history with rule manifests, input hashes, traces, warnings, and result snapshots.
- `ai_recommendations`: Structured AI insights linked to profiles, scenarios, and calculation runs.
- `report_exports`: PDF, JSON, CSV, and HTML report export tracking with share tokens.
- `tax_document_links`: Evidence links between uploaded documents and tax facts.

## RLS Model

Access is controlled by ownership and organization membership:

- Individual records are accessible when `user_id = auth.uid()`.
- Organization records are accessible through active `organization_members` rows.
- Child tables use `public.can_access_tax_profile(tax_profile_id)`.
- Business entity access uses direct owner access or organization membership.
- Tax year and rule-set metadata are readable by authenticated users, while writes remain service-side.

Helper functions:

- `public.is_org_member(org_id)`
- `public.is_org_admin(org_id)`
- `public.is_org_owner(org_id)`
- `public.can_access_tax_profile(profile_id)`
- `public.can_access_business_entity(entity_id)`

## Indexing Strategy

The migration adds indexes for:

- membership lookup by user and organization
- active tax profile lookup by user, organization, and tax year
- profile child records by `tax_profile_id`
- income and deductions by business entity
- state allocation lookup by profile/state and income record
- quarterly payments by profile and due date
- calculation history by profile/date and input hash
- AI recommendations and report exports by profile/status
- document evidence links by profile and document
- audit logs by organization, profile, and actor

## Caching Strategy

Recommended cache keys:

- `tax-profile:{taxProfileId}:summary`
- `tax-profile:{taxProfileId}:income`
- `tax-profile:{taxProfileId}:deductions`
- `tax-profile:{taxProfileId}:residencies`
- `simulation:{scenarioId}:latest`
- `calculation:{inputHash}`
- `report-export:{reportExportId}`

The `calculation_runs.input_hash` index supports deterministic reuse when the same normalized input and rule manifest are used.

## API Contracts

Type-safe Zod contracts live in `src/shared/api/tax-data-contracts.ts`:

- `createTaxProfileRequestSchema`
- `updateTaxProfileRequestSchema`
- `createBusinessEntityRequestSchema`
- `createResidencyRequestSchema`
- `createIncomeRecordRequestSchema`
- `createDeductionRecordRequestSchema`
- `createRetirementAccountRequestSchema`
- `createQuarterlyPaymentRequestSchema`
- `createSimulationScenarioRequestSchema`
- `calculationRunResponseSchema`
- `aiRecommendationResponseSchema`
- `taxProfileResponseSchema`

These are contracts only; Phase 3 does not add runtime API routes.

## Audit Tracking

Existing `audit_logs` now supports enterprise context:

- `organization_id`
- `tax_profile_id`
- `actor_user_id`
- `calculation_run_id`

This allows future phases to trace who changed a profile, which organization was affected, and which calculation or report was involved.

## Calculation Policy

This schema stores normalized facts and calculation history. It does not introduce tax formulas. Federal and state calculations must still be implemented in the dedicated engine phases with sourced methodology and tests.
