# TaxLayer Enterprise Architecture

## Layer Map

TaxLayer is organized around stable domain boundaries rather than page-level logic:

- `app/`: Next.js route surface, API endpoints, and route groups.
- `shared/`: cross-cutting API envelopes, config, domain schemas, logging, and monitoring helpers.
- `entities/`: durable domain entities such as tax profiles.
- `engines/`: engine ports and orchestration boundaries.
- `tax-rules/`: federal rule manifests and source contracts.
- `state-rules/`: state adapter contracts and registered state rule descriptors.
- `modules/`: enterprise module facades that compose existing features, engines, and services.
- `services/`: server-side orchestration, persistence adapters, and tax pipeline services.
- `features/`: current product feature implementations and UI components.
- `simulations/`, `reports/`, `calculators/`, `onboarding/`, `auth/`, `billing/`, `analytics/`: stable public entrypoints for enterprise modules.

## Data Flow

1. UI and API routes validate user input with Zod schemas.
2. Persistence adapters load Supabase rows and map them into domain entities.
3. Engine ports receive normalized tax profile entities.
4. Rule registries resolve tax-year and jurisdiction-specific rule modules.
5. Calculation, simulation, reporting, and AI insight engines return structured outputs with trace IDs and warnings.
6. Reports and dashboards consume structured results, never raw rule logic.

## Rule Availability

The architecture accepts tax years 2024, 2025, and 2026, but calculation availability is tracked separately:

- 2024: profile-ready, rule data not loaded.
- 2025: profile-ready, rule data not loaded.
- 2026: current app calculation year, partial federal and state data.

No tax year should be exposed as filing-grade until federal, state, local, source citation, and test coverage requirements are met.

## Boundary Rules

- UI components cannot import state rule logic directly.
- Calculators must remain pure and synchronous unless explicitly wrapped by an orchestration service.
- Rule modules must be versioned by tax year and jurisdiction.
- State adapters own local, payroll, reciprocity, retirement, and residency handling for their jurisdiction.
- AI insight modules consume structured calculation traces; they do not invent tax math.

## Phase 2 Scope

This phase establishes boundaries, contracts, schemas, feature flags, tax year configuration, logging, and monitoring hooks. Verified tax formulas remain in later engine phases.
