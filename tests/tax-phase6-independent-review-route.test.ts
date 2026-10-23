import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

vi.mock('@/lib/auth/require-admin', () => {
    return {
    requireAdminRole: mocks.requireAdminRole,
    isAdminAuthorizationError: (error: unknown) => error instanceof mocks.MockAdminAuthorizationError,
  };
});
vi.mock('@/services/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }));

import { GET, POST } from '@/app/api/ms-admin/tax-reviews/phase6-ptc/route';
import { blankPtcStatement, buildPhase6PtcReportedFacts } from '@/features/dashboard/services/phase6-ptc-intake-adapter';

const ownerId = '00000000-0000-4000-8000-000000000001';
const reviewerId = '00000000-0000-4000-8000-000000000002';
const profileId = '00000000-0000-4000-8000-000000000003';
const claimId = '00000000-0000-4000-8000-000000000004';
const claimKey = '00000000-0000-4000-8000-000000000005';
const artifactId = '00000000-0000-4000-8000-000000000006';
const documentId = '00000000-0000-4000-8000-000000000007';
const statementKey = '00000000-0000-4000-8000-000000000008';
const chainKey = '00000000-0000-4000-8000-000000000009';
const sourceBytes = 'private 2025 Form 1095-A bytes';
const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');

const monthlyAmounts = Array.from({ length: 12 }, (_, index) => ({
  month: index + 1,
  columnAEnrollmentPremiumDollars: 100,
  columnBSLCSPPremiumDollars: 120,
  columnCAdvancePremiumTaxCreditDollars: 80,
}));
const claim = {
  id: claimId,
  claim_key: claimKey,
  supersedes_id: null,
  tax_profile_id: profileId,
  tax_year: 2025,
  credit_family: 'premium_tax_credit',
  fact_status: 'reported_needs_review',
  reported_facts: {
    form1095AReportedFacts: {
      schemaVersion: 'phase6-form-1095-a-reported-v1',
      statements: [{
        statementRecordKey: statementKey,
        correctionChainKey: chainKey,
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
  },
  created_at: '2026-10-14T10:00:00.000Z',
};

type Filter = { readonly column: string; readonly operation: 'eq' | 'gt' | 'in'; readonly value: string | number | readonly (string | number)[] };

function createAdminDouble(options: {
  readonly storedBytes?: string;
  readonly documentOwnerId?: string;
  readonly successor?: boolean;
  readonly claim?: Record<string, unknown>;
} = {}) {
  const inserts: Array<{ table: string; values: Record<string, unknown> }> = [];
  const rowsByTable: Record<string, readonly Record<string, unknown>[]> = {
    tax_federal_credit_claim_inventory: [options.claim ?? claim],
    tax_profiles: [{ id: profileId, user_id: ownerId, tax_year: 2025 }],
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
      user_id: options.documentOwnerId ?? ownerId,
      storage_path: `${ownerId}/${documentId}.pdf`,
      checksum_sha256: sourceSha256,
      file_size: 1024,
    }],
  };

  const client = {
    from(table: string) {
      return {
        select() {
          let filters: Filter[] = [];
          let rowLimit: number | null = null;
          const query: Record<string, unknown> = {
            eq(column: string, value: string | number) { filters = [...filters, { column, operation: 'eq', value }]; return query; },
            gt(column: string, value: string | number) { filters = [...filters, { column, operation: 'gt', value }]; return query; },
            in(column: string, value: readonly (string | number)[]) { filters = [...filters, { column, operation: 'in', value }]; return query; },
            order() { return query; },
            limit(value: number) { rowLimit = value; return query; },
            maybeSingle() {
              const found = rowsByTable[table]?.find((row) => filters.every((filter) => {
                if (filter.operation === 'eq') return row[filter.column] === filter.value;
                if (filter.operation === 'gt') return String(row[filter.column] ?? '') > String(filter.value);
                return (filter.value as readonly (string | number)[]).includes(row[filter.column] as string | number);
              })) ?? null;
              return Promise.resolve({ data: found, error: null });
            },
            then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
              let found = (rowsByTable[table] ?? []).filter((row) => filters.every((filter) => {
                if (filter.operation === 'eq') return row[filter.column] === filter.value;
                if (filter.operation === 'gt') return String(row[filter.column] ?? '') > String(filter.value);
                return (filter.value as readonly (string | number)[]).includes(row[filter.column] as string | number);
              }));
              if (rowLimit !== null) found = found.slice(0, rowLimit);
              return Promise.resolve({ data: found, error: null }).then(resolve, reject);
            },
          };
          return query;
        },
        insert(values: Record<string, unknown>) {
          inserts.push({ table, values });
          let selected = false;
          const query = {
            select() { selected = true; return query; },
            async single() {
              if (!selected) throw new Error('Expected select() after insert().');
              return { data: { id: '00000000-0000-4000-8000-000000000010', review_sequence: 1, ...values, created_at: '2026-10-14T11:00:00.000Z' }, error: null };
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
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf`) return { data: null, error: new Error('unexpected object') };
            return { data: new Blob([options.storedBytes ?? sourceBytes]), error: null };
          },
          async createSignedUrl(path: string) {
            if (bucket !== 'documents' || path !== `${ownerId}/${documentId}.pdf`) return { data: null, error: new Error('unexpected object') };
            return { data: { signedUrl: 'https://storage.example/private.pdf?signature=temporary' }, error: null };
          },
        };
      },
    },
  };

  if (options.successor) {
    rowsByTable.tax_federal_credit_claim_inventory = [claim, {
      ...claim,
      id: '00000000-0000-4000-8000-000000000011',
      supersedes_id: claimId,
    }];
  }

  return { client: client as never, inserts };
}

const postPayload = {
  taxYear: 2025,
  claimId,
  sourceArtifactId: artifactId,
  statementRecordKey: statementKey,
  sourceField: 'monthly_column_a',
  month: 1,
  observedValue: 100,
  unableToReconcile: false,
  sourcePage: 1,
};

describe('Phase 6 independent Form 1095-A review route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('lists only current claims with a private document linked to the same owner and does not reveal owner identifiers', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await GET({} as never, { payload: { taxYear: 2025 } } as never);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.claims).toHaveLength(1);
    expect(body.claims[0]).toMatchObject({ id: claimId, sourceArtifacts: [{ id: artifactId }] });
    expect(JSON.stringify(body)).not.toContain(ownerId);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
  });

  it('issues a short-lived signed document URL only for a current claim artifact owned by the same taxpayer', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await GET({} as never, { payload: { taxYear: 2025, claimId, sourceArtifactId: artifactId } } as never);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.signedUrl).toContain('signature=temporary');
    expect(body.expiresInSeconds).toBe(300);
    expect(body.calculationPermitted).toBe(false);
  });

  it('keeps the reviewer’s own taxpayer claim out of the review queue', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    mocks.requireAdminRole.mockResolvedValue({ user: { id: ownerId }, role: 'tax-reviewer' });
    const response = await GET({} as never, { payload: { taxYear: 2025 } } as never);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.claims).toEqual([]);
  });

  it('records a separate reviewer, the rechecked document digest, and a server-computed match without promoting facts', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST({} as never, { payload: postPayload } as never);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.review.outcome).toBe('reviewer_matches_source');
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]?.table).toBe('tax_phase6_claim_independent_reviews');
    expect(inserts[0]?.values).toMatchObject({
      tax_profile_id: profileId,
      claim_id: claimId,
      source_artifact_id: artifactId,
      source_field: 'monthly_column_a',
      month: 1,
      source_document_sha256: sourceSha256,
      review_outcome: 'reviewer_matches_source',
      reviewer_role: 'tax-reviewer',
      reviewed_by: reviewerId,
    });
    expect(inserts[0]?.values.reported_value_sha256).not.toBe('100');
    expect(inserts[0]?.values.observed_value_sha256).not.toBe('100');
  });

  it('compares a V4 Part II SSN status against the exact source field', async () => {
    const draft = blankPtcStatement('v4-route-statement', 'v4-route-chain');
    const v4Report = await buildPhase6PtcReportedFacts([{
      ...draft,
      coveredIndividuals: draft.coveredIndividuals.map((line, index) => index === 0
        ? {
          ...line,
          lineStatus: 'person_reported',
          personReference: 'unmapped',
          ssnStatus: 'reported',
          dateOfBirthStatus: 'blank',
        }
        : line),
    }]);
    const v4Claim = {
      ...claim,
      reported_facts: { form1095AReportedFacts: v4Report },
    };
    const { client, inserts } = createAdminDouble({ claim: v4Claim });
    mocks.createAdminClient.mockReturnValue(client);

    const response = await POST({} as never, {
      payload: {
        ...postPayload,
        statementRecordKey: v4Report.statements[0]!.statementRecordKey,
        sourceField: 'part_ii_ssn_status_16',
        month: null,
        observedValue: 'reported',
      },
    } as never);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.review.outcome).toBe('reviewer_matches_source');
    expect(inserts[0]?.values).toMatchObject({
      source_field: 'part_ii_ssn_status_16',
      month: null,
      review_outcome: 'reviewer_matches_source',
    });
  });

  it('computes a conflict from the observed source value rather than trusting a submitted outcome', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST({} as never, { payload: { ...postPayload, observedValue: 99 } } as never);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.review.outcome).toBe('reviewer_conflicts_with_source');
    expect(inserts[0]?.values.review_outcome).toBe('reviewer_conflicts_with_source');
  });

  it('records a reconciled blank source field distinctly from an unreadable field', async () => {
    const blankReportedClaim = {
      ...claim,
      reported_facts: {
        form1095AReportedFacts: {
          schemaVersion: 'phase6-form-1095-a-reported-v1',
          statements: [{
            statementRecordKey: statementKey,
            correctionChainKey: chainKey,
            formStatus: 'original',
            supersedesStatementRecordKey: null,
            monthlyAmounts: monthlyAmounts.map((row) => ({ ...row, columnAEnrollmentPremiumDollars: null })),
            annualTotals: {
              columnAEnrollmentPremiumDollars: null,
              columnBSLCSPPremiumDollars: 1440,
              columnCAdvancePremiumTaxCreditDollars: 960,
            },
          }],
        },
      },
    };
    const { client, inserts } = createAdminDouble({ claim: blankReportedClaim });
    mocks.createAdminClient.mockReturnValue(client);

    const response = await POST({} as never, {
      payload: { ...postPayload, observedValue: null, unableToReconcile: false },
    } as never);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.review.outcome).toBe('reviewer_matches_source');
    expect(inserts[0]?.values.observed_value_sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects self-review, a changed source object, a mismatched document owner, and a superseded claim', async () => {
    const selfReview = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(selfReview.client);
    mocks.requireAdminRole.mockResolvedValue({ user: { id: ownerId }, role: 'tax-reviewer' });
    const selfResponse = await POST({} as never, { payload: postPayload } as never);
    expect(selfResponse.status).toBe(403);

    const changedSource = createAdminDouble({ storedBytes: 'changed file' });
    mocks.createAdminClient.mockReturnValue(changedSource.client);
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
    const changedResponse = await POST({} as never, { payload: postPayload } as never);
    expect(changedResponse.status).toBe(409);
    expect(changedSource.inserts).toHaveLength(0);

    const wrongOwner = createAdminDouble({ documentOwnerId: reviewerId });
    mocks.createAdminClient.mockReturnValue(wrongOwner.client);
    const wrongOwnerResponse = await POST({} as never, { payload: postPayload } as never);
    expect(wrongOwnerResponse.status).toBe(404);
    expect(wrongOwner.inserts).toHaveLength(0);

    const superseded = createAdminDouble({ successor: true });
    mocks.createAdminClient.mockReturnValue(superseded.client);
    const supersededResponse = await POST({} as never, { payload: postPayload } as never);
    expect(supersededResponse.status).toBe(409);
    expect(superseded.inserts).toHaveLength(0);
  });

  it('requires reviewer authorization and rejects malformed field/month contracts', async () => {
    mocks.requireAdminRole.mockRejectedValue(new mocks.MockAdminAuthorizationError('Your role is not authorized for this operation.', 403));
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const denied = await GET({} as never, { payload: { taxYear: 2025 } } as never);
    expect(denied.status).toBe(403);

    const invalid = await POST({} as never, { payload: { ...postPayload, month: null } } as never);
    expect(invalid.status).toBe(400);

    const unreviewedPartIIStatus = await POST({} as never, {
      payload: {
        ...postPayload,
        sourceField: 'part_ii_ssn_status_16',
        month: null,
        observedValue: 'not_reviewed',
      },
    } as never);
    expect(unreviewedPartIIStatus.status).toBe(400);

    const unreviewedPartIStatus = await POST({} as never, {
      payload: {
        ...postPayload,
        sourceField: 'part_i_recipient_date_of_birth_status',
        month: null,
        observedValue: 'not_reviewed',
      },
    } as never);
    expect(unreviewedPartIStatus.status).toBe(400);

    const nonSourceSpouseStatus = await POST({} as never, {
      payload: {
        ...postPayload,
        sourceField: 'part_i_spouse_ssn_status',
        month: null,
        observedValue: 'not_applicable',
      },
    } as never);
    expect(nonSourceSpouseStatus.status).toBe(400);
  });
});
