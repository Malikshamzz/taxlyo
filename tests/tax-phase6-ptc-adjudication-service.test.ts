import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));

import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { blankPtcStatement, buildPhase6PtcReportedFacts } from '@/features/dashboard/services/phase6-ptc-intake-adapter';
import { validateCurrentPhase6PtcSourceEvidence } from '@/services/tax-engine/persisted-phase6-ptc-adjudication-service';
import type { Database } from '@/types/database';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

const owner = { id: 'profile-2025', user_id: 'taxpayer-1', tax_year: 2025 } as const;
const documentBytes = new TextEncoder().encode('current immutable Form 1095-A source bytes');
const sourceDigest = createHash('sha256').update(documentBytes).digest('hex');

async function currentClaim() {
  const report = await buildPhase6PtcReportedFacts([blankPtcStatement('ptc-source', 'ptc-chain')]);
  return {
    id: 'ptc-claim-1',
    tax_profile_id: owner.id,
    tax_year: 2025,
    supersedes_id: null,
    credit_family: 'premium_tax_credit',
    fact_status: 'reported_needs_review',
    reported_facts: { form1095AReportedFacts: report },
  };
}

function currentArtifact() {
  return {
    id: 'artifact-1',
    tax_profile_id: owner.id,
    tax_year: 2025,
    document_id: 'document-1',
    source_record_table: 'tax_federal_credit_claim_inventory',
    source_kind: 'federal_credit',
    sha256_at_link: sourceDigest,
    evidence_status: 'uploaded_needs_review',
    created_by: owner.user_id,
    document_owner_user_id: owner.user_id,
    document_checksum_sha256: sourceDigest,
  };
}

function sourceReview() {
  return {
    summary: {
      loadStatus: 'loaded' as const,
      currentStructuredClaimCount: 1,
      requiredComparisonCount: 1,
      currentComparisonCount: 1,
      pendingComparisonCount: 0,
      currentMatchCount: 1,
      currentConflictCount: 0,
      currentUnreconciledCount: 0,
      calculationPermitted: false as const,
      verifiedFactCount: 0 as const,
      blockers: [],
    },
    sourceReviewDigest: 'a'.repeat(64),
    sourceArtifactIds: ['artifact-1'],
  };
}

function adminClient(input: { readonly documentChecksum?: string; readonly bytes?: Uint8Array } = {}) {
  const blobBuffer = Uint8Array.from(input.bytes ?? documentBytes).buffer as ArrayBuffer;
  const document = {
    id: 'document-1',
    user_id: owner.user_id,
    storage_path: 'private/1095-a.pdf',
    checksum_sha256: input.documentChecksum ?? sourceDigest,
    file_size: input.bytes?.byteLength ?? documentBytes.byteLength,
  };
  const { client } = createPaginatedSupabaseDouble({ documents: [document] });
  const admin = {
    ...(client as unknown as Record<string, unknown>),
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([blobBuffer]), error: null }),
      }),
    },
  };
  return admin as unknown as SupabaseClient<Database>;
}

describe('persisted Phase 6 PTC source evidence', () => {
  it('requires every current report comparison to match before reading linked bytes', async () => {
    const admin = adminClient();
    const result = await validateCurrentPhase6PtcSourceEvidence({
      admin,
      owner,
      claims: [await currentClaim()],
      artifacts: { loadStatus: 'loaded', records: [currentArtifact()], blockers: [] },
      sourceReview: {
        ...sourceReview(),
        summary: { ...sourceReview().summary, currentMatchCount: 0 },
      },
    });

    expect(result).toMatchObject({ ok: false, status: 409 });
  });

  it('accepts current evidence only when linked source bytes still match the immutable checksum', async () => {
    const result = await validateCurrentPhase6PtcSourceEvidence({
      admin: adminClient(),
      owner,
      claims: [await currentClaim()],
      artifacts: { loadStatus: 'loaded', records: [currentArtifact()], blockers: [] },
      sourceReview: sourceReview(),
    });

    expect(result).toMatchObject({ ok: true, digest: 'a'.repeat(64) });
    if (result.ok) expect(result.currentClaims).toHaveLength(1);
  });

  it('rejects a document whose bytes no longer match its linked digest', async () => {
    const changedBytes = new TextEncoder().encode('different source bytes');
    const result = await validateCurrentPhase6PtcSourceEvidence({
      admin: adminClient({ bytes: changedBytes }),
      owner,
      claims: [await currentClaim()],
      artifacts: { loadStatus: 'loaded', records: [currentArtifact()], blockers: [] },
      sourceReview: sourceReview(),
    });

    expect(result).toMatchObject({ ok: false, status: 409 });
    if (!result.ok) expect(result.error).toContain('source bytes no longer match');
  });
});
