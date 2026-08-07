# Tax Accuracy Operating System (TAOS)

> **Status:** Program charter and engineering migration plan. This document is not a tax-law opinion, a filing certification, or evidence that every listed scenario is supported.

## Decision

TaxLayer will treat tax accuracy as an operating system, not a calculator feature or a one-time audit. The **Tax Accuracy Operating System (TAOS)** governs every tax rule, form line, worksheet, source, test, calculation result, legislative change, approval, and release.

The August 2026 accuracy audit is a useful **Level 1** input: it validates selected values and calculation paths and identifies specific defects. It is not sufficient evidence for a general tax-accuracy, filing-ready, or TurboTax-equivalence claim. A calculation can only be called *supported* when the applicable scenario, jurisdiction, tax year, rule package, sources, worksheet/form path, and test evidence are all known and approved.

## Immediate product posture

Until a return satisfies the TAOS release gate:

- Do not present an unsupported result as filing-ready, fully accurate, or equivalent to commercial filing software.
- Do not silently apply a different tax year, jurisdiction, or fallback rule set.
- Do not use an AI confidence score as evidence of tax-law correctness.
- Return an explicit **unsupported**, **needs review**, or **estimate-only** status when facts fall outside approved coverage.
- Preserve every calculation's input snapshot, source/rule versions, intermediate steps, warnings, and result for replay.

The audit's reported P0 issues (AMT phase-out, OBBBA deductions, SALT cap/phase-out, and cross-year state calculation behavior) are release blockers for the affected scenarios. Their exact legal treatment must be independently source-verified and tax-reviewed before code changes ship.

## What TAOS owns

| TAOS capability | Required outcome | Current TaxLayer starting point | Required evolution |
| --- | --- | --- | --- |
| Federal rules engine | One approved, tax-year-aware federal rule package selects every applicable rule. | `src/data/tax`, `src/tax-rules`, and federal calculators contain versioned data, but critical logic is also duplicated/hardcoded. | Make every law-sensitive value and decision come from an approved package with explicit effective dates and dependencies. |
| State rules engine | 50 states + DC, separately versioned by tax year and conformity date. | The state registry records 2026-only modules and `calculate-state-tax.ts` imports the 2026 package directly. | Resolve `{ jurisdiction, taxYear, residency, sourcing facts }` through independently approved state packages; never substitute another year. |
| Forms engine | A deterministic graph maps canonical facts and calculation nodes to actual form revisions, lines, schedules, attachments, and validations. | `FederalFormMapping` identifies required forms but does not model authoritative line-by-line computation. | Replace label-only mappings with line nodes, form revisions, dependencies, carryovers, and attachment requirements. |
| Worksheet engine | Every IRS/state worksheet is a reusable, testable sequence of steps with its own rounding and validation rules. | Worksheet-like logic is embedded in federal calculators and `intelligence.engine.ts`. | Extract a typed worksheet DAG; preserve intermediate outputs and rule citations at every step. |
| Authority and publication engine | Rules cite authoritative, versioned sources with precise locators and document hashes. | Rule sources contain title, URL, year, and retrieval date. | Add authority type/rank, revision, page/section/line locator, content hash, supersession, and interpretation status. |
| Legislative and inflation pipeline | Law changes are detected, triaged, tested, approved, and released before they affect calculations. | Dataset version labels exist, but no demonstrated law-diff/approval pipeline. | Monitor federal, SSA, IRS, and state sources; create impact records linked to affected rules/forms/tests. |
| Regression and golden-data program | No rule release without targeted, IRS-example, cross-year, state, and edge-case evidence. | Focused Vitest golden cases exist. | Create a controlled corpus of thousands of scenario fixtures, expected results, provenance, and release evidence. |
| Traceability and confidence | Every displayed number can show its inputs → rule IDs → worksheet/form steps → source versions → result. | Current traces and confidence are useful seeds, but confidence is driven largely by profile completeness. | Emit an immutable calculation ledger and a tax-evidence confidence assessment for every line/result. |
| Approval and release control | Tax changes require source review, test evidence, two-person approval, controlled promotion, rollback, and incident handling. | Admin views describe an intended workflow but do not establish evidence that it operates. | Build a secure control plane, audit ledger, release manifest, and enforcement gate. |

## Core design principles

1. **Source before formula.** A rule cannot be implemented from memory, an AI answer, a blog, or a bare number. It needs an authoritative source record and a human-readable interpretation note.
2. **Coverage is explicit.** Coverage is a matrix of facts, not a percentage. For example, “2026 single filer, W-2 only, federal Form 1040, no dependents” may be supported while “2026 MFJ, foreign tax credit, community property” is not.
3. **Rules are versioned data plus deterministic code.** Parameters, applicability, effective dates, authorities, and dependencies must be declarative. Calculation code must be pure, reproducible, and pinned to the released package.
4. **Forms and worksheets are the canonical intermediate representation.** A final tax total without a line/worksheet path is not sufficient for filing-grade accuracy.
5. **No silent fallback.** A missing state/year, incomplete authority, or unsupported fact blocks the relevant calculation path or produces an explicitly limited estimate.
6. **Precision is a policy.** Use integer minor units or a decimal type, preserve IRS-required whole-dollar/worksheet rounding boundaries, and prohibit JavaScript floating-point arithmetic for monetary legal results.
7. **Law ambiguity is not an engineering default.** Conflicts, novel positions, and interpretation-dependent outcomes are escalated to a tax professional; the engine records the decision and scope.
8. **Every release is reproducible.** The same input snapshot and release manifest must reproduce the same result after later laws and code change.

## Authority policy

The first accuracy sample is maintained at [tax-law-authority-hierarchy.md](accuracy-samples/tax-law-authority-hierarchy.md). It is the starting taxonomy, not a substitute for legal review.

TAOS must store both a **source type** and an **authority relationship**. A single global numeric ranking is not enough:

- Federal statutes and valid Treasury regulations generally supply the operative federal rule; IRS forms/instructions and publications operationalize or explain it.
- Revenue rulings, revenue procedures, notices, and the Internal Revenue Bulletin can change or clarify IRS administrative positions and must be versioned/supersession-aware.
- Court decisions require jurisdiction, court, precedential status, issue, factual scope, and appeal status. They do not become universal calculator defaults merely because they exist.
- State statutes, regulations, revenue-department guidance, and state court decisions must be evaluated within the particular state. Federal conformity is a state-specific decision, not an assumption.
- FAQs, summaries, secondary sources, and AI-generated content can assist research but cannot be the sole authority for an executable rule.

The IRS publishes current/prior forms, instructions, and publications and maintains the Internal Revenue Bulletin for official rulings and procedures. TAOS will ingest the original release metadata and immutable content hash rather than relying on a static web link alone.

### Source record minimum

```ts
type AuthorityType =
  | 'us_code'
  | 'treasury_regulation'
  | 'irs_form_instruction'
  | 'irs_publication'
  | 'irs_revenue_procedure'
  | 'irs_revenue_ruling'
  | 'irs_notice'
  | 'ssa_publication'
  | 'state_statute'
  | 'state_regulation'
  | 'state_revenue_guidance'
  | 'court_decision'
  | 'irs_faq_reference';

interface AuthorityRecord {
  id: string;
  authorityType: AuthorityType;
  title: string;
  canonicalUrl: string;
  locator: string; // section, form line, worksheet step, page, or paragraph
  jurisdiction: { country: 'US'; stateCode?: string; localityCode?: string };
  publishedAt?: string;
  retrievedAt: string;
  contentSha256: string;
  effectiveStart?: string;
  effectiveEnd?: string;
  supersedes?: string[];
  researchNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}
```

## Rule-package contract

A tax rule is a unit of law-sensitive behavior, not only a constant. A released package contains the data, executable implementation reference, forms/worksheets it affects, source records, eligibility conditions, conflicts/elections, tests, and approvals.

```ts
type RuleStatus = 'draft' | 'in_review' | 'approved' | 'released' | 'deprecated' | 'withdrawn';

interface TaxRuleManifest {
  id: string;                  // e.g. federal.2026.amt.exemption-phaseout
  version: string;             // immutable semantic/package version
  status: RuleStatus;
  jurisdiction: { country: 'US'; stateCode?: string; localityCode?: string };
  taxYear: number;
  effectiveStart: string;
  effectiveEnd?: string;
  appliesWhen: string[];       // declarative fact predicates / feature conditions
  produces: string[];          // canonical facts, worksheet cells, or form lines
  dependsOn: string[];         // other rule / worksheet / form node IDs
  conflictsWith?: string[];
  elections?: string[];
  authorities: AuthorityRecord[];
  implementation: {
    module: string;
    exportName: string;
    calculationRevision: string;
    precisionPolicy: string;
  };
  breakingChanges: Array<{ summary: string; affectedSince?: string }>;
  evidence: {
    unitTests: string[];
    irsExamples: string[];
    goldenScenarios: string[];
    crossYearTests: string[];
    reviewerNotes?: string[];
  };
  approvals: Array<{ role: 'tax_reviewer' | 'engineering_reviewer' | 'release_approver'; actorId: string; approvedAt: string }>;
}
```

The manifest must be immutable after release. Corrections create a new version with a supersession link; historical calculations remain pinned to their original version.

## Calculation architecture

```mermaid
flowchart LR
  A[Canonical taxpayer facts] --> B[Applicability and coverage gate]
  B -->|supported| C[Approved rule package resolver]
  B -->|unsupported or incomplete| X[Stop, qualify result, or professional review]
  C --> D[Form dependency graph]
  D --> E[Worksheet DAG]
  E --> F[Form-line graph]
  F --> G[Return totals and payment/refund]
  C --> H[Authority and interpretation graph]
  H --> I[Rule conflict and election resolver]
  I --> E
  E --> J[Calculation ledger / show your work]
  F --> J
  J --> K[Tax-evidence confidence and filing gate]
  L[Golden, IRS-example, property, and regression evidence] --> K
  M[Approved release manifest] --> C
```

### 1. Canonical taxpayer facts

Normalize documents and user input into facts with provenance and lifecycle metadata:

- `factId`, semantic type, amount/units, tax year, jurisdiction, and source document/input;
- taxpayer/person/entity relationship and ownership/basis attributes;
- confidence in extraction, but never tax-law confidence;
- effective period, amended/previous-year status, and whether the fact is user-confirmed;
- explicit unknowns rather than zero/default values.

### 2. Form dependency engine

The engine must model form revisions and directed dependencies. For example, a Schedule C result can feed Schedule SE, Form 8995/8995-A, Schedule 1, Schedule 2, and then Form 1040. It must know whether a line is an input, a calculated line, an attachment, or a cross-form check. “Required forms” strings are a useful display layer but cannot be the calculation contract.

### 3. Worksheet engine

Each worksheet is a pure module with:

- a stable worksheet ID and revision;
- typed inputs and output cells;
- ordered intermediate steps and dependencies;
- authoritative source locators for each legal step;
- a declared rounding/precision policy;
- validation predicates and human-readable explanation templates;
- test fixtures from official examples and approved synthetic edge cases.

### 4. Rule dependency, conflicts, and elections

The resolver computes a dependency graph, detects cycles, evaluates applicability, and produces an explanation when one rule overrides another. Temporary relief, state conformity, filing status, entity election, and taxpayer election are first-class inputs—not scattered boolean flags.

The elections subsystem records:

- eligibility and deadline;
- election value and irrevocability/revocation rules;
- form/statement required to make the election;
- affected rule/form/worksheet nodes;
- taxpayer confirmation, preparer review, and audit record.

### 5. Calculation ledger and “show your work”

Every result contains immutable ledger entries such as:

```ts
interface CalculationLedgerEntry {
  id: string;
  parentIds: string[];
  label: string;
  kind: 'input' | 'rule' | 'worksheet_step' | 'form_line' | 'validation' | 'result';
  inputValues: Record<string, string>;
  outputValue: string;
  unit: 'cents' | 'whole_dollars' | 'percentage' | 'boolean' | 'text';
  ruleIds: string[];
  authorityIds: string[];
  calculationVersion: string;
  rulePackageVersion: string;
  precisionPolicy: string;
  executedAt: string;
}
```

This is the source for a taxpayer-friendly explanation, a support/CPA replay view, and a machine-verifiable audit trail.

## Confidence and coverage model

TAOS confidence is **not AI confidence** and must never hide an unsupported result behind a high percentage. It is a structured evidence assessment with blocking conditions.

| Dimension | Question | Example failure |
| --- | --- | --- |
| Applicability | Is the exact taxpayer scenario in an approved coverage cell? | A foreign-income fact reaches a package that only supports domestic W-2 facts. |
| Authority | Does every applied rule have reviewed, current authoritative sources? | A value uses a cached publication with no revision or source locator. |
| Completeness | Are all material inputs, eligibility facts, basis, and elections known? | Capital-gain proceeds exist without basis. |
| Calculation integrity | Did all worksheets/form lines execute with valid types, precision, and invariants? | A required worksheet cell is `undefined`, zero-filled, or rounded early. |
| Test evidence | Did the exact rule version pass targeted, IRS-example, regression, cross-year, and state tests? | A rule is approved but lacks a golden case at its phase-out boundary. |
| Review status | Did required tax/engineering/release approvals occur? | A source diff was detected but no tax reviewer approved the interpretation. |

The output must include a band (`supported`, `limited`, `needs_review`, `unsupported`) plus the individual evidence dimensions, blocking reasons, and next action. A numerical score may be displayed only as a secondary summary, never as the sole filing decision.

## Testing and golden datasets

### Evidence tiers

1. **Unit tests:** rule/worksheet/form-line logic, rounding, boundaries, and invariants.
2. **Official-example tests:** cited IRS/state instructions or publications with the exact source revision, scenario transcription, expected values, and observed values.
3. **Golden scenarios:** reviewed taxpayer fixtures spanning status, income, dependency, election, jurisdiction, and time dimensions.
4. **Property/metamorphic tests:** monotonicity, conservation, boundary, and equivalent-representation checks that find logic errors outside hand-authored examples.
5. **Cross-form tests:** assert Schedule/worksheet/1040 reconciliation, carryovers, and no double counting.
6. **Cross-year tests:** assert that a change is explained by a rule/package change, never an accidental data import.
7. **Differential tests:** compare against a licensed trusted oracle only where permitted; record the version, input mapping, differences, and human disposition rather than treating the oracle as law.
8. **Mutation tests:** intentionally vary rules/thresholds to prove the test suite catches a material change.

Each fixture needs a sensitivity label: `P0 release blocker`, `common`, `edge`, `state`, `long-tail`, or `research-only`. “Thousands of cases” is an outcome of systematic coverage, not a target that can be met with untraceable random data.

## Annual and legislative update pipeline

```mermaid
flowchart LR
  A[Source watcher] --> B[Document snapshot + hash]
  B --> C[Semantic and numeric diff]
  C --> D[Impact analysis: rules, forms, worksheets, states, tests]
  D --> E[Tax-research issue and proposed rule package]
  E --> F[Implementation + targeted tests]
  F --> G[Golden, cross-year, state, and performance gates]
  G --> H[Two-person tax + engineering approval]
  H --> I[Canary / staged release]
  I --> J[Published manifest + monitoring]
  J --> K[Rollback or incident workflow]
```

The watcher should track at least:

- annual IRS inflation/revenue-procedure releases and form/instruction revisions;
- SSA wage-base and benefit announcements;
- federal legislation, effective dates, transition rules, and temporary provisions;
- Internal Revenue Bulletin notices, rulings, procedures, and supersession signals;
- each state’s legislative, regulatory, revenue-department, conformity, form, and disaster-relief updates;
- court/interpretation updates only as tax-research intake, subject to jurisdictional review.

Automated diff detection creates a **change candidate**; it cannot autonomously alter tax results. Every candidate has an owner, impact map, due date, tax-review decision, test evidence, and release/rollback record.

## State conformity program

Each state-year package requires a `StateConformityMatrix` rather than a single state bracket table. It must record the state's conformity model and date, additions/subtractions, treatment of federal deductions/credits, bonus depreciation, QBI, retirement income, capital gains, local taxes, residency/part-year/nonresident allocation, state-specific forms/worksheets, and temporary relief.

State coverage is complete only when the specific state-year-return family has an approved form/worksheet package and evidence. A registry entry for all 51 jurisdictions is not validation of 51 filing engines.

## Control plane and security boundary

When the control plane is implemented in Supabase, create it as a protected operational domain—not as user-editable tax data. Candidate entities include:

- `tax_authorities` and immutable source snapshots;
- `tax_rule_packages`, `tax_rules`, `tax_rule_dependencies`, and `tax_rule_changes`;
- `tax_form_revisions`, `tax_form_lines`, and `tax_worksheets`;
- `tax_test_cases`, `tax_test_runs`, and release evidence;
- `tax_release_manifests`, `tax_release_approvals`, and rollback/incident records;
- `tax_calculation_runs` and append-only ledger entries.

The implementation must use server-controlled authorization (not user-editable metadata), least-privilege roles, RLS on exposed tables, explicit grants, append-only audit behavior, immutable released versions, and separate duties for author, tax reviewer, engineering reviewer, and release approver. A release operation must be server-side, idempotent, and fully auditable.

## Release gate

A package may be promoted to production only when all applicable statements are true:

- Every executable rule has a reviewed authority record, source locator, effective period, and package version.
- The applicability/coverage resolver knows whether the scenario is supported; no missing rule silently falls back.
- All changed rule paths have unit, official-example (where available), golden, boundary, cross-form, and cross-year evidence.
- Every affected state package has its own conformity/source/test status.
- Form lines, worksheets, and return totals reconcile and carry the correct rounding policy.
- Required tax and engineering reviewers approved the immutable release manifest; no author self-approves.
- The full regression suite, performance budget, security checks, deterministic replay, and migration checks pass.
- Monitoring, a kill switch, rollback version, incident owner, and taxpayer-impact remediation plan exist.

## Coverage roadmap

### Phase 0 — safety and evidence baseline

1. Reclassify product/admin accuracy displays as baseline evidence, not certified coverage.
2. Convert every known Level 1 audit finding into a tracked rule-change issue with source verification, owner, impacted scenarios, and regression fixture.
3. Block or qualify unsupported tax years, states, forms, and facts instead of estimating silently.
4. Pin every current calculation to dataset/calculation versions and retain a replayable trace.

### Phase 1 — TAOS kernel

1. Introduce the authority, rule manifest, worksheet, form-line, ledger, coverage, election, and release-manifest contracts.
2. Create the secure control-plane schema and approval workflow.
3. Extract the first common federal calculation path into pure, rule-package-backed worksheet modules.
4. Build the test harness, source snapshot store, diff records, and a small set of source-linked official examples.

### Phase 2 — common federal individual returns

Prioritize the Form 1040 ecosystem and all filing-status/dependent variations before long-tail features: W-2/1099 income, Schedule 1, A, C, D, E, SE, Forms 8949, 8995/8995-A, 6251, 8812, 8863, 8889, 8959, 8960, 8962, 1116, and 2555 as their support cells are approved. Add ACA reconciliation, education worksheets, AMT preferences, NIIT edges, basis/carryover chains, and common elections.

### Phase 3 — state filing engines

Ship states individually by state-year-return family, beginning with the highest user volume. Include conformity matrices, resident/part-year/nonresident allocation, state forms/worksheets, local taxes, credits, and state update operations. A state's calculator must remain unsupported until its particular package passes the release gate.

### Phase 4 — business, asset, and complex-filer domains

Add entity and business rules, depreciation systems, Section 179/bonus depreciation, recapture, installment sales, QSBS, wash sales, at-risk/passive loss rules, farm/fishing, household employees, clergy/military, trusts/estates, foreign income/reporting, expatriates, disaster relief, amended returns, and specialized elections through separate packages and coverage cells.

### Phase 5 — continuous tax operations

Operate the update pipeline continuously, measure source-to-release time, investigate discrepancies, run post-release sampling, maintain remediation/notification procedures, and refresh the public support matrix every tax year.

## First code migration targets

The existing code should evolve incrementally rather than be rewritten in one release:

### Initial kernel delivered

The first enforceable TAOS kernel now lives in:

- `src/engines/tax/accuracy/types.ts` — authority, rule-package, approval, test-evidence, and calculation-support contracts;
- `src/engines/tax/accuracy/release-gate.ts` — deterministic release and support-band assessment;
- `tests/tax-accuracy-release-gate.test.ts` — regression cases proving FAQ-only authority, missing locators/evidence, non-independent reviewers, and incomplete state/worksheet evidence are blocked.

It is deliberately not wired to override existing calculators yet. Wiring a calculator to this gate happens only when its current rule/form/worksheet path has been decomposed and source-reviewed.

1. Preserve the focused pure calculators in `src/features/tax-engine/calculators/federal/calculate-federal-tax.ts` and `src/features/tax-engine/calculators/self-employment/index.ts` as candidate worksheet primitives with golden tests.
2. Replace duplicated/hardcoded legal parameters in `src/engines/federal/intelligence.engine.ts` and `src/features/tax-engine/calculators/federal/calculate-comprehensive-federal-tax.ts` with a shared approved rule package. The audit's AMT phase-out mismatch is the model case: correct data cannot protect a calculation path that bypasses it with a literal.
3. Upgrade `src/tax-rules`, `src/state-rules`, and `src/data/tax` from source manifests to executable package manifests with coverage/evidence/approval metadata.
4. Replace the direct 2026 state import with a resolver that requires a matching `{ stateCode, taxYear }` package and returns `unsupported` when unavailable.
5. Evolve `src/services/tax-engine/traceability.ts` and the federal audit trail from high-level strings to source-linked ledger entries and evidence dimensions.
6. Keep UI/AI layers downstream of deterministic TAOS results. AI may explain a trace, request missing facts, or direct a user to review; it may not invent a tax rule or override the filing gate.

## Success metrics

Measure evidence, not marketing percentages:

- official-example pass rate by form/year/jurisdiction;
- golden-scenario pass rate and coverage cell count;
- percentage of released rule executions with complete source locator, version, and ledger;
- worksheet/form-line coverage and reconciliation pass rate;
- known unsupported scenarios correctly gated;
- legislative/source-change detection-to-triage and detection-to-release time;
- production discrepancy count, severity, resolution time, and taxpayer remediation time;
- percentage of state-year packages with approved conformity matrices;
- approval, rollback, and reproducible-replay success rates.

No aggregated “accuracy score” should be published without its exact denominator, evidence scope, excluded scenarios, date, tax year, jurisdiction set, and independent review status.

## Governance

TAOS requires named accountability:

| Role | Cannot be combined for the same release | Responsibility |
| --- | --- | --- |
| Rule author | Tax reviewer and release approver | Create source-backed proposal and implementation. |
| Tax reviewer | Rule author | Confirm authority, applicability, effective dates, conflicts, and interpretation. |
| Engineering reviewer | Rule author for high-risk changes | Confirm deterministic implementation, precision, tests, security, and operational impact. |
| Release approver | Rule author | Confirm evidence and promote/rollback package. |
| Incident owner | N/A | Stop exposure, assess taxpayer impact, correct/replay, communicate, and preserve evidence. |

The system is deliberately conservative: **a well-explained unavailable calculation is more trustworthy than a confidently wrong one.**
