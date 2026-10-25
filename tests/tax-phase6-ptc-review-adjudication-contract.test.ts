import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import {
  phase6PtcReviewAdjudicationSchema,
  validatePhase6PtcAdjudicationSourceAmounts,
  validatePhase6PtcReviewAdjudication,
  type Phase6PtcReviewAdjudication,
} from '@/engines/tax/accuracy/phase6-ptc-review-adjudication-contract';
import {
  blankPtcStatement,
  buildPhase6PtcReportedFacts,
} from '@/features/dashboard/services/phase6-ptc-intake-adapter';
import { PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS } from './fixtures/phase6-2025-independent-golden-locks';
import {
  isCurrentPhase6PtcAdjudication,
  phase6PtcAdjudicationDigest,
} from '@/services/tax-engine/persisted-phase6-ptc-adjudication-service';

function goldenAdjudication(): Phase6PtcReviewAdjudication {
  const golden = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
    ({ id }) => id === 'PH6-GOLD-PTC-2025-ABOVE-400-PERCENT-NET-CREDIT-001',
  );
  expect(golden).toBeDefined();
  return phase6PtcReviewAdjudicationSchema.parse({
    schemaVersion: 'phase6-ptc-review-adjudication-v1',
    filingStatus: golden!.input.filingStatus,
    premiumTaxCredit: golden!.input.premiumTaxCredit!,
  });
}

function sourceAmountAdjudication(enrollmentPremiumCents = 0, advancePremiumTaxCreditCents = 0): Phase6PtcReviewAdjudication {
  const adjudication = goldenAdjudication();
  return {
    ...adjudication,
    premiumTaxCredit: {
      ...adjudication.premiumTaxCredit!,
      monthlyAmounts: adjudication.premiumTaxCredit!.monthlyAmounts.map((row) => ({
        ...row,
        enrollmentPremiumCents,
        applicableSlcspPremiumCents: 0,
        advancePremiumTaxCreditCents,
      })),
    },
  };
}

function withMonthlyStatementAmounts(
  statement: ReturnType<typeof blankPtcStatement>,
  amounts: { readonly columnA: number; readonly columnB: number; readonly columnC: number },
) {
  return {
    ...statement,
    monthlyAmounts: statement.monthlyAmounts.map((row) => ({
      ...row,
      columnAEnrollmentPremiumDollars: String(amounts.columnA),
      columnBSLCSPPremiumDollars: String(amounts.columnB),
      columnCAdvancePremiumTaxCreditDollars: String(amounts.columnC),
    })),
    annualTotals: {
      columnAEnrollmentPremiumDollars: String(amounts.columnA * 12),
      columnBSLCSPPremiumDollars: String(amounts.columnB * 12),
      columnCAdvancePremiumTaxCreditDollars: String(amounts.columnC * 12),
    },
  };
}

function withReportedPolicyNumber(statement: ReturnType<typeof blankPtcStatement>, policyNumber: string) {
  return {
    ...statement,
    partI: {
      ...statement.partI,
      policyNumber: { status: 'reported' as const, value: policyNumber, sha256: null },
    },
  };
}

function sharedPolicyAdjudication(statementRecordKey: string): Phase6PtcReviewAdjudication {
  const shared = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
    ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-4-001',
  );
  expect(shared).toBeDefined();
  const parsed = phase6PtcReviewAdjudicationSchema.parse({
    schemaVersion: 'phase6-ptc-review-adjudication-v1',
    filingStatus: shared!.input.filingStatus,
    premiumTaxCredit: shared!.input.premiumTaxCredit,
  });
  const allocation = parsed.premiumTaxCredit.sharedPolicyAllocations?.[0];
  if (!allocation
    || allocation.allocationSituation !== 'two_tax_families_situation_4'
    || allocation.allocationBasis !== 'agreed') {
    throw new Error('The independent Situation 4 golden allocation is required for the source-binding fixture.');
  }
  return {
    ...parsed,
    premiumTaxCredit: {
      ...parsed.premiumTaxCredit,
      monthlyAmounts: parsed.premiumTaxCredit.monthlyAmounts.map((row) => ({
        ...row,
        enrollmentPremiumCents: 20_000,
        advancePremiumTaxCreditCents: 5_000,
      })),
      sharedPolicyAllocations: [{
        ...allocation,
        policyGroupReference: statementRecordKey,
        monthlyPolicyAmounts: Array.from({ length: 12 }, (_, index) => ({
          month: index + 1,
          enrollmentPremiumCents: 10_000,
          applicableSlcspPremiumCents: 12_000,
          advancePremiumTaxCreditCents: 8_000,
        })),
      }],
    },
  };
}

function sharedPolicySituation3Adjudication(statementRecordKey: string): Phase6PtcReviewAdjudication {
  const shared = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
    ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-3-NO-APTC-001',
  );
  expect(shared).toBeDefined();
  const parsed = phase6PtcReviewAdjudicationSchema.parse({
    schemaVersion: 'phase6-ptc-review-adjudication-v1',
    filingStatus: shared!.input.filingStatus,
    premiumTaxCredit: shared!.input.premiumTaxCredit,
  });
  const allocation = parsed.premiumTaxCredit.sharedPolicyAllocations?.[0];
  if (!allocation || allocation.allocationSituation !== 'two_tax_families_situation_3') {
    throw new Error('The independent Situation 3 golden allocation is required for the source-binding fixture.');
  }
  return {
    ...parsed,
    premiumTaxCredit: {
      ...parsed.premiumTaxCredit,
      sharedPolicyAllocations: [{
        ...allocation,
        policyGroupReference: statementRecordKey,
        monthlyPolicyAmounts: allocation.monthlyPolicyAmounts.map((month) => ({
          ...month,
          applicableSlcspPremiumCents: null,
        })),
      }],
    },
  };
}

describe('Phase 6 PTC tax-review adjudication contract', () => {
  it('accepts a complete reviewed fact package only when the Form 8962 kernel accepts it', () => {
    const result = validatePhase6PtcReviewAdjudication(goldenAdjudication());

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.schemaVersion).toBe('phase6-ptc-review-adjudication-v1');
    expect(result.premiumTaxCreditFacts.monthlyAmounts).toHaveLength(12);
  });

  it('rejects an out-of-order monthly amount set before it can reach the engine', () => {
    const adjudication = goldenAdjudication();
    const premiumTaxCredit = adjudication.premiumTaxCredit!;
    const result = validatePhase6PtcReviewAdjudication({
      ...adjudication,
      premiumTaxCredit: {
        ...premiumTaxCredit,
        monthlyAmounts: premiumTaxCredit.monthlyAmounts.map((row, index) => ({
          ...row,
          month: index === 0 ? 2 : row.month,
        })),
      },
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.blockers.some((blocker) => blocker.includes('ordered January through December'))).toBe(true);
  });

  it('rejects unverified statement reconciliation and malformed shared-policy facts through the kernel', () => {
    const adjudication = goldenAdjudication();
    const premiumTaxCredit = adjudication.premiumTaxCredit!;
    const unverified = validatePhase6PtcReviewAdjudication({
      ...adjudication,
      premiumTaxCredit: { ...premiumTaxCredit, marketplaceStatementsReconciled: false },
    });
    expect(unverified.success).toBe(false);
    if (!unverified.success) {
      expect(unverified.blockers.join(' ')).toContain('must be reconciled');
    }

    const shared = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-3-NO-APTC-001',
    );
    expect(shared).toBeDefined();
    const malformedAllocation = validatePhase6PtcReviewAdjudication({
      schemaVersion: 'phase6-ptc-review-adjudication-v1',
      filingStatus: shared!.input.filingStatus,
      premiumTaxCredit: {
        ...shared!.input.premiumTaxCredit,
        sharedPolicyAllocations: shared!.input.premiumTaxCredit!.sharedPolicyAllocations!.map((allocation) => ({
          ...allocation,
          taxFamilyCountOnPolicy: 3,
        })),
      },
    });
    expect(malformedAllocation.success).toBe(false);
    if (!malformedAllocation.success) {
      expect(malformedAllocation.blockers.join(' ')).toContain('exactly two tax families');
    }
  });

  it('rejects unknown adjudication fields rather than letting them become tax facts', () => {
    const result = validatePhase6PtcReviewAdjudication({
      ...goldenAdjudication(),
      amountFromTaxpayer: 999,
    });

    expect(result.success).toBe(false);

    const shared = PHASE6_2025_INDEPENDENT_GOLDEN_LOCKS.find(
      ({ id }) => id === 'PH6-GOLD-PTC-2025-SHARED-POLICY-SITUATION-4-001',
    );
    expect(shared).toBeDefined();
    const allocationWithRawIdentifier = phase6PtcReviewAdjudicationSchema.safeParse({
      schemaVersion: 'phase6-ptc-review-adjudication-v1',
      filingStatus: shared!.input.filingStatus,
      premiumTaxCredit: {
        ...shared!.input.premiumTaxCredit,
        sharedPolicyAllocations: shared!.input.premiumTaxCredit!.sharedPolicyAllocations!.map((allocation) => ({
          ...allocation,
          rawPolicyNumber: 'do-not-persist-this',
        })),
      },
    });
    expect(allocationWithRawIdentifier.success).toBe(false);
  });

  it('requires whole-dollar Form 8962 amounts while the internal representation stays in cents', () => {
    const adjudication = goldenAdjudication();
    const premiumTaxCredit = adjudication.premiumTaxCredit!;
    expect(phase6PtcReviewAdjudicationSchema.safeParse({
      ...adjudication,
      premiumTaxCredit: { ...premiumTaxCredit, householdModifiedAgiCents: premiumTaxCredit.householdModifiedAgiCents + 1 },
    }).success).toBe(false);
    expect(phase6PtcReviewAdjudicationSchema.safeParse({
      ...adjudication,
      premiumTaxCredit: {
        ...premiumTaxCredit,
        monthlyAmounts: premiumTaxCredit.monthlyAmounts.map((row, index) => index === 0
          ? { ...row, applicableSlcspPremiumCents: row.applicableSlcspPremiumCents + 1 }
          : row),
      },
    }).success).toBe(false);
  });

  it('binds monthly enrollment premiums and APTC to all current Form 1095-A statements', async () => {
    const first = withMonthlyStatementAmounts(blankPtcStatement('source-one', 'chain-one'), {
      columnA: 100,
      columnB: 120,
      columnC: 80,
    });
    const second = withMonthlyStatementAmounts(blankPtcStatement('source-two', 'chain-two'), {
      columnA: 200,
      columnB: 140,
      columnC: 50,
    });
    const report = await buildPhase6PtcReportedFacts([first, second]);
    const currentClaims = [{ reported_facts: { form1095AReportedFacts: report } }];
    const adjudication = sourceAmountAdjudication(30_000, 13_000);

    expect(validatePhase6PtcAdjudicationSourceAmounts({ adjudication, currentClaims })).toEqual([]);
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: sourceAmountAdjudication(30_100, 13_000),
      currentClaims,
    })).toContain('Form 8962 month 1 unallocated enrollment premiums do not match active Form 1095-A column A amounts after Part IV allocations.');
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: sourceAmountAdjudication(30_000, 12_900),
      currentClaims,
    })).toContain('Form 8962 month 1 unallocated advance payments do not match active Form 1095-A column C amounts after Part IV allocations.');
  });

  it('uses the latest corrected statement and source-binds shared-policy rows by active statement key', async () => {
    const original = {
      ...withMonthlyStatementAmounts(blankPtcStatement('original', 'corrected-chain'), {
        columnA: 100,
        columnB: 120,
        columnC: 80,
      }),
      formStatus: 'original' as const,
      supersedesDraftId: null,
    };
    const corrected = {
      ...withMonthlyStatementAmounts(blankPtcStatement('corrected', 'corrected-chain'), {
        columnA: 200,
        columnB: 220,
        columnC: 90,
      }),
      formStatus: 'corrected' as const,
      supersedesDraftId: 'original',
    };
    const report = await buildPhase6PtcReportedFacts([original, corrected]);
    const currentClaims = [{ reported_facts: { form1095AReportedFacts: report } }];
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: sourceAmountAdjudication(20_000, 9_000),
      currentClaims,
    })).toEqual([]);

    const sharedStatement = withReportedPolicyNumber(
      withMonthlyStatementAmounts(blankPtcStatement('shared-policy', 'shared-policy-chain'), {
        columnA: 100,
        columnB: 120,
        columnC: 80,
      }),
      'POLICY-2025-A',
    );
    const unallocatedStatement = withMonthlyStatementAmounts(blankPtcStatement('unallocated-policy', 'unallocated-policy-chain'), {
      columnA: 200,
      columnB: 140,
      columnC: 50,
    });
    const sharedReport = await buildPhase6PtcReportedFacts([sharedStatement, unallocatedStatement]);
    const sharedStatementRecordKey = sharedReport.statements[0]!.statementRecordKey;
    const sharedCurrentClaims = [{ reported_facts: { form1095AReportedFacts: sharedReport } }];
    const shared = sharedPolicyAdjudication(sharedStatementRecordKey);

    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: shared,
      currentClaims: sharedCurrentClaims,
    })).toEqual([]);

    const mismatchedPolicyAmount = {
      ...shared,
      premiumTaxCredit: {
        ...shared.premiumTaxCredit,
        sharedPolicyAllocations: shared.premiumTaxCredit.sharedPolicyAllocations!.map((allocation) => ({
          ...allocation,
          monthlyPolicyAmounts: allocation.monthlyPolicyAmounts.map((row, index) => index === 0
            ? { ...row, enrollmentPremiumCents: row.enrollmentPremiumCents + 100 }
            : row),
        })),
      },
    } as unknown as Phase6PtcReviewAdjudication;
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: mismatchedPolicyAmount,
      currentClaims: sharedCurrentClaims,
    })).toContain('Form 8962 shared-policy allocation month 1 does not match the referenced Form 1095-A columns A, B, and C.');

    const wrongStatementReference: Phase6PtcReviewAdjudication = {
      ...shared,
      premiumTaxCredit: {
        ...shared.premiumTaxCredit,
        sharedPolicyAllocations: shared.premiumTaxCredit.sharedPolicyAllocations!.map((allocation) => ({
          ...allocation,
          policyGroupReference: '00000000-0000-4000-8000-000000000000',
        })),
      },
    };
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: wrongStatementReference,
      currentClaims: sharedCurrentClaims,
    })).toContain('A shared-policy Form 8962 allocation does not reference an exact active Form 1095-A statement.');

    const missingPolicyNumberStatement = {
      ...sharedStatement,
      partI: {
        ...sharedStatement.partI,
        policyNumber: { status: 'not_reviewed' as const, value: '', sha256: null },
      },
    };
    const missingPolicyNumberReport = await buildPhase6PtcReportedFacts([missingPolicyNumberStatement]);
    const missingPolicyNumberAdjudication = sharedPolicyAdjudication(missingPolicyNumberReport.statements[0]!.statementRecordKey);
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: missingPolicyNumberAdjudication,
      currentClaims: [{ reported_facts: { form1095AReportedFacts: missingPolicyNumberReport } }],
    })).toContain('A shared-policy Form 8962 allocation references a Form 1095-A without a reviewed policy-number fingerprint.');

    const duplicatedBaseAmount: Phase6PtcReviewAdjudication = {
      ...shared,
      premiumTaxCredit: {
        ...shared.premiumTaxCredit,
        monthlyAmounts: shared.premiumTaxCredit.monthlyAmounts.map((row, index) => index === 0
          ? { ...row, enrollmentPremiumCents: row.enrollmentPremiumCents + 10_000 }
          : row),
      },
    };
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication: duplicatedBaseAmount,
      currentClaims: sharedCurrentClaims,
    })).toContain('Form 8962 month 1 unallocated enrollment premiums do not match active Form 1095-A column A amounts after Part IV allocations.');
  });

  it('accepts a no-APTC Situation 3 source with blank Form 1095-A column B without converting it to zero', async () => {
    const statementWithBlankB = {
      ...withReportedPolicyNumber(blankPtcStatement('situation-3-blank-b', 'situation-3-blank-b-chain'), 'S3POLICY'),
      monthlyAmounts: blankPtcStatement().monthlyAmounts.map((row) => ({
        ...row,
        columnAEnrollmentPremiumDollars: '1200',
        columnBSLCSPPremiumDollars: '',
        columnCAdvancePremiumTaxCreditDollars: '0',
      })),
      annualTotals: {
        columnAEnrollmentPremiumDollars: '14400',
        columnBSLCSPPremiumDollars: '',
        columnCAdvancePremiumTaxCreditDollars: '0',
      },
    };
    const report = await buildPhase6PtcReportedFacts([statementWithBlankB]);
    const statement = report.statements[0];
    expect(statement?.monthlyAmounts[0]?.columnBSLCSPPremiumDollars).toBeNull();
    const adjudication = sharedPolicySituation3Adjudication(statement!.statementRecordKey);

    expect(validatePhase6PtcReviewAdjudication(adjudication).success).toBe(true);
    expect(validatePhase6PtcAdjudicationSourceAmounts({
      adjudication,
      currentClaims: [{ reported_facts: { form1095AReportedFacts: report } }],
    })).toEqual([]);
    const validation = validatePhase6PtcReviewAdjudication(adjudication);
    if (validation.success) {
      expect(validation.premiumTaxCreditReconciliation.sharedPolicyAllocations[0]?.monthlyAmounts[0]?.sourceApplicableSlcspPremiumCents).toBeNull();
    }
  });

  it('marks an adjudication current only while its reviewer, report digest, payload hash, and source-bound amounts still match', async () => {
    const report = await buildPhase6PtcReportedFacts([
      withMonthlyStatementAmounts(blankPtcStatement('current-source', 'current-chain'), {
        columnA: 300,
        columnB: 0,
        columnC: 130,
      }),
    ]);
    const currentClaims = [{ reported_facts: { form1095AReportedFacts: report } }];
    const adjudication = sourceAmountAdjudication(30_000, 13_000);
    const row = {
      tax_year: 2025,
      source_review_digest: 'a'.repeat(64),
      adjudicated_facts: adjudication,
      adjudicated_facts_sha256: phase6PtcAdjudicationDigest(adjudication),
      reviewer_role: 'tax-reviewer',
      reviewed_by: 'independent-reviewer',
    };

    expect(isCurrentPhase6PtcAdjudication({
      row,
      sourceReviewDigest: 'a'.repeat(64),
      currentClaims,
      ownerUserId: 'taxpayer',
    })).toBe(true);
    expect(isCurrentPhase6PtcAdjudication({
      row: { ...row, source_review_digest: 'b'.repeat(64) },
      sourceReviewDigest: 'a'.repeat(64),
      currentClaims,
      ownerUserId: 'taxpayer',
    })).toBe(false);
    expect(isCurrentPhase6PtcAdjudication({
      row: { ...row, reviewed_by: 'taxpayer' },
      sourceReviewDigest: 'a'.repeat(64),
      currentClaims,
      ownerUserId: 'taxpayer',
    })).toBe(false);
    expect(isCurrentPhase6PtcAdjudication({
      row: { ...row, adjudicated_facts_sha256: 'c'.repeat(64) },
      sourceReviewDigest: 'a'.repeat(64),
      currentClaims,
      ownerUserId: 'taxpayer',
    })).toBe(false);
    expect(isCurrentPhase6PtcAdjudication({
      row: {
        ...row,
        adjudicated_facts: sourceAmountAdjudication(30_100, 13_000),
        adjudicated_facts_sha256: phase6PtcAdjudicationDigest(sourceAmountAdjudication(30_100, 13_000)),
      },
      sourceReviewDigest: 'a'.repeat(64),
      currentClaims,
      ownerUserId: 'taxpayer',
    })).toBe(false);
  });
});
