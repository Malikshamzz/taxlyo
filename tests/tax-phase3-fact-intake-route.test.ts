import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-security', () => ({
  withApiSecurity: (_options: unknown, handler: unknown) => handler,
}));
vi.mock('@/services/supabase/admin', () => ({
  createAdminClient: mocks.createAdminClient,
}));

import { GET, POST, phase3FactRequestSchema } from '@/app/api/tax-accuracy/federal-return/phase3-facts/route';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';

const ownerId = '00000000-0000-4000-8000-000000000001';
const profileId = '00000000-0000-4000-8000-000000000002';
const businessId = '00000000-0000-4000-8000-000000000003';
const recordId = '00000000-0000-4000-8000-000000000004';
const unprovidedCogsFields = Object.fromEntries(
  PHASE3_COGS_WORKPAPER_FIELDS.map((field) => [field.key, null]),
);
const intakeMigration = readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261024210000_phase2_schedule1a_business_tip_deduction_components.sql'),
  'utf8',
);
const deductionColumnCorrectionMigration = readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261024220000_phase2_schedule1a_business_tip_column_name_correction.sql'),
  'utf8',
);
const supersessionMigration = readFileSync(
  path.join(__dirname, '..', 'supabase', 'migrations', '20261008050602_phase3_fact_supersession_workflow.sql'),
  'utf8',
);

function createSupabaseDouble(
  businessYear = 2025,
  extraRowsByTable: Readonly<Record<string, readonly Record<string, unknown>[]>> = {},
) {
  const client = {
    from(table: string) {
      return {
        select(columns?: string) {
          const filters: Array<{
            column: string;
            value: string | number | readonly (string | number)[];
            operation: 'eq' | 'neq' | 'gt' | 'in';
          }> = [];
          const query = {
            eq(column: string, value: string | number) {
              filters.push({ column, value, operation: 'eq' });
              return query;
            },
            neq(column: string, value: string | number) {
              filters.push({ column, value, operation: 'neq' });
              return query;
            },
            in(column: string, values: readonly (string | number)[]) {
              filters.push({ column, value: values, operation: 'in' });
              return query;
            },
            gt(column: string, value: string | number) {
              filters.push({ column, value, operation: 'gt' });
              return query;
            },
            order() { return query; },
            limit(count: number) {
              if (table === 'tax_profiles') return query;
              const defaultRows = table === 'tax_1099_forms'
                ? [{
                  id: recordId,
                  payer_name: 'Client Inc.',
                  form_type: '1099_nec',
                  reporting_status: 'original',
                  corrects_form_id: null,
                  tax_profile_id: profileId,
                  business_id: businessId,
                }]
                : [{
                  id: businessId,
                  business_name: 'Design studio',
                  recipient: 'primary',
                  tax_profile_id: profileId,
                  tax_year: 2025,
                }];
              const rows = extraRowsByTable[table] ?? defaultRows;
              const filteredRows = rows
                .filter((row) => filters.every((filter) => {
                  if (filter.operation === 'gt') {
                    return String(row[filter.column as keyof typeof row]) > String(filter.value);
                  }
                  if (filter.operation === 'in') {
                    return Array.isArray(filter.value)
                      && filter.value.includes(row[filter.column as keyof typeof row] as string | number);
                  }
                  const isMatch = row[filter.column as keyof typeof row] === filter.value;
                  return filter.operation === 'eq' ? isMatch : !isMatch;
                }));
              const projectedRows = filteredRows.slice(0, count).map((row) => columns
                ? Object.fromEntries(columns.split(',').filter((column) => column in row).map((column) => [column, row[column]]))
                : row);
              return Promise.resolve({ data: projectedRows, error: null });
            },
            maybeSingle() {
              const row = table === 'tax_profiles'
                ? { id: profileId, user_id: ownerId, tax_year: 2025, status: 'draft' }
                : table === 'tax_businesses'
                  ? { id: businessId, tax_profile_id: profileId, tax_year: businessYear }
                  : null;
              const rowRecord = row as Record<string, unknown> | null;
              const matches = row && filters.every((filter) => {
                const isMatch = rowRecord?.[filter.column] === filter.value;
                return filter.operation === 'eq' ? isMatch : !isMatch;
              });
              const projectedRow = matches && rowRecord && columns
                ? Object.fromEntries(columns.split(',').filter((column) => column in rowRecord).map((column) => [column, rowRecord[column]]))
                : matches ? rowRecord : null;
              return Promise.resolve({ data: projectedRow, error: null });
            },
          };
          return query;
        },
      };
    },
  };
  return client;
}

function configureRpc() {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  mocks.createAdminClient.mockReturnValue({
    async rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      return { data: recordId, error: null };
    },
  });
  return calls;
}

const businessPayload = {
  taxYear: 2025,
  table: 'tax_businesses',
  fact: {
    businessName: 'Design studio',
    recipient: 'primary',
    entityType: 'sole_proprietorship',
    activityType: 'consulting',
    principalActivityCode: null,
    accountingMethod: 'cash',
    isSpecifiedServiceTradeOrBusiness: false,
    usesAgriculturalOrHorticulturalCooperative: false,
    phase2Schedule1AScheduleCLine31NetProfitCents: null,
    phase2Schedule1ADeductibleSelfEmploymentTaxCents: null,
    phase2Schedule1ASelfEmployedRetirementPlanDeductionCents: null,
    phase2Schedule1ASeHealthInsuranceDeductionCents: null,
    phase2Schedule1AOtherAllocableExcludingNamedCents: null,
  },
};

describe('Phase 3 reported fact intake', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-role-key');
  });
  afterEach(() => vi.unstubAllEnvs());

  it('persists a taxpayer-reported business under the authenticated profile and selected year', async () => {
    const calls = configureRpc();
    const response = await POST(
      { user: { id: ownerId } } as never,
      { payload: businessPayload, supabase: createSupabaseDouble() } as never,
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.fact).toEqual({
      id: recordId,
      table: 'tax_businesses',
      taxYear: 2025,
      status: 'reported_needs_review',
      supersedesSourceRecordId: null,
    });
    expect(body.calculationPermitted).toBe(false);
    expect(body.verifiedFactCount).toBe(0);
    expect(calls).toEqual([{
      name: 'insert_reported_phase3_fact',
      args: {
        p_source_record_table: 'tax_businesses',
        p_tax_profile_id: profileId,
        p_tax_year: 2025,
        p_submitted_by: ownerId,
        p_fact: {
          business_name: 'Design studio',
          recipient: 'primary',
          entity_type: 'sole_proprietorship',
          activity_type: 'consulting',
          principal_activity_code: null,
          accounting_method: 'cash',
          is_specified_service_trade_or_business: false,
          uses_agricultural_or_horticultural_cooperative: false,
          phase2_schedule1a_schedule_c_line31_net_profit_cents: null,
          phase2_schedule1a_deductible_self_employment_tax_cents: null,
          phase2_schedule1a_self_employed_retirement_plan_deduction_cents: null,
          phase2_schedule1a_se_health_insurance_deduction_cents: null,
          phase2_schedule1a_other_allocable_excluding_named_cents: null,
        },
      },
    }]);
  });

  it('requires the child business to match the authenticated profile and requested tax year', async () => {
    const calls = configureRpc();
    const payload = {
      taxYear: 2025,
      table: 'tax_business_receipts',
      fact: {
        businessId,
        grossSalesOrReceiptsCents: 10_000,
        returnsAndAllowancesCents: 0,
        chargebacksCents: 0,
        unreportedCashReceiptsCents: 0,
        paymentPlatformGrossCents: 0,
        paymentPlatformFeesDeductedCents: 0,
        nomineeDistributionsCents: 0,
        costOfGoodsSoldCents: 0,
        otherBusinessIncomeCents: 0,
        ...unprovidedCogsFields,
      },
    };
    const response = await POST(
      { user: { id: ownerId } } as never,
      { payload, supabase: createSupabaseDouble(2024) } as never,
    );

    expect(response.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('lists businesses through the authenticated profile with stable keyset paging', async () => {
    const response = await GET(
      { user: { id: ownerId } } as never,
      { payload: { taxYear: 2025 }, supabase: createSupabaseDouble() } as never,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.businesses).toEqual([{ id: businessId, name: 'Design studio', recipient: 'primary' }]);
    expect(body.nextAfterId).toBeNull();
    expect(body.calculationPermitted).toBe(false);
  });

  it('keeps legacy businesses with no recipient visible as unresolved', async () => {
    const response = await GET(
      { user: { id: ownerId } } as never,
      {
        payload: { taxYear: 2025 },
        supabase: createSupabaseDouble(2025, {
          tax_businesses: [{
            id: businessId,
            business_name: 'Legacy business',
            recipient: null,
            tax_profile_id: profileId,
            tax_year: 2025,
          }],
        }),
      } as never,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.businesses).toEqual([{ id: businessId, name: 'Legacy business', recipient: null }]);
  });

  it('omits superseded businesses from active picks but retains them as correction history', async () => {
    const currentBusinessId = '00000000-0000-4000-8000-000000000005';
    const oldBusinessId = '00000000-0000-4000-8000-000000000006';
    const rows = [
      { id: currentBusinessId, tax_profile_id: profileId, tax_year: 2025, business_name: 'Current business', recipient: 'spouse', entity_type: 'sole_proprietorship' },
      { id: oldBusinessId, tax_profile_id: profileId, tax_year: 2025, business_name: 'Old business', recipient: 'primary', entity_type: 'sole_proprietorship' },
    ];
    const events = [{
      id: 'intake-current', tax_profile_id: profileId, tax_year: 2025,
      supersedes_source_record_table: 'tax_businesses', supersedes_source_record_id: oldBusinessId,
    }];
    const activeResponse = await GET(
      { user: { id: ownerId } } as never,
      { payload: { taxYear: 2025 }, supabase: createSupabaseDouble(2025, {
        tax_businesses: rows,
        tax_phase3_fact_intake_events: events,
      }) } as never,
    );
    const activeBody = await activeResponse.json();
    const historyResponse = await GET(
      { user: { id: ownerId } } as never,
      { payload: { taxYear: 2025, recordTable: 'tax_businesses' }, supabase: createSupabaseDouble(2025, {
        tax_businesses: rows,
        tax_phase3_fact_intake_events: events,
      }) } as never,
    );
    const historyBody = await historyResponse.json();

    expect(activeBody.businesses).toEqual([{ id: currentBusinessId, name: 'Current business', recipient: 'spouse' }]);
    expect(historyBody.records.map((row: Record<string, unknown>) => row.id)).toEqual([currentBusinessId]);
    expect(historyBody.calculationPermitted).toBe(false);
  });

  it('lists only owner-scoped Form 1099 records for the selected tax-year business', async () => {
    const response = await GET(
      { user: { id: ownerId } } as never,
      { payload: { taxYear: 2025, businessId }, supabase: createSupabaseDouble() } as never,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.forms).toEqual([{
      id: recordId,
      payerName: 'Client Inc.',
      formType: '1099_nec',
      reportingStatus: 'original',
      correctsFormId: null,
    }]);
    expect(body.nextAfterId).toBeNull();
    expect(body.calculationPermitted).toBe(false);
  });

  it('lists only current owner-scoped facts as amendment targets', async () => {
    const currentId = '00000000-0000-4000-8000-000000000005';
    const oldId = '00000000-0000-4000-8000-000000000006';
    const response = await GET(
      { user: { id: ownerId } } as never,
      {
        payload: { taxYear: 2025, businessId, recordTable: 'tax_business_receipts' },
        supabase: createSupabaseDouble(2025, {
          tax_business_receipts: [
            { id: currentId, tax_profile_id: profileId, business_id: businessId, gross_sales_or_receipts_cents: 12_500 },
            { id: oldId, tax_profile_id: profileId, business_id: businessId, gross_sales_or_receipts_cents: 10_000 },
          ],
          tax_phase3_fact_intake_events: [{
            id: 'event-1', tax_profile_id: profileId, tax_year: 2025,
            supersedes_source_record_table: 'tax_business_receipts', supersedes_source_record_id: oldId,
          }],
        }),
      } as never,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.records).toEqual([{
      id: currentId,
      tax_profile_id: profileId,
      business_id: businessId,
      gross_sales_or_receipts_cents: 12_500,
    }]);
    expect(body.calculationPermitted).toBe(false);
  });

  it('requires explicit tax facts and rejects client ownership or verification fields', () => {
    expect(phase3FactRequestSchema.safeParse(businessPayload).success).toBe(true);
    const missingDeduction: Record<string, unknown> = { ...businessPayload.fact };
    delete missingDeduction.phase2Schedule1ASeHealthInsuranceDeductionCents;
    expect(phase3FactRequestSchema.safeParse({
      ...businessPayload,
      fact: missingDeduction,
    }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({ ...businessPayload, taxYear: 2026 }).success).toBe(true);
    expect(phase3FactRequestSchema.safeParse({ ...businessPayload, taxYear: 2024 }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({
      ...businessPayload,
      fact: { ...businessPayload.fact, recipient: 'joint' },
    }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({
      ...businessPayload,
      fact: { ...businessPayload.fact, recipient: null },
    }).success).toBe(false);
    const businessWithoutRecipient: Record<string, unknown> = { ...businessPayload.fact };
    delete businessWithoutRecipient.recipient;
    expect(phase3FactRequestSchema.safeParse({
      ...businessPayload,
      fact: businessWithoutRecipient,
    }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({
      ...businessPayload,
      fact: { ...businessPayload.fact, taxProfileId: profileId },
    }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({
      taxYear: 2025,
      table: 'tax_business_expenses',
      fact: {
        businessId,
        category: 'supplies',
        description: null,
        grossAmountCents: 100,
        businessUsePercentage: 100,
        deductibleAmountCents: 100,
        paymentSource: 'business_account',
        isPersonalDisallowed: false,
        capitalizationRequired: false,
        documentationVerified: true,
      },
    }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({
      ...businessPayload,
      taxYear: 2023,
    }).success).toBe(false);
  });

  it('accepts complete reported payloads for every Phase 3 fact family', async () => {
    const childPayloads = [
      {
        taxYear: 2025,
        table: 'tax_1099_forms',
        fact: {
          businessId, formType: '1099_nec', payerName: 'Payer', payerTin: null,
          recipient: 'primary', reportingStatus: 'original', correctsFormId: null,
          phase2Schedule1AQualifiedTipsCents: null,
          necBox1NonemployeeCompensationCents: 0, necBox4FederalIncomeTaxWithheldCents: 0,
          kBox1aGrossAmountCents: 0, kBox4FederalIncomeTaxWithheldCents: 0,
          miscBox1RentsCents: 0, miscBox2RoyaltiesCents: 0, miscBox3OtherIncomeCents: 0,
          miscBox4FederalIncomeTaxWithheldCents: 0, paymentProcessorFeesCents: 0, nomineeAmountCents: 0,
        },
      },
      {
        taxYear: 2025,
        table: 'tax_business_receipts',
        fact: {
          businessId, grossSalesOrReceiptsCents: 0, returnsAndAllowancesCents: 0,
          chargebacksCents: 0, unreportedCashReceiptsCents: 0, paymentPlatformGrossCents: 0,
          paymentPlatformFeesDeductedCents: 0, nomineeDistributionsCents: 0,
          costOfGoodsSoldCents: 0, otherBusinessIncomeCents: 0,
          ...unprovidedCogsFields,
        },
      },
      {
        taxYear: 2025,
        table: 'tax_business_expenses',
        fact: {
          businessId, category: 'supplies', description: null, grossAmountCents: 0,
          businessUsePercentage: 100, deductibleAmountCents: 0, paymentSource: 'business_account',
          isPersonalDisallowed: false, capitalizationRequired: false,
        },
      },
      {
        taxYear: 2025,
        table: 'tax_business_vehicles',
        fact: {
          businessId, vehicleDescription: 'Vehicle', datePlacedInService: null,
          calculationMethod: 'standard_mileage', businessMiles: 0, commutingMiles: 0,
          personalMiles: 0, actualFuelRepairsInsuranceCents: 0, actualDepreciationCents: 0,
          dispositionDate: null, saleProceedsCents: 0,
        },
      },
      {
        taxYear: 2025,
        table: 'tax_business_home_offices',
        fact: {
          businessId, calculationMethod: 'simplified', officeSquareFootage: 100,
          totalHomeSquareFootage: 1000, isExclusiveUse: false, isRegularUse: false,
          isPrincipalPlaceOfBusiness: false, directExpensesCents: 0,
          indirectUtilitiesInsuranceCents: 0, indirectRentMortgageCents: 0,
          priorYearCarryforwardCents: 0,
        },
      },
      {
        taxYear: 2025,
        table: 'tax_business_assets',
        fact: {
          businessId, assetDescription: 'Computer', assetType: 'computer', datePlacedInService: '2025-01-01',
          costBasisCents: 0, businessUsePercentage: 100, isDeMinimisSafeHarbor: false,
          section179ElectedCents: 0, bonusDepreciationClaimed: false, bonusDepreciationRatePercent: 0,
          recoveryPeriodYears: 5, depreciationMethod: 'macrs_200_db', priorDepreciationCents: 0,
          dispositionDate: null, saleProceedsCents: 0, section1245RecaptureCents: 0,
        },
      },
    ];

    expect(phase3FactRequestSchema.safeParse(businessPayload).success).toBe(true);
    for (const payload of childPayloads) {
      expect(phase3FactRequestSchema.safeParse(payload).success, payload.table).toBe(true);
    }

    for (const payload of [businessPayload, ...childPayloads]) {
      const tableBlock = intakeMigration.match(new RegExp(
        `WHEN '${payload.table}' THEN\\s+allowed_columns := ARRAY\\[([\\s\\S]*?)\\];`,
      ));
      expect(tableBlock, `SQL allowlist for ${payload.table}`).not.toBeNull();
      const allowedColumns = [...(tableBlock?.[1] ?? '').matchAll(/'([^']+)'/g)]
        .map((match) => match[1])
        .map((column) => column
          .replace('phase2_schedule1a_self_employed_health_insurance_deduction_cents', 'phase2_schedule1a_se_health_insurance_deduction_cents')
          .replace('phase2_schedule1a_other_allocable_deductions_excluding_named_cents', 'phase2_schedule1a_other_allocable_excluding_named_cents'))
        .sort();
      const expectedColumns = Object.keys(payload.fact)
        .map((key) => key.replace(/^section(?=\d)/, 'section_')
          .replace(/(\d)A(?=[A-Z]|$)/g, '$1a')
          .replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`));
      if (payload.table === 'tax_1099_forms') {
        expectedColumns.push(
          'nec_box1b_qualified_tips_cents',
          'misc_box13a_qualified_tips_cents',
          'k_box1c_qualified_tips_cents',
        );
      }
      expectedColumns.push('tax_profile_id');
      if (payload.table === 'tax_businesses') expectedColumns.push('tax_year');
      if (payload.table === 'tax_business_receipts') expectedColumns.push('cogs_workpaper_reported');
      if (payload.table === 'tax_business_expenses' || payload.table === 'tax_business_vehicles') {
        expectedColumns.push('documentation_verified');
      }
      expect(allowedColumns, `SQL/API column parity for ${payload.table}`).toEqual(expectedColumns.sort());
    }

    expect(deductionColumnCorrectionMigration).toContain('RENAME COLUMN phase2_schedule1a_self_employed_health_insurance_deduction_cent');
    expect(deductionColumnCorrectionMigration).toContain('TO phase2_schedule1a_se_health_insurance_deduction_cents');
    expect(deductionColumnCorrectionMigration).toContain('RENAME COLUMN phase2_schedule1a_other_allocable_deductions_excluding_named_ce');
    expect(deductionColumnCorrectionMigration).toContain('TO phase2_schedule1a_other_allocable_excluding_named_cents');

    const calls = configureRpc();
    const assetPayload = childPayloads.find((payload) => payload.table === 'tax_business_assets');
    expect(assetPayload).toBeDefined();
    const response = await POST(
      { user: { id: ownerId } } as never,
      { payload: assetPayload, supabase: createSupabaseDouble() } as never,
    );
    const savedFact = calls[0]?.args.p_fact as Record<string, unknown> | undefined;
    expect(response.status).toBe(201);
    expect(savedFact?.section_179_elected_cents).toBe(0);
    expect(savedFact?.section_1245_recapture_cents).toBe(0);
  });

  it('requires all 2025 Part III keys while preserving explicit unknowns and rejects them for other years', () => {
    const baseReceipt = {
      businessId,
      grossSalesOrReceiptsCents: 0,
      returnsAndAllowancesCents: 0,
      chargebacksCents: 0,
      unreportedCashReceiptsCents: 0,
      paymentPlatformGrossCents: 0,
      paymentPlatformFeesDeductedCents: 0,
      nomineeDistributionsCents: 0,
      costOfGoodsSoldCents: 0,
      otherBusinessIncomeCents: 0,
    };
    const basePayload = { table: 'tax_business_receipts' as const, fact: baseReceipt };

    expect(phase3FactRequestSchema.safeParse({ ...basePayload, taxYear: 2025 }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({
      ...basePayload,
      taxYear: 2025,
      fact: { ...baseReceipt, ...unprovidedCogsFields },
    }).success).toBe(true);
    expect(phase3FactRequestSchema.safeParse({
      ...basePayload,
      taxYear: 2024,
      fact: { ...baseReceipt, ...unprovidedCogsFields },
    }).success).toBe(false);
    expect(phase3FactRequestSchema.safeParse({ ...basePayload, taxYear: 2024 }).success).toBe(true);
  });

  it('stores an amendment as a new review-only row linked to the prior record', async () => {
    const calls = configureRpc();
    const payload = {
      taxYear: 2025,
      table: 'tax_business_receipts',
      supersedesSourceRecordId: recordId,
      fact: {
        businessId, grossSalesOrReceiptsCents: 12_500, returnsAndAllowancesCents: 0,
        chargebacksCents: 0, unreportedCashReceiptsCents: 0, paymentPlatformGrossCents: 0,
        paymentPlatformFeesDeductedCents: 0, nomineeDistributionsCents: 0,
        costOfGoodsSoldCents: 0, otherBusinessIncomeCents: 0,
        ...unprovidedCogsFields,
      },
    };
    const response = await POST(
      { user: { id: ownerId } } as never,
      { payload, supabase: createSupabaseDouble() } as never,
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.fact.supersedesSourceRecordId).toBe(recordId);
    expect(body.calculationPermitted).toBe(false);
    expect(calls).toEqual([{
      name: 'insert_reported_phase3_receipt_fact',
      args: {
        p_tax_profile_id: profileId,
        p_tax_year: 2025,
        p_submitted_by: ownerId,
        p_supersedes_source_record_id: recordId,
        p_fact: {
          business_id: businessId,
          gross_sales_or_receipts_cents: 12_500,
          returns_and_allowances_cents: 0,
          chargebacks_cents: 0,
          unreported_cash_receipts_cents: 0,
          payment_platform_gross_cents: 0,
          payment_platform_fees_deducted_cents: 0,
          nominee_distributions_cents: 0,
          cost_of_goods_sold_cents: 0,
          other_business_income_cents: 0,
          inventory_valuation_method: null,
          other_inventory_valuation_method_explanation: null,
          quantities_costs_or_valuations_changed: null,
          quantities_costs_or_valuations_change_explanation: null,
          inventory_accounting_method_changed: null,
          beginning_inventory_cents: null,
          prior_year_ending_inventory_cents: null,
          prior_year_ending_inventory_not_applicable_reason: null,
          beginning_inventory_difference_explanation: null,
          purchases_cents: null,
          personal_use_withdrawals_cents: null,
          cost_of_labor_cents: null,
          labor_includes_taxpayer_services: null,
          materials_and_supplies_cents: null,
          other_costs_cents: null,
          ending_inventory_cents: null,
        },
      },
    }]);
    expect(supersessionMigration).toContain('pg_advisory_xact_lock');
    expect(supersessionMigration).toContain('already been replaced');
    expect(supersessionMigration).toContain('supersedes_source_record_id = p_supersedes_source_record_id');
  });

  it('sends a new receipt through the atomic one-current-row database guard', async () => {
    const calls = configureRpc();
    const payload = {
      taxYear: 2025,
      table: 'tax_business_receipts',
      fact: {
        businessId, grossSalesOrReceiptsCents: 12_500, returnsAndAllowancesCents: 0,
        chargebacksCents: 0, unreportedCashReceiptsCents: 0, paymentPlatformGrossCents: 0,
        paymentPlatformFeesDeductedCents: 0, nomineeDistributionsCents: 0,
        costOfGoodsSoldCents: 0, otherBusinessIncomeCents: 0,
        ...unprovidedCogsFields,
      },
    };
    const response = await POST(
      { user: { id: ownerId } } as never,
      { payload, supabase: createSupabaseDouble() } as never,
    );

    expect(response.status).toBe(201);
    expect(calls).toEqual([{
      name: 'insert_reported_phase3_receipt_fact',
      args: {
        p_tax_profile_id: profileId,
        p_tax_year: 2025,
        p_submitted_by: ownerId,
        p_supersedes_source_record_id: null,
        p_fact: {
          business_id: businessId,
          gross_sales_or_receipts_cents: 12_500,
          returns_and_allowances_cents: 0,
          chargebacks_cents: 0,
          unreported_cash_receipts_cents: 0,
          payment_platform_gross_cents: 0,
          payment_platform_fees_deducted_cents: 0,
          nominee_distributions_cents: 0,
          cost_of_goods_sold_cents: 0,
          other_business_income_cents: 0,
          inventory_valuation_method: null,
          other_inventory_valuation_method_explanation: null,
          quantities_costs_or_valuations_changed: null,
          quantities_costs_or_valuations_change_explanation: null,
          inventory_accounting_method_changed: null,
          beginning_inventory_cents: null,
          prior_year_ending_inventory_cents: null,
          prior_year_ending_inventory_not_applicable_reason: null,
          beginning_inventory_difference_explanation: null,
          purchases_cents: null,
          personal_use_withdrawals_cents: null,
          cost_of_labor_cents: null,
          labor_includes_taxpayer_services: null,
          materials_and_supplies_cents: null,
          other_costs_cents: null,
          ending_inventory_cents: null,
        },
      },
    }]);
  });

  it('accepts an unreferenced business correction through the same immutable workflow', async () => {
    const calls = configureRpc();
    const payload = { ...businessPayload, supersedesSourceRecordId: recordId };
    const response = await POST(
      { user: { id: ownerId } } as never,
      { payload, supabase: createSupabaseDouble() } as never,
    );
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.fact.supersedesSourceRecordId).toBe(recordId);
    expect(body.calculationPermitted).toBe(false);
    expect(calls[0]?.name).toBe('insert_amended_reported_phase3_fact');
    expect(calls[0]?.args.p_source_record_table).toBe('tax_businesses');
    expect(calls[0]?.args.p_supersedes_source_record_id).toBe(recordId);
  });

  it('refuses persistence when the server service-role key is unavailable', async () => {
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', '');
    const response = await POST(
      { user: { id: ownerId } } as never,
      { payload: businessPayload, supabase: createSupabaseDouble() } as never,
    );

    expect(response.status).toBe(503);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
  });
});
