import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

type FactRow = Record<string, unknown>;
type Filter =
  | { column: string; operator: 'eq'; value: string | number }
  | { column: string; operator: 'in'; value: readonly (string | number)[] };

interface ReadResponse {
  data: unknown[] | null;
  error: { message: string } | null;
}

interface ReadQuery extends PromiseLike<ReadResponse> {
  eq(column: string, value: string | number): ReadQuery;
  in(column: string, values: readonly (string | number)[]): ReadQuery;
}

interface ReadOnlySupabaseClient {
  from(table: string): { select(columns: string): ReadQuery };
}

export interface Phase345PersistedFactCounts {
  phase3: {
    businesses: number | null;
    forms1099: number | null;
    receiptReconciliations: number | null;
    expenses: number | null;
    vehicles: number | null;
    homeOffices: number | null;
    capitalAssets: number | null;
  };
  phase4: {
    iraContributions: number | null;
    hsaContributions: number | null;
    studentLoanInterest: number | null;
    selfEmployedInsurance: number | null;
    selfEmployedRetirement: number | null;
    educatorExpenses: number | null;
    otherAdjustments: number | null;
  };
  phase5: {
    medicalExpenses: number | null;
    saltFacts: number | null;
    mortgageInterest: number | null;
    charitableContributions: number | null;
    casualtyLosses: number | null;
    investmentInterest: number | null;
    otherItemizedDeductions: number | null;
    returnFacts: number | null;
  };
}

export interface Phase345PersistedFactReview {
  contractVersion: 'persisted-federal-phase345-review-v1';
  taxYear: number;
  loadStatus: 'loaded' | 'unavailable';
  calculationStatus: 'needs_review';
  calculationPermitted: false;
  recordCounts: Phase345PersistedFactCounts;
  dataQualityBlockers: readonly string[];
  releaseBlockers: readonly string[];
}

const emptyCounts = (): Phase345PersistedFactCounts => ({
  phase3: {
    businesses: null,
    forms1099: null,
    receiptReconciliations: null,
    expenses: null,
    vehicles: null,
    homeOffices: null,
    capitalAssets: null,
  },
  phase4: {
    iraContributions: null,
    hsaContributions: null,
    studentLoanInterest: null,
    selfEmployedInsurance: null,
    selfEmployedRetirement: null,
    educatorExpenses: null,
    otherAdjustments: null,
  },
  phase5: {
    medicalExpenses: null,
    saltFacts: null,
    mortgageInterest: null,
    charitableContributions: null,
    casualtyLosses: null,
    investmentInterest: null,
    otherItemizedDeductions: null,
    returnFacts: null,
  },
});

const phase345ReleaseBlockers = [
  'Phase 3–5 packages remain draft/blocked; persisted rows are review evidence and cannot authorize a tax calculation.',
  'The Phase 3–5 tables do not carry retained tax-document IDs and source hashes for every reported amount, so values cannot be reconciled to authoritative evidence here.',
  'No persisted row is treated as a zero-dollar fact when a record is absent. Source review must establish whether an activity or adjustment did not occur.',
  'Schedule C rows still need 1099 correction/duplicate resolution, receipts roll-forward, inventory treatment, and review of expenses, vehicles, home office, and depreciation as one return.',
  'Schedule 1 adjustments still need complete form-level eligibility and worksheet inputs, including HSA distributions/monthly coverage and the released Schedule C and withholding dependencies.',
  'Schedule A still depends on released AGI and line-specific evidence, elections, limitations, and worksheets; stored amounts remain unreconciled review facts.',
] as const;

const SELECT_COLUMNS = {
  tax_businesses: 'id,tax_profile_id,tax_year,entity_type,activity_type,accounting_method,is_specified_service_trade_or_business,uses_agricultural_or_horticultural_cooperative',
  tax_1099_forms: 'id,tax_profile_id,business_id,form_type,recipient,reporting_status,corrects_form_id,nec_box1_nonemployee_compensation_cents,nec_box4_federal_income_tax_withheld_cents,k_box1a_gross_amount_cents,k_box4_federal_income_tax_withheld_cents,misc_box1_rents_cents,misc_box2_royalties_cents,misc_box3_other_income_cents,misc_box4_federal_income_tax_withheld_cents,payment_processor_fees_cents,nominee_amount_cents',
  tax_business_receipts: 'id,tax_profile_id,business_id,gross_sales_or_receipts_cents,returns_and_allowances_cents,chargebacks_cents,unreported_cash_receipts_cents,payment_platform_gross_cents,payment_platform_fees_deducted_cents,nominee_distributions_cents,cost_of_goods_sold_cents,other_business_income_cents',
  tax_business_expenses: 'id,tax_profile_id,business_id,category,gross_amount_cents,business_use_percentage,deductible_amount_cents,documentation_verified,is_personal_disallowed,capitalization_required',
  tax_business_vehicles: 'id,tax_profile_id,business_id,calculation_method,business_miles,commuting_miles,personal_miles,documentation_verified,actual_fuel_repairs_insurance_cents,actual_depreciation_cents,sale_proceeds_cents',
  tax_business_home_offices: 'id,tax_profile_id,business_id,calculation_method,office_square_footage,total_home_square_footage,is_exclusive_use,is_regular_use,is_principal_place_of_business,direct_expenses_cents,indirect_utilities_insurance_cents,indirect_rent_mortgage_cents,prior_year_carryforward_cents',
  tax_business_assets: 'id,tax_profile_id,business_id,asset_type,date_placed_in_service,cost_basis_cents,business_use_percentage,is_de_minimis_safe_harbor,section_179_elected_cents,bonus_depreciation_claimed,bonus_depreciation_rate_percent,recovery_period_years,depreciation_method,prior_depreciation_cents,sale_proceeds_cents,section_1245_recapture_cents',
  tax_ira_contributions: 'id,tax_profile_id,tax_year,recipient,contribution_amount_cents,is_covered_by_employer_plan,spouse_is_covered_by_employer_plan,is_spousal_ira,is_recharacterized,nondeductible_basis_cents',
  tax_hsa_contributions: 'id,tax_profile_id,tax_year,recipient,coverage_type,self_funded_contribution_cents,employer_contribution_cents,eligible_months_count,is_enrolled_in_medicare,has_disqualifying_non_hdhp_coverage',
  tax_student_loan_interest: 'id,tax_profile_id,tax_year,interest_paid_cents,is_qualifying_borrower,is_qualified_student_loan,paid_by_third_party_non_dependent',
  tax_self_employed_insurance: 'id,tax_profile_id,business_id,tax_year,annual_premium_paid_cents,eligible_months_count,taxpayer_or_spouse_eligible_for_employer_plan,policy_type',
  tax_self_employed_retirement: 'id,tax_profile_id,business_id,tax_year,plan_type,sep_ira_contribution_cents,solo_401k_elective_deferral_cents,solo_401k_employer_profit_sharing_cents',
  tax_educator_expenses: 'id,tax_profile_id,tax_year,recipient,qualified_expenses_cents,non_qualified_expenses_cents,meets_k12_hours_requirement',
  tax_other_adjustments: 'id,tax_profile_id,tax_year,early_withdrawal_penalty_cents,alimony_paid_cents,alimony_agreement_date,military_reservist_travel_cents,armed_forces_moving_expenses_cents',
  tax_medical_expenses: 'id,tax_profile_id,tax_year,recipient,qualified_expenses_cents,reimbursements_cents,amount_already_deducted_or_excluded_cents,is_qualified_expense,recipient_eligibility_verified,payment_and_reimbursement_timing_verified',
  tax_salt_facts: 'id,tax_profile_id,tax_year,state_income_tax_cents,local_income_tax_cents,real_property_tax_cents,personal_property_tax_cents,itemized_eligibility_verified,using_sales_tax_election,state_and_local_sales_tax_cents,modified_adjusted_gross_income_cents',
  tax_mortgage_interest: 'id,tax_profile_id,tax_year,debt_outstanding_average_cents,annual_interest_paid_cents,debt_classification,is_qualified_home',
  tax_charitable_contributions: 'id,tax_profile_id,tax_year,amount_cents,contribution_type,recipient_type,has_written_acknowledgment,has_required_substantiation,non_cash_valuation_and_condition_verified,recipient_eligibility_verified,contribution_timing_verified,reported_prior_year_carryover_cents',
  tax_casualty_losses: 'id,tax_profile_id,tax_year,gross_loss_cents,insurance_reimbursement_cents,loss_computation_verified,reimbursement_recovery_facts_verified,is_federally_declared_disaster_area,is_state_declared_disaster_area,is_qualified_disaster,disaster_declaration_number',
  tax_investment_interest: 'id,tax_profile_id,tax_year,interest_paid_cents,net_investment_income_cents,form_4952_computation_verified,prior_year_carryforward_cents',
  tax_other_itemized_deductions: 'id,tax_profile_id,tax_year,amount_cents,category,documentation_verified',
  tax_itemized_return_facts: 'id,tax_profile_id,tax_year,noncash_form_8283_verification_status,standard_deduction_eligibility_status',
} as const;

function isFactRow(value: unknown): value is FactRow {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readRows(
  supabase: SupabaseClient<Database>,
  table: keyof typeof SELECT_COLUMNS,
  filters: readonly Filter[],
): Promise<FactRow[]> {
  const reader = supabase as unknown as ReadOnlySupabaseClient;
  let query = reader.from(table).select(SELECT_COLUMNS[table]);
  for (const filter of filters) {
    query = filter.operator === 'eq'
      ? query.eq(filter.column, filter.value as string | number)
      : query.in(filter.column, filter.value as readonly (string | number)[]);
  }

  return Promise.resolve(query).then(({ data, error }) => {
    if (error) throw new Error(`Persisted review query failed for ${table}: ${error.message}`);
    return (data ?? []).filter(isFactRow);
  });
}

function validateRows(
  rows: readonly FactRow[],
  table: keyof typeof SELECT_COLUMNS,
  profileId: string,
  taxYear: number,
  businessIds: ReadonlySet<string>,
): string[] {
  const issues: string[] = [];
  for (const [index, row] of rows.entries()) {
    if (row.tax_profile_id !== profileId) {
      issues.push(`${table} row ${index + 1} did not match the requested owner-scoped tax profile.`);
    }
    if (row.tax_year !== undefined && Number(row.tax_year) !== taxYear) {
      issues.push(`${table} row ${index + 1} did not match requested tax year ${taxYear}.`);
    }
    if (row.business_id !== undefined && row.business_id !== null && !businessIds.has(String(row.business_id))) {
      issues.push(`${table} row ${index + 1} references a business outside the selected profile and tax year.`);
    }
    for (const [field, value] of Object.entries(row)) {
      if (!field.endsWith('_cents')) continue;
      if (value === null || value === undefined) {
        issues.push(`${table}.${field} is not established; a missing amount is not treated as zero.`);
        continue;
      }
      const cents = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
      if (!Number.isSafeInteger(cents) || cents < 0) {
        issues.push(`${table}.${field} contains an invalid non-negative safe-integer cent amount.`);
      }
    }
  }
  return issues;
}

function findUnverifiedEvidence(rows: readonly FactRow[]): number {
  return rows.filter((row) => Object.entries(row).some(([field, value]) =>
    (field.endsWith('_verified') || field === 'has_required_substantiation')
    && value === false,
  )).length;
}

export function createUnavailablePhase345FactReview(taxYear: number): Phase345PersistedFactReview {
  return {
    contractVersion: 'persisted-federal-phase345-review-v1',
    taxYear,
    loadStatus: 'unavailable',
    calculationStatus: 'needs_review',
    calculationPermitted: false,
    recordCounts: emptyCounts(),
    dataQualityBlockers: ['Persisted Phase 3–5 facts could not be securely loaded for this request; no values were used in a calculation.'],
    releaseBlockers: phase345ReleaseBlockers,
  };
}

/**
 * Reads the Phase 3–5 ledgers through the authenticated user's Supabase
 * session. The profile ID and tax year are always supplied by the server-side
 * profile loader; clients cannot choose another taxpayer's profile. Only
 * review counts and blockers leave this service, never amounts, names,
 * metadata, source identifiers, or raw rows.
 */
export async function loadPersistedPhase345FactReview(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  taxYear: number,
): Promise<Phase345PersistedFactReview> {
  try {
    const profileFilter: Filter = { column: 'tax_profile_id', operator: 'eq', value: taxProfileId };
    const yearFilter: Filter = { column: 'tax_year', operator: 'eq', value: taxYear };
    const businesses = await readRows(supabase, 'tax_businesses', [profileFilter, yearFilter]);
    const businessIds = new Set(businesses.map((business) => String(business.id)));
    const childFilters: Filter[] = [profileFilter, { column: 'business_id', operator: 'in', value: [...businessIds] }];

    const businessChildren = businessIds.size === 0
      ? {
          forms1099: [], receipts: [], expenses: [], vehicles: [], homeOffices: [], assets: [],
        }
      : await Promise.all([
          readRows(supabase, 'tax_1099_forms', childFilters),
          readRows(supabase, 'tax_business_receipts', childFilters),
          readRows(supabase, 'tax_business_expenses', childFilters),
          readRows(supabase, 'tax_business_vehicles', childFilters),
          readRows(supabase, 'tax_business_home_offices', childFilters),
          readRows(supabase, 'tax_business_assets', childFilters),
        ]).then(([forms1099, receipts, expenses, vehicles, homeOffices, assets]) => ({
          forms1099, receipts, expenses, vehicles, homeOffices, assets,
        }));

    const yearTables = [
      'tax_ira_contributions', 'tax_hsa_contributions', 'tax_student_loan_interest',
      'tax_self_employed_insurance', 'tax_self_employed_retirement', 'tax_educator_expenses',
      'tax_other_adjustments', 'tax_medical_expenses', 'tax_salt_facts', 'tax_mortgage_interest',
      'tax_charitable_contributions', 'tax_casualty_losses', 'tax_investment_interest',
      'tax_other_itemized_deductions', 'tax_itemized_return_facts',
    ] as const;
    const yearRows = await Promise.all(yearTables.map((table) =>
      readRows(supabase, table, [profileFilter, yearFilter]),
    ));
    const rowsByTable = Object.fromEntries(yearTables.map((table, index) => [table, yearRows[index]])) as
      Record<(typeof yearTables)[number], FactRow[]>;

    const rowsByName: Partial<Record<keyof typeof SELECT_COLUMNS, readonly FactRow[]>> = {
      tax_businesses: businesses,
      tax_1099_forms: businessChildren.forms1099,
      tax_business_receipts: businessChildren.receipts,
      tax_business_expenses: businessChildren.expenses,
      tax_business_vehicles: businessChildren.vehicles,
      tax_business_home_offices: businessChildren.homeOffices,
      tax_business_assets: businessChildren.assets,
      ...rowsByTable,
    };
    const dataQualityBlockers = Object.entries(rowsByName).flatMap(([table, rows]) =>
      validateRows(rows ?? [], table as keyof typeof SELECT_COLUMNS, taxProfileId, taxYear, businessIds),
    );
    const unverifiedCount = Object.values(rowsByName).reduce(
      (count, rows) => count + findUnverifiedEvidence(rows ?? []),
      0,
    );
    if (unverifiedCount > 0) {
      dataQualityBlockers.push(`${unverifiedCount} persisted record(s) have an explicit false documentation, eligibility, timing, or worksheet verification flag.`);
    }

    const recordCounts: Phase345PersistedFactCounts = {
      phase3: {
        businesses: businesses.length,
        forms1099: businessChildren.forms1099.length,
        receiptReconciliations: businessChildren.receipts.length,
        expenses: businessChildren.expenses.length,
        vehicles: businessChildren.vehicles.length,
        homeOffices: businessChildren.homeOffices.length,
        capitalAssets: businessChildren.assets.length,
      },
      phase4: {
        iraContributions: rowsByTable.tax_ira_contributions.length,
        hsaContributions: rowsByTable.tax_hsa_contributions.length,
        studentLoanInterest: rowsByTable.tax_student_loan_interest.length,
        selfEmployedInsurance: rowsByTable.tax_self_employed_insurance.length,
        selfEmployedRetirement: rowsByTable.tax_self_employed_retirement.length,
        educatorExpenses: rowsByTable.tax_educator_expenses.length,
        otherAdjustments: rowsByTable.tax_other_adjustments.length,
      },
      phase5: {
        medicalExpenses: rowsByTable.tax_medical_expenses.length,
        saltFacts: rowsByTable.tax_salt_facts.length,
        mortgageInterest: rowsByTable.tax_mortgage_interest.length,
        charitableContributions: rowsByTable.tax_charitable_contributions.length,
        casualtyLosses: rowsByTable.tax_casualty_losses.length,
        investmentInterest: rowsByTable.tax_investment_interest.length,
        otherItemizedDeductions: rowsByTable.tax_other_itemized_deductions.length,
        returnFacts: rowsByTable.tax_itemized_return_facts.length,
      },
    };

    return {
      contractVersion: 'persisted-federal-phase345-review-v1',
      taxYear,
      loadStatus: 'loaded',
      calculationStatus: 'needs_review',
      calculationPermitted: false,
      recordCounts,
      dataQualityBlockers,
      releaseBlockers: phase345ReleaseBlockers,
    };
  } catch {
    return createUnavailablePhase345FactReview(taxYear);
  }
}
