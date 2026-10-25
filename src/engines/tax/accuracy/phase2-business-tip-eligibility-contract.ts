import { createHash } from 'node:crypto';
import { isRecognized2026TippedOccupationCode } from './treasury-tipped-occupation-codes-2026';

export type Phase2BusinessTipEligibilityCriterion =
  | 'occupationOnIrsList'
  | 'cashOrCashEquivalent'
  | 'receivedFromCustomer'
  | 'voluntaryWithoutNonpaymentConsequence'
  | 'notSubjectToNegotiation'
  | 'customerOrPayorDeterminedAmount'
  | 'serviceChargeRuleSatisfied'
  | 'reportedOnPermittedStatement'
  | 'sourceRecordsSupportTipAmount'
  | 'notFromProhibitedService'
  | 'specifiedServiceTradeOrBusinessRuleSatisfied'
  | 'allocableDeductionsSupported';

export type Phase2BusinessTipEligibilityCriteria = Readonly<
  Record<Phase2BusinessTipEligibilityCriterion, boolean | null>
>;

export const PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA: readonly {
  readonly key: Phase2BusinessTipEligibilityCriterion;
  readonly label: string;
  readonly authority: string;
}[] = [
  { key: 'occupationOnIrsList', label: 'The source-supported work maps to an occupation on the IRS list.', authority: 'IRC §224(d); 2025 Instructions for Form 1040, Schedule 1-A Part II' },
  { key: 'cashOrCashEquivalent', label: 'The payment is cash or a cash-equivalent medium.', authority: 'IRC §224(d); 26 C.F.R. §1.224-1(b)' },
  { key: 'receivedFromCustomer', label: 'The self-employed taxpayer received the tip from a customer or payor.', authority: 'IRC §224(d); 26 C.F.R. §1.224-1(a), (c)' },
  { key: 'voluntaryWithoutNonpaymentConsequence', label: 'The customer or payor could decline the payment without consequence.', authority: 'IRC §224(d); 26 C.F.R. §1.224-1(c)' },
  { key: 'notSubjectToNegotiation', label: 'The amount was not negotiated.', authority: 'IRC §224(d); 26 C.F.R. §1.224-1(c)' },
  { key: 'customerOrPayorDeterminedAmount', label: 'The customer or payor determined the amount.', authority: 'IRC §224(d); 26 C.F.R. §1.224-1(c)' },
  { key: 'serviceChargeRuleSatisfied', label: 'The amount was not a mandatory service charge, or the customer could modify it without consequence.', authority: 'IRC §224(d); 26 C.F.R. §1.224-1(c)' },
  { key: 'reportedOnPermittedStatement', label: 'The tip amount is included in the required information-return reporting for this year.', authority: 'IRC §224(a); Notice 2025-69 transition guidance; 2025 Instructions for Form 1040, Schedule 1-A Part II' },
  { key: 'sourceRecordsSupportTipAmount', label: 'Contemporaneous source records support the tip amount claimed for this business.', authority: 'Notice 2025-69; IRS Tip Recordkeeping and Reporting' },
  { key: 'notFromProhibitedService', label: 'The tip is not excluded under the applicable prohibited-service rules.', authority: '26 C.F.R. §1.224-1(f)' },
  { key: 'specifiedServiceTradeOrBusinessRuleSatisfied', label: 'The business satisfies the tax-year-specific specified-service trade or business rule.', authority: 'Notice 2025-69 transition guidance; 26 C.F.R. §1.224-1(j)' },
  { key: 'allocableDeductionsSupported', label: 'All deductions allocable to this business, other than the tips deduction, are supported and included in the reviewed net-income limit.', authority: '2025 Instructions for Form 1040, Schedule 1-A Part II, Net income limitation' },
] as const;

const CRITERION_KEYS = PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => key);
const SHA256 = /^[0-9a-f]{64}$/;

export interface Phase2BusinessTipRulePackage {
  readonly taxYear: 2024 | 2025 | 2026;
  readonly version: '2024-not-applicable-v1' | '2025-section224-business-tip-review-v1' | '2026-draft-section224-business-tip-review-v1';
  readonly status: 'not_applicable' | 'supported_rules' | 'draft_only';
  readonly calculationPermitted: false;
}

export type Phase2BusinessTipEligibilityStatus =
  | 'not_applicable'
  | 'unsupported_tax_year'
  | 'ineligible'
  | 'needs_review'
  | 'eligible_candidate'
  | 'draft_only';

export interface Phase2BusinessTipSourceFact {
  readonly formId: string;
  readonly formType: '1099_nec' | '1099_misc' | '1099_k';
  readonly payerName: string;
  readonly reportingStatus: 'original' | 'corrected_replacement' | 'duplicate_disputed';
  readonly correctsFormId: string | null;
  readonly grossAmountCents: number;
  readonly reportedTipAmountCents: number;
}

/** Fingerprints every current Schedule C and 1099 value used by the reviewer, plus the current cross-schedule activity inventory. */
export function phase2BusinessTipEligibilityFactDigest(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly businessId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly businessName: string;
  readonly scheduleCLine31NetProfitCents: number;
  readonly deductibleSelfEmploymentTaxCents: number;
  readonly selfEmployedRetirementPlanDeductionCents: number;
  readonly selfEmployedHealthInsuranceDeductionCents: number;
  readonly otherAllocableDeductionsCents: number;
  readonly active1099Facts: readonly Phase2BusinessTipSourceFact[];
  readonly inventorySha256: string;
}): string | null {
  if (!input.taxProfileId.trim() || !input.businessId.trim()
    || (input.taxYear !== 2025 && input.taxYear !== 2026)
    || (input.recipient !== 'primary' && input.recipient !== 'spouse')
    || !input.businessName.trim() || !SHA256.test(input.inventorySha256)
    || !Number.isSafeInteger(input.scheduleCLine31NetProfitCents)
    || !Number.isSafeInteger(input.deductibleSelfEmploymentTaxCents) || input.deductibleSelfEmploymentTaxCents < 0
    || !Number.isSafeInteger(input.selfEmployedRetirementPlanDeductionCents) || input.selfEmployedRetirementPlanDeductionCents < 0
    || !Number.isSafeInteger(input.selfEmployedHealthInsuranceDeductionCents) || input.selfEmployedHealthInsuranceDeductionCents < 0
    || !Number.isSafeInteger(input.otherAllocableDeductionsCents) || input.otherAllocableDeductionsCents < 0
    || input.active1099Facts.length === 0) return null;

  const seenFormIds = new Set<string>();
  const normalizedForms: Phase2BusinessTipSourceFact[] = [];
  for (const form of input.active1099Facts) {
    if (!form.formId.trim() || seenFormIds.has(form.formId)
      || (form.formType !== '1099_nec' && form.formType !== '1099_misc' && form.formType !== '1099_k')
      || !form.payerName.trim()
      || !['original', 'corrected_replacement', 'duplicate_disputed'].includes(form.reportingStatus)
      || (form.correctsFormId !== null && !form.correctsFormId.trim())
      || !Number.isSafeInteger(form.grossAmountCents) || form.grossAmountCents < 0
      || !Number.isSafeInteger(form.reportedTipAmountCents) || form.reportedTipAmountCents < 0
      || form.reportedTipAmountCents > form.grossAmountCents) return null;
    seenFormIds.add(form.formId);
    normalizedForms.push({ ...form, payerName: form.payerName.trim() });
  }
  normalizedForms.sort((left, right) => left.formId.localeCompare(right.formId));

  return createHash('sha256').update(JSON.stringify([
    'phase2-business-tip-eligibility-fact-v1',
    input.taxProfileId,
    input.taxYear,
    input.businessId,
    input.recipient,
    input.businessName.trim(),
    input.scheduleCLine31NetProfitCents,
    input.deductibleSelfEmploymentTaxCents,
    input.selfEmployedRetirementPlanDeductionCents,
    input.selfEmployedHealthInsuranceDeductionCents,
    input.otherAllocableDeductionsCents,
    normalizedForms,
    input.inventorySha256,
  ]), 'utf8').digest('hex');
}

export function phase2BusinessTipRulePackage(taxYear: number): Phase2BusinessTipRulePackage | null {
  if (taxYear === 2024) return {
    taxYear,
    version: '2024-not-applicable-v1',
    status: 'not_applicable',
    calculationPermitted: false,
  };
  if (taxYear === 2025) return {
    taxYear,
    version: '2025-section224-business-tip-review-v1',
    status: 'supported_rules',
    calculationPermitted: false,
  };
  if (taxYear === 2026) return {
    taxYear,
    version: '2026-draft-section224-business-tip-review-v1',
    status: 'draft_only',
    calculationPermitted: false,
  };
  return null;
}

export interface Phase2BusinessTipEligibilityDecision {
  readonly taxYear: number;
  readonly status: Phase2BusinessTipEligibilityStatus;
  readonly rulePackage: Phase2BusinessTipRulePackage | null;
  readonly occupationCode: string | null;
  readonly netIncomeLimitCents: number | null;
  readonly unresolvedCriteria: readonly Phase2BusinessTipEligibilityCriterion[];
  readonly failedCriteria: readonly Phase2BusinessTipEligibilityCriterion[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

export function assessPhase2BusinessTipEligibility(input: {
  readonly taxYear: number;
  readonly occupationCode: string | null;
  readonly criteria: Phase2BusinessTipEligibilityCriteria;
  /** Per-business result from calculatePhase2Schedule1ABusinessTipWorksheet. */
  readonly netIncomeLimitCents: number | null;
}): Phase2BusinessTipEligibilityDecision {
  const rulePackage = phase2BusinessTipRulePackage(input.taxYear);
  if (!rulePackage) return {
    taxYear: input.taxYear,
    status: 'unsupported_tax_year',
    rulePackage: null,
    occupationCode: null,
    netIncomeLimitCents: null,
    unresolvedCriteria: CRITERION_KEYS,
    failedCriteria: [],
    calculationPermitted: false,
    verifiedFactCount: 0,
  };
  if (input.taxYear === 2024) return {
    taxYear: input.taxYear,
    status: 'not_applicable',
    rulePackage,
    occupationCode: null,
    netIncomeLimitCents: null,
    unresolvedCriteria: [],
    failedCriteria: [],
    calculationPermitted: false,
    verifiedFactCount: 0,
  };

  const failedCriteria = CRITERION_KEYS.filter((key) => input.criteria[key] === false);
  const unresolvedCriteria = CRITERION_KEYS.filter((key) => input.criteria[key] !== true);
  const codeIsListed = input.criteria.occupationOnIrsList === true
    && typeof input.occupationCode === 'string'
    && isRecognized2026TippedOccupationCode(input.occupationCode)
    && input.occupationCode !== '000';
  const codeUnresolved = input.criteria.occupationOnIrsList === true && !codeIsListed;
  const netIncomeLimitIsValid = Number.isSafeInteger(input.netIncomeLimitCents)
    && (input.netIncomeLimitCents as number) >= 0;

  let status: Phase2BusinessTipEligibilityStatus;
  if (rulePackage.status === 'draft_only') status = 'draft_only';
  else if (failedCriteria.length > 0) status = 'ineligible';
  else if (unresolvedCriteria.length > 0 || codeUnresolved || !netIncomeLimitIsValid) status = 'needs_review';
  else status = 'eligible_candidate';

  return {
    taxYear: input.taxYear,
    status,
    rulePackage,
    occupationCode: codeIsListed ? input.occupationCode : null,
    netIncomeLimitCents: netIncomeLimitIsValid ? input.netIncomeLimitCents : null,
    unresolvedCriteria: codeUnresolved && !unresolvedCriteria.includes('occupationOnIrsList')
      ? [...unresolvedCriteria, 'occupationOnIrsList']
      : unresolvedCriteria,
    failedCriteria,
    calculationPermitted: false,
    verifiedFactCount: 0,
  };
}
