import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadFullProfile: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (_options: unknown, handler: unknown) => handler,
}));
vi.mock('@/services/profile/profile.service', () => ({
  loadFullProfile: mocks.loadFullProfile,
}));
vi.mock('@/services/supabase/admin', () => ({
  createAdminClient: mocks.createAdminClient,
}));

import { GET, POST } from '@/app/api/tax-accuracy/federal-return/phase6-source-reviews/route';

const ownerId = '00000000-0000-4000-8000-000000000001';
const profileId = '00000000-0000-4000-8000-000000000002';
const claimId = '00000000-0000-4000-8000-000000000003';
const claimKey = '00000000-0000-4000-8000-000000000004';
const artifactId = '00000000-0000-4000-8000-000000000005';
const documentId = '00000000-0000-4000-8000-000000000006';
const statementKey = '00000000-0000-4000-8000-000000000007';
const correctionChainKey = '00000000-0000-4000-8000-000000000008';
const sourceBytes = 'private 1095-A source bytes';
const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');
type Filter =
  | { readonly column: string; readonly operation: 'eq'; readonly value: string | number }
  | { readonly column: string; readonly operation: 'in'; readonly value: readonly (string | number)[] };
const monthlyAmounts = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1,
  columnAEnrollmentPremiumDollars: 100,
  columnBSLCSPPremiumDollars: 120,
  columnCAdvancePremiumTaxCreditDollars: 80,
}));
const reportedFacts = {
  form1095AReportedFacts: {
    schemaVersion: 'phase6-form-1095-a-reported-v1',
    statements: [{
      statementRecordKey: statementKey,
      correctionChainKey,
      formStatus: 'original',
      supersedesStatementRecordKey: null,
      monthlyAmounts,
      annualTotals: {
        columnAEnrollmentPremiumDollars: 1200,
        columnBSLCSPPremiumDollars: 1440,
        columnCAdvancePremiumTaxCreditDollars: 960,
      },
    }],
  },
};

const claimRow = {
  id: claimId,
  claim_key: claimKey,
  supersedes_id: null,
  tax_profile_id: profileId,
  tax_year: 2025,
  credit_family: 'premium_tax_credit',
  reported_facts: reportedFacts,
  created_at: '2026-10-13T12:00:00.000Z',
};

function createSupabaseDouble(options: {
  storedBytes?: string;
  reviews?: ReadonlyArray<Record<string, unknown>>;
  claims?: ReadonlyArray<Record<string, unknown>>;
} = {}) {
  const storedBytes = options.storedBytes ?? sourceBytes;
  const rowsByTable: Record<string, readonly Record<string, unknown>[]> = {
    tax_federal_credit_claim_inventory: options.claims ?? [claimRow],
    tax_phase6_claim_source_reviews: options.reviews ?? [],
    tax_return_source_artifacts: [{
      id: artifactId,
      tax_profile_id: profileId,
      tax_year: 2025,
      document_id: documentId,
      source_record_table: 'tax_federal_credit_claim_inventory',
      source_record_id: claimId,
      source_kind: 'federal_credit',
      sha256_at_link: sourceSha256,
      evidence_status: 'uploaded_needs_review',
      created_by: ownerId,
    }],
    documents: [{
      id: documentId,
      user_id: ownerId,
      storage_path: `${ownerId}/${documentId}.pdf`,
      checksum_sha256: sourceSha256,
    }],
  };
  const selectedColumns: Array<{ table: string; columns: string }> = [];

  const client = {
    from(table: string) {
      return {
        select(columns: string) {
          selectedColumns.push({ table, columns });
          const filters: Filter[] = [];
          const query = {
            eq(column: string, value: string | number) {
              filters.push({ column, operation: 'eq', value });
              return query;
            },
            in(column: string, value: readonly (string | number)[]) {
              filters.push({ column, operation: 'in', value });
              return query;
            },
            gt() { return query; },
            order() { return query; },
            range() { return query; },
            maybeSingle() {
              const found = rowsByTable[table]?.find((row) => filters.every((filter) =>
                filter.operation === 'eq'
                  ? row[filter.column] === filter.value
                  : filter.value.includes(row[filter.column] as string | number),
              ));
              return Promise.resolve({ data: found ?? null, error: null });
            },
            then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
              const found = (rowsByTable[table] ?? []).filter((row) => filters.every((filter) =>
                filter.operation === 'eq'
                  ? row[filter.column] === filter.value
                  : filter.value.includes(row[filter.column] as string | number),
              ));
              return Promise.resolve({ data: found, error: null }).then(resolve, reject);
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
              return { data: null, error: new Error('unexpected storage object') };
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
                      id: '00000000-0000-4000-8000-000000000009',
                      review_sequence: 1,
                      ...values,
                      created_at: '2026-10-13T12:30:00.000Z',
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
  claimId,
  sourceArtifactId: artifactId,
  statementRecordKey: statementKey,
  sourceField: 'monthly_column_c',
  month: 3,
  reviewOutcome: 'taxpayer_matches_source',
};

describe('Phase 6 Form 1095-A source-review route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('checks owner, exact claim and linked source bytes before recording an owner comparison', async () => {
    const inserts = configureAdminInsert();
    const { client, selectedColumns } = createSupabaseDouble();
    const request = { user: { id: ownerId } };

    const response = await POST(request as never, { payload, supabase: client } as never);
    const body = await response.json();
    const claimSelect = selectedColumns.find((selection) => selection.table === 'tax_federal_credit_claim_inventory');

    expect(response.status).toBe(201);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(body.review).toMatchObject({
      claimId,
      sourceArtifactId: artifactId,
      statementRecordKey: statementKey,
      sourceField: 'monthly_column_c',
      month: 3,
      outcome: 'taxpayer_matches_source',
      reviewStatus: 'current',
    });
    expect(claimSelect?.columns).toContain('reported_facts');
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase6_claim_source_reviews');
    expect(inserts[0]?.values).toMatchObject({
      tax_profile_id: profileId,
      tax_year: 2025,
      claim_id: claimId,
      source_artifact_id: artifactId,
      statement_record_key: statementKey,
      source_field: 'monthly_column_c',
      month: 3,
      review_outcome: 'taxpayer_matches_source',
      reviewed_by: ownerId,
    });
    expect(inserts[0]?.values.reported_value_sha256).toBe(createHash('sha256').update(JSON.stringify({
      claimId,
      statementRecordKey: statementKey,
      sourceField: 'monthly_column_c',
      month: 3,
      value: 80,
    })).digest('hex'));
  });

  it('rejects bytes that differ from the immutable linked document digest', async () => {
    const inserts = configureAdminInsert();
    const { client } = createSupabaseDouble({ storedBytes: 'changed source bytes' });
    const response = await POST({ user: { id: ownerId } } as never, { payload, supabase: client } as never);
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.error).toContain('bytes no longer match');
    expect(inserts).toHaveLength(0);
  });

  it('does not return raw digests or reviewer identifiers and labels only the newest matching claim review current', async () => {
    const digest = createHash('sha256').update(JSON.stringify({
      claimId,
      statementRecordKey: statementKey,
      sourceField: 'monthly_column_c',
      month: 3,
      value: 80,
    })).digest('hex');
    const { client } = createSupabaseDouble({ reviews: [{
      id: '00000000-0000-4000-8000-000000000010',
      review_sequence: 9,
      tax_profile_id: profileId,
      tax_year: 2025,
      claim_id: claimId,
      source_artifact_id: artifactId,
      statement_record_key: statementKey,
      source_field: 'monthly_column_c',
      month: 3,
      reported_value_sha256: digest,
      review_outcome: 'taxpayer_matches_source',
      reviewed_by: ownerId,
      created_at: '2026-10-13T12:30:00.000Z',
    }] });
    const response = await GET({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, page: 0 },
      supabase: client,
    } as never);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(body.claims[0]).toMatchObject({
      id: claimId,
      isCurrentRevision: true,
      statements: [{ statementRecordKey: statementKey }],
    });
    expect(body.reviews[0]).toMatchObject({
      claimId,
      sourceField: 'monthly_column_c',
      month: 3,
      reviewStatus: 'current',
    });
    expect(body.reviews[0]).not.toHaveProperty('reportedValueSha256');
    expect(body.reviews[0]).not.toHaveProperty('reviewedBy');
  });

  it('leaves a comparison superseded when its immutable claim is later corrected', async () => {
    const successorId = '00000000-0000-4000-8000-000000000011';
    const successor = {
      ...claimRow,
      id: successorId,
      supersedes_id: claimId,
      created_at: '2026-10-14T12:00:00.000Z',
    };
    const { client } = createSupabaseDouble({ claims: [claimRow, successor], reviews: [{
      id: '00000000-0000-4000-8000-000000000010',
      review_sequence: 9,
      tax_profile_id: profileId,
      tax_year: 2025,
      claim_id: claimId,
      source_artifact_id: artifactId,
      statement_record_key: statementKey,
      source_field: 'monthly_column_c',
      month: 3,
      reported_value_sha256: createHash('sha256').update(JSON.stringify({
        claimId,
        statementRecordKey: statementKey,
        sourceField: 'monthly_column_c',
        month: 3,
        value: 80,
      })).digest('hex'),
      review_outcome: 'taxpayer_matches_source',
      reviewed_by: ownerId,
      created_at: '2026-10-13T12:30:00.000Z',
    }] });
    const response = await GET({ user: { id: ownerId } } as never, {
      payload: { taxYear: 2025, page: 0 },
      supabase: client,
    } as never);
    const body = await response.json();

    expect(body.reviews[0].reviewStatus).toBe('superseded');
    expect(body.claims.find((item: { id: string }) => item.id === claimId)?.isCurrentRevision).toBe(false);
    expect(body.claims.find((item: { id: string }) => item.id === successorId)?.isCurrentRevision).toBe(true);
  });
});


