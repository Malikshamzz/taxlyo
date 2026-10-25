import type { Phase345PersistedFactReview } from '@/services/tax-engine/persisted-phase345-review-service';
import type { Phase1IndependentSourceReviewSummary } from './phase1-independent-review-contract';
import type { Phase2W2IndependentSourceReviewSummary } from './phase2-w2-independent-review-contract';
import type { Phase2Form8919IndependentSourceReviewSummary } from './phase2-form8919-independent-review-contract';
import type { Phase3ReceiptIndependentSourceReviewSummary } from './phase3-receipts-independent-review-contract';
import type { Phase3ScheduleFIndependentReviewSummary } from '@/services/tax-engine/persisted-phase3-schedule-f-review-service';
import type { Phase3ScheduleSEReportedFactsSummary } from '@/services/tax-engine/persisted-phase3-schedule-se-review-service';
import type { Phase3Schedule1PartIReportedFactsSummary } from '@/services/tax-engine/persisted-phase3-schedule1-part-i-review-service';
import type { Phase45IndependentSourceReviewSummary } from './phase45-independent-review-contract';
import type { Phase6IndependentSourceReviewSummary } from './phase6-independent-review-contract';
import type { Phase2Form8919CoverageSummary } from './phase2-form8919-coverage';
import {
  createUnavailablePhase6DependentFactsReadiness,
  type Phase6DependentFactsReadiness,
} from './phase6-dependent-facts-readiness';
import type { Phase6PtcAdjudicationReadinessSummary } from './phase6-ptc-review-adjudication-contract';
import {
  createFederalReturnLineInventory,
  type FederalReturnLineInventory,
} from './form-1040-line-inventory';
import {
  createFederalReturnDependencyGraph,
  type FederalReturnDependencyGraph,
} from './form-1040-dependency-graph';

export type FederalReturnReadinessStatus = 'needs_review' | 'unsupported';

export interface FederalReturnPhaseAssessment {
  readonly phase: 1 | 2 | 3 | 4 | 5 | 6;
  readonly status: FederalReturnReadinessStatus;
  readonly persistedRecordCount: number | null;
  readonly blockers: readonly string[];
}

export interface FederalReturnReadinessInput {
  readonly taxYear: number;
  readonly familyStatusResolved: boolean;
  readonly familyBlockers: readonly string[];
  readonly w2RecordCount: number | null;
  readonly w2AllocatedTipsBlockers?: readonly string[];
  readonly phase345Review: Phase345PersistedFactReview;
  readonly phase1IndependentSourceReview: Phase1IndependentSourceReviewSummary;
  readonly phase2W2IndependentSourceReview?: Phase2W2IndependentSourceReviewSummary;
  readonly phase2Form8919IndependentSourceReview?: Phase2Form8919IndependentSourceReviewSummary;
  readonly phase2Form8919Coverage?: Phase2Form8919CoverageSummary;
  readonly phase3ReceiptIndependentSourceReview?: Phase3ReceiptIndependentSourceReviewSummary;
  readonly phase3ScheduleFIndependentSourceReview?: Phase3ScheduleFIndependentReviewSummary;
  readonly phase3ScheduleSEReportedFacts?: Phase3ScheduleSEReportedFactsSummary;
  readonly phase3Schedule1PartIReportedFacts?: Phase3Schedule1PartIReportedFactsSummary;
  readonly phase45IndependentSourceReview?: Phase45IndependentSourceReviewSummary;
  readonly phase6FactCount: number;
  /** Review blockers scoped to the selected return year. The separate public-facing 2025 Form 1095-A panel may cover a different year. */
  readonly phase6CurrentYearSourceReview?: Phase6IndependentSourceReviewSummary;
  /** Dedicated 2025 Form 1095-A review panel, which remains separate from a non-2025 return assessment. */
  readonly phase6IndependentSourceReview: Phase6IndependentSourceReviewSummary;
  readonly phase6DependentFactsReadiness?: Phase6DependentFactsReadiness;
  readonly phase6PtcAdjudicationReview?: Phase6PtcAdjudicationReadinessSummary;
  /** Safe blocker summary from the internal canonical-facts assembly. */
  readonly canonicalFactBlockers?: readonly string[];
  readonly sourceArtifactLoadStatus?: 'loaded' | 'unavailable';
  readonly sourceArtifactCount?: number | null;
}

export interface FederalReturnReadiness {
  readonly contractVersion: 'federal-return-readiness-v8';
  readonly taxYear: number;
  readonly status: FederalReturnReadinessStatus;
  readonly calculationPermitted: false;
  readonly phases: readonly FederalReturnPhaseAssessment[];
  readonly blockers: readonly string[];
  readonly sourceEvidence: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly linkedArtifactCount: number | null;
    readonly reviewStatus: 'uploaded_needs_review';
    readonly verifiedFactCount: 0;
  };
  readonly phase1IndependentSourceReview: Phase1IndependentSourceReviewSummary;
  readonly phase2W2IndependentSourceReview: Phase2W2IndependentSourceReviewSummary;
  readonly phase2Form8919IndependentSourceReview: Phase2Form8919IndependentSourceReviewSummary;
  readonly phase2Form8919Coverage: Phase2Form8919CoverageSummary;
  readonly phase3ReceiptIndependentSourceReview: Phase3ReceiptIndependentSourceReviewSummary;
  readonly phase3ScheduleFIndependentSourceReview: Phase3ScheduleFIndependentReviewSummary;
  readonly phase3ScheduleSEReportedFacts: Phase3ScheduleSEReportedFactsSummary;
  readonly phase3Schedule1PartIReportedFacts: Phase3Schedule1PartIReportedFactsSummary;
  readonly phase45IndependentSourceReview: Phase45IndependentSourceReviewSummary;
  readonly phase6IndependentSourceReview: Phase6IndependentSourceReviewSummary;
  readonly phase6DependentFactsReadiness: Phase6DependentFactsReadiness;
  readonly phase6PtcAdjudicationReview: Phase6PtcAdjudicationReadinessSummary;
  readonly form1040LineInventory: FederalReturnLineInventory;
  readonly form1040DependencyGraph: FederalReturnDependencyGraph;
  readonly outputs: {
    readonly federalTaxLiabilityCents: null;
    readonly refundCents: null;
    readonly balanceDueCents: null;
  };
}

/**
 * Return-level release gate for the first six TAOS phases. This is a readiness
 * assessment only: it deliberately has no path that can publish a tax amount.
 */
export function assessFederalReturnReadiness(
  input: FederalReturnReadinessInput,
): FederalReturnReadiness {
  const phase6DependentFactsReadiness = input.phase6DependentFactsReadiness
    ?? createUnavailablePhase6DependentFactsReadiness(input.taxYear);
  const phase6PtcAdjudicationReview = input.phase6PtcAdjudicationReview ?? {
    taxYear: 2025,
    loadStatus: 'unavailable',
    reviewStatus: 'unavailable',
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['The 2025 Form 8962 reviewer-adjudication ledger was not loaded.'],
  } satisfies Phase6PtcAdjudicationReadinessSummary;
  const phase2W2IndependentSourceReview = input.phase2W2IndependentSourceReview ?? {
    loadStatus: 'unavailable',
    linkedW2SourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Separate-account Phase 2 W-2 comparison history is unavailable; no independent comparison evidence was used.'],
  } satisfies Phase2W2IndependentSourceReviewSummary;
  const phase2Form8919IndependentSourceReview = input.phase2Form8919IndependentSourceReview ?? {
    loadStatus: 'unavailable',
    linkedSourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Separate-account Phase 2 Form 8919 comparison history is unavailable; no independent comparison evidence was used.'],
  } satisfies Phase2Form8919IndependentSourceReviewSummary;
  const phase3ReceiptIndependentSourceReview = input.phase3ReceiptIndependentSourceReview ?? {
    loadStatus: 'unavailable',
    linkedReceiptSourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    cogsWorkpaperReportedRecordCount: null,
    cogsWorkpaperCompleteRecordCount: null,
    cogsWorkpaperIncompleteRecordCount: null,
    cogsWorkpaperCurrentComparisonCount: null,
    cogsWorkpaperCurrentMatchCount: null,
    cogsWorkpaperCurrentConflictCount: null,
    cogsWorkpaperCurrentUnreconciledCount: null,
    cogsWorkpaperStaleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Separate-account Phase 3 Schedule C receipt comparison history is unavailable; no independent comparison evidence was used.'],
  } satisfies Phase3ReceiptIndependentSourceReviewSummary;
  const phase3ScheduleFIndependentSourceReview = input.phase3ScheduleFIndependentSourceReview ?? {
    taxYear: input.taxYear,
    sourceState: input.taxYear === 2026 ? 'draft_only' : input.taxYear === 2024 || input.taxYear === 2025 ? 'final_form' : 'unsupported_year',
    loadStatus: input.taxYear === 2024 || input.taxYear === 2025 || input.taxYear === 2026 ? 'unavailable' : 'unsupported_year',
    latestStatementCount: null,
    currentStatementCount: null,
    currentReviewCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnableToReconcileCount: null,
    pendingReviewCount: null,
    staleStatementCount: null,
    arithmeticEvaluationCount: null,
    line9ArithmeticMatchCount: null,
    line9ArithmeticMismatchCount: null,
    line9ArithmeticBlockedCount: null,
    line33ArithmeticMatchCount: null,
    line33ArithmeticMismatchCount: null,
    line33ArithmeticBlockedCount: null,
    rawLine34ArithmeticMatchCount: null,
    rawLine34ArithmeticDifferenceCount: null,
    rawLine34ArithmeticBlockedCount: null,
    farmK1Inventory: {
      taxYear: input.taxYear,
      sourceState: input.taxYear === 2026 ? 'draft_only' : input.taxYear === 2024 || input.taxYear === 2025 ? 'final_form' : 'unsupported_year',
      loadStatus: input.taxYear === 2024 || input.taxYear === 2025 || input.taxYear === 2026 ? 'unavailable' : 'unsupported_year',
      currentStatus: 'unavailable',
      coverageStatus: null,
      statementCount: null,
      entryCount: null,
      farmEntryCount: null,
      unresolvedFarmClassificationCount: null,
      box20CodeAQReportedCount: null,
      box20CodeAQBlankCount: null,
      box20CodeAQUnresolvedCount: null,
      box20CodeAQMissingFromLegacyCount: null,
      currentReviewMatch: false,
      sourceDocumentCount: null,
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: ['Farm partnership K-1 inventory evidence was not loaded; no farm K-1 amount is available.'],
    },
    crpPaymentTiming: {
      taxYear: input.taxYear,
      sourceState: input.taxYear === 2026 ? 'draft_only' : input.taxYear === 2024 || input.taxYear === 2025 ? 'final_form' : 'unsupported_year',
      loadStatus: input.taxYear === 2024 || input.taxYear === 2025 || input.taxYear === 2026 ? 'unavailable' : 'unsupported_year',
      currentStatus: 'unavailable',
      coverageStatus: null,
      statementCount: null,
      eventCount: null,
      unresolvedRecipientCount: null,
      unresolvedDateCount: null,
      unresolvedAmountCount: null,
      unresolvedBenefitStatusCount: null,
      currentReviewMatch: false,
      sourceAmountReconciliation: {
        status: 'pending',
        scheduleFStatus: 'unavailable',
        k1Status: 'unavailable',
        calculationPermitted: false,
        blockers: ['Current Schedule F and K-1 source amounts are unavailable.'],
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
      blockers: ['CRP payment timing evidence was not loaded; Schedule SE line 1b remains unresolved.'],
    },
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Persisted Schedule F owner statements and independent source reviews were not loaded; no farm amount is available.'],
  } satisfies Phase3ScheduleFIndependentReviewSummary;
  const phase3ScheduleSEReportedFacts = input.phase3ScheduleSEReportedFacts ?? {
    taxYear: input.taxYear,
    sourceState: input.taxYear === 2026 ? 'draft_only' : input.taxYear === 2024 || input.taxYear === 2025 ? 'final_form' : 'unsupported_year',
    loadStatus: input.taxYear === 2024 || input.taxYear === 2025 || input.taxYear === 2026 ? 'unavailable' : 'unsupported_year',
    currentStatus: 'unavailable',
    latestStatementCount: null,
    currentStatementCount: null,
    currentReviewCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnableToReconcileCount: null,
    pendingReviewCount: null,
    staleStatementCount: null,
    unresolvedLineCount: null,
    unresolvedRecipientCount: null,
    unresolvedOptionalMethodCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Persisted Schedule SE source facts and independent comparisons were not loaded; no Schedule SE line amount is available.'],
  } satisfies Phase3ScheduleSEReportedFactsSummary;
  const phase3Schedule1PartIReportedFacts = input.phase3Schedule1PartIReportedFacts ?? {
    taxYear: input.taxYear,
    sourceState: input.taxYear === 2026 ? 'draft_only' : input.taxYear === 2024 || input.taxYear === 2025 ? 'final_form' : 'unsupported_year',
    loadStatus: input.taxYear === 2024 || input.taxYear === 2025 || input.taxYear === 2026 ? 'unavailable' : 'unsupported_year',
    currentStatus: 'unavailable',
    latestStatementCount: null,
    currentStatementCount: null,
    currentReviewCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnableToReconcileCount: null,
    pendingReviewCount: null,
    staleStatementCount: null,
    unresolvedLineCount: null,
    unresolvedAdjustmentCount: null,
    unresolvedSupplementalFactCount: null,
    unresolvedRecipientCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Persisted Schedule 1 Part I source facts and independent comparisons were not loaded; no reported amount is available.'],
  } satisfies Phase3Schedule1PartIReportedFactsSummary;
  const phase2Form8919Coverage = input.phase2Form8919Coverage ?? (input.taxYear === 2024 || input.taxYear === 2025 || input.taxYear === 2026
    ? {
      loadStatus: 'unavailable',
      recipientStatusCount: null,
      filedRecipientCount: null,
      employerLineCount: null,
      invalidRecordCount: null,
      calculationPermitted: false,
      blockers: [`Persisted ${input.taxYear} Form 8919 recipient coverage was not loaded; filing status and wage treatment remain unresolved.`],
    } satisfies Phase2Form8919CoverageSummary
    : {
      loadStatus: 'not_applicable',
      recipientStatusCount: 0,
      filedRecipientCount: 0,
      employerLineCount: 0,
      invalidRecordCount: 0,
      calculationPermitted: false,
      blockers: [],
    } satisfies Phase2Form8919CoverageSummary);
  const phase45IndependentSourceReview = input.phase45IndependentSourceReview ?? {
    loadStatus: 'unavailable',
    linkedSourceCount: null,
    currentComparisonCount: null,
    currentMatchCount: null,
    currentConflictCount: null,
    currentUnreconciledCount: null,
    staleComparisonCount: null,
    calculationPermitted: false,
    verifiedFactCount: 0,
    blockers: ['Separate-account Phase 3/4/5 source comparison history is unavailable; no independent comparison evidence was used.'],
  } satisfies Phase45IndependentSourceReviewSummary;
  const phase3PersistedRecordCount = sumCounts(Object.values(input.phase345Review.recordCounts.phase3));
  const phase3PersistedRecordCountWithScheduleF = phase3PersistedRecordCount === null
    || phase3ScheduleFIndependentSourceReview.latestStatementCount === null
    || phase3ScheduleSEReportedFacts.latestStatementCount === null
    || phase3Schedule1PartIReportedFacts.latestStatementCount === null
    ? null
    : phase3PersistedRecordCount + phase3ScheduleFIndependentSourceReview.latestStatementCount + phase3ScheduleSEReportedFacts.latestStatementCount + phase3Schedule1PartIReportedFacts.latestStatementCount;
  const phases: FederalReturnPhaseAssessment[] = [
    {
      phase: 1,
      status: 'needs_review',
      persistedRecordCount: null,
      blockers: [
        ...(input.familyStatusResolved ? [] : input.familyBlockers),
        ...input.phase1IndependentSourceReview.blockers,
        'Phase 1 family resolution is not an independently locked and released return-level result.',
      ],
    },
    {
      phase: 2,
      status: 'needs_review',
      persistedRecordCount: input.w2RecordCount,
      blockers: [
        ...(input.w2RecordCount === null ? ['Persisted W-2 records could not be loaded for this tax profile.'] : []),
        ...(input.w2RecordCount === 0 ? ['No persisted W-2 records were found; confirm whether wages or other income forms exist.'] : []),
        ...(input.w2AllocatedTipsBlockers ?? []),
        ...phase2W2IndependentSourceReview.blockers,
        ...phase2Form8919IndependentSourceReview.blockers,
        ...phase2Form8919Coverage.blockers,
        'The Phase 2 package is in review and is not reconciled with released Phase 3–6 calculations.',
      ],
    },
    {
      phase: 3,
      status: 'unsupported',
      persistedRecordCount: phase3PersistedRecordCountWithScheduleF,
      blockers: [
        ...(input.phase345Review.loadStatus === 'unavailable'
          ? ['Persisted Schedule C facts could not be loaded.']
          : []),
        ...input.phase345Review.dataQualityBlockers,
        ...input.phase345Review.releaseBlockers.filter((blocker) => blocker.includes('Phase 3')),
        ...phase3ReceiptIndependentSourceReview.blockers,
        ...phase3ScheduleFIndependentSourceReview.blockers,
        ...phase3ScheduleSEReportedFacts.blockers,
        ...phase3Schedule1PartIReportedFacts.blockers,
        'Phase 3 Schedule C, Schedule SE, depreciation, home-office, and QBI outputs are not released into Form 1040.',
      ],
    },
    {
      phase: 4,
      status: 'unsupported',
      persistedRecordCount: sumCounts(Object.values(input.phase345Review.recordCounts.phase4)),
      blockers: [
        ...(input.phase345Review.loadStatus === 'unavailable'
          ? ['Persisted adjustment facts could not be loaded.']
          : []),
        ...input.phase345Review.dataQualityBlockers,
        ...input.phase345Review.releaseBlockers.filter((blocker) => blocker.includes('adjustment')),
        'Phase 4 adjustments and their eligibility worksheets are not released into Form 1040 adjusted gross income.',
      ],
    },
    {
      phase: 5,
      status: 'unsupported',
      persistedRecordCount: sumCounts(Object.values(input.phase345Review.recordCounts.phase5)),
      blockers: [
        ...(input.phase345Review.loadStatus === 'unavailable'
          ? ['Persisted itemized-deduction facts could not be loaded.']
          : []),
        ...input.phase345Review.dataQualityBlockers,
        ...input.phase345Review.releaseBlockers.filter((blocker) => blocker.includes('Schedule A')),
        'Phase 5 deductions are not reconciled against the released standard deduction, AGI, elections, and complete Schedule A worksheets.',
      ],
    },
    {
      phase: 6,
      status: input.taxYear === 2025 ? 'needs_review' : 'unsupported',
      persistedRecordCount: input.phase6FactCount,
      blockers: [
        ...(input.taxYear === 2024
          ? ['The Phase 6 credit engine has no tax-year 2024 rule package; no 2024 credit is estimated.']
          : input.taxYear === 2026
            ? ['Only selected 2026 child-credit inflation values are registered. The tax-year 2026 EITC table and applicable dependent-care, education, and Saver’s Credit packages are absent, so the overall Phase 6 return remains unsupported.']
            : input.taxYear !== 2025
              ? [`The Phase 6 credit engine has no rule package for tax year ${input.taxYear}.`]
              : []),
        ...(input.phase6FactCount === 0
          ? ['No persisted Phase 6 credit facts or complete credit-claim inventory exists for this tax profile.']
          : []),
        ...(input.phase6CurrentYearSourceReview?.blockers
          ?? (input.taxYear === 2025 ? input.phase6IndependentSourceReview.blockers : [])),
        ...(input.taxYear === 2025 ? phase6PtcAdjudicationReview.blockers : []),
        ...phase6DependentFactsReadiness.blockers,
        'Phase 6 remains under review: independent locks cover only selected 2025 worksheet cases; full credit-family coverage and Form 1040 credit-limit reconciliation are not complete.',
        ...(input.taxYear === 2025 && phase6PtcAdjudicationReview.reviewStatus === 'current'
          ? [
            'The 2025 Form 8962 review facts are not integrated with complete Form 1040 credit-limit, tax, and payment worksheets; no PTC amount is calculated or released.',
            'Other Phase 6 credit families remain unsupported until their forms and source evidence are implemented.',
          ]
          : ['Premium Tax Credit and other unimplemented credit families must be inventoried and remain unsupported until their forms and source evidence are implemented.']),
      ],
    },
  ];
  const form1040LineInventory = createFederalReturnLineInventory(input.taxYear);
  const form1040DependencyGraph = createFederalReturnDependencyGraph(input.taxYear);
  const blockers = [...new Set([
    ...phases.flatMap((phase) => phase.blockers),
    ...phase45IndependentSourceReview.blockers,
    ...form1040DependencyGraph.blockers,
    ...(input.canonicalFactBlockers ?? []),
  ])];
  const status = phases.some((phase) => phase.status === 'unsupported')
    ? 'unsupported'
    : 'needs_review';

  return {
    contractVersion: 'federal-return-readiness-v8',
    taxYear: input.taxYear,
    status,
    calculationPermitted: false,
    phases,
    blockers,
    sourceEvidence: {
      loadStatus: input.sourceArtifactLoadStatus ?? 'unavailable',
      linkedArtifactCount: input.sourceArtifactCount ?? null,
      reviewStatus: 'uploaded_needs_review',
      verifiedFactCount: 0,
    },
    phase1IndependentSourceReview: input.phase1IndependentSourceReview,
    phase2W2IndependentSourceReview,
    phase2Form8919IndependentSourceReview,
    phase2Form8919Coverage,
    phase3ReceiptIndependentSourceReview,
    phase3ScheduleFIndependentSourceReview,
    phase3ScheduleSEReportedFacts,
    phase3Schedule1PartIReportedFacts,
    phase45IndependentSourceReview,
    phase6IndependentSourceReview: input.phase6IndependentSourceReview,
    phase6DependentFactsReadiness,
    phase6PtcAdjudicationReview,
    form1040LineInventory,
    form1040DependencyGraph,
    outputs: {
      federalTaxLiabilityCents: null,
      refundCents: null,
      balanceDueCents: null,
    },
  };
}

function sumCounts(values: readonly (number | null)[]): number | null {
  return values.some((value) => value === null)
    ? null
    : values.reduce<number>((total, value) => total + (value ?? 0), 0);
}
