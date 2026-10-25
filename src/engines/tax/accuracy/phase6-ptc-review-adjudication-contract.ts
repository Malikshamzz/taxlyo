import { z } from 'zod';
import {
  calculateFederalCreditAccuracy,
  type FederalCreditFilingStatus,
  type FederalPremiumTaxCreditInput,
} from './federal-credit-accuracy';
import {
  PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
  phase6Form1095AReportedFactsSchema,
  type Phase6Form1095AReportedStatementV4,
} from './phase6-form-1095a-reported-facts';

const safeInteger = z.number().int().refine(Number.isSafeInteger);
const signedSafeCents = safeInteger;
const unsignedSafeCents = safeInteger.refine((value) => value >= 0);
const signedWholeDollarCents = signedSafeCents.refine((value) => value % 100 === 0, {
  message: 'Form 8962 line 3 must be entered in whole dollars.',
});
const unsignedWholeDollarCents = unsignedSafeCents.refine((value) => value % 100 === 0, {
  message: 'Form 8962 monthly amounts must be entered in whole dollars.',
});

const ptcMonthSchema = z.object({
  month: z.number().int().min(1).max(12),
  enrollmentPremiumCents: unsignedWholeDollarCents,
  applicableSlcspPremiumCents: unsignedWholeDollarCents,
  advancePremiumTaxCreditCents: unsignedWholeDollarCents,
}).strict();

const exception2PriorUseSchema = z.object({
  taxYear: z.number().int(),
  claimedUsingException2: z.boolean(),
}).strict();

const mfsException2ReviewFactsSchema = z.object({
  reviewVerified: z.boolean(),
  livingApartWhenReturnFiled: z.boolean(),
  exceptionBasis: z.enum(['domestic_abuse', 'spousal_abandonment', 'none']),
  form8962CertificationMade: z.boolean(),
  priorUseHistoryVerified: z.boolean(),
  priorUseHistory: z.array(exception2PriorUseSchema).max(3),
}).strict();

const marriedPersonsLivingApartException1ReviewFactsSchema = z.object({
  reviewVerified: z.boolean(),
  qualifiesForHeadOfHouseholdUnderMarriedPersonsLivingApartRule: z.boolean(),
}).strict();

const sharedPolicyAmountMonthSchema = z.object({
  month: z.number().int().min(1).max(12),
  enrollmentPremiumCents: unsignedWholeDollarCents,
  applicableSlcspPremiumCents: unsignedWholeDollarCents,
  advancePremiumTaxCreditCents: unsignedWholeDollarCents,
}).strict();

const sharedPolicySituation3AmountMonthSchema = z.object({
  month: z.number().int().min(1).max(12),
  enrollmentPremiumCents: unsignedWholeDollarCents,
  /** Form 1095-A column B can be blank when no APTC was paid; each family's SLCSP is reviewed separately. */
  applicableSlcspPremiumCents: unsignedWholeDollarCents.nullable(),
  advancePremiumTaxCreditCents: unsignedWholeDollarCents,
  otherTaxFamilyApplicableSlcspPremiumCents: unsignedWholeDollarCents,
}).strict();

const sharedPolicyAllocationBaseShape = {
  allocationReference: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  /** For current review, this opaque reference must equal an active report's statementRecordKey. */
  policyGroupReference: z.string().min(1).max(80).regex(/^[A-Za-z0-9_-]+$/),
  firstMonth: z.number().int().min(1).max(12),
  lastMonth: z.number().int().min(1).max(12),
};

const sharedPolicyAllocationSchema = z.union([
  z.object({
    ...sharedPolicyAllocationBaseShape,
    allocationSituation: z.literal('divorced_or_legally_separated_situation_1'),
    allocationBasis: z.literal('agreed'),
    allocationPercentage: z.number().int().min(0).max(100),
    monthlyPolicyAmounts: z.array(sharedPolicyAmountMonthSchema).length(12),
  }).strict(),
  z.object({
    ...sharedPolicyAllocationBaseShape,
    allocationSituation: z.literal('divorced_or_legally_separated_situation_1'),
    allocationBasis: z.literal('equal_split_no_agreement'),
    monthlyPolicyAmounts: z.array(sharedPolicyAmountMonthSchema).length(12),
  }).strict(),
  z.object({
    ...sharedPolicyAllocationBaseShape,
    allocationSituation: z.literal('married_filing_separately_situation_2'),
    allocationBasis: z.literal('required_equal_split_situation_2'),
    monthlyPolicyAmounts: z.array(sharedPolicyAmountMonthSchema).length(12),
  }).strict(),
  z.object({
    ...sharedPolicyAllocationBaseShape,
    allocationSituation: z.literal('two_tax_families_situation_3'),
    allocationBasis: z.literal('proportional_coverage_family_slcsp_situation_3'),
    taxFamilyCountOnPolicy: z.number().int().min(1).max(100),
    monthlyPolicyAmounts: z.array(sharedPolicySituation3AmountMonthSchema).length(12),
  }).strict(),
  z.object({
    ...sharedPolicyAllocationBaseShape,
    allocationSituation: z.literal('two_tax_families_situation_4'),
    allocationBasis: z.literal('agreed'),
    allocationPercentage: z.number().int().min(0).max(100),
    monthlyPolicyAmounts: z.array(sharedPolicyAmountMonthSchema).length(12),
  }).strict(),
  z.object({
    ...sharedPolicyAllocationBaseShape,
    allocationSituation: z.literal('two_tax_families_situation_4'),
    allocationBasis: z.literal('proportional_enrolled_individuals'),
    coveredIndividualsInTaxFamily: z.number().int().min(1).max(99),
    totalEnrolledIndividuals: z.number().int().min(2).max(100),
    monthlyPolicyAmounts: z.array(sharedPolicyAmountMonthSchema).length(12),
  }).strict(),
]);

const premiumTaxCreditFactsSchema = z.object({
  householdModifiedAgiCents: signedWholeDollarCents,
  householdModifiedAgiWorksheetVerified: z.boolean(),
  taxFamilySize: z.number().int().min(1).max(100),
  taxFamilySizeVerified: z.boolean(),
  povertyLineArea: z.enum(['contiguous_us', 'alaska', 'hawaii']),
  povertyLineAreaVerified: z.boolean(),
  applicableTaxpayerEligibilityVerified: z.boolean(),
  applicableTaxpayerEligible: z.boolean(),
  belowPovertyLineEligibilityPath: z.enum([
    'marketplace_estimated_income_at_least_100_percent',
    'lawfully_present_not_medicaid_eligible',
  ]).optional(),
  belowPovertyLineEligibilityVerified: z.boolean().optional(),
  mfsException2ReviewFacts: mfsException2ReviewFactsSchema.optional(),
  marriedPersonsLivingApartException1ReviewFacts: marriedPersonsLivingApartException1ReviewFactsSchema.optional(),
  marketplaceStatementsReconciled: z.boolean(),
  coverageEligibilityAndPremiumPaymentVerified: z.boolean(),
  monthlyAmounts: z.array(ptcMonthSchema).length(12),
  monthlyAmountsVerified: z.boolean(),
  sharedPolicyAllocationPresent: z.boolean(),
  sharedPolicyAllocationFactsVerified: z.boolean().optional(),
  /** Part IV variants are strict and source-bound to active Form 1095-A statement keys below. */
  sharedPolicyAllocations: z.array(sharedPolicyAllocationSchema).max(4).optional(),
  alternativeCalculationForYearOfMarriageElected: z.boolean(),
  healthReimbursementArrangementPresent: z.boolean(),
  selfEmployedHealthInsuranceDeductionClaimed: z.boolean(),
  nonLawfullyPresentCoveredIndividual: z.boolean(),
}).strict().superRefine((facts, context) => {
  facts.monthlyAmounts.forEach((row, index) => {
    if (row.month !== index + 1) {
      context.addIssue({
        code: 'custom',
        path: ['monthlyAmounts', index, 'month'],
        message: 'Reviewed Form 8962 monthly amounts must be ordered January through December without gaps or duplicates.',
      });
    }
  });
});

export const phase6PtcReviewAdjudicationSchema = z.object({
  schemaVersion: z.literal('phase6-ptc-review-adjudication-v1'),
  filingStatus: z.enum([
    'single',
    'married_jointly',
    'married_separately',
    'head_of_household',
    'qualifying_surviving_spouse',
  ]),
  premiumTaxCredit: premiumTaxCreditFactsSchema,
}).strict();

export type Phase6PtcReviewAdjudication = z.infer<typeof phase6PtcReviewAdjudicationSchema>;

export interface Phase6PtcAdjudicationReadinessSummary {
  readonly taxYear: 2025;
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly reviewStatus: 'not_applicable' | 'not_recorded' | 'current' | 'stale' | 'unavailable';
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

export interface Phase6PtcAllocationSourceStatement {
  readonly statementRecordKey: string;
  readonly policyNumberReviewed: boolean;
  readonly monthlyAmounts: readonly {
    readonly month: number;
    readonly columnAEnrollmentPremiumDollars: number | null;
    readonly columnBSLCSPPremiumDollars: number | null;
    readonly columnCAdvancePremiumTaxCreditDollars: number | null;
  }[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Safe source options for the tax-reviewer allocation editor; raw policy and taxpayer identifiers are excluded. */
export function getPhase6PtcAllocationSourceStatements(
  currentClaims: readonly unknown[],
): readonly Phase6PtcAllocationSourceStatement[] {
  const statements: Phase6Form1095AReportedStatementV4[] = [];
  for (const rawClaim of currentClaims) {
    if (!isRecord(rawClaim) || !isRecord(rawClaim.reported_facts)) return [];
    const parsedReport = phase6Form1095AReportedFactsSchema.safeParse(rawClaim.reported_facts.form1095AReportedFacts);
    if (!parsedReport.success || parsedReport.data.schemaVersion !== PHASE6_FORM_1095A_REPORTED_FACTS_VERSION) return [];
    const supersededStatementKeys = new Set(parsedReport.data.statements.flatMap((statement) =>
      statement.supersedesStatementRecordKey === null ? [] : [statement.supersedesStatementRecordKey],
    ));
    const v4Statements = parsedReport.data.statements as readonly Phase6Form1095AReportedStatementV4[];
    statements.push(...v4Statements.filter((statement) =>
      !supersededStatementKeys.has(statement.statementRecordKey) && statement.formStatus !== 'void',
    ));
  }

  return statements.map((statement) => ({
    statementRecordKey: statement.statementRecordKey,
    policyNumberReviewed: statement.partI.policyNumber.status === 'reported'
      && statement.partI.policyNumber.sha256 !== null,
    monthlyAmounts: statement.monthlyAmounts.map((month) => ({
      month: month.month,
      columnAEnrollmentPremiumDollars: month.columnAEnrollmentPremiumDollars,
      columnBSLCSPPremiumDollars: month.columnBSLCSPPremiumDollars,
      columnCAdvancePremiumTaxCreditDollars: month.columnCAdvancePremiumTaxCreditDollars,
    })),
  }));
}

/**
 * Binds each shared-policy Part IV row to one exact active Form 1095-A
 * statementRecordKey and its reported monthly columns. The top-level A/C rows
 * then contain only amounts not removed into those allocation rows. SLCSP
 * column B remains reviewer-derived because same-state, different-state,
 * coverage-family, and allocation rules cannot be inferred from the reported
 * column alone.
 */
export function validatePhase6PtcAdjudicationSourceAmounts(input: {
  readonly adjudication: Phase6PtcReviewAdjudication;
  readonly currentClaims: readonly unknown[];
}): readonly string[] {
  const blockers: string[] = [];
  if (input.currentClaims.length === 0) {
    return ['A current structured Form 1095-A report is required to bind Form 8962 monthly amounts.'];
  }

  const ptcFacts = input.adjudication.premiumTaxCredit;
  const allocations = ptcFacts.sharedPolicyAllocations ?? [];
  if (ptcFacts.sharedPolicyAllocationPresent !== (allocations.length > 0)) {
    blockers.push('The Form 8962 shared-policy indicator must match the presence of Part IV allocation rows.');
  }
  if (allocations.length > 0 && ptcFacts.sharedPolicyAllocationFactsVerified !== true) {
    blockers.push('Shared-policy Form 8962 facts and allocation basis must be independently verified.');
  }

  const activeStatements: Phase6Form1095AReportedStatementV4[] = [];
  for (const [claimIndex, rawClaim] of input.currentClaims.entries()) {
    if (!isRecord(rawClaim) || !isRecord(rawClaim.reported_facts)) {
      blockers.push(`Current Form 1095-A claim ${claimIndex + 1} is malformed and its monthly amounts cannot be bound.`);
      continue;
    }
    const parsedReport = phase6Form1095AReportedFactsSchema.safeParse(rawClaim.reported_facts.form1095AReportedFacts);
    if (!parsedReport.success || parsedReport.data.schemaVersion !== PHASE6_FORM_1095A_REPORTED_FACTS_VERSION) {
      blockers.push(`Current Form 1095-A claim ${claimIndex + 1} is not a valid V4 report and its monthly amounts cannot be bound.`);
      continue;
    }
    const supersededStatementKeys = new Set(parsedReport.data.statements.flatMap((statement) =>
      statement.supersedesStatementRecordKey === null ? [] : [statement.supersedesStatementRecordKey],
    ));
    const v4Statements = parsedReport.data.statements as readonly Phase6Form1095AReportedStatementV4[];
    activeStatements.push(...v4Statements.filter((statement) =>
      !supersededStatementKeys.has(statement.statementRecordKey) && statement.formStatus !== 'void',
    ));
  }
  if (blockers.length > 0) return blockers;
  if (activeStatements.length === 0) {
    return ['No active Form 1095-A statement remains after resolving the current correction and void chains.'];
  }

  const activeStatementsByKey = new Map<string, Phase6Form1095AReportedStatementV4>();
  for (const statement of activeStatements) {
    if (activeStatementsByKey.has(statement.statementRecordKey)) {
      blockers.push('Active Form 1095-A statement references are duplicated across current claims.');
      continue;
    }
    activeStatementsByKey.set(statement.statementRecordKey, statement);
  }

  const reportedTotals = Array.from({ length: 12 }, () => ({ enrollmentDollars: 0n, advanceDollars: 0n }));
  for (const statement of activeStatements) {
    for (const amount of statement.monthlyAmounts) {
      const total = reportedTotals[amount.month - 1];
      if (!total) {
        blockers.push('An active Form 1095-A statement contains a month outside January through December.');
        continue;
      }
      if (amount.columnAEnrollmentPremiumDollars === null || amount.columnCAdvancePremiumTaxCreditDollars === null) {
        blockers.push(`Active Form 1095-A month ${amount.month} has a blank column A or C amount and cannot be reconciled as a numeric Form 8962 total.`);
        continue;
      }
      total.enrollmentDollars += BigInt(amount.columnAEnrollmentPremiumDollars);
      total.advanceDollars += BigInt(amount.columnCAdvancePremiumTaxCreditDollars);
    }
  }

  if (blockers.length > 0) return [...new Set(blockers)];

  const kernelValidation = validatePhase6PtcReviewAdjudication(input.adjudication);
  if (!kernelValidation.success) return kernelValidation.blockers;
  const kernelAllocations = new Map(kernelValidation.premiumTaxCreditReconciliation.sharedPolicyAllocations.map((allocation) => [
    allocation.allocationReference,
    allocation,
  ]));

  const allocationCoverage = new Map<string, Set<number>>();
  const expectedUnallocatedTotals = reportedTotals.map((total) => ({ ...total }));
  for (const allocation of allocations) {
    const statement = activeStatementsByKey.get(allocation.policyGroupReference);
    if (!statement) {
      blockers.push('A shared-policy Form 8962 allocation does not reference an exact active Form 1095-A statement.');
      continue;
    }
    if (statement.partI.policyNumber.status !== 'reported' || statement.partI.policyNumber.sha256 === null) {
      blockers.push('A shared-policy Form 8962 allocation references a Form 1095-A without a reviewed policy-number fingerprint.');
      continue;
    }

    const allocatedMonths = allocationCoverage.get(statement.statementRecordKey) ?? new Set<number>();
    for (const row of allocation.monthlyPolicyAmounts) {
      const sourceMonth = statement.monthlyAmounts[row.month - 1];
      if (!sourceMonth) {
        blockers.push('A shared-policy Form 8962 allocation contains a month outside the active Form 1095-A statement.');
        continue;
      }
      const isWithinAllocationPeriod = row.month >= allocation.firstMonth && row.month <= allocation.lastMonth;
      if (!isWithinAllocationPeriod) {
        if (row.enrollmentPremiumCents !== 0
          || (row.applicableSlcspPremiumCents !== 0
            && !(allocation.allocationSituation === 'two_tax_families_situation_3' && row.applicableSlcspPremiumCents === null))
          || row.advancePremiumTaxCreditCents !== 0
          || ('otherTaxFamilyApplicableSlcspPremiumCents' in row && row.otherTaxFamilyApplicableSlcspPremiumCents !== 0)) {
          blockers.push('A shared-policy Form 8962 allocation contains source amounts outside its declared Part IV period.');
        }
        continue;
      }

      if (allocatedMonths.has(row.month)) {
        blockers.push('Overlapping Part IV allocation rows reference the same Form 1095-A policy month.');
        continue;
      }
      allocatedMonths.add(row.month);

      const isSituation3 = allocation.allocationSituation === 'two_tax_families_situation_3';
      if (sourceMonth.columnAEnrollmentPremiumDollars === null
        || sourceMonth.columnCAdvancePremiumTaxCreditDollars === null
        || (!isSituation3 && sourceMonth.columnBSLCSPPremiumDollars === null)) {
        blockers.push(isSituation3
          ? `Allocated no-APTC Form 1095-A month ${row.month} has a blank column A or C amount and cannot be bound to Form 8962 Part IV.`
          : `Allocated Form 1095-A month ${row.month} has a blank column A, B, or C amount and cannot be bound to Form 8962 Part IV.`);
        continue;
      }

      const sourceEnrollmentCents = BigInt(sourceMonth.columnAEnrollmentPremiumDollars) * 100n;
      const sourceSlcspCents = sourceMonth.columnBSLCSPPremiumDollars === null
        ? null
        : BigInt(sourceMonth.columnBSLCSPPremiumDollars) * 100n;
      const sourceAdvanceCents = BigInt(sourceMonth.columnCAdvancePremiumTaxCreditDollars) * 100n;
      if (BigInt(row.enrollmentPremiumCents) !== sourceEnrollmentCents
        || (sourceSlcspCents === null
          ? !isSituation3 || row.applicableSlcspPremiumCents !== null
          : row.applicableSlcspPremiumCents === null || BigInt(row.applicableSlcspPremiumCents) !== sourceSlcspCents)
        || BigInt(row.advancePremiumTaxCreditCents) !== sourceAdvanceCents) {
        blockers.push(isSituation3
          ? `Form 8962 Situation 3 month ${row.month} does not match the referenced Form 1095-A columns A and C or preserves a reported column B incorrectly.`
          : `Form 8962 shared-policy allocation month ${row.month} does not match the referenced Form 1095-A columns A, B, and C.`);
      }

      const unallocated = expectedUnallocatedTotals[row.month - 1];
      if (!unallocated) continue;
      const kernelAllocation = kernelAllocations.get(allocation.allocationReference);
      const kernelMonth = kernelAllocation?.monthlyAmounts[row.month - 1];
      if (!kernelMonth) {
        blockers.push('A shared-policy allocation could not be resolved by the 2025 Form 8962 calculation kernel.');
        continue;
      }
      if (kernelMonth.allocatedEnrollmentPremiumCents !== null) {
        unallocated.enrollmentDollars -= BigInt(sourceMonth.columnAEnrollmentPremiumDollars);
      }
      if (kernelMonth.allocatedAdvancePremiumTaxCreditCents !== null) {
        unallocated.advanceDollars -= BigInt(sourceMonth.columnCAdvancePremiumTaxCreditDollars);
      }
      if (unallocated.enrollmentDollars < 0n || unallocated.advanceDollars < 0n) {
        blockers.push(`Form 1095-A source totals for month ${row.month} are double-allocated across Form 8962 Part IV rows.`);
      }
    }
    allocationCoverage.set(statement.statementRecordKey, allocatedMonths);
  }

  if (blockers.length > 0) return [...new Set(blockers)];

  ptcFacts.monthlyAmounts.forEach((row, index) => {
    const reported = reportedTotals[index];
    const expected = expectedUnallocatedTotals[index];
    if (!reported || !expected) return;
    const enrollmentCents = expected.enrollmentDollars * 100n;
    const advanceCents = expected.advanceDollars * 100n;
    if (enrollmentCents < 0n || advanceCents < 0n
      || enrollmentCents > BigInt(Number.MAX_SAFE_INTEGER)
      || advanceCents > BigInt(Number.MAX_SAFE_INTEGER)) {
      blockers.push(`Unallocated Form 1095-A source amounts for month ${index + 1} exceed the supported safe integer-cent range.`);
      return;
    }
    if (BigInt(row.enrollmentPremiumCents) !== enrollmentCents) {
      blockers.push(`Form 8962 month ${index + 1} unallocated enrollment premiums do not match active Form 1095-A column A amounts after Part IV allocations.`);
    }
    if (BigInt(row.advancePremiumTaxCreditCents) !== advanceCents) {
      blockers.push(`Form 8962 month ${index + 1} unallocated advance payments do not match active Form 1095-A column C amounts after Part IV allocations.`);
    }
  });

  return [...new Set(blockers)];
}

/**
 * Uses the same Form 8962 kernel that will later consume the persisted review
 * row. It discards all calculated outputs and grants no return calculation
 * permission; this only rejects reviewer payloads the rule kernel cannot run.
 */
export function validatePhase6PtcReviewAdjudication(value: unknown): {
  readonly success: true;
  readonly data: Phase6PtcReviewAdjudication;
  readonly premiumTaxCreditFacts: FederalPremiumTaxCreditInput;
  readonly premiumTaxCreditReconciliation: NonNullable<ReturnType<typeof calculateFederalCreditAccuracy>['premiumTaxCreditReconciliation']>;
} | {
  readonly success: false;
  readonly blockers: readonly string[];
} {
  const parsed = phase6PtcReviewAdjudicationSchema.safeParse(value);
  if (!parsed.success) {
    return {
      success: false,
      blockers: parsed.error.issues.map((issue) => `${issue.path.join('.') || 'adjudication'}: ${issue.message}`),
    };
  }

  const premiumTaxCreditFacts = parsed.data.premiumTaxCredit as unknown as FederalPremiumTaxCreditInput;
  const result = calculateFederalCreditAccuracy({
    taxYear: 2025,
    filingStatus: parsed.data.filingStatus as FederalCreditFilingStatus,
    incomeTaxAvailableForPhase6CreditsCents: 0,
    creditLimitWorksheetFactsVerified: true,
    federalCreditClaimInventoryVerified: true,
    form1040AgiCents: 0,
    form1040AgiLineVerified: true,
    otherFederalTaxesCents: 0,
    withholdingCents: 0,
    estimatedTaxPaymentsCents: 0,
    premiumTaxCredit: premiumTaxCreditFacts,
  });
  if (!result.premiumTaxCreditReconciliation) {
    const ptc = result.creditLedger.find((line) => line.creditId === 'premium-tax-credit');
    return {
      success: false,
      blockers: [ptc?.reason ?? 'The reviewed Form 8962 facts did not pass the 2025 calculation contract.', ...result.blockers],
    };
  }

  return {
    success: true,
    data: parsed.data,
    premiumTaxCreditFacts,
    premiumTaxCreditReconciliation: result.premiumTaxCreditReconciliation,
  };
}
