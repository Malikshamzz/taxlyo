import { deepFreeze } from './integrity';
import { FEDERAL_SCHEDULE_C_2025_AUTHORITIES } from './federal-schedule-c-accuracy';
import type { TaxRuleDefinition, TaxRulePackageManifest } from './types';

/**
 * 2025 Schedule C Part III line arithmetic for reviewer use only.
 *
 * This accepts reported amounts and calculates the form arithmetic. It does
 * not determine inventory-method eligibility, capitalization, source support,
 * accounting-method changes, or whether this schedule applies to a taxpayer.
 * Its result is never calculation-permitted.
 */
export const FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_CONTRACT_VERSION =
  'federal-schedule-c-cogs-part-iii-review-v1' as const;

const FEDERAL_COGS_JURISDICTION = { country: 'US' } as const;
const FEDERAL_SCHEDULE_C_COGS_AUTHORITY_IDS = new Set([
  'irs.schedule-c-form.2025',
  'irs.schedule-c-instructions.2025',
]);

const FEDERAL_SCHEDULE_C_COGS_AUTHORITIES_2025 = FEDERAL_SCHEDULE_C_2025_AUTHORITIES
  .filter((authority) => FEDERAL_SCHEDULE_C_COGS_AUTHORITY_IDS.has(authority.id))
  .map((authority) => ({
    ...authority,
    locator: authority.id === 'irs.schedule-c-form.2025'
      ? 'Schedule C Part III lines 33–42 and line 4 carry to Part I.'
      : '2025 Schedule C instructions, Part III lines 33–42; line 35 comparison instructions; inventory accounting-method guidance under Line F.',
  }));

export const FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_RULE: TaxRuleDefinition = deepFreeze({
  id: 'federal.2025.schedule-c.cogs-part-iii-worksheet',
  taxYear: 2025,
  jurisdiction: FEDERAL_COGS_JURISDICTION,
  effectiveStart: '2025-01-01',
  expirationDate: '2025-12-31',
  version: '2025.1.0',
  status: 'under_review',
  authorityIds: [...FEDERAL_SCHEDULE_C_COGS_AUTHORITY_IDS],
  dependencies: [],
  implementation: {
    module: '@/engines/tax/accuracy/federal-schedule-c-cogs-worksheet-2025',
    formulaId: 'schedule-c-part-iii-lines-35-42-reported-arithmetic-review-only-v1',
    precisionPolicy: 'integer cents for line arithmetic; no filing rounding, inventory-method determination, or return calculation',
  },
});

export const FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_RULE_PACKAGE: TaxRulePackageManifest = deepFreeze({
  id: 'federal-schedule-c-cogs-part-iii-2025',
  version: '2025.1.0-pre-release',
  status: 'draft',
  jurisdiction: FEDERAL_COGS_JURISDICTION,
  taxYear: 2025,
  effectiveStart: '2025-01-01',
  effectiveEnd: '2025-12-31',
  ruleIds: [FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_RULE.id],
  appliesWhen: ['A reported-input review of Schedule C Part III for a 2025 Form 1040 return.'],
  produces: ['Candidate Schedule C Part III lines 35–42 arithmetic for review only.'],
  dependencies: ['Reported beginning/ending inventory, purchases, personal-use withdrawals, labor, materials, and other costs.'],
  affectedWorksheets: ['Schedule C Part III'],
  affectedForms: ['Schedule C (Form 1040)'],
  authorities: FEDERAL_SCHEDULE_C_COGS_AUTHORITIES_2025,
  implementation: {
    module: '@/engines/tax/accuracy/federal-schedule-c-cogs-worksheet-2025',
    exportName: 'calculateFederalScheduleCCogsWorksheet2025',
    calculationRevision: FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_CONTRACT_VERSION,
    precisionPolicy: 'integer cents for review arithmetic; result is never permitted as a return-calculation input',
  },
  testEvidence: {
    unitTests: ['tests/tax-phase3-5-independent-golden-locks.test.ts'],
    officialExamples: [],
    goldenScenarios: ['PH3-GOLD-SCHEDULE-C-PART-III-COGS-001'],
    crossYearTests: ['2024 and 2026 are rejected; only the 2025 rules are implemented.'],
    worksheetTests: ['Schedule C Part III lines 35–42 arithmetic and review-only gates.'],
  },
  authorId: 'taxlyo-phase3-schedule-c-implementation',
  approvals: [],
});

export type ScheduleCInventoryValuationMethod2025 = 'cost' | 'lower_of_cost_or_market' | 'other';

export interface FederalScheduleCCogsWorksheet2025Input {
  readonly taxYear: number;
  readonly returnForm: '1040' | '1040-SS';
  readonly inventoryValuationMethod: ScheduleCInventoryValuationMethod2025;
  readonly otherInventoryValuationMethodExplanation: string | null;
  readonly quantitiesCostsOrValuationsChanged: boolean;
  readonly quantitiesCostsOrValuationsChangeExplanation: string | null;
  readonly inventoryAccountingMethodChanged: boolean;
  readonly beginningInventoryCents: number;
  readonly priorYearEndingInventoryCents: number | null;
  readonly priorYearEndingInventoryNotApplicableReason: string | null;
  readonly beginningInventoryDifferenceExplanation: string | null;
  readonly purchasesCents: number;
  readonly personalUseWithdrawalsCents: number;
  readonly costOfLaborCents: number;
  readonly laborIncludesTaxpayerServices: boolean;
  readonly materialsAndSuppliesCents: number;
  readonly otherCostsCents: number;
  readonly endingInventoryCents: number;
}

export interface FederalScheduleCCogsWorksheet2025LineValues {
  readonly line35BeginningInventoryCents: number;
  readonly line36PurchasesLessPersonalUseWithdrawalsCents: number;
  readonly line37CostOfLaborCents: number;
  readonly line38MaterialsAndSuppliesCents: number;
  readonly line39OtherCostsCents: number;
  readonly line40TotalCents: number;
  readonly line41EndingInventoryCents: number;
  readonly line42CostOfGoodsSoldCents: number | null;
}

export interface FederalScheduleCCogsWorksheet2025Result {
  readonly contractVersion: typeof FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_CONTRACT_VERSION;
  readonly status: 'needs_review' | 'invalid_input' | 'unsupported';
  readonly calculationPermitted: false;
  /** Candidate arithmetic only; never pass this value to a return calculation. */
  readonly candidateLine42Cents: number | null;
  readonly lineValues: FederalScheduleCCogsWorksheet2025LineValues | null;
  readonly blockers: readonly string[];
}

const REQUIRED_FIELDS = [
  'taxYear',
  'returnForm',
  'inventoryValuationMethod',
  'otherInventoryValuationMethodExplanation',
  'quantitiesCostsOrValuationsChanged',
  'quantitiesCostsOrValuationsChangeExplanation',
  'inventoryAccountingMethodChanged',
  'beginningInventoryCents',
  'priorYearEndingInventoryCents',
  'priorYearEndingInventoryNotApplicableReason',
  'beginningInventoryDifferenceExplanation',
  'purchasesCents',
  'personalUseWithdrawalsCents',
  'costOfLaborCents',
  'laborIncludesTaxpayerServices',
  'materialsAndSuppliesCents',
  'otherCostsCents',
  'endingInventoryCents',
] as const;

const ALLOWED_FIELDS = new Set<string>(REQUIRED_FIELDS);
const SAFE_INTEGER_MAX = BigInt(Number.MAX_SAFE_INTEGER);
const SAFE_INTEGER_MIN = BigInt(Number.MIN_SAFE_INTEGER);

const REVIEW_ONLY_BLOCKERS = [
  'This 2025 Schedule C Part III worksheet is reported-input arithmetic only; no amount is approved for a return calculation.',
  'Inventory valuation-method eligibility and the reported inventory, purchases, labor, materials, and other costs are not independently source-reviewed here.',
  'Inventory accounting, capitalization and uniform-capitalization treatment, expense duplication, and entity-specific cost-of-sales forms or worksheets are outside this calculation.',
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeSafeCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isOptionalExplanation(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && value.trim().length <= 500);
}

function hasExplanation(value: string | null): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

function isSafeBigInt(value: bigint): boolean {
  return value >= SAFE_INTEGER_MIN && value <= SAFE_INTEGER_MAX;
}

function invalidResult(blockers: readonly string[]): FederalScheduleCCogsWorksheet2025Result {
  return {
    contractVersion: FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_CONTRACT_VERSION,
    status: 'invalid_input',
    calculationPermitted: false,
    candidateLine42Cents: null,
    lineValues: null,
    blockers,
  };
}

function unsupportedResult(blocker: string): FederalScheduleCCogsWorksheet2025Result {
  return {
    contractVersion: FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_CONTRACT_VERSION,
    status: 'unsupported',
    calculationPermitted: false,
    candidateLine42Cents: null,
    lineValues: null,
    blockers: [blocker],
  };
}

/**
 * Calculates the reported Schedule C Part III arithmetic for tax year 2025.
 * Line 36 is purchases less personal-use withdrawals; line 40 adds lines
 * 35–39; line 42 subtracts line 41 from line 40. Every result remains
 * review-only and `calculationPermitted` is always false.
 */
export function calculateFederalScheduleCCogsWorksheet2025(
  value: unknown,
): FederalScheduleCCogsWorksheet2025Result {
  if (!isRecord(value)) {
    return invalidResult(['Schedule C COGS worksheet input must be an object.']);
  }

  const blockers: string[] = [];
  const inputKeys = Object.keys(value);
  for (const key of inputKeys) {
    if (!ALLOWED_FIELDS.has(key)) blockers.push(`Unexpected Schedule C COGS worksheet field: ${key}.`);
  }
  for (const field of REQUIRED_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(value, field)) {
      blockers.push(`Schedule C COGS worksheet field ${field} is required; missing amounts are not treated as zero.`);
    }
  }
  if (blockers.length > 0) return invalidResult(blockers);

  if (!Number.isInteger(value.taxYear)) {
    return invalidResult(['Schedule C COGS worksheet taxYear must be an integer.']);
  }
  if (value.taxYear !== 2025) {
    return unsupportedResult('Only tax year 2025 Schedule C Part III lines 33–42 are implemented.');
  }
  if (value.returnForm === '1040-SS') {
    return unsupportedResult('Schedule C Part III line 33 does not apply to Form 1040-SS filers; this worksheet does not support that return form.');
  }
  if (value.returnForm !== '1040') {
    return invalidResult(['Schedule C COGS worksheet returnForm must be 1040 or 1040-SS.']);
  }

  if (!['cost', 'lower_of_cost_or_market', 'other'].includes(String(value.inventoryValuationMethod))) {
    blockers.push('Schedule C Part III line 33 inventoryValuationMethod must be cost, lower_of_cost_or_market, or other.');
  }

  for (const field of [
    'otherInventoryValuationMethodExplanation',
    'quantitiesCostsOrValuationsChangeExplanation',
    'priorYearEndingInventoryNotApplicableReason',
    'beginningInventoryDifferenceExplanation',
  ] as const) {
    if (!isOptionalExplanation(value[field])) {
      blockers.push(`Schedule C COGS worksheet ${field} must be a string of at most 500 characters or null.`);
    }
  }

  for (const field of [
    'quantitiesCostsOrValuationsChanged',
    'inventoryAccountingMethodChanged',
    'laborIncludesTaxpayerServices',
  ] as const) {
    if (typeof value[field] !== 'boolean') {
      blockers.push(`Schedule C COGS worksheet ${field} must be an explicit boolean.`);
    }
  }

  for (const field of [
    'beginningInventoryCents',
    'purchasesCents',
    'personalUseWithdrawalsCents',
    'costOfLaborCents',
    'materialsAndSuppliesCents',
    'otherCostsCents',
    'endingInventoryCents',
  ] as const) {
    if (!isNonNegativeSafeCents(value[field])) {
      blockers.push(`Schedule C COGS worksheet ${field} must be a non-negative safe integer number of cents.`);
    }
  }
  if (value.priorYearEndingInventoryCents !== null && !isNonNegativeSafeCents(value.priorYearEndingInventoryCents)) {
    blockers.push('Schedule C COGS worksheet priorYearEndingInventoryCents must be non-negative safe cents or null.');
  }
  if (value.priorYearEndingInventoryCents !== null && value.priorYearEndingInventoryNotApplicableReason !== null) {
    blockers.push('Schedule C COGS worksheet cannot provide both a prior-year ending inventory amount and a reason that amount is not applicable.');
  }

  if (blockers.length > 0) return invalidResult(blockers);

  const inventoryValuationMethod = value.inventoryValuationMethod as ScheduleCInventoryValuationMethod2025;
  const otherInventoryValuationMethodExplanation = value.otherInventoryValuationMethodExplanation as string | null;
  const quantitiesCostsOrValuationsChanged = value.quantitiesCostsOrValuationsChanged as boolean;
  const quantitiesCostsOrValuationsChangeExplanation = value.quantitiesCostsOrValuationsChangeExplanation as string | null;
  const inventoryAccountingMethodChanged = value.inventoryAccountingMethodChanged as boolean;
  const beginningInventoryCents = value.beginningInventoryCents as number;
  const priorYearEndingInventoryCents = value.priorYearEndingInventoryCents as number | null;
  const priorYearEndingInventoryNotApplicableReason = value.priorYearEndingInventoryNotApplicableReason as string | null;
  const beginningInventoryDifferenceExplanation = value.beginningInventoryDifferenceExplanation as string | null;
  const purchasesCents = value.purchasesCents as number;
  const personalUseWithdrawalsCents = value.personalUseWithdrawalsCents as number;
  const costOfLaborCents = value.costOfLaborCents as number;
  const laborIncludesTaxpayerServices = value.laborIncludesTaxpayerServices as boolean;
  const materialsAndSuppliesCents = value.materialsAndSuppliesCents as number;
  const otherCostsCents = value.otherCostsCents as number;
  const endingInventoryCents = value.endingInventoryCents as number;

  const reviewBlockers: string[] = [...REVIEW_ONLY_BLOCKERS];
  let suppressCandidate = false;

  if (inventoryValuationMethod === 'other' && !hasExplanation(otherInventoryValuationMethodExplanation)) {
    reviewBlockers.push('When line 33 uses another valuation method, provide the method and its required attachment for review.');
  }
  if (quantitiesCostsOrValuationsChanged && !hasExplanation(quantitiesCostsOrValuationsChangeExplanation)) {
    reviewBlockers.push('Line 34 reports a change; its required explanation has not been supplied.');
  }
  if (priorYearEndingInventoryCents === null) {
    if (!hasExplanation(priorYearEndingInventoryNotApplicableReason)) {
      reviewBlockers.push('Prior-year ending inventory is unavailable and no reason was supplied to reconcile line 35.');
    }
  } else if (beginningInventoryCents !== priorYearEndingInventoryCents
    && !hasExplanation(beginningInventoryDifferenceExplanation)) {
    reviewBlockers.push('Line 35 differs from prior-year ending inventory and no explanation was supplied.');
  }
  if (inventoryAccountingMethodChanged) {
    reviewBlockers.push('Inventory accounting-method changes, Form 3115, and any section 481(a) adjustment are outside this worksheet.');
    suppressCandidate = true;
  }
  if (laborIncludesTaxpayerServices) {
    reviewBlockers.push('Line 37 must exclude amounts paid or attributed to the taxpayer’s own labor; the candidate is suppressed.');
    suppressCandidate = true;
  }

  const line36Big = BigInt(purchasesCents) - BigInt(personalUseWithdrawalsCents);
  const line40Big = BigInt(beginningInventoryCents)
    + line36Big
    + BigInt(costOfLaborCents)
    + BigInt(materialsAndSuppliesCents)
    + BigInt(otherCostsCents);

  if (!isSafeBigInt(line36Big)) {
    return invalidResult([...reviewBlockers, 'Schedule C Part III line 36 exceeds the safe integer-cent range.']);
  }
  if (!isSafeBigInt(line40Big)) {
    return invalidResult([...reviewBlockers, 'Schedule C Part III line 40 exceeds the safe integer-cent range.']);
  }
  if (line40Big < 0n) {
    return invalidResult([...reviewBlockers, 'Schedule C Part III line 40 cannot be negative for this worksheet.']);
  }

  const line40Cents = Number(line40Big);
  const line42Big = line40Big - BigInt(endingInventoryCents);
  if (line42Big < 0n) {
    return invalidResult([
      ...reviewBlockers,
      'Schedule C Part III line 41 exceeds line 40; the resulting negative COGS is not accepted.',
    ]);
  }
  if (!isSafeBigInt(line42Big)) {
    return invalidResult([...reviewBlockers, 'Schedule C Part III line 42 exceeds the safe integer-cent range.']);
  }

  const line42Cents = Number(line42Big);
  return {
    contractVersion: FEDERAL_SCHEDULE_C_COGS_WORKSHEET_2025_CONTRACT_VERSION,
    status: 'needs_review',
    calculationPermitted: false,
    candidateLine42Cents: suppressCandidate ? null : line42Cents,
    lineValues: {
      line35BeginningInventoryCents: beginningInventoryCents,
      line36PurchasesLessPersonalUseWithdrawalsCents: Number(line36Big),
      line37CostOfLaborCents: costOfLaborCents,
      line38MaterialsAndSuppliesCents: materialsAndSuppliesCents,
      line39OtherCostsCents: otherCostsCents,
      line40TotalCents: line40Cents,
      line41EndingInventoryCents: endingInventoryCents,
      line42CostOfGoodsSoldCents: suppressCandidate ? null : line42Cents,
    },
    blockers: reviewBlockers,
  };
}

