import { describe, expect, it, vi } from 'vitest';
import { createPaginatedSupabaseDouble } from './helpers/paginated-supabase-double';

vi.mock('server-only', () => ({}));

import { loadPersistedReturnSourceArtifacts } from '@/services/tax-engine/persisted-return-source-artifact-service';

const profileId = 'profile-1';
const ownerUserId = 'user-1';
const taxYear = 2025;
const sha256 = 'a'.repeat(64);

describe('persisted source-artifact pagination', () => {
  it('loads every artifact page and chunks owner-scoped document lookups', async () => {
    const artifacts = Array.from({ length: 501 }, (_, index) => ({
      id: `artifact-${String(index + 1).padStart(4, '0')}`,
      tax_profile_id: profileId,
      tax_year: taxYear,
      document_id: `document-${String(index + 1).padStart(4, '0')}`,
      source_record_table: 'tax_federal_credit_claim_inventory',
      source_record_id: `claim-${String(index + 1).padStart(4, '0')}`,
      source_kind: 'federal_credit',
      page_locator: null,
      sha256_at_link: sha256,
      evidence_status: 'uploaded_needs_review',
    }));
    const documents = artifacts.map((artifact) => ({
      id: artifact.document_id,
      user_id: ownerUserId,
      checksum_sha256: sha256,
    }));
    const { client, queries } = createPaginatedSupabaseDouble({
      tax_return_source_artifacts: artifacts,
      documents,
    });

    const snapshot = await loadPersistedReturnSourceArtifacts(client, profileId, taxYear, ownerUserId);

    expect(snapshot.loadStatus).toBe('loaded');
    expect(snapshot.records).toHaveLength(501);
    expect(snapshot.records[500]).toMatchObject({
      id: 'artifact-0501',
      document_owner_user_id: ownerUserId,
      document_checksum_sha256: sha256,
    });
    const artifactQueries = queries.filter((query) => query.table === 'tax_return_source_artifacts');
    const documentQueries = queries.filter((query) => query.table === 'documents');
    expect(artifactQueries).toHaveLength(2);
    expect(documentQueries).toHaveLength(6);
    for (const query of artifactQueries) {
      expect(query.filters).toContainEqual({ operator: 'eq', column: 'tax_profile_id', value: profileId });
      expect(query.filters).toContainEqual({ operator: 'eq', column: 'tax_year', value: taxYear });
    }
    for (const query of documentQueries) {
      expect(query.filters).toContainEqual({ operator: 'eq', column: 'user_id', value: ownerUserId });
      const idsFilter = query.filters.find((filter) => filter.operator === 'in');
      expect(idsFilter?.operator === 'in' ? idsFilter.values.length : 0).toBeLessThanOrEqual(100);
    }
  });

  it('marks the artifact collection unavailable when a page contains a malformed row', async () => {
    const { client } = createPaginatedSupabaseDouble({
      tax_return_source_artifacts: [{ tax_profile_id: profileId, tax_year: taxYear }],
    });

    const snapshot = await loadPersistedReturnSourceArtifacts(client, profileId, taxYear, ownerUserId);

    expect(snapshot.loadStatus).toBe('unavailable');
    expect(snapshot.records).toEqual([]);
    expect(snapshot.blockers).toContain(
      'Tax-year source artifacts could not be securely loaded; no document evidence was used.',
    );
  });
});
