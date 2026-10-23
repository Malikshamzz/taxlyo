import { describe, expect, it } from 'vitest';
import { createPhase3FactValueDigest } from '@/services/tax-engine/phase3-source-review-contract';
import { evaluatePhase3SourceReviews } from '@/services/tax-engine/phase3-source-review-evaluation';

const taxProfileId = 'profile-1';
const taxYear = 2025;
const expense = {
  id: 'expense-1',
  tax_profile_id: taxProfileId,
  business_id: 'business-1',
  gross_amount_cents: 12_345,
};

function reviewRow(overrides: Readonly<Record<string, unknown>> = {}) {
  return {
    id: 'review-1',
    review_sequence: 1,
    tax_profile_id: taxProfileId,
    tax_year: taxYear,
    source_record_table: 'tax_business_expenses',
    source_record_id: expense.id,
    source_artifact_id: 'artifact-1',
    source_field: 'gross_amount_cents',
    fact_value_sha256: createPhase3FactValueDigest({
      table: 'tax_business_expenses', recordId: expense.id, field: 'gross_amount_cents', value: expense.gross_amount_cents,
    }),
    review_outcome: 'taxpayer_matches_source',
    reviewed_by: 'owner-1',
    created_at: '2026-10-08T00:00:00.000Z',
    ...overrides,
  };
}

describe('Phase 3 source-review evaluation', () => {
  it('accepts a current taxpayer match as review evidence while keeping it unverified', () => {
    const result = evaluatePhase3SourceReviews({
      reviewRows: [reviewRow()],
      factRowsByTable: { tax_business_expenses: [expense] },
      taxProfileId,
      taxYear,
    });

    expect(result.blockers).toEqual([]);
    expect(result.statuses[0]?.isCurrent).toBe(true);
    expect(result.statuses[0]?.outcome).toBe('taxpayer_matches_source');
  });

  it('blocks a source conflict and detects a claim made against a value that later changed', () => {
    const currentConflict = reviewRow({ review_outcome: 'taxpayer_conflicts_with_source' });
    const stale = reviewRow({
      id: 'review-2',
      fact_value_sha256: createPhase3FactValueDigest({
        table: 'tax_business_expenses', recordId: expense.id, field: 'gross_amount_cents', value: 10_000,
      }),
    });

    const conflictResult = evaluatePhase3SourceReviews({
      reviewRows: [currentConflict],
      factRowsByTable: { tax_business_expenses: [expense] },
      taxProfileId,
      taxYear,
    });

    const staleResult = evaluatePhase3SourceReviews({
      reviewRows: [stale],
      factRowsByTable: { tax_business_expenses: [expense] },
      taxProfileId,
      taxYear,
    });

    expect(conflictResult.statuses[0]?.reviewStatus).toBe('current');
    expect(conflictResult.blockers).toContain('1 current Phase 3 taxpayer source-review claim(s) report a conflict between a persisted fact and its linked source document.');
    expect(staleResult.statuses[0]?.reviewStatus).toBe('stale');
    expect(staleResult.blockers).toContain('1 Phase 3 taxpayer source-review claim(s) are stale or reference a field value that is no longer present.');
  });

  it('allows a newer append-only claim to supersede an old conflict or stale digest', () => {
    const conflict = reviewRow({ review_outcome: 'taxpayer_conflicts_with_source' });
    const laterMatch = reviewRow({
      id: 'review-2',
      review_sequence: 2,
      review_outcome: 'taxpayer_matches_source',
      created_at: '2026-10-08T00:00:01.000Z',
    });
    const result = evaluatePhase3SourceReviews({
      reviewRows: [conflict, laterMatch],
      factRowsByTable: { tax_business_expenses: [expense] },
      taxProfileId,
      taxYear,
    });

    expect(result.statuses.map((status) => status.reviewStatus)).toEqual(['superseded', 'current']);
    expect(result.blockers).toEqual([]);
  });

  it('rejects malformed review identities and cross-profile/year claims', () => {
    const result = evaluatePhase3SourceReviews({
      reviewRows: [
        reviewRow({ source_field: 'metadata' }),
        reviewRow({ id: 'review-3', tax_profile_id: 'other-profile' }),
      ],
      factRowsByTable: { tax_business_expenses: [expense] },
      taxProfileId,
      taxYear,
    });

    expect(result.statuses).toHaveLength(0);
    expect(result.blockers).toContain('Phase 3 field source-review row 1 has an invalid table, field, digest, outcome, or review identity.');
    expect(result.blockers).toContain('Phase 3 field source-review row 2 did not match the requested owner and tax year.');
  });
});
