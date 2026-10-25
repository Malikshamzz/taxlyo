import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { assessFederalReturnReadiness } from '@/engines/tax/accuracy/federal-return-readiness';
import { assessPhase6DependentFactsReadiness } from '@/engines/tax/accuracy/phase6-dependent-facts-readiness';
import { FEDERAL_FAMILY_GOLDEN_SCENARIOS } from '@/engines/tax/accuracy/family-scenarios';
import { resolveFederalFamilyStatus } from '@/engines/tax/accuracy/family-status';
import { assessPersistedPhase2Form8919Coverage } from '@/engines/tax/accuracy/phase2-form8919-coverage';
import { validatePersisted1099CorrectionGraph } from '@/services/tax-engine/persisted-1099-correction-review';
import { resolveDashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';
import type { Phase345PersistedFactReview } from '@/services/tax-engine/persisted-phase345-review-service';

const emptyReview: Phase345PersistedFactReview = {
  contractVersion: 'persisted-federal-phase345-review-v1',
  taxYear: 2025,
  loadStatus: 'loaded',
  calculationStatus: 'needs_review',
  calculationPermitted: false,
  recordCounts: {
    phase3: {
      businesses: 0, forms1099: 0, receiptReconciliations: 0, expenses: 0,
      vehicles: 0, homeOffices: 0, capitalAssets: 0,
    },
    phase4: {
      iraContributions: 0, hsaContributions: 0, studentLoanInterest: 0,
      selfEmployedInsurance: 0, selfEmployedRetirement: 0, educatorExpenses: 0,
      otherAdjustments: 0,
    },
    phase5: {
      medicalExpenses: 0, saltFacts: 0, mortgageInterest: 0,
      charitableContributions: 0, casualtyLosses: 0, investmentInterest: 0,
      otherItemizedDeductions: 0, returnFacts: 0,
    },
  },
  dataQualityBlockers: [],
  releaseBlockers: [],
};

const noPhase6IndependentReviews = {
  loadStatus: 'loaded' as const,
  currentStructuredClaimCount: 0,
  requiredComparisonCount: 0,
  currentComparisonCount: 0,
  pendingComparisonCount: 0,
  currentMatchCount: 0,
  currentConflictCount: 0,
  currentUnreconciledCount: 0,
  calculationPermitted: false as const,
  verifiedFactCount: 0 as const,
  blockers: [],
};
const noPhase2W2IndependentReviews = {
  loadStatus: 'loaded' as const,
  linkedW2SourceCount: 0,
  currentComparisonCount: 0,
  currentMatchCount: 0,
  currentConflictCount: 0,
  currentUnreconciledCount: 0,
  staleComparisonCount: 0,
  calculationPermitted: false as const,
  verifiedFactCount: 0 as const,
  blockers: [],
};
const noPhase1IndependentReviews = {
  loadStatus: 'loaded' as const,
  currentHouseholdMemberCount: 0,
  linkedHouseholdSourceCount: 0,
  currentComparisonCount: 0,
  currentMatchCount: 0,
  currentConflictCount: 0,
  currentUnreconciledCount: 0,
  staleComparisonCount: 0,
  calculationPermitted: false as const,
  verifiedFactCount: 0 as const,
  blockers: [],
};

const federalReturnRoute = readFileSync(
  path.resolve(__dirname, '../src/app/api/tax-accuracy/federal-return/route.ts'),
  'utf8',
);
const federalReadinessService = readFileSync(
  path.resolve(__dirname, '../src/services/tax-engine/persisted-federal-return-readiness-service.ts'),
  'utf8',
);
const dashboardPage = readFileSync(
  path.resolve(__dirname, '../src/app/(dashboard)/dashboard/page.tsx'),
  'utf8',
);
const dashboardReadinessComponent = readFileSync(
  path.resolve(__dirname, '../src/features/dashboard/components/federal-return-readiness.tsx'),
  'utf8',
);
const form8919CoverageContract = readFileSync(
  path.resolve(__dirname, '../src/engines/tax/accuracy/phase2-form8919-coverage.ts'),
  'utf8',
);

function persistedForm8919Row(
  recipient: 'primary' | 'spouse',
  filingStatus: 'filed' | 'not_filed',
  employers: readonly Record<string, unknown>[] = [],
  taxYear = 2025,
): Record<string, unknown> {
  return {
    tax_profile_id: 'profile-1',
    tax_year: taxYear,
    recipient,
    filing_status: filingStatus,
    data_source: 'user_entered',
    employers,
  };
}

const validForm8919Employer = {
  formPage: 1,
  lineNumber: 1,
  firmName: 'Example firm',
  federalIdentificationNumber: '12-3456789',
  reasonCode: 'H',
  received1099MiscOrNec: true,
  wagesWithoutFicaWithholdingCents: 100_000,
};

function familyFactsForScenario(scenarioId: string) {
  const scenario = FEDERAL_FAMILY_GOLDEN_SCENARIOS.find((entry) => entry.id === scenarioId);
  if (!scenario) throw new Error(`Missing family scenario ${scenarioId}`);
  return scenario.facts;
}

describe('TAOS federal return readiness', () => {
  it('keeps return-level tax, refund, and balance outputs null while any phase is unreleased', () => {
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase2W2IndependentSourceReview: noPhase2W2IndependentReviews,
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
      sourceArtifactLoadStatus: 'loaded',
      sourceArtifactCount: 2,
    });

    expect(result).toMatchObject({
      contractVersion: 'federal-return-readiness-v8',
      status: 'unsupported',
      calculationPermitted: false,
      outputs: {
        federalTaxLiabilityCents: null,
        refundCents: null,
        balanceDueCents: null,
      },
    });
    expect(result.phases).toHaveLength(6);
    expect(result.form1040LineInventory).toMatchObject({
      taxYear: 2025,
      status: 'not_released',
      calculationPermitted: false,
      lineCount: 57,
      unreconciledLineCount: 57,
    });
    expect(result.form1040DependencyGraph).toMatchObject({
      taxYear: 2025,
      status: 'not_released',
      calculationPermitted: false,
      cyclicLineIds: [],
      missingLineDependencyReferences: [],
    });
    expect(result.form1040DependencyGraph.topologicalLineOrder).toHaveLength(57);
    expect(result.phases.slice(2, 5).map((phase) => phase.status)).toEqual([
      'unsupported',
      'unsupported',
      'unsupported',
    ]);
    expect(result.phases[5].status).toBe('needs_review');
    expect(result.phases[5].blockers).toContain(
      'No persisted Phase 6 credit facts or complete credit-claim inventory exists for this tax profile.',
    );
    expect(result.phases[5].blockers).toContain(
      'Phase 6 remains under review: independent locks cover only selected 2025 worksheet cases; full credit-family coverage and Form 1040 credit-limit reconciliation are not complete.',
    );
    expect(result.sourceEvidence).toEqual({
      loadStatus: 'loaded',
      linkedArtifactCount: 2,
      reviewStatus: 'uploaded_needs_review',
      verifiedFactCount: 0,
    });
    expect(result.phase6IndependentSourceReview).toMatchObject({
      currentComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(result.phase1IndependentSourceReview).toMatchObject({
      currentComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(result.phase2W2IndependentSourceReview).toMatchObject({
      currentComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(result.phase6DependentFactsReadiness).toMatchObject({
      status: 'unavailable',
      calculationPermitted: false,
      independentlyReviewedDependentCount: 0,
    });
    expect(result.phases[5].blockers).toContain(
      'Phase 1 dependent facts and resolver results are unavailable; no Phase 6 dependent credit input was composed.',
    );
    expect(result.phase6PtcAdjudicationReview).toMatchObject({
      reviewStatus: 'unavailable',
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });

  it('keeps a current Form 8962 reviewer record as evidence only until the complete Form 1040 path is released', () => {
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase2W2IndependentSourceReview: noPhase2W2IndependentReviews,
      phase6FactCount: 1,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
      phase6PtcAdjudicationReview: {
        taxYear: 2025,
        loadStatus: 'loaded',
        reviewStatus: 'current',
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: ['The current 2025 Form 8962 adjudication is reviewer evidence only and is not released into Form 1040 calculation lines.'],
      },
    });

    expect(result.phase6PtcAdjudicationReview).toMatchObject({
      reviewStatus: 'current',
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(result.phases[5].blockers).toContain(
      'The 2025 Form 8962 review facts are not integrated with complete Form 1040 credit-limit, tax, and payment worksheets; no PTC amount is calculated or released.',
    );
    expect(result.phases[5].blockers).toContain(
      'Other Phase 6 credit families remain unsupported until their forms and source evidence are implemented.',
    );
    expect(result.calculationPermitted).toBe(false);
    expect(result.outputs).toEqual({
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
  });

  it('does not treat an empty household roster as proof that no dependent credit is available', () => {
    const facts = familyFactsForScenario('FED-FAM-001');
    const readiness = assessPhase6DependentFactsReadiness(facts, resolveFederalFamilyStatus(facts));

    expect(readiness).toMatchObject({
      taxYear: facts.taxYear,
      status: 'needs_review',
      reportedDependentCount: 0,
      resolverResultCount: 0,
      unmatchedDependentCount: 0,
      oneToOneMemberMapping: true,
      independentlyReviewedDependentCount: 0,
      calculationPermitted: false,
    });
    expect(readiness.blockers).toContain(
      'An empty Phase 1 household roster does not establish that no qualifying dependent or dependent-credit claim exists.',
    );
  });

  it('summarizes resolver classifications without turning them into reviewed Phase 6 claims or exposing member IDs', () => {
    const facts = familyFactsForScenario('FED-FAM-006');
    const resolution = resolveFederalFamilyStatus(facts);
    const readiness = assessPhase6DependentFactsReadiness(facts, resolution);

    expect(resolution.dependents[0]?.classification).toBe('qualifying_child');
    expect(readiness).toMatchObject({
      status: 'needs_review',
      familyResolutionStatus: 'resolved',
      reportedDependentCount: 1,
      resolverResultCount: 1,
      resolverQualifyingChildCount: 1,
      resolverQualifyingRelativeCount: 0,
      resolverNeedsReviewCount: 0,
      unmatchedDependentCount: 0,
      oneToOneMemberMapping: true,
      independentlyReviewedDependentCount: 0,
      calculationPermitted: false,
    });
    expect(readiness.blockers).toContain(
      'Phase 1 resolver classifications and source comparisons are not an independent Phase 6 dependent-credit adjudication.',
    );
    expect(JSON.stringify(readiness)).not.toContain(facts.dependents[0]!.id);
  });

  it('fails closed when Phase 1 profile members do not map one-to-one to resolver results', () => {
    const facts = familyFactsForScenario('FED-FAM-006');
    const resolution = resolveFederalFamilyStatus(facts);
    const mismatchedResolution = {
      ...resolution,
      dependents: resolution.dependents.map((dependent) => ({
        ...dependent,
        dependentId: 'unmatched-member-id',
      })),
    };
    const readiness = assessPhase6DependentFactsReadiness(facts, mismatchedResolution);

    expect(readiness).toMatchObject({
      status: 'unsupported',
      unmatchedDependentCount: 1,
      oneToOneMemberMapping: false,
      calculationPermitted: false,
    });
    expect(readiness.blockers).toContain(
      'Phase 1 dependent facts and resolver results do not form a one-to-one member mapping; no Phase 6 dependent fact may be composed.',
    );
    expect(JSON.stringify(readiness)).not.toContain('unmatched-member-id');
  });

  it('counts duplicate dependent IDs as an ambiguous mapping even when both sides have the same number of rows', () => {
    const facts = familyFactsForScenario('FED-FAM-006');
    const resolution = resolveFederalFamilyStatus(facts);
    const firstFact = facts.dependents[0]!;
    const firstResult = resolution.dependents[0]!;
    const duplicateFacts = { ...facts, dependents: [firstFact, { ...firstFact }] };
    const duplicateResolution = { ...resolution, dependents: [firstResult, { ...firstResult }] };
    const readiness = assessPhase6DependentFactsReadiness(duplicateFacts, duplicateResolution);

    expect(readiness).toMatchObject({
      reportedDependentCount: 2,
      resolverResultCount: 2,
      unmatchedDependentCount: 2,
      oneToOneMemberMapping: false,
      status: 'unsupported',
      calculationPermitted: false,
    });
  });

  it('surfaces only persisted COGS arithmetic reconciliation counts and keeps the Phase 3 result unreleased', () => {
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase3ReceiptIndependentSourceReview: {
        loadStatus: 'loaded',
        linkedReceiptSourceCount: 1,
        currentComparisonCount: 17,
        currentMatchCount: 17,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        cogsWorkpaperReportedRecordCount: 1,
        cogsWorkpaperCompleteRecordCount: 1,
        cogsWorkpaperIncompleteRecordCount: 0,
        cogsWorkpaperCurrentComparisonCount: 16,
        cogsWorkpaperCurrentMatchCount: 16,
        cogsWorkpaperCurrentConflictCount: 0,
        cogsWorkpaperCurrentUnreconciledCount: 0,
        cogsWorkpaperStaleComparisonCount: 0,
        cogsArithmeticReviewStatus: 'loaded',
        cogsArithmeticInvocationCount: 1,
        cogsLine42CandidateCount: 1,
        cogsLine42MatchCount: 0,
        cogsLine42MismatchCount: 1,
        cogsArithmeticBlockedCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: ['The Schedule C Part III line 42 arithmetic differs from the independently reviewed reported line 4 amount; the discrepancy requires resolution.'],
      },
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(result.phase3ReceiptIndependentSourceReview).toMatchObject({
      cogsArithmeticReviewStatus: 'loaded',
      cogsArithmeticInvocationCount: 1,
      cogsLine42CandidateCount: 1,
      cogsLine42MatchCount: 0,
      cogsLine42MismatchCount: 1,
      cogsArithmeticBlockedCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(result.phase3ScheduleFIndependentSourceReview).toMatchObject({
      taxYear: 2025,
      loadStatus: 'unavailable',
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(result.phases[2]?.status).toBe('unsupported');
    expect(result.phases[2]?.blockers).toContain(
      'The Schedule C Part III line 42 arithmetic differs from the independently reviewed reported line 4 amount; the discrepancy requires resolution.',
    );
    expect(JSON.stringify(result)).not.toContain('1348000');
    expect(result.calculationPermitted).toBe(false);
  });

  it('includes current Schedule F review evidence in Phase 3 readiness without promoting reported facts', () => {
    const summary = {
      taxYear: 2025,
      sourceState: 'final_form' as const,
      loadStatus: 'loaded' as const,
      latestStatementCount: 1,
      currentStatementCount: 1,
      currentReviewCount: 1,
      currentMatchCount: 1,
      currentConflictCount: 0,
      currentUnableToReconcileCount: 0,
      pendingReviewCount: 0,
      staleStatementCount: 0,
      arithmeticEvaluationCount: 1,
      line9ArithmeticMatchCount: 1,
      line9ArithmeticMismatchCount: 0,
      line9ArithmeticBlockedCount: 0,
      line33ArithmeticMatchCount: 1,
      line33ArithmeticMismatchCount: 0,
      line33ArithmeticBlockedCount: 0,
      rawLine34ArithmeticMatchCount: 1,
      rawLine34ArithmeticDifferenceCount: 0,
      rawLine34ArithmeticBlockedCount: 0,
      farmK1Inventory: {
        taxYear: 2025,
        sourceState: 'final_form' as const,
        loadStatus: 'loaded' as const,
        currentStatus: 'match' as const,
        coverageStatus: 'complete_with_k1s' as const,
        statementCount: 1,
        entryCount: 1,
        farmEntryCount: 1,
        unresolvedFarmClassificationCount: 0,
        box20CodeAQReportedCount: 1,
        box20CodeAQBlankCount: 0,
        box20CodeAQUnresolvedCount: 0,
        box20CodeAQMissingFromLegacyCount: 0,
        currentReviewMatch: true,
        sourceDocumentCount: 2,
        calculationPermitted: false as const,
        verifiedFactCount: 0 as const,
        blockers: ['A source match only confirms listed K-1s against selected documents.'],
      },
      crpPaymentTiming: {
        taxYear: 2025,
        sourceState: 'final_form' as const,
        loadStatus: 'loaded' as const,
        currentStatus: 'match' as const,
        coverageStatus: 'complete_with_payments' as const,
        statementCount: 1,
        eventCount: 1,
        unresolvedRecipientCount: 0,
        unresolvedDateCount: 0,
        unresolvedAmountCount: 0,
        unresolvedBenefitStatusCount: 0,
        currentReviewMatch: true,
        sourceAmountReconciliation: {
          status: 'within_reported_source_bounds' as const,
          scheduleFStatus: 'within_line4b_total' as const,
          k1Status: 'matched_box20_code_aq' as const,
          calculationPermitted: false as const,
          blockers: ['Schedule F is an upper-bound check.'],
        },
        calculationPermitted: false as const,
        verifiedFactCount: 0 as const,
        blockers: ['Schedule F line 4b is an upper-bound check.'],
      },
      calculationPermitted: false as const,
      verifiedFactCount: 0 as const,
      blockers: ['A reviewer match confirms transcription only; no farm amount is calculated.'],
    };
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase3ScheduleFIndependentSourceReview: summary,
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(result.phase3ScheduleFIndependentSourceReview).toEqual(summary);
    expect(result.phases[2]).toMatchObject({
      status: 'unsupported',
      persistedRecordCount: null,
    });
    expect(result.phases[2]?.blockers).toContain(summary.blockers[0]);
    expect(result.calculationPermitted).toBe(false);
    expect(result.outputs).toEqual({ federalTaxLiabilityCents: null, refundCents: null, balanceDueCents: null });
  });

  it('shows Form 8919 coverage blockers in Phase 2 without promoting claims into tax calculations', () => {
    const coverage = assessPersistedPhase2Form8919Coverage({
      taxYear: 2025,
      taxProfileId: 'profile-1',
      filingStatus: 'single',
      loadStatus: 'loaded',
      rows: [persistedForm8919Row('primary', 'filed', [validForm8919Employer])],
    });
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase2W2IndependentSourceReview: noPhase2W2IndependentReviews,
      phase2Form8919Coverage: coverage,
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(coverage).toMatchObject({
      loadStatus: 'loaded',
      recipientStatusCount: 1,
      filedRecipientCount: 1,
      employerLineCount: 1,
      invalidRecordCount: 0,
      calculationPermitted: false,
    });
    expect(coverage.blockers).toContain(
      'Form 8919 line and reason-code facts remain taxpayer claims; source comparison does not determine worker status, IRS agreement, legal classification, or tax treatment.',
    );
    expect(result.phases[1].blockers).toContain(coverage.blockers[0]);
    expect(result.phase2Form8919Coverage.calculationPermitted).toBe(false);
    expect(result.calculationPermitted).toBe(false);
    expect(result.outputs).toEqual({
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
  });

  it('requires persisted Form 8919 status for each applicable recipient and rejects malformed or out-of-scope rows', () => {
    const jointMissingSpouse = assessPersistedPhase2Form8919Coverage({
      taxYear: 2025,
      taxProfileId: 'profile-1',
      filingStatus: 'married_jointly',
      loadStatus: 'loaded',
      rows: [persistedForm8919Row('primary', 'not_filed')],
    });
    const jointComplete = assessPersistedPhase2Form8919Coverage({
      taxYear: 2025,
      taxProfileId: 'profile-1',
      filingStatus: 'married_jointly',
      loadStatus: 'loaded',
      rows: [
        persistedForm8919Row('primary', 'not_filed'),
        persistedForm8919Row('spouse', 'not_filed'),
      ],
    });
    const nonJointSpouseFiled = assessPersistedPhase2Form8919Coverage({
      taxYear: 2025,
      taxProfileId: 'profile-1',
      filingStatus: 'single',
      loadStatus: 'loaded',
      rows: [
        persistedForm8919Row('primary', 'not_filed'),
        persistedForm8919Row('spouse', 'filed', [validForm8919Employer]),
      ],
    });
    const malformed = assessPersistedPhase2Form8919Coverage({
      taxYear: 2025,
      taxProfileId: 'profile-1',
      filingStatus: 'single',
      loadStatus: 'loaded',
      rows: [persistedForm8919Row('primary', 'filed')],
    });
    const wrongProfile = assessPersistedPhase2Form8919Coverage({
      taxYear: 2025,
      taxProfileId: 'profile-1',
      filingStatus: 'single',
      loadStatus: 'loaded',
      rows: [{ ...persistedForm8919Row('primary', 'not_filed'), tax_profile_id: 'another-profile' }],
    });

    expect(jointMissingSpouse.blockers).toContain(
      'Persisted 2025 Form 8919 filed/not-filed status is unresolved for spouse.',
    );
    expect(jointComplete.blockers).toEqual([]);
    expect(nonJointSpouseFiled.blockers).toContain(
      'A non-joint federal return cannot include spouse Form 8919 wages; model that spouse on a separate return.',
    );
    expect(malformed.invalidRecordCount).toBe(1);
    expect(malformed.blockers).toContain('Persisted Form 8919 facts are malformed; no Phase 2 calculation was produced.');
    expect(wrongProfile.invalidRecordCount).toBe(1);
  });

  it('fails closed when supported-year Form 8919 facts are unavailable and treats 2026 draft-year coverage as provisional', () => {
    const unavailable = assessPersistedPhase2Form8919Coverage({
      taxYear: 2025,
      taxProfileId: 'profile-1',
      filingStatus: 'single',
      loadStatus: 'unavailable',
      rows: [],
    });
    const draftYear = assessPersistedPhase2Form8919Coverage({
      taxYear: 2026,
      taxProfileId: 'profile-1',
      filingStatus: 'single',
      loadStatus: 'loaded',
      rows: [],
    });
    const readiness = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(unavailable.loadStatus).toBe('unavailable');
    expect(unavailable.calculationPermitted).toBe(false);
    expect(draftYear).toMatchObject({
      loadStatus: 'loaded',
      recipientStatusCount: 0,
      invalidRecordCount: 0,
      calculationPermitted: false,
      blockers: expect.arrayContaining([
        'Persisted 2026 Form 8919 filed/not-filed status is unresolved for primary.',
        '2026 Form 8919 source forms are early-release IRS drafts; saved facts remain provisional and calculation permission stays false.',
      ]),
    });
    expect(readiness.phase2Form8919Coverage.loadStatus).toBe('unavailable');
    expect(readiness.phases[1].blockers).toContain(
      'Persisted 2025 Form 8919 recipient coverage was not loaded; filing status and wage treatment remain unresolved.',
    );
  });

  it('marks Phase 6 unsupported for tax years before its implemented scope', () => {
    const result = assessFederalReturnReadiness({
      taxYear: 2024,
      familyStatusResolved: false,
      familyBlockers: ['Filing status is unresolved.'],
      w2RecordCount: 0,
      phase345Review: { ...emptyReview, taxYear: 2024 },
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(result.status).toBe('unsupported');
    expect(result.phases[5].status).toBe('unsupported');
    expect(result.outputs.refundCents).toBeNull();
    expect(result.blockers).toContain('Filing status is unresolved.');
  });

  it('keeps the partial 2026 credit rules unsupported even when reported claims are persisted', () => {
    const currentYearPtcBlocker = 'A persisted PTC claim exists for tax year 2026, but independent Form 1095-A source comparisons are supported only for 2025; keep the claim review-only.';
    const result = assessFederalReturnReadiness({
      taxYear: 2026,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: { ...emptyReview, taxYear: 2026 },
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase6FactCount: 4,
      phase6IndependentSourceReview: {
        ...noPhase6IndependentReviews,
        currentStructuredClaimCount: 1,
        currentComparisonCount: 1,
        currentMatchCount: 1,
        blockers: ['2025 Form 1095-A review evidence applies only to tax year 2025.'],
      },
      phase6CurrentYearSourceReview: {
        ...noPhase6IndependentReviews,
        blockers: [currentYearPtcBlocker],
      },
    });

    expect(result.status).toBe('unsupported');
    expect(result.phases[5].status).toBe('unsupported');
    expect(result.phases[5].blockers).toContain(
      'Only selected 2026 child-credit inflation values are registered. The tax-year 2026 EITC table and applicable dependent-care, education, and Saver’s Credit packages are absent, so the overall Phase 6 return remains unsupported.',
    );
    expect(result.outputs).toEqual({
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
    expect(result.phase6IndependentSourceReview.currentComparisonCount).toBe(1);
    expect(result.phases[5].blockers).not.toContain('2025 Form 1095-A review evidence applies only to tax year 2025.');
    expect(result.phases[5].blockers).toContain(currentYearPtcBlocker);
  });

  it('keeps a malformed persisted 1099 correction chain inside the Phase 3 blocker set', () => {
    const phase3DataQualityBlockers = validatePersisted1099CorrectionGraph([
      {
        id: 'replacement-1099',
        business_id: 'business-1',
        tax_profile_id: 'profile-1',
        form_type: '1099_nec',
        recipient: 'primary',
        reporting_status: 'corrected_replacement',
        corrects_form_id: 'missing-original',
      },
    ]);
    const phase345Review = {
      ...emptyReview,
      dataQualityBlockers: phase3DataQualityBlockers,
    };
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase6FactCount: 1,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(result.phases[2].status).toBe('unsupported');
    expect(result.phases[2].blockers).toContain(phase3DataQualityBlockers[0]);
    expect(result.outputs).toEqual({
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
  });

  it('surfaces current Form 1095-A comparison conflicts while keeping all Phase 6 facts unreleased', () => {
    const comparisonBlocker = '1 current Form 1095-A field comparison(s) report a conflict that must be resolved before source facts can be assessed.';
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase6FactCount: 1,
      phase6IndependentSourceReview: {
        ...noPhase6IndependentReviews,
        currentStructuredClaimCount: 1,
        currentComparisonCount: 1,
        currentMatchCount: 0,
        currentConflictCount: 1,
        blockers: [comparisonBlocker],
      },
    });

    expect(result.phases[5].status).toBe('needs_review');
    expect(result.phases[5].blockers).toContain(comparisonBlocker);
    expect(result.calculationPermitted).toBe(false);
    expect(result.sourceEvidence.verifiedFactCount).toBe(0);
    expect(result.outputs).toEqual({
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
  });

  it('surfaces Phase 1 household source conflicts without verifying family facts', () => {
    const comparisonBlocker = '1 current Phase 1 household comparison(s) report a conflict with the linked source.';
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: {
        ...noPhase1IndependentReviews,
        currentHouseholdMemberCount: 1,
        linkedHouseholdSourceCount: 1,
        currentComparisonCount: 1,
        currentConflictCount: 1,
        blockers: [comparisonBlocker],
      },
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(result.phases[0].blockers).toContain(comparisonBlocker);
    expect(result.phase1IndependentSourceReview.currentComparisonCount).toBe(1);
    expect(result.calculationPermitted).toBe(false);
    expect(result.sourceEvidence.verifiedFactCount).toBe(0);
    expect(result.outputs).toEqual({
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
  });

  it('keeps unresolved Form W-2 box 8 status in Phase 2 readiness', () => {
    const box8Blocker = 'Persisted Form W-2 box 8 allocated-tip status is unresolved for 1 record(s).';
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      w2AllocatedTipsBlockers: [box8Blocker],
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(result.phases[1].blockers).toContain(box8Blocker);
    expect(result.calculationPermitted).toBe(false);
    expect(result.outputs.federalTaxLiabilityCents).toBeNull();
  });

  it('surfaces W-2 source conflicts without verifying compensation or allowing calculation', () => {
    const comparisonBlocker = '1 current Phase 2 W-2 comparison(s) report a conflict with the linked source.';
    const result = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 1,
      phase345Review: emptyReview,
      phase1IndependentSourceReview: noPhase1IndependentReviews,
      phase2W2IndependentSourceReview: {
        ...noPhase2W2IndependentReviews,
        linkedW2SourceCount: 1,
        currentComparisonCount: 1,
        currentConflictCount: 1,
        blockers: [comparisonBlocker],
      },
      phase6FactCount: 0,
      phase6IndependentSourceReview: noPhase6IndependentReviews,
    });

    expect(result.phases[1].blockers).toContain(comparisonBlocker);
    expect(result.phase2W2IndependentSourceReview.currentComparisonCount).toBe(1);
    expect(result.phase2W2IndependentSourceReview.calculationPermitted).toBe(false);
    expect(result.phase2W2IndependentSourceReview.verifiedFactCount).toBe(0);
    expect(result.calculationPermitted).toBe(false);
    expect(result.sourceEvidence.verifiedFactCount).toBe(0);
    expect(result.outputs).toEqual({
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
  });

  it('serves only an authenticated, owner-scoped readiness assessment', () => {
    expect(federalReturnRoute).toContain('requireAuth: true');
    expect(federalReturnRoute).toContain('loadPersistedFederalReturnReadiness(supabase, req.user.id, payload.taxYear)');
    expect(federalReturnRoute).toContain("'Cache-Control': 'private, no-store'");
    expect(federalReturnRoute).not.toContain('calculateFederalCreditAccuracy(');
    expect(federalReturnRoute).not.toContain('taxLiabilityCents:');

    expect(federalReadinessService).toContain('loadFullProfile(supabase, ownerUserId, taxYear)');
    expect(federalReadinessService).toContain("'tax_federal_credit_claim_inventory'");
    expect(federalReadinessService).toContain("'tax_w2_records'");
    expect(federalReadinessService).toContain("'tax_form_8919_recipient_facts'");
    expect(federalReadinessService).toContain('phase2Form8919Coverage,');
    expect(federalReadinessService).toContain('box8_allocated_tips_cents');
    expect(federalReadinessService).toContain("'income_sources'");
    expect(federalReadinessService).toContain('readPersistedRowsForValueChunks');
    expect(federalReadinessService).toContain("column: 'tax_year_earned'");
    expect(federalReadinessService).toContain('loadPersistedPhase345FactSnapshot');
    expect(federalReadinessService).toContain('loadPersistedReturnSourceArtifacts');
    expect(federalReadinessService).toContain('loadPersistedPhase1IndependentReviewSummary');
    expect(federalReadinessService).toContain('phase1IndependentSourceReview: phase1IndependentSourceReview.summary');
    expect(federalReadinessService).toContain('loadPersistedPhase2W2IndependentReviewSummary');
    expect(federalReadinessService).toContain('phase2W2IndependentSourceReview: phase2W2IndependentSourceReview.summary');
    expect(federalReadinessService).toContain('buildCanonicalFederalReturnFacts(');
    expect(federalReadinessService).toContain('canonicalFactBlockers: canonicalReturnFacts.blockers');
    expect(federalReadinessService).toContain('phase6DependentFactsReadiness: assessPhase6DependentFactsReadiness(family.facts, family.resolution)');
    expect(federalReadinessService).toContain('loadPersistedPhase6PtcAdjudicationReadiness');
    expect(federalReadinessService).not.toContain('canonicalReturnFacts.records');
    expect(federalReadinessService).not.toContain('calculateFederalCreditAccuracy(');
    expect(form8919CoverageContract).toContain('tax_profile_id !== input.taxProfileId');
    expect(form8919CoverageContract).toContain('Persisted ${taxYear} Form 8919 filed/not-filed status is unresolved');
  });

  it('uses the same owner-scoped readiness assessment in the active dashboard and displays its blockers', () => {
    expect(resolveDashboardTaxYear(undefined)).toEqual({ status: 'selected', taxYear: 2026, source: 'default' });
    expect([2024, 2025, 2026].map((taxYear) => resolveDashboardTaxYear(String(taxYear)))).toEqual([
      { status: 'selected', taxYear: 2024, source: 'query' },
      { status: 'selected', taxYear: 2025, source: 'query' },
      { status: 'selected', taxYear: 2026, source: 'query' },
    ]);
    expect(resolveDashboardTaxYear(['2024', '2025']).status).toBe('invalid');
    expect(resolveDashboardTaxYear('2027').status).toBe('invalid');
    expect(resolveDashboardTaxYear('2025oops').status).toBe('invalid');
    expect(dashboardPage).toContain('searchParams: Promise<{ readonly [key: string]: string | string[] | undefined }>');
    expect(dashboardPage).toContain('resolveDashboardTaxYear((await searchParams).taxYear)');
    expect(dashboardPage).not.toContain('const taxYear = 2026');
    expect(dashboardPage).toContain('<DashboardTaxYearSelector selectedTaxYear={taxYear} />');
    expect(dashboardPage).toContain('loadPersistedFederalReturnReadiness(supabase, user.id, taxYear)');
    expect(dashboardPage).toContain('<FederalReturnReadiness readiness={federalReturnReadiness} taxYear={taxYear} />');
    expect(dashboardPage).not.toContain('fetch(`/api/tax-accuracy/federal-return');
    expect(dashboardReadinessComponent).toContain('readiness.phases.map');
    expect(dashboardReadinessComponent).toContain('phase.blockers.map');
    expect(dashboardReadinessComponent).toContain('readiness?.blockers.filter');
    expect(dashboardReadinessComponent).toContain('This review does not calculate a federal tax liability, refund, or balance due.');
    expect(dashboardReadinessComponent).toContain('Zero persisted records do not establish that no taxable activity occurred.');
    expect(dashboardReadinessComponent).toContain('Calculation permitted: no');
    expect(dashboardReadinessComponent).toContain('Evidence status:');
    expect(dashboardReadinessComponent).toContain('Separate-account Form 1095-A comparisons · 2025');
    expect(dashboardReadinessComponent).toContain('Form 8962 Premium Tax Credit reviewer evidence · 2025');
    expect(dashboardReadinessComponent).toContain('readiness.phase6PtcAdjudicationReview.reviewStatus');
    expect(dashboardReadinessComponent).toContain('Separate-account household comparisons');
    expect(dashboardReadinessComponent).toContain('Separate-account W-2 box comparisons');
    expect(dashboardReadinessComponent).toContain('verified return facts remain 0 and calculation is not permitted.');
    expect(dashboardReadinessComponent).toContain('Phase 6 dependent-fact readiness');
    expect(dashboardReadinessComponent).toContain('reported dependents without exactly one resolver result');
    expect(dashboardReadinessComponent).toContain('No dependent-credit input or amount is released; calculation is not permitted.');
  });
});
