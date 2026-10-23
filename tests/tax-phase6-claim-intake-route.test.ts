import { beforeEach, describe, expect, it, vi } from 'vitest';
import { blankPtcStatement, buildPhase6PtcReportedFacts } from '@/features/dashboard/services/phase6-ptc-intake-adapter';

const mocks = vi.hoisted(() => ({
  loadFullProfile: vi.fn(),
}));

interface TestSchema {
  safeParse(value: unknown): { readonly success: boolean; readonly data?: unknown };
}
interface TestContext {
  readonly payload: unknown;
  readonly supabase: unknown;
}
type TestHandler = (request: unknown, context: TestContext) => Promise<Response>;

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (options: { readonly schema: TestSchema }, handler: TestHandler) => async (request: unknown, context: TestContext) => {
    const parsed = options.schema.safeParse(context.payload);
    if (!parsed.success || parsed.data === undefined) return new Response(JSON.stringify({ error: 'Validation failed' }), { status: 400 });
    return handler(request, { ...context, payload: parsed.data });
  },
}));
vi.mock('@/services/profile/profile.service', () => ({
  loadFullProfile: mocks.loadFullProfile,
}));

import { POST } from '@/app/api/tax-accuracy/federal-return/route';

const ownerId = '00000000-0000-4000-8000-000000000001';
const profileId = '00000000-0000-4000-8000-000000000002';
const claimKey = '00000000-0000-4000-8000-000000000003';

async function maximumReportedForm1095AFacts() {
  const statements = Array.from({ length: 25 }, (_, index) => {
    const blank = blankPtcStatement(`statement-${index}`, `chain-${index}`);
    const columnBKey = (Object.keys(blank.annualTotals) as Array<keyof typeof blank.annualTotals>)[1]!;
    return {
      ...blank,
      monthlyAmounts: blank.monthlyAmounts.map((month) => ({
        ...month,
        columnAEnrollmentPremiumDollars: '0',
        [columnBKey]: '0',
        columnCAdvancePremiumTaxCreditDollars: '0',
      })),
      annualTotals: {
        ...blank.annualTotals,
        columnAEnrollmentPremiumDollars: '0',
        [columnBKey]: '0',
        columnCAdvancePremiumTaxCreditDollars: '0',
      },
    };
  });
  return { form1095AReportedFacts: await buildPhase6PtcReportedFacts(statements) };
}

function createSupabaseDouble() {
  const inserts: Array<Readonly<Record<string, unknown>>> = [];
  const client = {
    from(table: string) {
      if (table !== 'tax_federal_credit_claim_inventory') throw new Error(`Unexpected table ${table}`);
      return {
        insert(values: Readonly<Record<string, unknown>>) {
          inserts.push(values);
          return {
            select(columns: string) {
              expect(columns).toBe('id,fact_status');
              return {
                async single() {
                  return { data: { id: '00000000-0000-4000-8000-000000000004', fact_status: 'reported_needs_review' }, error: null };
                },
              };
            },
          };
        },
      };
    },
  };
  return { client: client as never, inserts };
}

describe('Phase 6 Form 1095-A claim intake route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId: profileId });
  });

  it('accepts the full bounded 25-statement report and persists only an unverified owner claim', async () => {
    const reportedFacts = await maximumReportedForm1095AFacts();
    expect(JSON.stringify(reportedFacts).length).toBeGreaterThan(32_000);
    const { client, inserts } = createSupabaseDouble();
    const response = await POST({ user: { id: ownerId } } as never, {
      payload: {
        taxYear: 2025,
        claimKey,
        creditFamily: 'premium_tax_credit',
        reportedFacts,
      },
      supabase: client,
    } as never);
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toEqual({
      saved: true,
      claimId: '00000000-0000-4000-8000-000000000004',
      factStatus: 'reported_needs_review',
      calculationPermitted: false,
    });
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({
      claim_key: claimKey,
      tax_profile_id: profileId,
      tax_year: 2025,
      credit_family: 'premium_tax_credit',
      source_document_reference: null,
    });
    expect(inserts[0]).not.toHaveProperty('fact_status');
    expect((inserts[0]?.reported_facts as typeof reportedFacts).form1095AReportedFacts.statements).toHaveLength(25);
  });

  it('does not accept a structured Form 1095-A report for a different credit family or tax year', async () => {
    const { client, inserts } = createSupabaseDouble();
    const base = {
      taxYear: 2025,
      claimKey,
      creditFamily: 'premium_tax_credit',
      reportedFacts: await maximumReportedForm1095AFacts(),
    };
    const wrongFamily = await POST({ user: { id: ownerId } } as never, {
      payload: { ...base, creditFamily: 'education' },
      supabase: client,
    } as never);
    const wrongYear = await POST({ user: { id: ownerId } } as never, {
      payload: { ...base, taxYear: 2026 },
      supabase: client,
    } as never);

    expect(wrongFamily.status).toBe(400);
    expect(wrongYear.status).toBe(400);
    expect(inserts).toHaveLength(0);
  });
});
