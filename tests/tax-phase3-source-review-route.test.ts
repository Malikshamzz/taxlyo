import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadFullProfile: vi.fn(),
  loadPersistedSnapshot: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (_options: unknown, handler: unknown) => handler,
}));
vi.mock('@/services/profile/profile.service', () => ({
  loadFullProfile: mocks.loadFullProfile,
}));
vi.mock('@/services/supabase/admin', () => ({
  createAdminClient: mocks.createAdminClient,
}));
vi.mock('@/services/tax-engine/persisted-phase345-review-service', () => ({
  loadPersistedPhase345FactSnapshot: mocks.loadPersistedSnapshot,
}));

import { GET, POST } from '@/app/api/tax-accuracy/federal-return/source-reviews/route';

const ownerId = '00000000-0000-4000-8000-000000000001';
const profileId = '00000000-0000-4000-8000-000000000002';
const businessId = '00000000-0000-4000-8000-000000000003';
const expenseId = '00000000-0000-4000-8000-000000000004';
const artifactId = '00000000-0000-4000-8000-000000000005';
const documentId = '00000000-0000-4000-8000-000000000006';
const sourceBytes = 'tax source bytes';
const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');

function createSupabaseDouble(storedBytes: string) {
  const selectedColumns: Array<{ table: string; columns: string }> = [];
  const rowsByTable: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
    tax_return_source_artifacts: {
      id: artifactId,
      tax_profile_id: profileId,
      tax_year: 2025,
      document_id: documentId,
      source_record_table: 'tax_business_expenses',
      source_record_id: expenseId,
      source_kind: 'schedule_c',
      sha256_at_link: sourceSha256,
      evidence_status: 'uploaded_needs_review',
    },
    documents: {
      id: documentId,
      user_id: ownerId,
      storage_path: `${ownerId}/${documentId}.pdf`,
      checksum_sha256: sourceSha256,
    },
    tax_business_expenses: {
      id: expenseId,
      tax_profile_id: profileId,
      business_id: businessId,
      gross_amount_cents: 12_345,
    },
    tax_businesses: {
      id: businessId,
      tax_profile_id: profileId,
      tax_year: 2025,
    },
  };

  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          selectedColumns.push({ table, columns });
          const filters: Array<{ column: string; value: string | number }> = [];
          const query = {
            eq(column: string, value: string | number) {
              filters.push({ column, value });
              return query;
            },
            maybeSingle() {
              const row = rowsByTable[table];
              const matches = row && filters.every((filter) => row[filter.column] === filter.value);
              return Promise.resolve({ data: matches ? row : null, error: null });
            },
          };
          return query;
        },
      };
    },
    storage: {
      from(bucket: string) {
        return {
          async download(path: string) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf`) {
              return { data: null, error: new Error('unexpected storage path') };
            }
            return { data: new Blob([storedBytes]), error: null };
          },
        };
      },
    },
  };

  return { client: client as never, selectedColumns };
}

function configureAdminInsert() {
  const inserts: Array<{ table: string; values: Readonly<Record<string, unknown>> }> = [];
  mocks.createAdminClient.mockReturnValue({
    from(table: string) {
      return {
        insert(values: Readonly<Record<string, unknown>>) {
          inserts.push({ table, values });
          return {
            select() {
              return {
                async single() {
                  return {
                    data: {
                      id: '00000000-0000-4000-8000-000000000007',
                      review_sequence: 1,
                      ...values,
                      created_at: '2026-10-08T00:00:00.000Z',
                    },
                    error: null,
                  };
                },
              };
            },
          };
        },
      };
    },
  });
  return inserts;
}

const payload = {
  taxYear: 2025,
  sourceArtifactId: artifactId,
  sourceRecordTable: 'tax_business_expenses',
  sourceRecordId: expenseId,
  sourceField: 'gross_amount_cents',
  reviewOutcome: 'taxpayer_matches_source',
};

describe('Phase 3 field source-review route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('checks the stored bytes and parent business year before appending an owner claim', async () => {
    const inserts = configureAdminInsert();
    const { client, selectedColumns } = createSupabaseDouble(sourceBytes);
    const request = { user: { id: ownerId } };

    const response = await POST(request as never, { payload, supabase: client } as never);
    const body = await response.json();
    const factSelect = selectedColumns.find((selection) => selection.table === 'tax_business_expenses');

    expect(response.status).toBe(201);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(body.review.reviewStatus).toBe('current');
    expect(body.review.createdAt).toBe('2026-10-08T00:00:00.000Z');
    expect(factSelect?.columns).toBe('id,tax_profile_id,business_id,gross_amount_cents');
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase3_fact_source_reviews');
    expect(inserts[0]?.values.reviewed_by).toBe(ownerId);
    expect(inserts[0]?.values.tax_year).toBe(2025);
    expect(inserts[0]?.values.source_artifact_id).toBe(artifactId);
    expect(inserts[0]?.values.fact_value_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects a stored document whose bytes no longer match the immutable linked digest', async () => {
    const inserts = configureAdminInsert();
    const { client } = createSupabaseDouble('mutated source bytes');
    const request = { user: { id: ownerId } };

    const response = await POST(request as never, { payload, supabase: client } as never);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toContain('bytes no longer match');
    expect(inserts).toHaveLength(0);
  });

  it('returns only allowlisted current Phase 3 fields and scoped review metadata for the selected table page', async () => {
    mocks.loadPersistedSnapshot.mockResolvedValue({
      recordsByTable: {
        tax_businesses: [{ id: businessId, business_name: 'Example Consulting', recipient: 'primary' }],
        tax_business_expenses: [{
          id: expenseId,
          business_id: businessId,
          description: 'Office supplies',
          gross_amount_cents: 12_345,
          metadata: { private: 'must not be returned' },
        }],
      },
      phase3SourceReviews: [{
        id: '00000000-0000-4000-8000-000000000013',
        reviewSequence: 3,
        taxProfileId: profileId,
        taxYear: 2025,
        sourceRecordTable: 'tax_business_expenses',
        sourceRecordId: expenseId,
        sourceArtifactId: artifactId,
        sourceField: 'gross_amount_cents',
        factValueSha256: 'a'.repeat(64),
        outcome: 'taxpayer_matches_source',
        reviewedBy: ownerId,
        createdAt: '2026-10-08T00:00:00.000Z',
        reviewStatus: 'current',
        isCurrent: true,
      }],
      review: { dataQualityBlockers: [], calculationPermitted: false },
    });
    const request = { user: { id: ownerId } };

    const response = await GET(request as never, {
      payload: { taxYear: 2025, sourceRecordTable: 'tax_business_expenses', page: 0 },
      supabase: {} as never,
    } as never);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.calculationPermitted).toBe(false);
    expect(body.candidateRecords[0]).toMatchObject({
      table: 'tax_business_expenses',
      recordId: expenseId,
      label: 'Example Consulting · Office supplies',
    });
    expect(body.candidateRecords[0].fields).toContainEqual({
      field: 'gross_amount_cents',
      label: 'gross amount cents',
      value: 12_345,
    });
    expect(JSON.stringify(body)).not.toContain('must not be returned');
    expect(body.reviews[0]).not.toHaveProperty('factValueSha256');
    expect(body.reviews[0]).not.toHaveProperty('reviewedBy');

    const businessResponse = await GET(request as never, {
      payload: { taxYear: 2025, sourceRecordTable: 'tax_businesses', page: 0 },
      supabase: {} as never,
    } as never);
    const businessBody = await businessResponse.json();

    expect(businessResponse.status).toBe(200);
    expect(businessBody.candidateRecords[0].fields).toContainEqual({
      field: 'recipient',
      label: 'recipient',
      value: 'primary',
    });
  });
});
