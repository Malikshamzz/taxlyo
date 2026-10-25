import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  requireAdminRole: vi.fn(),
  MockAdminAuthorizationError: class MockAdminAuthorizationError extends Error {
    constructor(message: string, public readonly status: 401 | 403) { super(message); }
  },
}));

vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (options: { readonly schema: { safeParse(value: unknown): { readonly success: boolean; readonly data?: unknown } } }, handler: (request: unknown, context: { readonly payload: unknown }) => Promise<Response>) => async (request: unknown, context: { readonly payload: unknown }) => {
    const parsed = options.schema.safeParse(context.payload);
    if (!parsed.success || parsed.data === undefined) return new Response(JSON.stringify({ error: 'Validation failed' }), { status: 400 });
    return handler(request, { ...context, payload: parsed.data });
  },
}));
vi.mock('@/lib/auth/require-admin', () => ({
  requireAdminRole: mocks.requireAdminRole,
  isAdminAuthorizationError: (error: unknown) => error instanceof mocks.MockAdminAuthorizationError,
}));
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));
vi.mock('server-only', () => ({}));

import { GET, POST } from '@/app/api/ms-admin/tax-reviews/phase2-w2-qualified-tips/route';

const ownerId = '00000000-0000-4000-8000-000000000101';
const reviewerId = '00000000-0000-4000-8000-000000000102';
const profileId = '00000000-0000-4000-8000-000000000103';
const w2RecordId = '00000000-0000-4000-8000-000000000104';
const artifactId = '00000000-0000-4000-8000-000000000105';
const documentId = '00000000-0000-4000-8000-000000000106';
const sourceBytes = 'Private 2025 payroll tip statement';
const sourceDigest = createHash('sha256').update(sourceBytes).digest('hex');

const criteria = {
  occupationOnIrsList: true,
  cashOrCashEquivalent: true,
  receivedFromCustomerOrTipSharing: true,
  voluntaryWithoutNonpaymentConsequence: true,
  notSubjectToNegotiation: true,
  customerOrPayorDeterminedAmount: true,
  serviceChargeRuleSatisfied: true,
  reportedOnPermittedStatementOrForm4137: true,
  notFromProhibitedService: true,
};

function createAdminDouble(options: { readonly profileOwner?: string; readonly storedBytes?: string } = {}) {
  const inserts: Array<{ readonly table: string; readonly values: Record<string, unknown> }> = [];
  const rowsByTable: Record<string, readonly Record<string, unknown>[]> = {
    tax_w2_records: [{
      id: w2RecordId,
      tax_profile_id: profileId,
      tax_year: 2025,
      recipient: 'primary',
      employer_id: 'employer-1',
      reporting_status: 'original',
      corrects_w2_id: null,
      box7_social_security_tips_cents: 100_000,
      compensation_lines: [{ kind: 'qualified_tip', amountCents: 80_000 }],
    }],
    tax_profiles: [{ id: profileId, user_id: options.profileOwner ?? ownerId, tax_year: 2025 }],
    tax_return_source_artifacts: [{
      id: artifactId,
      tax_profile_id: profileId,
      tax_year: 2025,
      document_id: documentId,
      source_record_table: 'tax_w2_records',
      source_record_id: w2RecordId,
      source_kind: 'w2_qualified_tip',
      sha256_at_link: sourceDigest,
      evidence_status: 'uploaded_needs_review',
      created_by: options.profileOwner ?? ownerId,
    }],
    documents: [{
      id: documentId,
      user_id: options.profileOwner ?? ownerId,
      storage_path: `${ownerId}/${documentId}.pdf`,
      checksum_sha256: sourceDigest,
      file_size: 1_024,
      file_name: 'payroll-tip-statement.pdf',
    }],
    tax_phase2_w2_tip_eligibility_adjudications: [],
  };

  const client = {
    from(table: string) {
      let filters: Array<{ readonly column: string; readonly value: string | number | readonly (string | number)[]; readonly operation: 'eq' | 'gt' | 'in' }> = [];
      let rowLimit: number | null = null;
      const matches = (row: Record<string, unknown>) => filters.every(({ column, value, operation }) => {
        if (operation === 'eq') return row[column] === value;
        if (operation === 'gt') return String(row[column] ?? '') > String(value);
        return (value as readonly (string | number)[]).includes(row[column] as string | number);
      });
      const selectedRows = () => {
        const rows = [...(rowsByTable[table] ?? [])].filter(matches);
        return rowLimit === null ? rows : rows.slice(0, rowLimit);
      };
      const query = {
        eq(column: string, value: string | number) { filters = [...filters, { column, value, operation: 'eq' }]; return query; },
        gt(column: string, value: string | number) { filters = [...filters, { column, value, operation: 'gt' }]; return query; },
        in(column: string, value: readonly (string | number)[]) { filters = [...filters, { column, value, operation: 'in' }]; return query; },
        order() { return query; },
        limit(value: number) { rowLimit = value; return query; },
        async maybeSingle() { return { data: selectedRows()[0] ?? null, error: null }; },
        then(resolve: (result: unknown) => unknown, reject?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: selectedRows(), error: null }).then(resolve, reject);
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          let selected = false;
          const insertQuery = {
            select() { selected = true; return insertQuery; },
            async single() {
              if (!selected) throw new Error('Expected select() after insert().');
              return {
                data: {
                  id: '00000000-0000-4000-8000-000000000107',
                  review_sequence: 1,
                  ...values,
                  created_at: '2026-10-24T00:00:00.000Z',
                },
                error: null,
              };
            },
          };
          return insertQuery;
        },
      };
      return {
        select() { return query; },
        insert: query.insert,
      };
    },
    storage: {
      from(bucket: string) {
        return {
          async download(path: string) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf`) {
              return { data: null, error: new Error('Unexpected source object.') };
            }
            return { data: new Blob([options.storedBytes ?? sourceBytes]), error: null };
          },
          async createSignedUrl(path: string, expiresInSeconds: number) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf` || expiresInSeconds !== 300) {
              return { data: null, error: new Error('Unexpected source object.') };
            }
            return { data: { signedUrl: 'https://storage.example/private-payroll.pdf?signature=temporary' }, error: null };
          },
        };
      },
    },
  };
  return { client: client as never, inserts };
}

function request(payload: unknown) {
  return { payload } as never;
}

function reviewPayload(overrides: Record<string, unknown> = {}) {
  return {
    taxYear: 2025,
    w2RecordId,
    sourceArtifactId: artifactId,
    occupationCode: '101',
    criteria,
    observedAmountDollars: '800.00',
    unableToReconcile: false,
    sourcePage: 1,
    ...overrides,
  };
}

describe('Phase 2 W-2 qualified-tip reviewer route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('rejects callers without the tax-reviewer role before loading taxpayer data', async () => {
    mocks.requireAdminRole.mockRejectedValue(new mocks.MockAdminAuthorizationError('Admin access required.', 403));
    const response = await POST({} as never, request(reviewPayload()));

    expect(response.status).toBe(403);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });

  it('blocks self-review before reading the supporting source or writing an adjudication', async () => {
    const { client, inserts } = createAdminDouble({ profileOwner: reviewerId });
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST({} as never, request(reviewPayload()));
    const body = await response.json();

    expect(response.status).toBe(403);
    expect(body.error).toContain('cannot review their own');
    expect(inserts).toHaveLength(0);
  });

  it('opens only the exact non-owner checksum-verified tip-support document', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await GET({} as never, request({ taxYear: 2025, w2RecordId, sourceArtifactId: artifactId }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.signedUrl).toContain('signature=temporary');
    expect(body.expiresInSeconds).toBe(300);
    expect(body.w2RecordId).toBe(w2RecordId);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
  });

  it('lists only reviewable positive W-2 tip claims in the reviewer queue', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await GET({} as never, request({ taxYear: 2025 }));
    const body = await response.json() as { readonly records: readonly Record<string, unknown>[] };

    expect(response.status).toBe(200);
    expect(body.records).toHaveLength(1);
    expect(body.records[0]).toMatchObject({
      taxYear: 2025,
      record: { id: w2RecordId, qualifiedTipDollars: '800.00' },
      sourceArtifact: { id: artifactId, w2RecordId },
    });
  });

  it('rechecks the exact private source and appends only digests for a valid independent finding', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST({} as never, request(reviewPayload()));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe('tax_phase2_w2_tip_eligibility_adjudications');
    expect(inserts[0].values).toMatchObject({
      tax_profile_id: profileId,
      tax_year: 2025,
      w2_record_id: w2RecordId,
      source_artifact_id: artifactId,
      source_document_sha256: sourceDigest,
      reviewer_role: 'tax-reviewer',
      reviewed_by: reviewerId,
      amount_review_outcome: 'reviewer_matches_source',
      adjudication_status: 'eligible_candidate',
      rule_package_version: '2025-section224-final-v1',
    });
    expect(inserts[0].values).not.toHaveProperty('observed_amount_cents');
    expect(inserts[0].values).not.toHaveProperty('observed_amount_dollars');
    expect(JSON.stringify(inserts[0].values)).not.toContain('80000');
  });

  it('rejects modified source bytes and malformed review facts without writing', async () => {
    const changedBytes = createAdminDouble({ storedBytes: 'modified payroll statement' });
    mocks.createAdminClient.mockReturnValue(changedBytes.client);
    const staleSource = await POST({} as never, request(reviewPayload()));
    expect(staleSource.status).toBe(409);
    expect(changedBytes.inserts).toHaveLength(0);

    const invalidCriteria = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(invalidCriteria.client);
    const invalid = await POST({} as never, request(reviewPayload({ criteria: { ...criteria, extraCriterion: true } })));
    expect(invalid.status).toBe(400);
    expect(invalidCriteria.inserts).toHaveLength(0);
  });
});
