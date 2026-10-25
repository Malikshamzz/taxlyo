import { createHash } from 'node:crypto';
import { isRecognized2026TippedOccupationCode } from './treasury-tipped-occupation-codes-2026';

export type QualifiedTipEligibilityCriterion =
  | 'occupationOnIrsList'
  | 'cashOrCashEquivalent'
  | 'receivedFromCustomerOrTipSharing'
  | 'voluntaryWithoutNonpaymentConsequence'
  | 'notSubjectToNegotiation'
  | 'customerOrPayorDeterminedAmount'
  | 'serviceChargeRuleSatisfied'
  | 'reportedOnPermittedStatementOrForm4137'
  | 'notFromProhibitedService';

export type QualifiedTipEligibilityCriteria = Readonly<Record<QualifiedTipEligibilityCriterion, boolean | null>>;

export const QUALIFIED_TIP_ELIGIBILITY_CRITERIA: readonly {
  readonly key: QualifiedTipEligibilityCriterion;
  readonly label: string;
  readonly authority: string;
}[] = [
  { key: 'occupationOnIrsList', label: 'The source-supported occupation maps to a listed Treasury tipped occupation code.', authority: '26 C.F.R. § 1.224-1(a), (h); 2025 Instructions for Form 1040, Schedule 1-A Part II' },
  { key: 'cashOrCashEquivalent', label: 'The payment was cash or a cash-equivalent medium.', authority: '26 C.F.R. § 1.224-1(b); 2025 Instructions for Form 1040, Schedule 1-A Part II' },
  { key: 'receivedFromCustomerOrTipSharing', label: 'The tip came from a customer or, for an employee, through a tip-sharing arrangement.', authority: '26 C.F.R. § 1.224-1(a), (c)' },
  { key: 'voluntaryWithoutNonpaymentConsequence', label: 'The customer/payor could decline the payment without consequence.', authority: '26 C.F.R. § 1.224-1(c); 2025 Instructions for Form 1040, Schedule 1-A Part II' },
  { key: 'notSubjectToNegotiation', label: 'The payment amount was not negotiated.', authority: '26 C.F.R. § 1.224-1(c)' },
  { key: 'customerOrPayorDeterminedAmount', label: 'The customer/payor determined the amount.', authority: '26 C.F.R. § 1.224-1(c)' },
  { key: 'serviceChargeRuleSatisfied', label: 'The amount was not a mandatory service charge, or the customer could disregard or modify it without consequence.', authority: '26 C.F.R. § 1.224-1(c); 2025 Instructions for Form 1040, Schedule 1-A Part II' },
  { key: 'reportedOnPermittedStatementOrForm4137', label: 'The amount is included in a statement or reported on Form 4137 as required for this tax year.', authority: '26 C.F.R. § 1.224-1(d); Notice 2025-69 for 2025 transition reporting' },
  { key: 'notFromProhibitedService', label: 'The amount is not excluded under the applicable prohibited-service rules.', authority: '26 C.F.R. § 1.224-1(f)' },
] as const;

export interface QualifiedTipEligibilityRulePackage {
  readonly taxYear: 2024 | 2025 | 2026;
  readonly packageVersion: '2024-not-applicable-v1' | '2025-section224-final-v1' | '2026-section224-draft-v1';
  readonly status: 'not_applicable' | 'supported_rules' | 'draft_only';
  /** Current IRS transition treatment; SSTB is not an independently reviewed user assertion. */
  readonly specifiedServiceTreatment: 'not_applicable' | 'notice_2025_69_transition_relief';
  readonly calculationPermitted: false;
}

export type QualifiedTipEligibilityDecisionStatus =
  | 'not_applicable'
  | 'unsupported_tax_year'
  | 'ineligible'
  | 'needs_review'
  | 'eligible_candidate';

export interface QualifiedTipEligibilityDecision {
  readonly taxYear: number;
  readonly status: QualifiedTipEligibilityDecisionStatus;
  readonly rulePackage: QualifiedTipEligibilityRulePackage | null;
  readonly occupationCode: string | null;
  readonly unresolvedCriteria: readonly QualifiedTipEligibilityCriterion[];
  readonly failedCriteria: readonly QualifiedTipEligibilityCriterion[];
  /** An eligibility review is evidence only and never grants calculation or filing permission. */
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

export interface Phase2Form4137TipEligibilityReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly reviewStatus: 'not_applicable' | 'no_claims' | 'needs_review' | 'current_eligible_candidate' | 'draft_only';
  readonly requiredEmployerCount: number | null;
  readonly currentEligibleCount: number;
  readonly currentIneligibleCount: number;
  readonly currentNeedsReviewCount: number;
  readonly staleReviewCount: number;
  readonly completeCurrentEligibleSet: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

const CRITERION_KEYS = QUALIFIED_TIP_ELIGIBILITY_CRITERIA.map((criterion) => criterion.key);

export interface Form4137TipEligibilityEmployerFacts {
  readonly employerId: string;
  readonly tipsReceivedByMonthCents: readonly number[];
  readonly tipsReportedFromPriorYearDecemberByDeadlineCents?: number;
  readonly tipsReportedTimelyByFollowingTaxYearDeadlineCents: number;
  readonly tipsReportedByMonthCents: readonly number[];
  readonly qualifiedUnreportedTipsCents: number;
  /** Included to stale an adjudication when the taxpayer re-edits the prior self-attestation. */
  readonly tippedOccupationIsListed: boolean;
  /** This assertion is fingerprinted, but year-specific IRS transition relief determines treatment. */
  readonly tradeOrBusinessIsNotSpecifiedServiceBusiness: boolean;
  readonly supportingStatementAvailable: boolean;
  readonly medicareOnlyGovernmentTipsCents: number;
  readonly adequateRecordsSupportAllocatedTipsBelowBox8: boolean;
  readonly sourceDocumentReference?: string | null;
}

/** Binds an eligibility finding to every saved employer-level Form 4137 input that can change it. */
export function phase2Form4137TipEligibilityFactDigest(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly recipientFactId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly employer: Form4137TipEligibilityEmployerFacts;
}): string | null {
  const employer = input.employer;
  const amounts = [
    ...employer.tipsReceivedByMonthCents,
    ...(employer.tipsReportedFromPriorYearDecemberByDeadlineCents === undefined
      ? []
      : [employer.tipsReportedFromPriorYearDecemberByDeadlineCents]),
    employer.tipsReportedTimelyByFollowingTaxYearDeadlineCents,
    ...employer.tipsReportedByMonthCents,
    employer.qualifiedUnreportedTipsCents,
    employer.medicareOnlyGovernmentTipsCents,
  ];
  if (!input.taxProfileId.trim() || !input.recipientFactId.trim() || !employer.employerId.trim()
    || (input.taxYear !== 2025 && input.taxYear !== 2026)
    || (input.recipient !== 'primary' && input.recipient !== 'spouse')
    || employer.tipsReceivedByMonthCents.length !== 12
    || employer.tipsReportedByMonthCents.length !== 12
    || amounts.some((amount) => !Number.isSafeInteger(amount) || amount < 0)) return null;

  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-form4137-tip-eligibility-fact-v1',
      input.taxProfileId,
      input.taxYear,
      input.recipientFactId,
      input.recipient,
      employer.employerId,
      employer.tipsReceivedByMonthCents,
      employer.tipsReportedFromPriorYearDecemberByDeadlineCents ?? null,
      employer.tipsReportedTimelyByFollowingTaxYearDeadlineCents,
      employer.tipsReportedByMonthCents,
      employer.qualifiedUnreportedTipsCents,
      employer.tippedOccupationIsListed,
      employer.tradeOrBusinessIsNotSpecifiedServiceBusiness,
      employer.supportingStatementAvailable,
      employer.medicareOnlyGovernmentTipsCents,
      employer.adequateRecordsSupportAllocatedTipsBelowBox8,
      employer.sourceDocumentReference ?? null,
    ]), 'utf8')
    .digest('hex');
}

export function qualifiedTipEligibilityRulePackage(
  taxYear: number,
): QualifiedTipEligibilityRulePackage | null {
  if (taxYear === 2024) {
    return {
      taxYear,
      packageVersion: '2024-not-applicable-v1',
      status: 'not_applicable',
      specifiedServiceTreatment: 'not_applicable',
      calculationPermitted: false,
    };
  }
  if (taxYear === 2025) {
    return {
      taxYear,
      packageVersion: '2025-section224-final-v1',
      status: 'supported_rules',
      specifiedServiceTreatment: 'notice_2025_69_transition_relief',
      calculationPermitted: false,
    };
  }
  if (taxYear === 2026) {
    return {
      taxYear,
      packageVersion: '2026-section224-draft-v1',
      status: 'draft_only',
      specifiedServiceTreatment: 'notice_2025_69_transition_relief',
      calculationPermitted: false,
    };
  }
  return null;
}

/**
 * Assesses a reviewer's explicit findings against the versioned employee-tip
 * rules. This kernel does not verify source bytes or reviewer identity; the
 * persisted review service must bind those separately. SSN, filing-status,
 * employer/year allocation, wage inclusion, deduction limits, and Schedule 1-A
 * arithmetic remain separate return-calculation checks.
 */
export function assessQualifiedTipEligibility(input: {
  readonly taxYear: number;
  readonly occupationCode: string | null;
  readonly criteria: QualifiedTipEligibilityCriteria;
}): QualifiedTipEligibilityDecision {
  const rulePackage = qualifiedTipEligibilityRulePackage(input.taxYear);
  if (!rulePackage) {
    return {
      taxYear: input.taxYear,
      status: 'unsupported_tax_year',
      rulePackage: null,
      occupationCode: null,
      unresolvedCriteria: CRITERION_KEYS,
      failedCriteria: [],
      calculationPermitted: false,
      verifiedFactCount: 0,
    };
  }

  if (input.taxYear === 2024) {
    return {
      taxYear: input.taxYear,
      status: 'not_applicable',
      rulePackage,
      occupationCode: null,
      unresolvedCriteria: [],
      failedCriteria: [],
      calculationPermitted: false,
      verifiedFactCount: 0,
    };
  }

  const failedCriteria = CRITERION_KEYS.filter((key) => input.criteria[key] === false);
  const unresolvedCriteria = CRITERION_KEYS.filter((key) => input.criteria[key] !== true);
  const listedCodeValid = input.criteria.occupationOnIrsList === true
    && typeof input.occupationCode === 'string'
    && isRecognized2026TippedOccupationCode(input.occupationCode)
    && input.occupationCode !== '000';
  const codeUnresolved = input.criteria.occupationOnIrsList === true && !listedCodeValid;

  let status: QualifiedTipEligibilityDecisionStatus;
  if (failedCriteria.length > 0) {
    status = 'ineligible';
  } else if (unresolvedCriteria.length > 0 || codeUnresolved) {
    status = 'needs_review';
  } else {
    status = 'eligible_candidate';
  }

  return {
    taxYear: input.taxYear,
    status,
    rulePackage,
    occupationCode: listedCodeValid ? input.occupationCode : null,
    unresolvedCriteria: codeUnresolved && !unresolvedCriteria.includes('occupationOnIrsList')
      ? [...unresolvedCriteria, 'occupationOnIrsList']
      : unresolvedCriteria,
    failedCriteria,
    calculationPermitted: false,
    verifiedFactCount: 0,
  };
}
