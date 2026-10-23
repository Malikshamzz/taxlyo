import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import {
  phase6ReportedValueDigest,
  type Phase6IndependentReviewSourceField,
  type Phase6ReportedReviewValue,
} from '@/engines/tax/accuracy/phase6-independent-review-contract';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase6IndependentReviewSummary } from '@/services/tax-engine/persisted-phase6-source-review-service';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerUserId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const claimId = '00000000-0000-4000-8000-000000000201';
const statementRecordKey = '00000000-0000-4000-8000-000000000301';
const artifactId = '00000000-0000-4000-8000-000000000401';
const sourceDigest = 'a'.repeat(64);

function report(columnAFirstMonth = 100) {
  const monthlyAmounts = Array.from({ length: 12 }, (_, index) => ({
    month: index + 1,
    columnAEnrollmentPremiumDollars: index === 0 ? columnAFirstMonth : 100,
    columnBSLCSPPremiumDollars: 200,
    columnCAdvancePremiumTaxCreditDollars: 50,
  }));
  const columnATotal = columnAFirstMonth + 1_100;
  return {
    form1095AReportedFacts: {
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements: [{
        statementRecordKey,
        correctionChainKey: '00000000-0000-4000-8000-000000000302',
        formStatus: 'original',
        supersedesStatementRecordKey: null,
        monthlyAmounts,
        annualTotals: {
          columnAEnrollmentPremiumDollars: columnATotal,
          columnBSLCSPPremiumDollars: 2_400,
          columnCAdvancePremiumTaxCreditDollars: 600,
        },
      }],
    },
  };
}

function claim(id = claimId, facts: unknown = report(), supersedesId: string | null = null) {
  return {
    id,
    tax_profile_id: profileId,
    tax_year: 2025,
    credit_family: 'premium_tax_credit',
    reported_facts: facts,
    supersedes_id: supersedesId,
  };
}

function artifact(input: {
  readonly id?: string;
  readonly recordId?: string;
  readonly createdBy?: string;
  readonly documentOwner?: string;
  readonly documentId?: string;
  readonly linkDigest?: string;
  readonly documentDigest?: string;
} = {}) {
  return {
    id: input.id ?? artifactId,
    tax_profile_id: profileId,
    tax_year: 2025,
    document_id: input.documentId ?? 'document-1',
    source_record_table: 'tax_federal_credit_claim_inventory',
    source_record_id: input.recordId ?? claimId,
    source_kind: 'federal_credit',
    evidence_status: 'uploaded_needs_review',
    created_by: input.createdBy ?? ownerUserId,
    document_owner_user_id: input.documentOwner ?? ownerUserId,
    sha256_at_link: input.linkDigest ?? sourceDigest,
    document_checksum_sha256: input.documentDigest ?? sourceDigest,
  };
}

function review(input: {
  readonly id?: string;
  readonly sequence?: number;
  readonly claim?: string;
  readonly artifact?: string;
  readonly statement?: string;
  readonly field?: Phase6IndependentReviewSourceField;
  readonly month?: number | null;
  readonly reportedValue?: Phase6ReportedReviewValue;
  readonly observedDigest?: string | null;
  readonly outcome?: string;
  readonly reviewer?: string;
  readonly role?: string;
} = {}) {
  const selectedClaim = input.claim ?? claimId;
  const selectedStatement = input.statement ?? statementRecordKey;
  const selectedField = input.field ?? 'monthly_column_a';
  const month = input.month === undefined ? 1 : input.month;
  const reportedValue = input.reportedValue === undefined ? 100 : input.reportedValue;
  const reportedDigest = phase6ReportedValueDigest({
    claimId: selectedClaim,
    statementRecordKey: selectedStatement,
    sourceField: selectedField,
    month,
    value: reportedValue,
  });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  return {
    id: input.id ?? '00000000-0000-4000-8000-000000000501',
    review_sequence: input.sequence ?? 1,
    tax_profile_id: profileId,
    tax_year: 2025,
    claim_id: selectedClaim,
    source_artifact_id: input.artifact ?? artifactId,
    statement_record_key: selectedStatement,
    source_field: selectedField,
    month,
    reported_value_sha256: reportedDigest,
    observed_value_sha256: input.observedDigest === undefined
      ? (outcome === 'reviewer_unable_to_reconcile' ? null : reportedDigest)
      : input.observedDigest,
    source_document_sha256: sourceDigest,
    source_page: 1,
    review_outcome: outcome,
    reviewer_role: input.role ?? 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function loadInput(input: {
  readonly claims?: readonly Record<string, unknown>[];
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly rows?: readonly Record<string, unknown>[];
  readonly year?: number;
} = {}) {
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase6_claim_independent_reviews: input.rows ?? [],
  });
  return {
    client,
    queries,
    promise: loadPersistedPhase6IndependentReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: input.year ?? 2025,
      ownerUserId,
      claims: input.claims ?? [claim()],
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact()],
      },
    }),
  };
}

describe('persisted Phase 6 independent source-review summary', () => {
  beforeEach(() => vi.clearAllMocks());

  it('counts only the latest separately reviewed status per current claim field', async () => {
    const firstReviewId = '00000000-0000-4000-8000-000000000501';
    const latestReviewId = '00000000-0000-4000-8000-000000000502';
    const unableReviewId = '00000000-0000-4000-8000-000000000503';
    const { promise, queries } = loadInput({
      rows: [
        review({ id: latestReviewId, sequence: 2, outcome: 'reviewer_conflicts_with_source', observedDigest: 'b'.repeat(64) }),
        review({ id: firstReviewId, sequence: 1 }),
        review({
          id: unableReviewId,
          sequence: 3,
          field: 'annual_column_c',
          month: null,
          reportedValue: 600,
          outcome: 'reviewer_unable_to_reconcile',
        }),
      ],
    });

    const { summary } = await promise;

    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      currentStructuredClaimCount: 1,
      requiredComparisonCount: 40,
      currentComparisonCount: 2,
      pendingComparisonCount: 38,
      currentMatchCount: 0,
      currentConflictCount: 1,
      currentUnreconciledCount: 1,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('1 current Form 1095-A field comparison(s) report a conflict that must be resolved before source facts can be assessed.');
    expect(summary.blockers).toContain('1 current Form 1095-A field comparison(s) could not be reconciled to the source.');
    expect(summary.blockers).toContain('38 required Form 1095-A field comparison(s) are still pending for the current structured reports.');
    expect(JSON.stringify(summary)).not.toContain('100');
    expect(queries).toHaveLength(1);
    expect(queries[0]?.table).toBe('tax_phase6_claim_independent_reviews');
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
    expect(queries[0]?.filters).toContainEqual({ operator: 'in', column: 'claim_id', values: [claimId] });
  });

  it('filters superseded claims and rejects mismatched report, reviewer, and artifact bindings', async () => {
    const parentId = '00000000-0000-4000-8000-000000000202';
    const parentArtifactId = '00000000-0000-4000-8000-000000000402';
    const rows = [
      review({ claim: parentId, artifact: parentArtifactId }),
      review({ id: '00000000-0000-4000-8000-000000000502', sequence: 2, reportedValue: 999 }),
      review({ id: '00000000-0000-4000-8000-000000000503', sequence: 3, reviewer: ownerUserId }),
      review({ id: '00000000-0000-4000-8000-000000000504', sequence: 4, role: 'developer' }),
      review({ id: '00000000-0000-4000-8000-000000000505', sequence: 5, artifact: 'missing-artifact' }),
    ];
    const { promise, queries } = loadInput({
      claims: [claim(parentId, report(), null), claim(claimId, report(), parentId)],
      artifacts: [artifact({ id: parentArtifactId, recordId: parentId }), artifact()],
      rows,
    });

    const { summary } = await promise;

    expect(queries[0]?.filters).toContainEqual({ operator: 'in', column: 'claim_id', values: [claimId] });
    expect(summary).toMatchObject({
      currentStructuredClaimCount: 1,
      requiredComparisonCount: 40,
      currentComparisonCount: 0,
      pendingComparisonCount: 40,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      verifiedFactCount: 0,
      calculationPermitted: false,
    });
    expect(summary.blockers).toContain('One or more independent Phase 6 comparisons did not match the current owner, claim, source artifact, statement, field, or report digest.');
    expect(summary.blockers).toContain('No current separate-account Form 1095-A field comparisons are recorded; zero comparisons does not establish that no marketplace coverage or advance credit occurred.');
  });

  it('does not fall back to an earlier comparison when the latest row fails digest validation', async () => {
    const { promise } = loadInput({
      rows: [
        review({ id: '00000000-0000-4000-8000-000000000501', sequence: 1 }),
        review({
          id: '00000000-0000-4000-8000-000000000502',
          sequence: 2,
          reportedValue: 999,
        }),
      ],
    });

    const { summary } = await promise;

    expect(summary).toMatchObject({
      currentStructuredClaimCount: 1,
      requiredComparisonCount: 40,
      currentComparisonCount: 0,
      pendingComparisonCount: 40,
      currentMatchCount: 0,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('One or more independent Phase 6 comparisons did not match the current owner, claim, source artifact, statement, field, or report digest.');
    expect(summary.blockers).toContain('No current separate-account Form 1095-A field comparisons are recorded; zero comparisons does not establish that no marketplace coverage or advance credit occurred.');
  });

  it('creates an internal digest bound to the current claim report and independent comparison rows', async () => {
    const current = await loadInput({ rows: [review()] }).promise;
    const changedReport = await loadInput({
      rows: [review()],
      claims: [claim(claimId, report(101))],
    }).promise;
    const changedComparison = await loadInput({
      rows: [review({ id: '00000000-0000-4000-8000-000000000599', sequence: 2 })],
    }).promise;
    const changedArtifactLink = await loadInput({
      rows: [review()],
      artifacts: [artifact({ documentId: 'document-2' })],
    }).promise;

    expect(current.sourceReviewDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(changedReport.sourceReviewDigest).not.toBe(current.sourceReviewDigest);
    expect(changedComparison.sourceReviewDigest).not.toBe(current.sourceReviewDigest);
    expect(changedArtifactLink.sourceReviewDigest).not.toBe(current.sourceReviewDigest);
    expect(JSON.stringify(current.summary)).not.toContain(current.sourceReviewDigest);
  });

  it('fails closed when source artifacts or the independent-review ledger cannot be loaded', async () => {
    const artifactUnavailable = await loadInput({ artifactLoadStatus: 'unavailable' }).promise;
    expect(artifactUnavailable.summary).toMatchObject({
      loadStatus: 'unavailable',
      currentStructuredClaimCount: null,
      requiredComparisonCount: null,
      currentComparisonCount: null,
      pendingComparisonCount: null,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(artifactUnavailable.sourceReviewDigest).toBeNull();

    const malformedPage = await loadInput({ rows: [{
      tax_profile_id: profileId,
      tax_year: 2025,
      claim_id: claimId,
      review_sequence: 1,
    }] }).promise;
    expect(malformedPage.summary).toMatchObject({
      loadStatus: 'unavailable',
      currentComparisonCount: null,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(malformedPage.summary.blockers).toContain('The independent-review ledger query failed or returned an invalid page.');
    expect(malformedPage.sourceReviewDigest).toBeNull();
  });

  it('does not query the review ledger outside tax year 2025', async () => {
    const { promise, queries } = loadInput({ year: 2026 });
    const { summary } = await promise;

    expect(queries).toHaveLength(0);
    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      currentStructuredClaimCount: 0,
      requiredComparisonCount: 0,
      currentComparisonCount: 0,
      pendingComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('A Phase 6 claim did not match the requested owner-scoped profile and tax year.');
  });

  it('reports same-year PTC claims when the Form 1095-A comparison package is unsupported', async () => {
    const { promise, queries } = loadInput({
      year: 2026,
      claims: [{ ...claim(), tax_year: 2026 }],
    });
    const { summary } = await promise;

    expect(queries).toHaveLength(0);
    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      currentStructuredClaimCount: 0,
      requiredComparisonCount: 0,
      currentComparisonCount: 0,
      pendingComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('A persisted PTC claim exists for tax year 2026, but independent Form 1095-A source comparisons are supported only for 2025; keep the claim review-only.');
  });

  it('counts every statement in the current structured report without treating unreviewed values as zero', async () => {
    const firstStatement = report().form1095AReportedFacts.statements[0]!;
    const secondStatement = {
      ...firstStatement,
      statementRecordKey: '00000000-0000-4000-8000-000000000303',
      correctionChainKey: '00000000-0000-4000-8000-000000000304',
    };
    const { promise } = loadInput({
      claims: [claim('00000000-0000-4000-8000-000000000202', {
        form1095AReportedFacts: {
          schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
          statements: [firstStatement, secondStatement],
        },
      })],
      artifacts: [artifact({ recordId: '00000000-0000-4000-8000-000000000202' })],
      rows: [],
    });

    const { summary } = await promise;

    expect(summary).toMatchObject({
      currentStructuredClaimCount: 1,
      requiredComparisonCount: 80,
      currentComparisonCount: 0,
      pendingComparisonCount: 80,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('80 required Form 1095-A field comparison(s) are still pending for the current structured reports.');
    expect(summary.blockers).toContain('No current separate-account Form 1095-A field comparisons are recorded; zero comparisons does not establish that no marketplace coverage or advance credit occurred.');
  });

  it('requires and reconciles all Part II identity and coverage-date comparisons for V2 reports', async () => {
    const legacyReport = report().form1095AReportedFacts;
    const v2Report = {
      schemaVersion: 'phase6-form-1095-a-reported-v2',
      statements: legacyReport.statements.map((statement) => ({
        ...statement,
        coveredIndividuals: Array.from({ length: 5 }, (_, index) => ({
          lineNumber: 16 + index,
          lineStatus: 'blank' as const,
          personReference: null,
          coverageStartDate: null,
          coverageTerminationDate: null,
        })),
      })),
    };
    const { promise } = loadInput({
      claims: [claim('00000000-0000-4000-8000-000000000202', { form1095AReportedFacts: v2Report })],
      artifacts: [artifact({ recordId: '00000000-0000-4000-8000-000000000202' })],
      rows: [review({
        claim: '00000000-0000-4000-8000-000000000202',
        field: 'part_ii_line_status_16',
        month: null,
        reportedValue: 'blank',
      })],
    });

    const { summary } = await promise;
    expect(summary).toMatchObject({
      requiredComparisonCount: 60,
      currentComparisonCount: 1,
      pendingComparisonCount: 59,
      currentMatchCount: 1,
      currentConflictCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
  });
});
