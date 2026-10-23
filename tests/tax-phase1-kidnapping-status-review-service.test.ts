import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { FederalFamilyFacts } from '@/engines/tax/accuracy/family-status';
import { phase1KidnappingStatusReviewFactsDigest } from '@/engines/tax/accuracy/phase1-kidnapping-status-review-contract';
import type { Database } from '@/types/database';

vi.mock('server-only', () => ({}));
vi.mock('@/services/tax-engine/persisted-row-pagination', () => ({
  readPersistedRows: vi.fn(),
  readPersistedRowsForValueChunks: vi.fn(),
}));

import {
  readPersistedRows,
  readPersistedRowsForValueChunks,
} from '@/services/tax-engine/persisted-row-pagination';
import { loadPersistedPhase1KidnappingStatusReviewFlags } from '@/services/tax-engine/persisted-phase1-kidnapping-status-review-service';

const profileId = 'profile-1';
const ownerId = 'owner-1';
const memberId = 'member-1';
const artifactId = 'artifact-1';
const taxYear = 2025;
const sourceDigest = createHash('sha256').update('locked source bytes').digest('hex');

const facts = {
  filingStatus: 'single',
  dependents: [{
    id: memberId,
    qualifyingChildResidencyException: 'kidnapping',
    qualifyingChildKidnappingFacts: { eventDate: '2024-04-01' },
    qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: null,
    qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: null,
  }],
} as unknown as FederalFamilyFacts;

const memberRow = {
  id: memberId,
  tax_profile_id: profileId,
  qualifying_child_residency_exception: 'kidnapping',
  qualifying_child_kidnapping_facts: { eventDate: '2024-04-01' },
};

const artifactRow = {
  id: artifactId,
  tax_profile_id: profileId,
  tax_year: taxYear,
  source_record_table: 'household_members',
  source_record_id: memberId,
  source_kind: 'other',
  sha256_at_link: sourceDigest,
  evidence_status: 'uploaded_needs_review',
  created_by: ownerId,
};

function reviewRow(input: {
  readonly id: string;
  readonly sequence: number;
  readonly statusKind: 'head_of_household' | 'qualifying_surviving_spouse';
  readonly finding: 'would_have_qualified' | 'would_not_have_qualified' | 'unable_to_determine';
  readonly factsDigest?: string;
  readonly evidenceReviewed?: boolean;
}): Record<string, unknown> {
  return {
    id: input.id,
    review_sequence: String(input.sequence),
    tax_profile_id: profileId,
    tax_year: taxYear,
    household_member_id: memberId,
    source_artifact_id: artifactId,
    status_kind: input.statusKind,
    finding: input.finding,
    kidnapping_facts_evidence_reviewed: input.evidenceReviewed ?? true,
    facts_sha256: input.factsDigest ?? phase1KidnappingStatusReviewFactsDigest(facts),
    source_document_sha256: sourceDigest,
    reviewer_role: 'tax-reviewer',
    reviewed_by: 'reviewer-1',
  };
}

function supabaseDouble() {
  return {
    storage: {
      from: vi.fn(() => ({
        download: vi.fn(async () => ({ data: new Blob(['locked source bytes']), error: null })),
      })),
    },
  } as unknown as SupabaseClient<Database>;
}

function mockPersistedRows(rows: readonly Record<string, unknown>[]) {
  vi.mocked(readPersistedRows).mockResolvedValue([...rows]);
  vi.mocked(readPersistedRowsForValueChunks).mockImplementation(async (_client, table) => {
    if (table === 'household_members') return [memberRow];
    if (table === 'tax_return_source_artifacts') return [artifactRow];
    return [];
  });
}

describe('persisted Phase 1 kidnapping status review service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('applies only the latest current status findings for the exact owner, year, and member', async () => {
    mockPersistedRows([
      reviewRow({ id: 'hoh-old', sequence: 1, statusKind: 'head_of_household', finding: 'would_not_have_qualified' }),
      reviewRow({ id: 'hoh-current', sequence: 2, statusKind: 'head_of_household', finding: 'would_have_qualified' }),
      reviewRow({ id: 'qss-current', sequence: 3, statusKind: 'qualifying_surviving_spouse', finding: 'unable_to_determine' }),
    ]);

    const flags = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase: supabaseDouble(),
      taxProfileId: profileId,
      taxYear,
      ownerUserId: ownerId,
      facts,
    });

    expect(flags.get(memberId)).toEqual({
      kidnappingEvidenceReviewed: true,
      headOfHouseholdEligibilityReviewed: true,
      survivingSpouseEligibilityReviewed: null,
    });
  });

  it('does not fall back to an older decision when the newest finding is stale', async () => {
    mockPersistedRows([
      reviewRow({ id: 'hoh-current-old', sequence: 1, statusKind: 'head_of_household', finding: 'would_have_qualified' }),
      reviewRow({
        id: 'hoh-stale-new',
        sequence: 2,
        statusKind: 'head_of_household',
        finding: 'would_not_have_qualified',
        factsDigest: 'f'.repeat(64),
      }),
    ]);

    const flags = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase: supabaseDouble(),
      taxProfileId: profileId,
      taxYear,
      ownerUserId: ownerId,
      facts,
    });

    expect(flags.size).toBe(0);
  });

  it('rejects source rows linked to another household member', async () => {
    mockPersistedRows([reviewRow({ id: 'hoh-current', sequence: 1, statusKind: 'head_of_household', finding: 'would_have_qualified' })]);
    vi.mocked(readPersistedRowsForValueChunks).mockImplementation(async (_client, table) => {
      if (table === 'household_members') return [memberRow];
      if (table === 'tax_return_source_artifacts') return [{ ...artifactRow, source_record_id: 'different-member' }];
      return [];
    });

    const flags = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase: supabaseDouble(),
      taxProfileId: profileId,
      taxYear,
      ownerUserId: ownerId,
      facts,
    });

    expect(flags.size).toBe(0);
  });

  it('rejects a malformed row without the explicit evidence attestation', async () => {
    const malformed = reviewRow({
      id: 'hoh-missing-evidence-attestation',
      sequence: 1,
      statusKind: 'head_of_household',
      finding: 'would_have_qualified',
    });
    delete malformed.kidnapping_facts_evidence_reviewed;
    mockPersistedRows([malformed]);

    const flags = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase: supabaseDouble(),
      taxProfileId: profileId,
      taxYear,
      ownerUserId: ownerId,
      facts,
    });

    expect(flags.size).toBe(0);
  });

  it('uses the latest current evidence attestation across both status tests', async () => {
    mockPersistedRows([
      reviewRow({ id: 'hoh-current', sequence: 1, statusKind: 'head_of_household', finding: 'would_have_qualified', evidenceReviewed: true }),
      reviewRow({ id: 'qss-later-current', sequence: 2, statusKind: 'qualifying_surviving_spouse', finding: 'unable_to_determine', evidenceReviewed: false }),
    ]);

    const flags = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase: supabaseDouble(),
      taxProfileId: profileId,
      taxYear,
      ownerUserId: ownerId,
      facts,
    });

    expect(flags.get(memberId)).toEqual({
      kidnappingEvidenceReviewed: false,
      headOfHouseholdEligibilityReviewed: true,
      survivingSpouseEligibilityReviewed: null,
    });
  });

  it('ignores a stale latest attestation and keeps the latest current evidence decision', async () => {
    mockPersistedRows([
      reviewRow({ id: 'hoh-current', sequence: 1, statusKind: 'head_of_household', finding: 'would_have_qualified', evidenceReviewed: true }),
      reviewRow({ id: 'qss-stale-new', sequence: 2, statusKind: 'qualifying_surviving_spouse', finding: 'would_not_have_qualified', evidenceReviewed: false, factsDigest: 'f'.repeat(64) }),
    ]);

    const flags = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase: supabaseDouble(),
      taxProfileId: profileId,
      taxYear,
      ownerUserId: ownerId,
      facts,
    });

    expect(flags.get(memberId)).toEqual({
      kidnappingEvidenceReviewed: true,
      headOfHouseholdEligibilityReviewed: true,
      survivingSpouseEligibilityReviewed: null,
    });
  });
});
