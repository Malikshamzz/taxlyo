import { describe, expect, it, vi } from 'vitest';
import {
  phase2Form8919ReportedValueDigest,
} from '@/engines/tax/accuracy/phase2-form8919-independent-review-contract';

vi.mock('server-only', () => ({}));

import { loadPersistedPhase2Form8919IndependentReviewSummary } from '@/services/tax-engine/persisted-phase2-form8919-independent-review-service';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const profileId = '00000000-0000-4000-8000-000000000101';
const ownerUserId = '00000000-0000-4000-8000-000000000102';
const reviewerId = '00000000-0000-4000-8000-000000000103';
const recipientFactId = '00000000-0000-4000-8000-000000000201';
const artifactId = '00000000-0000-4000-8000-000000000301';
const sourceDigest = 'a'.repeat(64);

function fact(input: { readonly id?: string; readonly wages?: number; readonly taxYear?: 2024 | 2025 | 2026 } = {}) {
  const taxYear = input.taxYear ?? 2025;
  return {
    id: input.id ?? recipientFactId,
    tax_profile_id: profileId,
    tax_year: input.taxYear ?? 2025,
    recipient: 'primary',
    filing_status: 'filed',
    data_source: 'user_entered',
    employers: [{
      formPage: 1,
      lineNumber: 1,
      firmName: 'Example Employer',
      federalIdentificationNumber: '12-3456789',
      reasonCode: 'A',
      irsCorrespondenceDate: `${taxYear}-04-10`,
      received1099MiscOrNec: false,
      wagesWithoutFicaWithholdingCents: input.wages ?? 420_000,
    }],
  };
}

function artifact(input: {
  readonly id?: string;
  readonly factId?: string;
  readonly profile?: string;
  readonly owner?: string;
  readonly documentOwner?: string;
  readonly linkedDigest?: string;
  readonly documentDigest?: string;
  readonly kind?: string;
  readonly taxYear?: 2024 | 2025 | 2026;
} = {}) {
  return {
    id: input.id ?? artifactId,
    tax_profile_id: input.profile ?? profileId,
    tax_year: input.taxYear ?? 2025,
    source_record_table: 'tax_form_8919_recipient_facts',
    source_record_id: input.factId ?? recipientFactId,
    source_kind: input.kind ?? 'form_8919',
    evidence_status: 'uploaded_needs_review',
    created_by: input.owner ?? ownerUserId,
    sha256_at_link: input.linkedDigest ?? sourceDigest,
    document_owner_user_id: input.documentOwner ?? ownerUserId,
    document_checksum_sha256: input.documentDigest ?? sourceDigest,
  };
}

function review(input: {
  readonly id?: string;
  readonly sequence?: number;
  readonly field?: 'firm_name' | 'wages_without_fica_withholding_cents';
  readonly savedValue?: string | number;
  readonly observedValue?: string | number | null;
  readonly outcome?: string;
  readonly factId?: string;
  readonly artifact?: string;
  readonly profile?: string;
  readonly reviewer?: string;
  readonly role?: string;
  readonly sourceDocumentDigest?: string;
  readonly taxYear?: 2024 | 2025 | 2026;
} = {}) {
  const field = input.field ?? 'firm_name';
  const page = 1;
  const line = 1;
  const value = input.savedValue ?? (field === 'firm_name' ? 'Example Employer' : 420_000);
  const sourceField = field;
  const reportedDigest = phase2Form8919ReportedValueDigest({
    recipientFactId: input.factId ?? recipientFactId,
    employerPage: page,
    employerLine: line,
    sourceField,
    value,
  });
  const outcome = input.outcome ?? 'reviewer_matches_source';
  const observedDigest = input.observedValue === null
    ? null
    : phase2Form8919ReportedValueDigest({
      recipientFactId: input.factId ?? recipientFactId,
      employerPage: page,
      employerLine: line,
      sourceField,
      value: input.observedValue ?? value,
    });
  return {
    id: input.id ?? '00000000-0000-4000-8000-000000000401',
    review_sequence: input.sequence ?? 1,
    tax_profile_id: input.profile ?? profileId,
    tax_year: input.taxYear ?? 2025,
    recipient_fact_id: input.factId ?? recipientFactId,
    source_artifact_id: input.artifact ?? artifactId,
    employer_page: page,
    employer_line: line,
    source_field: field,
    reported_value_sha256: reportedDigest,
    observed_value_sha256: outcome === 'reviewer_unable_to_reconcile' ? null : observedDigest,
    source_document_sha256: input.sourceDocumentDigest ?? sourceDigest,
    review_outcome: outcome,
    reviewer_role: input.role ?? 'tax-reviewer',
    reviewed_by: input.reviewer ?? reviewerId,
  };
}

function load(input: {
  readonly facts?: readonly Record<string, unknown>[];
  readonly artifacts?: readonly Record<string, unknown>[];
  readonly artifactLoadStatus?: 'loaded' | 'unavailable';
  readonly reviews?: readonly Record<string, unknown>[];
  readonly taxYear?: 2024 | 2025 | 2026;
} = {}) {
  const { client, queries } = createPaginatedSupabaseDouble({
    tax_phase2_form8919_independent_reviews: input.reviews ?? [],
  });
  return {
    queries,
    promise: loadPersistedPhase2Form8919IndependentReviewSummary({
      supabase: client,
      taxProfileId: profileId,
      taxYear: input.taxYear ?? 2025,
      ownerUserId,
      recipientFacts: input.facts ?? [fact()],
      sourceArtifacts: {
        loadStatus: input.artifactLoadStatus ?? 'loaded',
        records: input.artifacts ?? [artifact()],
      },
    }),
  };
}

describe('Phase 2 Form 8919 independent source comparison', () => {
  it('hashes EIN and SSN values in normalized form and binds values to the exact recipient line and field', () => {
    const base = {
      recipientFactId,
      employerPage: 1,
      employerLine: 1,
      sourceField: 'federal_identification_number' as const,
    };
    expect(phase2Form8919ReportedValueDigest({ ...base, value: '12-3456789' }))
      .toBe(phase2Form8919ReportedValueDigest({ ...base, value: '123456789' }));
    expect(phase2Form8919ReportedValueDigest({ ...base, value: '12-3456789', employerLine: 2 }))
      .not.toBe(phase2Form8919ReportedValueDigest({ ...base, value: '12-3456789' }));
    expect(phase2Form8919ReportedValueDigest({
      recipientFactId,
      employerPage: 1,
      employerLine: 1,
      sourceField: 'irs_correspondence_date',
      value: '2025-02-30',
    })).toBeNull();
  });

  it('counts only a current comparison bound to the owner, filed fact row, artifact checksum, and reviewer', async () => {
    const { promise, queries } = load({ reviews: [review()] });
    const { summary } = await promise;
    expect(summary).toMatchObject({
      loadStatus: 'loaded',
      linkedSourceCount: 1,
      currentComparisonCount: 1,
      currentMatchCount: 1,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      staleComparisonCount: 0,
      calculationPermitted: false,
      verifiedFactCount: 0,
    });
    expect(summary.blockers).toContain('Selected Form 8919 comparisons verify transcription only; worker classification, IRS agreement, eligibility, tax treatment, and complete payroll liability remain unresolved.');
    expect(JSON.stringify(summary)).not.toContain(sourceDigest);
    expect(JSON.stringify(summary)).not.toContain('12-3456789');
    expect(queries.map((query) => query.table)).toEqual(['tax_phase2_form8919_independent_reviews']);
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2025 });
  });

  it('loads and reconciles the requested 2024 Form 8919 comparison year', async () => {
    const { promise, queries } = load({
      taxYear: 2024,
      facts: [fact({ taxYear: 2024 })],
      artifacts: [artifact({ taxYear: 2024 })],
      reviews: [review({ taxYear: 2024 })],
    });
    const { summary } = await promise;
    expect(summary).toMatchObject({ loadStatus: 'loaded', linkedSourceCount: 1, currentMatchCount: 1, verifiedFactCount: 0 });
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2024 });
  });

  it('loads 2026 source comparisons but marks every result provisional because the annual forms are drafts', async () => {
    const { promise, queries } = load({
      taxYear: 2026,
      facts: [fact({ taxYear: 2026 })],
      artifacts: [artifact({ taxYear: 2026 })],
      reviews: [review({ taxYear: 2026 })],
    });
    const { summary } = await promise;
    expect(summary).toMatchObject({ loadStatus: 'loaded', linkedSourceCount: 1, currentMatchCount: 1, verifiedFactCount: 0, calculationPermitted: false });
    expect(summary.blockers).toContain('2026 Form 8919 review uses early-release IRS draft forms and is provisional; this source comparison does not authorize filing or calculation.');
    expect(queries[0]?.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: 2026 });
  });

  it('marks the latest comparison stale after the employer fact changes and rejects invalid source ownership', async () => {
    const stale = await load({
      facts: [fact({ wages: 450_000 })],
      reviews: [review({ field: 'wages_without_fica_withholding_cents', savedValue: 420_000 })],
    }).promise;
    expect(stale.summary).toMatchObject({ currentComparisonCount: 0, staleComparisonCount: 1, verifiedFactCount: 0 });

    const invalidArtifact = await load({ artifacts: [artifact({ documentDigest: 'b'.repeat(64) })] }).promise;
    expect(invalidArtifact.summary).toMatchObject({ linkedSourceCount: 0, currentComparisonCount: 0, verifiedFactCount: 0 });
    expect(invalidArtifact.summary.blockers).toContain('One or more Form 8919 source links did not match the owner, 2025 filed fact row, evidence category, or immutable document checksum.');

    const selfReview = await load({ reviews: [review({ reviewer: ownerUserId })] }).promise;
    expect(selfReview.summary.currentComparisonCount).toBe(0);
  });

  it('keeps filed facts blocked when there is no linked source, and fails closed when artifacts cannot load', async () => {
    const noSource = await load({ artifacts: [] }).promise;
    expect(noSource.summary).toMatchObject({ linkedSourceCount: 0, currentComparisonCount: 0, calculationPermitted: false, verifiedFactCount: 0 });
    expect(noSource.summary.blockers).toContain('Filed Form 8919 facts have no checksum-linked source documents for independent comparison.');

    const unavailable = await load({ artifactLoadStatus: 'unavailable' }).promise;
    expect(unavailable.summary).toMatchObject({ loadStatus: 'unavailable', linkedSourceCount: null, calculationPermitted: false, verifiedFactCount: 0 });
  });
});
