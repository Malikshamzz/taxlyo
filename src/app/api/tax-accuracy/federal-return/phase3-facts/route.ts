import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { createAdminClient } from '@/services/supabase/admin';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';
import type { Json } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const taxYearSchema = z.number().int().min(2024).max(2026);
const text = (max: number) => z.string().trim().min(1).max(max);
const nullableDate = z.string().date().nullable();
const nullableText = (max: number) => z.string().trim().max(max).nullable();
const cents = z.number().int().safe().min(0);
const signedCents = z.number().int().safe();
const nonnegativeInteger = z.number().int().safe().min(0);
const percentage = z.number().min(0).max(100).refine((value) => Number.isInteger(value * 100));
const object = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict();

const businessFactSchema = object({
  businessName: text(255),
  recipient: z.enum(['primary', 'spouse']),
  entityType: z.enum(['sole_proprietorship', 'single_member_llc', 'partnership_activity', 'statutory_employee']),
  activityType: z.enum(['freelance', 'creator', 'gig_economy', 'contractor', 'consulting', 'retail', 'service', 'other']),
  principalActivityCode: nullableText(10),
  accountingMethod: z.enum(['cash', 'accrual', 'other']),
  isSpecifiedServiceTradeOrBusiness: z.boolean(),
  usesAgriculturalOrHorticulturalCooperative: z.boolean(),
  phase2Schedule1AScheduleCLine31NetProfitCents: signedCents.nullable().optional(),
  phase2Schedule1ADeductibleSelfEmploymentTaxCents: cents.nullable().optional(),
  phase2Schedule1ASelfEmployedRetirementPlanDeductionCents: cents.nullable().optional(),
  phase2Schedule1ASeHealthInsuranceDeductionCents: cents.nullable().optional(),
  phase2Schedule1AOtherAllocableExcludingNamedCents: cents.nullable().optional(),
});

const form1099FactSchema = object({
  businessId: z.uuid(),
  formType: z.enum(['1099_nec', '1099_k', '1099_misc']),
  payerName: text(255),
  payerTin: nullableText(30),
  recipient: z.enum(['primary', 'spouse']),
  reportingStatus: z.enum(['original', 'corrected_replacement', 'duplicate_disputed']),
  correctsFormId: z.uuid().nullable(),
  necBox1NonemployeeCompensationCents: cents,
  necBox4FederalIncomeTaxWithheldCents: cents,
  kBox1aGrossAmountCents: cents,
  kBox4FederalIncomeTaxWithheldCents: cents,
  miscBox1RentsCents: cents,
  miscBox2RoyaltiesCents: cents,
  miscBox3OtherIncomeCents: cents,
  miscBox4FederalIncomeTaxWithheldCents: cents,
  paymentProcessorFeesCents: cents,
  nomineeAmountCents: cents,
  phase2Schedule1AQualifiedTipsCents: cents.nullable().optional(),
  necBox1bQualifiedTipsCents: cents.nullable().optional(),
  miscBox13aQualifiedTipsCents: cents.nullable().optional(),
  kBox1cQualifiedTipsCents: cents.nullable().optional(),
}).superRefine((fact, context) => {
  const isReplacement = fact.reportingStatus === 'corrected_replacement';
  if (isReplacement !== (fact.correctsFormId !== null)) {
    context.addIssue({
      code: 'custom',
      path: ['correctsFormId'],
      message: 'Corrected replacements must identify the original form; other records must use null.',
    });
  }
});

const receiptsFactShape = {
  businessId: z.uuid(),
  grossSalesOrReceiptsCents: cents,
  returnsAndAllowancesCents: cents,
  chargebacksCents: cents,
  unreportedCashReceiptsCents: cents,
  paymentPlatformGrossCents: cents,
  paymentPlatformFeesDeductedCents: cents,
  nomineeDistributionsCents: cents,
  costOfGoodsSoldCents: cents,
  otherBusinessIncomeCents: cents,
};

const receiptsFactSchema = object(receiptsFactShape);
const receiptsFact2025Schema = object({
  ...receiptsFactShape,
  inventoryValuationMethod: z.enum(['cost', 'lower_of_cost_or_market', 'other']).nullable(),
  otherInventoryValuationMethodExplanation: nullableText(500),
  quantitiesCostsOrValuationsChanged: z.boolean().nullable(),
  quantitiesCostsOrValuationsChangeExplanation: nullableText(500),
  inventoryAccountingMethodChanged: z.boolean().nullable(),
  beginningInventoryCents: cents.nullable(),
  priorYearEndingInventoryCents: cents.nullable(),
  priorYearEndingInventoryNotApplicableReason: nullableText(500),
  beginningInventoryDifferenceExplanation: nullableText(500),
  purchasesCents: cents.nullable(),
  personalUseWithdrawalsCents: cents.nullable(),
  costOfLaborCents: cents.nullable(),
  laborIncludesTaxpayerServices: z.boolean().nullable(),
  materialsAndSuppliesCents: cents.nullable(),
  otherCostsCents: cents.nullable(),
  endingInventoryCents: cents.nullable(),
});
const receiptsFactRequestSchema = z.object({
  table: z.literal('tax_business_receipts'),
  taxYear: taxYearSchema,
  fact: z.union([receiptsFactSchema, receiptsFact2025Schema]),
  supersedesSourceRecordId: z.uuid().optional(),
}).strict().superRefine((payload, context) => {
  const suppliedCogsFieldCount = PHASE3_COGS_WORKPAPER_FIELDS.filter((field) =>
    Object.prototype.hasOwnProperty.call(payload.fact, field.key),
  ).length;
  if (payload.taxYear === 2025 && suppliedCogsFieldCount !== PHASE3_COGS_WORKPAPER_FIELDS.length) {
    context.addIssue({
      code: 'custom',
      path: ['fact'],
      message: 'Tax year 2025 receipt facts must include every Schedule C Part III field; unknown values must be marked explicitly as not provided.',
    });
  }
  if (payload.taxYear !== 2025 && suppliedCogsFieldCount > 0) {
    context.addIssue({
      code: 'custom',
      path: ['fact'],
      message: 'Schedule C Part III intake is supported only for tax year 2025.',
    });
  }
});

const expenseFactSchema = object({
  businessId: z.uuid(),
  category: z.enum([
    'advertising', 'car_and_truck', 'commissions_and_fees', 'contract_labor', 'depletion',
    'employee_benefits', 'insurance', 'legal_and_professional', 'office_expense',
    'pension_profit_sharing', 'rent_lease_vehicles_machinery_equipment',
    'rent_lease_other_business_property', 'repairs_and_maintenance', 'supplies',
    'taxes_and_licenses', 'travel', 'deductible_meals', 'utilities',
    'software_subscriptions', 'internet_and_phone', 'bank_and_processing_fees', 'other_expenses',
  ]),
  description: nullableText(5000),
  grossAmountCents: cents,
  businessUsePercentage: percentage,
  deductibleAmountCents: cents,
  paymentSource: z.enum(['business_account', 'personal_account', 'credit_card', 'cash', 'other']),
  isPersonalDisallowed: z.boolean(),
  capitalizationRequired: z.boolean(),
});

const vehicleFactSchema = object({
  businessId: z.uuid(),
  vehicleDescription: text(255),
  datePlacedInService: nullableDate,
  calculationMethod: z.enum(['standard_mileage', 'actual_expenses']),
  businessMiles: nonnegativeInteger,
  commutingMiles: nonnegativeInteger,
  personalMiles: nonnegativeInteger,
  actualFuelRepairsInsuranceCents: cents,
  actualDepreciationCents: cents,
  dispositionDate: nullableDate,
  saleProceedsCents: cents,
});

const homeOfficeFactSchema = object({
  businessId: z.uuid(),
  calculationMethod: z.enum(['simplified', 'actual_expenses']),
  officeSquareFootage: z.number().int().min(1).max(10_000),
  totalHomeSquareFootage: z.number().int().positive().nullable(),
  isExclusiveUse: z.boolean(),
  isRegularUse: z.boolean(),
  isPrincipalPlaceOfBusiness: z.boolean(),
  directExpensesCents: cents,
  indirectUtilitiesInsuranceCents: cents,
  indirectRentMortgageCents: cents,
  priorYearCarryforwardCents: cents,
}).superRefine((fact, context) => {
  if (fact.totalHomeSquareFootage !== null && fact.totalHomeSquareFootage < fact.officeSquareFootage) {
    context.addIssue({
      code: 'custom',
      path: ['totalHomeSquareFootage'],
      message: 'Total home square footage cannot be less than office square footage.',
    });
  }
});

const assetFactSchema = object({
  businessId: z.uuid(),
  assetDescription: text(255),
  assetType: z.enum(['computer', 'camera_equipment', 'furniture', 'machinery', 'software', 'vehicle', 'other']),
  datePlacedInService: z.string().date(),
  costBasisCents: cents,
  businessUsePercentage: percentage,
  isDeMinimisSafeHarbor: z.boolean(),
  section179ElectedCents: cents,
  bonusDepreciationClaimed: z.boolean(),
  bonusDepreciationRatePercent: z.number().int().min(0).max(100),
  recoveryPeriodYears: z.number().positive().refine((value) => Number.isInteger(value * 10)),
  depreciationMethod: z.enum(['macrs_200_db', 'straight_line', 'section_179_only', 'de_minimis_safe_harbor']),
  priorDepreciationCents: cents,
  dispositionDate: nullableDate,
  saleProceedsCents: cents,
  section1245RecaptureCents: cents,
});

export const phase3FactRequestSchema = z.discriminatedUnion('table', [
  z.object({ table: z.literal('tax_businesses'), taxYear: taxYearSchema, fact: businessFactSchema, supersedesSourceRecordId: z.uuid().optional() }).strict(),
  z.object({ table: z.literal('tax_1099_forms'), taxYear: taxYearSchema, fact: form1099FactSchema }).strict(),
  receiptsFactRequestSchema,
  z.object({ table: z.literal('tax_business_expenses'), taxYear: taxYearSchema, fact: expenseFactSchema, supersedesSourceRecordId: z.uuid().optional() }).strict(),
  z.object({ table: z.literal('tax_business_vehicles'), taxYear: taxYearSchema, fact: vehicleFactSchema, supersedesSourceRecordId: z.uuid().optional() }).strict(),
  z.object({ table: z.literal('tax_business_home_offices'), taxYear: taxYearSchema, fact: homeOfficeFactSchema, supersedesSourceRecordId: z.uuid().optional() }).strict(),
  z.object({ table: z.literal('tax_business_assets'), taxYear: taxYearSchema, fact: assetFactSchema, supersedesSourceRecordId: z.uuid().optional() }).strict(),
]).superRefine((payload, context) => {
  if (payload.table === 'tax_businesses') {
    const schedule1AFields = [
      'phase2Schedule1AScheduleCLine31NetProfitCents',
      'phase2Schedule1ADeductibleSelfEmploymentTaxCents',
      'phase2Schedule1ASelfEmployedRetirementPlanDeductionCents',
      'phase2Schedule1ASeHealthInsuranceDeductionCents',
      'phase2Schedule1AOtherAllocableExcludingNamedCents',
    ] as const;
    const hasSchedule1AFacts = schedule1AFields.some((field) => payload.fact[field] !== undefined);
    if (payload.taxYear === 2024 && hasSchedule1AFacts) {
      context.addIssue({ code: 'custom', path: ['fact'], message: 'Schedule 1-A business-tip facts are not applicable to 2024.' });
    }
    if (payload.taxYear !== 2024 && schedule1AFields.some((field) => !Object.prototype.hasOwnProperty.call(payload.fact, field))) {
      context.addIssue({ code: 'custom', path: ['fact'], message: 'Enter each Schedule 1-A business worksheet amount separately or mark each as not provided.' });
    }
  }
  if (payload.table === 'tax_1099_forms') {
    const fact = payload.fact;
    const annualFieldValues = [
      fact.phase2Schedule1AQualifiedTipsCents,
      fact.necBox1bQualifiedTipsCents,
      fact.miscBox13aQualifiedTipsCents,
      fact.kBox1cQualifiedTipsCents,
    ];
    if (payload.taxYear === 2024 && annualFieldValues.some((value) => value !== undefined)) {
      context.addIssue({ code: 'custom', path: ['fact'], message: 'Schedule 1-A business-tip facts are not applicable to 2024.' });
    }
    if (payload.taxYear === 2025 && annualFieldValues.slice(1).some((value) => value !== undefined)) {
      context.addIssue({ code: 'custom', path: ['fact'], message: 'Separate Form 1099 qualified-tip boxes are reserved for draft tax year 2026.' });
    }
    if (payload.taxYear === 2025
      && !Object.prototype.hasOwnProperty.call(fact, 'phase2Schedule1AQualifiedTipsCents')) {
      context.addIssue({ code: 'custom', path: ['fact', 'phase2Schedule1AQualifiedTipsCents'], message: 'Enter the 2025 qualified tip amount included in this Form 1099 or mark it as not provided.' });
    }
    if (payload.taxYear === 2026 && fact.phase2Schedule1AQualifiedTipsCents !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['fact', 'phase2Schedule1AQualifiedTipsCents'],
        message: 'Use the exact qualified-tip box reported on the 2026 Form 1099.',
      });
    }
    const wrong2026Box = (fact.formType !== '1099_nec' && fact.necBox1bQualifiedTipsCents != null)
      || (fact.formType !== '1099_misc' && fact.miscBox13aQualifiedTipsCents != null)
      || (fact.formType !== '1099_k' && fact.kBox1cQualifiedTipsCents != null);
    if (payload.taxYear === 2026 && wrong2026Box) {
      context.addIssue({ code: 'custom', path: ['fact'], message: 'Enter a 2026 qualified-tip amount only in the matching Form 1099 box.' });
    }
    if (payload.taxYear === 2026) {
      const requiredBox = fact.formType === '1099_nec'
        ? 'necBox1bQualifiedTipsCents'
        : fact.formType === '1099_misc'
          ? 'miscBox13aQualifiedTipsCents'
          : 'kBox1cQualifiedTipsCents';
      if (!Object.prototype.hasOwnProperty.call(fact, requiredBox)) {
        context.addIssue({ code: 'custom', path: ['fact', requiredBox], message: 'Enter the qualified-tip amount from the matching 2026 Form 1099 box or mark it as not provided.' });
      }
    }
  }
});

interface ReadResponse {
  readonly data: Record<string, unknown> | null;
  readonly error: { readonly message: string; readonly code?: string } | null;
}

interface ReadQuery extends PromiseLike<ReadResponse> {
  eq(column: string, value: string | number): ReadQuery;
  in(column: string, values: readonly (string | number)[]): ReadQuery;
  gt(column: string, value: string | number): ReadQuery;
  order(column: string, options: { ascending: boolean }): ReadQuery;
  limit(count: number): ReadQuery;
  maybeSingle(): PromiseLike<ReadResponse>;
}

interface ReadOnlyClient {
  from(table: string): { select(columns: string): ReadQuery };
}

interface ProfileReadQuery extends PromiseLike<{
  readonly data: { readonly id: string; readonly tax_year: number } | null;
  readonly error: { readonly message: string } | null;
}> {
  eq(column: string, value: string | number): ProfileReadQuery;
  neq(column: string, value: string | number): ProfileReadQuery;
  order(column: string, options: { ascending: boolean }): ProfileReadQuery;
  limit(count: number): ProfileReadQuery;
  maybeSingle(): PromiseLike<{
    readonly data: { readonly id: string; readonly tax_year: number } | null;
    readonly error: { readonly message: string } | null;
  }>;
}

interface ProfileReadClient {
  from(table: 'tax_profiles'): { select(columns: string): ProfileReadQuery };
}

interface PagedRowsResponse {
  readonly data: readonly Record<string, unknown>[] | null;
  readonly error: { readonly message: string } | null;
}

interface PagedRowsQuery extends PromiseLike<PagedRowsResponse> {
  eq(column: string, value: string | number): PagedRowsQuery;
  in(column: string, values: readonly (string | number)[]): PagedRowsQuery;
  gt(column: string, value: string | number): PagedRowsQuery;
  order(column: string, options: { ascending: boolean }): PagedRowsQuery;
  limit(count: number): PromiseLike<PagedRowsResponse>;
}

interface PagedRowsClient {
  from(table: string): { select(columns: string): PagedRowsQuery };
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function readOne(
  client: ReadOnlyClient,
  table: string,
  columns: string,
  filters: readonly { readonly column: string; readonly value: string | number }[],
): Promise<ReadResponse> {
  let query = client.from(table).select(columns);
  for (const filter of filters) query = query.eq(filter.column, filter.value);
  return Promise.resolve(query.maybeSingle());
}

async function findOwnerTaxProfile(
  client: ProfileReadClient,
  ownerId: string,
  taxYear: number,
) {
  return client
    .from('tax_profiles')
    .select('id,tax_year')
    .eq('user_id', ownerId)
    .eq('tax_year', taxYear)
    .neq('status', 'archived')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
}

async function findCurrentReceiptRecordId(
  client: PagedRowsClient,
  profileId: string,
  taxYear: number,
  businessId: string,
): Promise<string | null> {
  const { data: rows, error } = await client
    .from('tax_business_receipts')
    .select('id')
    .eq('tax_profile_id', profileId)
    .eq('business_id', businessId)
    .order('id', { ascending: true })
    .limit(501);
  if (error) throw error;
  if ((rows ?? []).length > 500 || (rows ?? []).some((row) => typeof row.id !== 'string')) {
    throw new Error('The current Schedule C receipt history is malformed or too large to inspect safely.');
  }
  const recordIds = (rows ?? []).map((row) => String(row.id));
  if (recordIds.length === 0) return null;

  const supersededIds = new Set<string>();
  for (let index = 0; index < recordIds.length; index += 100) {
    const batch = recordIds.slice(index, index + 100);
    const { data: events, error: eventError } = await client
      .from('tax_phase3_fact_intake_events')
      .select('supersedes_source_record_id')
      .eq('tax_profile_id', profileId)
      .eq('tax_year', taxYear)
      .eq('supersedes_source_record_table', 'tax_business_receipts')
      .in('supersedes_source_record_id', batch)
      .limit(batch.length + 1);
    if (eventError) throw eventError;
    for (const event of events ?? []) {
      if (typeof event.supersedes_source_record_id !== 'string' || !batch.includes(event.supersedes_source_record_id)) {
        throw new Error('A Schedule C receipt correction link is malformed or outside its business history.');
      }
      supersededIds.add(event.supersedes_source_record_id);
    }
  }

  const currentIds = recordIds.filter((recordId) => !supersededIds.has(recordId));
  if (currentIds.length > 1) {
    throw new Error('The Schedule C receipt history has multiple current records and requires data-quality review.');
  }
  return currentIds[0] ?? null;
}

function toDatabaseFields(fact: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fact).map(([key, value]) => [
    key.replace(/(\d)A(?=[A-Z]|$)/g, '$1a')
      .replace(/^section(?=\d)/, 'section_')
      .replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
    value,
  ]));
}

/**
 * Accepts taxpayer-reported Phase 3 facts for source review only. The route
 * derives profile ownership, the database transaction writes the immutable
 * reported_needs_review event, and no tax calculation is performed.
 */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: phase3FactRequestSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const { data: profile, error: profileError } = await findOwnerTaxProfile(
      supabase as unknown as ProfileReadClient,
      req.user.id,
      payload.taxYear,
    );

    if (profileError) throw profileError;
    if (!profile || profile.tax_year !== payload.taxYear) {
      return jsonError('Create or select a tax profile for this year before entering Phase 3 facts.', 404);
    }

    if (payload.table !== 'tax_businesses') {
      const parentResponse = await readOne(
        supabase as unknown as ReadOnlyClient,
        'tax_businesses',
        'id,tax_profile_id,tax_year',
        [
          { column: 'id', value: payload.fact.businessId },
          { column: 'tax_profile_id', value: profile.id },
        ],
      );
      if (parentResponse.error) throw parentResponse.error;
      if (!parentResponse.data || parentResponse.data.tax_year !== payload.taxYear) {
        return jsonError('The selected business is unavailable for this owner and tax year.', 404);
      }
    }

    if (payload.table === 'tax_business_receipts' && !payload.supersedesSourceRecordId) {
      const currentReceiptId = await findCurrentReceiptRecordId(
        supabase as unknown as PagedRowsClient,
        profile.id,
        payload.taxYear,
        payload.fact.businessId,
      );
      if (currentReceiptId) {
        return jsonError('Correct the current receipt record so its prior row and source-review history stay linked.', 409);
      }
    }

    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return jsonError('Server-side Phase 3 fact persistence is unavailable.', 503);
    }

    const admin = createAdminClient();
    const supersedesSourceRecordId = 'supersedesSourceRecordId' in payload
      ? payload.supersedesSourceRecordId
      : undefined;
    const commonRpcArguments = {
      p_source_record_table: payload.table,
      p_tax_profile_id: profile.id,
      p_tax_year: payload.taxYear,
      p_submitted_by: req.user.id,
      p_fact: toDatabaseFields(payload.fact) as Json,
    };
    const insertResult = payload.table === 'tax_business_receipts'
      ? await admin.rpc('insert_reported_phase3_receipt_fact', {
          p_tax_profile_id: profile.id,
          p_tax_year: payload.taxYear,
          p_submitted_by: req.user.id,
          p_supersedes_source_record_id: supersedesSourceRecordId ?? null,
          p_fact: commonRpcArguments.p_fact,
        })
      : supersedesSourceRecordId && payload.table !== 'tax_1099_forms'
        ? await admin.rpc('insert_amended_reported_phase3_fact', {
            ...commonRpcArguments,
            p_source_record_table: payload.table,
            p_supersedes_source_record_id: supersedesSourceRecordId,
          })
        : await admin.rpc('insert_reported_phase3_fact', commonRpcArguments);
    const { data: recordId, error: insertError } = insertResult;

    if (insertError) {
      if (['22007', '22023', '22P02', '23000', '23502', '23503', '23505', '23514', '42501'].includes(insertError.code ?? '')) {
        return jsonError('The fact conflicts with an existing record or its owner, year, or database constraints.', 409);
      }
      throw insertError;
    }
    if (typeof recordId !== 'string') throw new Error('Phase 3 fact insert returned no record identifier.');

    return NextResponse.json({
      saved: true,
      fact: {
        id: recordId,
        table: payload.table,
        taxYear: payload.taxYear,
        status: 'reported_needs_review',
        supersedesSourceRecordId: supersedesSourceRecordId ?? null,
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, {
      status: 201,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);

const businessListQuerySchema = z.object({
  taxYear: z.coerce.number().int().min(2024).max(2026),
  afterId: z.uuid().optional(),
  businessId: z.uuid().optional(),
  recordTable: z.enum([
    'tax_businesses',
    'tax_business_receipts',
    'tax_business_expenses',
    'tax_business_vehicles',
    'tax_business_home_offices',
    'tax_business_assets',
  ]).optional(),
}).strict();

const AMENDABLE_FACT_COLUMNS = {
  tax_businesses: 'id,tax_profile_id,tax_year,business_name,recipient,entity_type,activity_type,principal_activity_code,accounting_method,is_specified_service_trade_or_business,uses_agricultural_or_horticultural_cooperative,phase2_schedule1a_schedule_c_line31_net_profit_cents,phase2_schedule1a_deductible_self_employment_tax_cents,phase2_schedule1a_self_employed_retirement_plan_deduction_cents,phase2_schedule1a_se_health_insurance_deduction_cents,phase2_schedule1a_other_allocable_excluding_named_cents,phase2_schedule1a_other_allocable_deductions_cents',
  tax_business_receipts: 'id,tax_profile_id,business_id,gross_sales_or_receipts_cents,returns_and_allowances_cents,chargebacks_cents,unreported_cash_receipts_cents,payment_platform_gross_cents,payment_platform_fees_deducted_cents,nominee_distributions_cents,cost_of_goods_sold_cents,other_business_income_cents,inventory_valuation_method,other_inventory_valuation_method_explanation,quantities_costs_or_valuations_changed,quantities_costs_or_valuations_change_explanation,inventory_accounting_method_changed,beginning_inventory_cents,prior_year_ending_inventory_cents,prior_year_ending_inventory_not_applicable_reason,beginning_inventory_difference_explanation,purchases_cents,personal_use_withdrawals_cents,cost_of_labor_cents,labor_includes_taxpayer_services,materials_and_supplies_cents,other_costs_cents,ending_inventory_cents',
  tax_business_expenses: 'id,tax_profile_id,business_id,category,description,gross_amount_cents,business_use_percentage,deductible_amount_cents,payment_source,is_personal_disallowed,capitalization_required',
  tax_business_vehicles: 'id,tax_profile_id,business_id,vehicle_description,date_placed_in_service,calculation_method,business_miles,commuting_miles,personal_miles,actual_fuel_repairs_insurance_cents,actual_depreciation_cents,disposition_date,sale_proceeds_cents',
  tax_business_home_offices: 'id,tax_profile_id,business_id,calculation_method,office_square_footage,total_home_square_footage,is_exclusive_use,is_regular_use,is_principal_place_of_business,direct_expenses_cents,indirect_utilities_insurance_cents,indirect_rent_mortgage_cents,prior_year_carryforward_cents',
  tax_business_assets: 'id,tax_profile_id,business_id,asset_description,asset_type,date_placed_in_service,cost_basis_cents,business_use_percentage,is_de_minimis_safe_harbor,section_179_elected_cents,bonus_depreciation_claimed,bonus_depreciation_rate_percent,recovery_period_years,depreciation_method,prior_depreciation_cents,disposition_date,sale_proceeds_cents,section_1245_recapture_cents',
} as const;
const BUSINESS_LINKED_FACT_TABLES = [
  'tax_1099_forms',
  'tax_business_receipts',
  'tax_business_expenses',
  'tax_business_vehicles',
  'tax_business_home_offices',
  'tax_business_assets',
  'tax_self_employed_insurance',
  'tax_self_employed_retirement',
] as const;

async function readSupersededIds(
  client: PagedRowsClient,
  profileId: string,
  taxYear: number,
  table: keyof typeof AMENDABLE_FACT_COLUMNS,
  candidateIds: readonly string[],
): Promise<Set<string>> {
  if (candidateIds.length === 0) return new Set();
  const { data, error } = await client
    .from('tax_phase3_fact_intake_events')
    .select('supersedes_source_record_id')
    .eq('tax_profile_id', profileId)
    .eq('tax_year', taxYear)
    .eq('supersedes_source_record_table', table)
    .in('supersedes_source_record_id', candidateIds)
    .limit(candidateIds.length + 1);
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length > candidateIds.length || rows.some((row) => typeof row.supersedes_source_record_id !== 'string')) {
    throw new Error('Phase 3 supersession history is malformed or non-unique.');
  }
  return new Set(rows.map((row) => String(row.supersedes_source_record_id)));
}

async function readBusinessesWithLinkedFacts(
  client: PagedRowsClient,
  profileId: string,
  businessIds: readonly string[],
): Promise<Set<string>> {
  if (businessIds.length === 0) return new Set();
  const linkedBusinessIds = new Set<string>();
  await Promise.all(BUSINESS_LINKED_FACT_TABLES.map(async (table) => {
    const { data, error } = await client
      .from(table)
      .select('business_id')
      .eq('tax_profile_id', profileId)
      .in('business_id', businessIds)
      .limit(businessIds.length + 1);
    if (error) throw error;
    for (const row of data ?? []) {
      if (typeof row.business_id !== 'string' || !businessIds.includes(row.business_id)) {
        throw new Error('A linked Phase 3 fact is malformed or outside its requested businesses.');
      }
      linkedBusinessIds.add(row.business_id);
    }
  }));
  return linkedBusinessIds;
}

/** Lists the authenticated owner's Phase 3 businesses for child-fact entry. */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: businessListQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const { data: profile, error: profileError } = await findOwnerTaxProfile(
      supabase as unknown as ProfileReadClient,
      req.user.id,
      payload.taxYear,
    );
    if (profileError) throw profileError;
    if (!profile || profile.tax_year !== payload.taxYear) {
      return jsonError('Create or select a tax profile for this year before entering Phase 3 facts.', 404);
    }
    if (payload.recordTable && payload.recordTable !== 'tax_businesses' && !payload.businessId) {
      return jsonError('Select an owner-scoped business before listing facts to correct.', 400);
    }

    const businessReader = supabase as unknown as PagedRowsClient;
    if (payload.recordTable === 'tax_businesses') {
      let businessQuery = businessReader
        .from('tax_businesses')
        .select(AMENDABLE_FACT_COLUMNS.tax_businesses)
        .eq('tax_profile_id', profile.id)
        .eq('tax_year', payload.taxYear);
      if (payload.afterId) businessQuery = businessQuery.gt('id', payload.afterId);
      const { data: businessRows, error: businessError } = await businessQuery.order('id', { ascending: true }).limit(101);
      if (businessError) throw businessError;
      const rawPage = (businessRows ?? []).slice(0, 100);
      if (rawPage.some((row) => typeof row.id !== 'string' || row.tax_profile_id !== profile.id || row.tax_year !== payload.taxYear)) {
        throw new Error('An owner-scoped Phase 3 business correction candidate is malformed.');
      }
      const supersededIds = await readSupersededIds(
        businessReader,
        profile.id,
        payload.taxYear,
        'tax_businesses',
        rawPage.map((row) => String(row.id)),
      );
      const linkedBusinessIds = await readBusinessesWithLinkedFacts(
        businessReader,
        profile.id,
        rawPage.map((row) => String(row.id)),
      );
      const hasMore = (businessRows?.length ?? 0) > 100;
      const nextAfterId = hasMore ? String(rawPage[rawPage.length - 1]?.id) : null;
      return NextResponse.json({
        records: rawPage.filter((row) => !supersededIds.has(String(row.id)) && !linkedBusinessIds.has(String(row.id))),
        nextAfterId,
        calculationPermitted: false,
      }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    if (payload.businessId) {
      const parentResponse = await readOne(
        supabase as unknown as ReadOnlyClient,
        'tax_businesses',
        'id,tax_profile_id,tax_year',
        [
          { column: 'id', value: payload.businessId },
          { column: 'tax_profile_id', value: profile.id },
        ],
      );
      if (parentResponse.error) throw parentResponse.error;
      if (!parentResponse.data || parentResponse.data.tax_year !== payload.taxYear) {
        return jsonError('The selected business is unavailable for this owner and tax year.', 404);
      }

      if (payload.recordTable) {
        const table = payload.recordTable;
        let factQuery = businessReader
          .from(table)
          .select(AMENDABLE_FACT_COLUMNS[table])
          .eq('tax_profile_id', profile.id)
          .eq('business_id', payload.businessId);
        if (payload.afterId) factQuery = factQuery.gt('id', payload.afterId);
        const { data: factRows, error: factError } = await factQuery.order('id', { ascending: true }).limit(101);
        if (factError) throw factError;
        const rawPage = (factRows ?? []).slice(0, 100);
        if (rawPage.some((row) => typeof row.id !== 'string'
          || row.tax_profile_id !== profile.id
          || row.business_id !== payload.businessId)) {
          throw new Error('An owner-scoped Phase 3 correction candidate is malformed.');
        }
        const supersededIds = await readSupersededIds(
          businessReader,
          profile.id,
          payload.taxYear,
          table,
          rawPage.map((row) => String(row.id)),
        );
        const hasMore = (factRows?.length ?? 0) > 100;
        const nextAfterId = hasMore ? String(rawPage[rawPage.length - 1]?.id) : null;
        return NextResponse.json({
          records: rawPage.filter((row) => !supersededIds.has(String(row.id))),
          nextAfterId,
          calculationPermitted: false,
        }, {
          headers: { 'Cache-Control': 'private, no-store' },
        });
      }

      let formQuery = businessReader
        .from('tax_1099_forms')
        .select('id,payer_name,form_type,reporting_status,corrects_form_id')
        .eq('tax_profile_id', profile.id)
        .eq('business_id', payload.businessId);
      if (payload.afterId) formQuery = formQuery.gt('id', payload.afterId);
      const { data: formRows, error: formError } = await formQuery.order('id', { ascending: true }).limit(101);
      if (formError) throw formError;
      const formPage = (formRows ?? []).slice(0, 100);
      if (formPage.some((row) => typeof row.id !== 'string'
        || typeof row.payer_name !== 'string'
        || (row.corrects_form_id !== null && typeof row.corrects_form_id !== 'string')
        || !['1099_nec', '1099_k', '1099_misc'].includes(String(row.form_type))
        || !['original', 'corrected_replacement', 'duplicate_disputed'].includes(String(row.reporting_status)))) {
        throw new Error('An owner-scoped Form 1099 row is malformed.');
      }
      const formHasMore = (formRows?.length ?? 0) > 100;
      const nextAfterId = formHasMore ? formPage[formPage.length - 1]?.id as string : null;
      return NextResponse.json({
        forms: formPage.map((row) => ({
          id: row.id,
          payerName: row.payer_name,
          formType: row.form_type,
          reportingStatus: row.reporting_status,
          correctsFormId: row.corrects_form_id,
        })),
        nextAfterId,
        calculationPermitted: false,
      }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    let query = businessReader
      .from('tax_businesses')
      .select('id,business_name,recipient')
      .eq('tax_profile_id', profile.id)
      .eq('tax_year', payload.taxYear);
    if (payload.afterId) query = query.gt('id', payload.afterId);
    const { data: rows, error } = await query.order('id', { ascending: true }).limit(101);
    if (error) throw error;

    const page = (rows ?? []).slice(0, 100);
    if (page.some((row) => typeof row.id !== 'string'
      || typeof row.business_name !== 'string'
      || (row.recipient !== null && row.recipient !== 'primary' && row.recipient !== 'spouse'))) {
      throw new Error('An owner-scoped business row is malformed.');
    }
    const supersededIds = await readSupersededIds(
      businessReader,
      profile.id,
      payload.taxYear,
      'tax_businesses',
      page.map((row) => String(row.id)),
    );
    const hasMore = (rows?.length ?? 0) > 100;
    const nextAfterId = hasMore ? page[page.length - 1]?.id as string : null;
    return NextResponse.json({
      businesses: page.filter((row) => !supersededIds.has(String(row.id)))
        .map((row) => ({
          id: row.id,
          name: row.business_name,
          recipient: row.recipient,
        })),
      nextAfterId,
      calculationPermitted: false,
    }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  },
);
