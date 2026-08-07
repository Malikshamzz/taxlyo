# Tax Law Authority Hierarchy — Accuracy Sample

> **Purpose:** This is the first TAOS accuracy sample. It is a source-policy and acceptance-criteria example supplied for TaxLayer's Tax Accuracy Operating System. It is not, by itself, legal advice or an approved executable rule package.

## 1. Source-first rule policy

Codex, TaxLayer, and any downstream automation must not invent tax logic. Every executable calculation rule needs an authority record, a precise source locator, an effective period, a reviewed interpretation, and test evidence.

### Proposed federal/state source ordering from the sample

1. U.S. Internal Revenue Code (IRC)
2. Treasury Regulations
3. IRS Instructions (Forms)
4. IRS Publications
5. IRS Revenue Procedures
6. IRS Revenue Rulings
7. IRS Notices
8. SSA Publications
9. State Revenue Departments
10. State Statutes
11. Tax Court Decisions
12. IRS FAQs (reference only)

### Production policy note

The listed sequence is an excellent operational reminder to cite sources, but TAOS must not treat it as a universal mechanical hierarchy. Authority depends on jurisdiction, issue, effective date, precedential status, and source purpose.

- Federal statutes and valid Treasury regulations are different from IRS explanatory material.
- Form instructions and publications should be linked to the statutory/regulatory basis when the rule depends on it.
- Revenue procedures, rulings, and notices need supersession/retroactivity tracking.
- Court decisions need court, jurisdiction, factual holding, appeal status, and tax-review disposition.
- State statutes, regulations, state revenue guidance, and court decisions need a separate state-specific policy; a revenue-department page does not automatically outrank a state statute.
- IRS FAQs are research references unless an approved rule package also carries a primary/official authority for the outcome.

Example authority chain for a rule:

```yaml
ruleId: federal.2026.qbi.section-199a
authorities:
  - type: us_code
    citation: IRC §199A
  - type: irs_form_instruction
    citation: Form 8995 Instructions, applicable tax-year revision
  - type: irs_publication
    citation: Publication 535, applicable tax-year revision
effectiveStart: '2026-01-01'
```

## 2. Rule metadata

Every tax rule includes at least:

- Rule ID
- Tax year(s)
- Effective date and expiration date, if any
- Jurisdiction
- Authority records and source URLs
- Source revision, locator, retrieval time, and content hash
- Immutable package version
- Applicability conditions and dependencies
- Elections, exceptions, conflicts, and breaking changes
- Tax-evidence confidence/coverage status
- Unit, official-example, golden, cross-year, and state test references
- Tax, engineering, and release approvals

Without this metadata, TaxLayer cannot maintain tax law safely or reproduce a historical calculation.

## 3. Form dependency engine

Do not compute tax only from a generic “income” total. Calculate through the relevant federal/state form graph.

Example path:

```text
Form 1040
  ↓
Schedule 1
  ↓
Schedule C
  ↓
Schedule SE
  ↓
Form 8995
  ↓
Form 6251
  ↓
Schedule 2
  ↓
Form 1040 final lines
```

The engine must understand form revisions, line dependencies, attachments, cross-form reconciliation, carryovers, and filing status/eligibility effects.

## 4. IRS worksheet engine

Many tax calculations are worksheet-driven. A worksheet must be represented as a reusable, deterministic module—not as an undocumented inline formula.

Each worksheet has:

- Worksheet ID and revision
- Inputs
- Ordered intermediate steps
- Outputs
- Validation rules
- Rounding/precision policy
- Authority citations
- Official examples and regression fixtures

## 5. Rule dependency graph

Rules form a directed graph. For example:

```text
QBI deduction
  depends on
    ├── taxable income
    ├── deductible self-employment tax
    ├── qualified business income
    └── retirement deductions
```

Changing an upstream fact or election recalculates every affected downstream worksheet/form line and records the dependency path in the ledger.

## 6. Calculation explanation engine

Every material result must be explainable.

```text
Federal tax
  ├── taxable income
  ├── standard or itemized deduction
  ├── QBI deduction / other adjustments
  ├── credits and additional taxes
  └── final tax, payments, and refund/balance due
```

Each displayed number links to its inputs, rule IDs, worksheet/form-line steps, source records, version, precision policy, and warnings.

## 7. Tax-evidence confidence engine

This is **not AI confidence**. It measures whether a calculation has the evidence to be used for its intended purpose.

Illustrative evidence bands:

| Band | Meaning |
| --- | --- |
| Supported | Approved rule package, official authority, complete facts, tested worksheet/form path, and release evidence. |
| Limited | Calculation is deterministic but has incomplete evidence, partial coverage, or a non-blocking factual uncertainty. |
| Needs review | Interpretation, election, conflicting rule, or material fact requires tax-professional review. |
| Unsupported | No approved rule/form/worksheet package covers the scenario. Do not silently estimate or file. |

The product must always reveal uncertainty and blockers. A numeric score is secondary to the band and its reasons.

## 8. Rule conflict engine

Rule resolution must account for overlapping rules and state-specific conformity:

```text
Federal rule
  ↓
State conformity rule
  ↓
Local rule
  ↓
Temporary disaster relief
  ↓
Taxpayer election
```

The engine records which rule applied, which rule was displaced, why, and the authority for the precedence decision.

## 9. Edge-case library

The edge-case library is a permanent coverage program, not a one-time backlog. Examples include:

- military spouse, combat pay, reservists, and clergy/ministers;
- foreign income, dual-status/nonresident aliens, FBAR/FATCA-related fact collection, and expatriation;
- MFS, community property, dependents with investment income, and the kiddie tax;
- multiple Schedule C businesses, negative basis, at-risk limitations, passive losses, short tax years, fiscal-year businesses, and death during the tax year;
- identity-protection PIN, disaster zones, fraud victims, amended returns, carrybacks/carryforwards, prior-year elections, bankruptcy, innocent/injured spouse;
- household employees/nanny tax, farm income, fishing income, real-estate professionals, professional gamblers, day traders, mark-to-market elections;
- depreciation, recapture, QSBS, wash sales, installment sales, trusts, estates, and entity-specific rules.

Every entry must have a coverage state, source/research owner, associated forms/worksheets, fixtures, and an explicit reason if unsupported.

## 10. IRS example validation

Each available official example becomes an evidence-bearing fixture:

```text
IRS / state source example
  ↓
Reviewed fixture transcription
  ↓
Expected result and cited source location
  ↓
TaxLayer calculation output
  ↓
Exact diff, rounding explanation, pass/fail
```

No rule release is complete without all applicable official examples and a documented disposition for any difference.

## 11. Golden dataset library

Build thousands of reviewed scenarios systematically across:

- single, MFJ, HOH, MFS, and qualifying surviving spouse;
- W-2, 1099, LLC, S corporation, rental, crypto, capital gains, foreign income, retired, military, farmer, gig worker, student, low- and high-income profiles;
- forms, worksheets, states, years, thresholds, elections, carryovers, and known failure boundaries.

Run the complete relevant regression matrix on every rule/package release. Fixtures need provenance, expected-result version, tax year, jurisdiction, coverage cell, and sensitivity tier.

## 12. Annual tax update system

```text
IRS inflation / forms / instructions
  ↓
Federal law and SSA changes
  ↓
State legislative, conformity, and agency changes
  ↓
Automated source snapshot and diff
  ↓
Tax-research review
  ↓
Implementation and targeted evidence
  ↓
Dual approval
  ↓
Controlled production release
```

The monitor is continuous. It must handle new legislation, IRS guidance, court/interpretation research intake, SSA updates, state changes, and temporary relief—not only annual inflation values.

## 13. State conformity matrix

For every state-year package, record:

- IRC conformity model and conformity date (rolling, static, selective, or other state-defined approach);
- additions/subtractions and treatment of federal AGI/taxable income;
- bonus depreciation, QBI, retirement, capital gains, credits, and deductions;
- local taxes and state-specific forms/worksheets;
- resident, part-year, nonresident, allocation, reciprocity, and disaster-relief rules.

A state is not “supported” merely because its rates are present.

## 14. Taxpayer election engine

Elections are legal decisions with dependencies, not formula toggles. Model eligibility, deadline, form/statement, taxpayer confirmation, irrevocability, and downstream effects for elections such as:

- standard versus itemized deductions;
- bonus depreciation versus Section 179;
- estimated-tax safe harbor;
- de minimis, late, QBI, installment, accounting-method, cost-segregation, and PTET elections.

## 15. Precision standards

Never use floating-point arithmetic for tax-law monetary results.

```text
Input money
  ↓
Integer minor units or approved decimal arithmetic
  ↓
IRS/state/form-specific rounding policy at each required boundary
  ↓
Auditable final output
```

The precision policy is part of each worksheet/form-line manifest and each calculation-ledger entry.

## 16. Calculation audit trail

Every material number stores:

```text
Input
  ↓
Applied rule
  ↓
Worksheet/form-line calculation
  ↓
Result
  ↓
Authority/source revision
  ↓
Timestamp, package version, and release manifest
```

No filing-grade number may be a black box.

## 17. Production validation gates

A rule/package cannot deploy until all applicable gates pass:

- Unit tests
- Official IRS/state example tests
- Golden-dataset tests
- Cross-year tests
- State/conformity tests
- Cross-form/worksheet reconciliation
- Edge-case and boundary tests
- Performance and deterministic replay checks
- Security/migration checks
- Independent tax and engineering review
- Release approval and rollback readiness

## 18. Tax accuracy KPIs

Measure accuracy evidence, not just code coverage:

- official-example pass rate;
- golden-dataset pass rate;
- state-year package and conformity coverage;
- publication/authority locator coverage;
- worksheet/form-line coverage and reconciliation pass rate;
- regression success rate;
- legislative-update detection-to-release time;
- percentage of calculations with complete explainability/ledger evidence;
- percentage of unsupported cases correctly blocked;
- discrepancy, rollback, and taxpayer-remediation metrics.

Any published aggregate must state its denominator, excluded scenarios, tax years, jurisdictions, data date, and review status.

## Completion note

The static specification is intentionally not “done.” Tax law changes continuously. TAOS therefore treats source monitoring, rule versioning, coverage expansion, review, regression, and incident response as permanent operating responsibilities.
