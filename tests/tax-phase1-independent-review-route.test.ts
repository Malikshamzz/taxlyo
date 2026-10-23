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

import { GET, POST } from '@/app/api/ms-admin/tax-reviews/phase1-household/route';

const ownerId = '00000000-0000-4000-8000-000000000001';
const reviewerId = '00000000-0000-4000-8000-000000000002';
const profileId = '00000000-0000-4000-8000-000000000003';
const memberId = '00000000-0000-4000-8000-000000000004';
const artifactId = '00000000-0000-4000-8000-000000000005';
const documentId = '00000000-0000-4000-8000-000000000006';
const sourceBytes = 'private household evidence bytes';
const sourceSha256 = createHash('sha256').update(sourceBytes).digest('hex');

type Filter = { readonly column: string; readonly operation: 'eq' | 'gt' | 'in'; readonly value: string | number | readonly (string | number)[] };

function createAdminDouble(options: { readonly ownerUserId?: string; readonly storedBytes?: string } = {}) {
  const inserts: Array<{ table: string; values: Record<string, unknown> }> = [];
  const rowsByTable: Record<string, readonly Record<string, unknown>[]> = {
    tax_profiles: [{ id: profileId, user_id: options.ownerUserId ?? ownerId, tax_year: 2025 }],
    household_members: [{
      id: memberId,
      tax_profile_id: profileId,
      relationship: 'daughter',
      date_of_birth: '2010-02-28',
      tax_citizenship_status: 'us_citizen',
      tax_is_blind: false,
      date_of_death: null,
      was_alive_at_tax_year_end: true,
      qualifying_child_residency_exception: 'none',
      qualifying_child_placement_type: null,
      qualifying_child_placement_date: null,
      residency_nights_since_placement: null,
      qualifying_child_required_hospital_stay: null,
      qualifying_child_hospital_first_night: null,
      qualifying_child_first_night_home_after_hospital: null,
      qualifying_child_hospital_nights_with_taxpayer: null,
      qualifying_child_would_have_resided_but_for_hospitalization: null,
      qualifying_child_temporary_absence_periods: [
        { firstNight: '2025-03-01', lastNight: '2025-03-02', absentPerson: 'dependent', reason: 'education' },
      ],
      qualifying_child_kidnapping_facts: {
        kidnappingDate: '2025-05-01',
        returnDate: '2025-06-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 80,
        nightsWithTaxpayerAfterReturn: 50,
      },
      qualifying_child_tiebreaker_nights_with_taxpayer: 200,
      qualifying_child_other_claimants_inventory_complete: true,
      qualifying_child_other_claimants: [{
        claimantId: 'private-profile-row-key-must-not-leak',
        qualifiesAsQualifyingChild: true,
        biologicalOrAdoptiveParentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: true,
        adjustedGrossIncomeDollars: 50000,
        nightsWithChild: 200,
      }],
      qualifying_child_section152e_facts: {
        separationBasis: 'no_qualifying_separation',
        custody: { nightsWithParent1: 180, nightsWithParent2: 185 },
      },
      is_taxpayer_biological_or_adoptive_parent: true,
      is_spouse_biological_or_adoptive_parent: false,
      residency_nights_with_taxpayer: 200,
      full_time_student_months: 0,
      is_permanently_and_totally_disabled: false,
      gross_income_cents: 0,
      total_support_cents: 100000,
      support_provided_by_taxpayer_cents: 80000,
      support_provided_by_member_cents: 10000,
      filed_joint_return: false,
      joint_return_only_for_refund: null,
      relationship_valid_under_local_law: true,
      is_qualifying_child_of_another_taxpayer: false,
      is_designated_claimant_under_multiple_support_agreement: false,
      first_name: 'Should not be sent to the reviewer UI',
      last_name: 'Private',
    }],
    tax_return_source_artifacts: [{
      id: artifactId,
      tax_profile_id: profileId,
      tax_year: 2025,
      document_id: documentId,
      source_record_table: 'household_members',
      source_record_id: memberId,
      source_kind: 'taxpayer_identity',
      sha256_at_link: sourceSha256,
      evidence_status: 'uploaded_needs_review',
      created_by: options.ownerUserId ?? ownerId,
    }],
    documents: [{
      id: documentId,
      user_id: options.ownerUserId ?? ownerId,
      storage_path: `${ownerId}/${documentId}.pdf`,
      checksum_sha256: sourceSha256,
      file_size: 1024,
    }],
    tax_phase1_household_independent_reviews: [],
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
              return { data: { id: '00000000-0000-4000-8000-000000000007', review_sequence: 1, ...values, created_at: '2026-10-14T11:00:00.000Z' }, error: null };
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
            return { data: { signedUrl: 'https://storage.example/private-household.pdf?signature=temporary' }, error: null };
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

function nextRequest(url: string): never {
  return new Request(url) as never;
}

async function responseBody(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

describe('Phase 1 independent household source review route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
    mocks.requireAdminRole.mockResolvedValue({ user: { id: reviewerId }, role: 'tax-reviewer' });
  });

  it('lists owner-separated household rows without names and keeps all evidence review-only', async () => {
    const { client } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);

    const response = await GET(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase1-household'), request({ taxYear: 2025 }));
    const body = await responseBody(response);
    expect(response.status).toBe(200);
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    const claims = body.claims as Array<Record<string, unknown>>;
    expect(claims).toHaveLength(1);
    expect(claims[0].label).toContain('daughter');
    expect(JSON.stringify(body)).not.toContain('Should not be sent to the reviewer UI');
    expect(JSON.stringify(body)).not.toContain('Private');
    expect(JSON.stringify(body)).not.toContain('private-profile-row-key-must-not-leak');
    expect(claims[0].sourceArtifacts).toEqual([{ id: artifactId }]);
    const fields = claims[0].fields as Array<Record<string, unknown>>;
    expect(fields.map((field) => field.field)).toEqual(expect.arrayContaining([
      'qualifying_child_temporary_absence_periods',
      'qualifying_child_kidnapping_facts',
      'qualifying_child_other_claimants',
      'qualifying_child_section152e_facts',
    ]));
    expect(fields.find((field) => field.field === 'qualifying_child_other_claimants')?.value)
      .toMatchObject([{ claimantId: 'claimant-1' }]);
  });

  it('rechecks document bytes and computes a source comparison without storing the transcription', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);

    const response = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase1-household'), request({
      taxYear: 2025,
      householdMemberId: memberId,
      sourceArtifactId: artifactId,
      sourceField: 'relationship',
      observedValue: 'daughter',
      unableToReconcile: false,
      sourcePage: 2,
    }));
    const body = await responseBody(response);
    expect(response.status).toBe(201);
    expect((body.review as Record<string, unknown>).outcome).toBe('reviewer_matches_source');
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].table).toBe('tax_phase1_household_independent_reviews');
    expect(inserts[0].values).toMatchObject({
      reviewed_by: reviewerId,
      reviewer_role: 'tax-reviewer',
      source_document_sha256: sourceSha256,
      review_outcome: 'reviewer_matches_source',
    });
    expect(inserts[0].values).not.toHaveProperty('observed_value');
  });

  it('blocks self-review and changed source bytes', async () => {
    const selfOwned = createAdminDouble({ ownerUserId: reviewerId });
    mocks.createAdminClient.mockReturnValue(selfOwned.client);
    const payload = {
      taxYear: 2025,
      householdMemberId: memberId,
      sourceArtifactId: artifactId,
      sourceField: 'relationship',
      observedValue: 'daughter',
      unableToReconcile: false,
      sourcePage: null,
    };

    const selfReview = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase1-household'), request(payload));
    expect(selfReview.status).toBe(403);

    const changedBytes = createAdminDouble({ storedBytes: 'changed private household source bytes' });
    mocks.createAdminClient.mockReturnValue(changedBytes.client);
    const staleSource = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase1-household'), request(payload));
    expect(staleSource.status).toBe(409);
    expect(changedBytes.inserts).toHaveLength(0);
  });

  it('compares structured claimant facts while storing only digests and redacting row keys', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase1-household'), request({
      taxYear: 2025,
      householdMemberId: memberId,
      sourceArtifactId: artifactId,
      sourceField: 'qualifying_child_other_claimants',
      observedValue: [{
        claimantId: 'reviewer-local-label',
        qualifiesAsQualifyingChild: true,
        biologicalOrAdoptiveParentCount: 1,
        jointReturnOfBothParents: false,
        claimsChild: true,
        adjustedGrossIncomeDollars: 50000,
        nightsWithChild: 200,
      }],
      unableToReconcile: false,
      sourcePage: 4,
    }));
    const body = await responseBody(response);
    expect(response.status).toBe(201);
    expect((body.review as Record<string, unknown>).outcome).toBe('reviewer_matches_source');
    expect(inserts[0].values.source_field).toBe('qualifying_child_other_claimants');
    expect(inserts[0].values.reported_value_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(inserts[0].values.observed_value_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(inserts[0].values)).not.toContain('private-profile-row-key-must-not-leak');
    expect(JSON.stringify(inserts[0].values)).not.toContain('reviewer-local-label');
    expect(JSON.stringify(inserts[0].values)).not.toContain('50000');
  });

  it('rejects malformed nested source observations without inserting a review', async () => {
    const { client, inserts } = createAdminDouble();
    mocks.createAdminClient.mockReturnValue(client);
    const response = await POST(nextRequest('https://taxlayer.local/api/ms-admin/tax-reviews/phase1-household'), request({
      taxYear: 2025,
      householdMemberId: memberId,
      sourceArtifactId: artifactId,
      sourceField: 'qualifying_child_temporary_absence_periods',
      observedValue: [{ firstNight: '2025-02-30', lastNight: '2025-03-02', absentPerson: 'dependent', reason: 'education' }],
      unableToReconcile: false,
      sourcePage: 4,
    }));
    expect(response.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });
});
