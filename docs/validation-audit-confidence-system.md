# TaxLayer Validation, Audit, and Confidence System

## Purpose

Phase 6 is the return guardrail layer. It continuously reviews taxpayer data, scenario outputs, deduction discovery, federal calculations, state intelligence, evidence, and form mappings before any filing-ready output is allowed.

The system is intentionally conservative. A calculation can be mathematically correct but still not fileable if required identity, basis, eligibility, evidence, residency, or cross-form data is missing.

## Implementation

Primary code lives in `src/engines/validation`.

- `registry.ts` stores versioned validation rules and authority references.
- `types.ts` defines the result contract for validation, evidence, audit exposure, explanations, result guards, and app surfaces.
- `validation.engine.ts` runs the 15 Phase 6 sub-engines and returns one filing gate.

The engine consumes older profile completeness, confidence, and readiness scores as input signals, but it supersedes them for filing decisions by validating the full tax result.

## Sub-Engines

The system implements:

- Input validation
- Missing information detection
- Contradiction detection
- Eligibility validation
- IRS rule validation
- Cross-form validation
- Deduction risk scoring
- Audit exposure scoring
- Confidence scoring
- Evidence verification
- Tax readiness scoring
- Return completeness checks
- Anomaly detection
- Explainability
- Validation analytics

## Filing Gate

Every guarded result includes:

- Confidence score
- Readiness score
- Audit risk score
- Missing information
- Validation status
- Evidence status
- Explanation trail

The engine blocks filing when versioned rules mark an issue as filing-blocking. Examples include missing taxpayer identity, filing-status contradictions, missing crypto basis, unvalidated deduction eligibility, rejected evidence, and required form/data mismatches.

## Integration Surfaces

Outputs are shaped for:

- Dashboard
- Simulations
- Deductions
- Reports
- Tax Returns
- State Compare
- Internal validation analytics

## Verification

Regression coverage lives in `tests/validation-audit-confidence-engine.test.ts`.

The suite verifies:

- Rule registry coverage
- Filing blockers
- Filing status contradictions
- Crypto proceeds without basis
- Deduction risk and evidence gaps
- Rental depreciation data gaps
- Clean simple return fileability

