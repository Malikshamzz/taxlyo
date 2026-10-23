import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import {
  validatePersisted1099BusinessRecipientConsistency,
  validatePersisted1099CorrectionGraph,
} from './persisted-1099-correction-review';
import {
  PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS,
  PHASE3_PERSISTED_ENGINE_SELECT_COLUMNS,
} from './phase3-persisted-engine-mapping';
import { phase3DocumentationVerificationBlockers } from './phase3-documentation-verification-review';
import { validatePersistedPhase3RowShapes } from './phase3-persisted-row-validation';
import {
  evaluatePhase3SourceReviews,
  type Phase3SourceReviewStatus,
} from './phase3-source-review-evaluation';
import {
  readPersistedRows,
  readPersistedRowsForValueChunks,
  type PersistedRowsFilter,
} from './persisted-row-pagination';

type FactRow = Record<string, unknown>;
type Filter = PersistedRowsFilter;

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

export interface Phase345PersistedFactSnapshot {
  readonly review: Phase345PersistedFactReview;
  /** Server-only source rows. Callers must reduce these to the internal fact contract. */
  readonly recordsByTable: Readonly<Record<keyof typeof SELECT_COLUMNS, readonly FactRow[]>>;
  /** Owner-scoped field review states; current taxpayer matches are not verified tax facts. */
  readonly phase3SourceReviews: readonly Phase3SourceReviewStatus[];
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
  'Checksum-linked source artifacts and selected field comparisons now exist for Phase 3 business-recipient and receipt facts and allowlisted Phase 4/5 tax facts; they establish byte identity and reported-value comparison only, not source completeness, tax eligibility, legal treatment, or calculation readiness.',
  'No persisted row is treated as a zero-dollar fact when a record is absent. Source review must establish whether an activity or adjustment did not occur.',
  'Schedule C rows still need 1099 correction/duplicate resolution, receipts roll-forward, inventory treatment, and review of expenses, vehicles, home office, and depreciation as one return.',
  'Schedule 1 adjustments still need complete form-level eligibility and worksheet inputs, including HSA distributions/monthly coverage and the released Schedule C and withholding dependencies.',
  'Schedule A still depends on released AGI and line-specific evidence, elections, limitations, and worksheets; stored amounts remain unreconciled review facts.',
  ...PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS,
] as const;

const SELECT_COLUMNS = {
  ...PHASE3_PERSISTED_ENGINE_SELECT_COLUMNS,
  tax_ira_contributions: 'id,tax_profile_id,tax_year,recipient,contribution_amount_cents,is_covered_by_employer_plan,spouse_is_covered_by_employer_plan,is_spousal_ira,is_recharacterized,nondeductible_basis_cents',
  tax_hsa_contributions: 'id,tax_profile_id,tax_year,recipient,coverage_type,self_funded_contribution_cents,employer_contribution_cents,eligible_months_count,is_enrolled_in_medicare,has_disqualifying_non_hdhp_coverage',
  tax_student_loan_interest: 'id,tax_profile_id,tax_year,interest_paid_cents,is_qualifying_borrower,is_qualified_student_loan,paid_by_third_party_non_dependent',
  tax_self_employed_insurance: 'id,tax_profile_id,business_id,tax_year,annual_premium_paid_cents,eligible_months_count,taxpayer_or_spouse_eligible_for_employer_plan,policy_type',
  tax_self_employed_retirement: 'id,tax_profile_id,business_id,tax_year,plan_type,sep_ira_contribution_cents,solo_401k_elective_deferral_cents,solo_401k_employer_profit_sharing_cents',
  tax_educator_expenses: 'id,tax_profile_id,tax_year,recipient,qualified_expenses_cents,non_qualified_expenses_cents,meets_k12_hours_requirement',
  tax_other_adjustments: 'id,tax_profile_id,tax_year,early_withdrawal_penalty_cents,alimony_paid_cents,alimony_agreement_date,military_reservist_travel_cents,armed_forces_moving_expenses_cents',
  tax_medical_expenses: 'id,tax_profile_id,tax_year,recipient,qualified_expenses_cents,reimbursements_cents,amount_already_deducted_or_excluded_cents,is_qualified_expense,recipient_eligibility_verified,payment_and_reimbursement_timing_verified,description',
  tax_salt_facts: 'id,tax_profile_id,tax_year,state_income_tax_cents,local_income_tax_cents,real_property_tax_cents,personal_property_tax_cents,itemized_eligibility_verified,using_sales_tax_election,state_and_local_sales_tax_cents,modified_adjusted_gross_income_cents',
  tax_mortgage_interest: 'id,tax_profile_id,tax_year,debt_outstanding_average_cents,annual_interest_paid_cents,debt_classification,is_qualified_home,lender_name',
  tax_charitable_contributions: 'id,tax_profile_id,tax_year,amount_cents,contribution_type,recipient_type,recipient_name,has_written_acknowledgment,has_required_substantiation,non_cash_valuation_and_condition_verified,recipient_eligibility_verified,contribution_timing_verified,reported_prior_year_carryover_cents',
  tax_casualty_losses: 'id,tax_profile_id,tax_year,gross_loss_cents,insurance_reimbursement_cents,loss_computation_verified,reimbursement_recovery_facts_verified,is_federally_declared_disaster_area,is_state_declared_disaster_area,is_qualified_disaster,disaster_declaration_number,event_description',
  tax_investment_interest: 'id,tax_profile_id,tax_year,interest_paid_cents,net_investment_income_cents,form_4952_computation_verified,prior_year_carryforward_cents',
  tax_other_itemized_deductions: 'id,tax_profile_id,tax_year,amount_cents,category,documentation_verified,description',
  tax_itemized_return_facts: 'id,tax_profile_id,tax_year,noncash_form_8283_verification_status,noncash_form_8283_verification_reference,standard_deduction_eligibility_status,standard_deduction_eligibility_reference',
} as const;

function readRows(
  supabase: SupabaseClient<Database>,
  table: keyof typeof SELECT_COLUMNS,
  filters: readonly Filter[],
): Promise<FactRow[]> {
  return readPersistedRows(supabase, table, SELECT_COLUMNS[table], filters);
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

function emptyRecordsByTable(): Readonly<Record<keyof typeof SELECT_COLUMNS, readonly FactRow[]>> {
  return Object.fromEntries(Object.keys(SELECT_COLUMNS).map((table) => [table, []])) as unknown as
    Record<keyof typeof SELECT_COLUMNS, readonly FactRow[]>;
}

const SOURCE_REVIEW_COLUMNS =
  'id,review_sequence,tax_profile_id,tax_year,source_record_table,source_record_id,source_artifact_id,source_field,fact_value_sha256,review_outcome,reviewed_by,created_at';
const FACT_INTAKE_EVENT_COLUMNS =
  'id,tax_profile_id,tax_year,source_record_table,source_record_id,supersedes_source_record_table,supersedes_source_record_id,submitted_by,fact_status,created_at';
const PHASE3_FACT_TABLES = [
  'tax_businesses',
  'tax_1099_forms',
  'tax_business_receipts',
  'tax_business_expenses',
  'tax_business_vehicles',
  'tax_business_home_offices',
  'tax_business_assets',
] as const;
const SUPERSEDABLE_PHASE3_FACT_TABLES = [
  'tax_businesses',
  'tax_business_receipts',
  'tax_business_expenses',
  'tax_business_vehicles',
  'tax_business_home_offices',
  'tax_business_assets',
] as const;
type Phase3FactTable = (typeof PHASE3_FACT_TABLES)[number];

function isPhase3FactTable(value: unknown): value is Phase3FactTable {
  return typeof value === 'string' && (PHASE3_FACT_TABLES as readonly string[]).includes(value);
}

function phase3FactKey(table: Phase3FactTable, recordId: string): string {
  return `${table}:${recordId}`;
}

function readAllSourceReviewRows(
  supabase: SupabaseClient<Database>,
  filters: readonly Filter[],
): Promise<FactRow[]> {
  return readPersistedRows(
    supabase,
    'tax_phase3_fact_source_reviews',
    SOURCE_REVIEW_COLUMNS,
    filters,
    { orderColumn: 'review_sequence' },
  );
}

function readAllFactIntakeEvents(
  supabase: SupabaseClient<Database>,
  filters: readonly Filter[],
): Promise<FactRow[]> {
  return readPersistedRows(
    supabase,
    'tax_phase3_fact_intake_events',
    FACT_INTAKE_EVENT_COLUMNS,
    filters,
  );
}

function validateFactIntakeEvents(
  events: readonly FactRow[],
  factRowsByTable: Partial<Record<Phase3FactTable, readonly FactRow[]>>,
  taxProfileId: string,
  taxYear: number,
): { readonly blockers: string[]; readonly supersededRecordKeys: ReadonlySet<string> } {
  const blockers: string[] = [];
  const supersededRecordKeys = new Set<string>();
  const factIdsByTable = new Map<Phase3FactTable, Map<string, FactRow>>();
  const businessIds = new Set((factRowsByTable.tax_businesses ?? []).flatMap((row) =>
    typeof row.id === 'string' ? [row.id] : [],
  ));
  for (const table of PHASE3_FACT_TABLES) {
    factIdsByTable.set(table, new Map((factRowsByTable[table] ?? []).flatMap((row) =>
      typeof row.id === 'string' ? [[row.id, row] as const] : [],
    )));
  }
  const successorByPrior = new Map<string, string>();

  for (const [index, event] of events.entries()) {
    const table = event.source_record_table;
    const sourceRecordId = event.source_record_id;
    if (event.tax_profile_id !== taxProfileId || Number(event.tax_year) !== taxYear
      || !isPhase3FactTable(table) || typeof sourceRecordId !== 'string' || sourceRecordId.length === 0
      || event.fact_status !== 'reported_needs_review' || typeof event.submitted_by !== 'string') {
      blockers.push(`Phase 3 fact-intake event ${index + 1} has an invalid owner, year, source, or reported status.`);
      continue;
    }

    const replacement = factIdsByTable.get(table)?.get(sourceRecordId);
    if (!replacement) {
      blockers.push(`Phase 3 fact-intake event ${index + 1} references a missing source record.`);
    } else if (replacement.tax_profile_id !== taxProfileId
      || (replacement.business_id !== undefined
        && !businessIds.has(String(replacement.business_id)))) {
      blockers.push(`Phase 3 fact-intake event ${index + 1} references a record outside the selected owner and year.`);
    }

    const supersedesTable = event.supersedes_source_record_table;
    const supersedesId = event.supersedes_source_record_id;
    if (supersedesTable === null && supersedesId === null) continue;
    if (supersedesTable !== table || !isPhase3FactTable(supersedesTable)
      || !(SUPERSEDABLE_PHASE3_FACT_TABLES as readonly string[]).includes(supersedesTable)
      || typeof supersedesId !== 'string' || supersedesId.length === 0 || supersedesId === sourceRecordId) {
      blockers.push(`Phase 3 fact-intake event ${index + 1} has an invalid supersession link.`);
      continue;
    }

    const prior = factIdsByTable.get(supersedesTable)?.get(supersedesId);
    if (!prior) {
      blockers.push(`Phase 3 fact-intake event ${index + 1} supersedes a missing source record.`);
      continue;
    }
    if (replacement && prior.business_id !== replacement.business_id) {
      blockers.push(`Phase 3 fact-intake event ${index + 1} links facts from different businesses.`);
      continue;
    }
    const priorKey = phase3FactKey(supersedesTable, supersedesId);
    const replacementKey = phase3FactKey(table, sourceRecordId);
    if (successorByPrior.has(priorKey)) {
      blockers.push(`Phase 3 fact-intake event ${index + 1} gives one source record multiple replacements.`);
      continue;
    }
    successorByPrior.set(priorKey, replacementKey);
    supersededRecordKeys.add(priorKey);

    if (supersedesTable === 'tax_businesses'
      && Object.entries(factRowsByTable).some(([childTable, rows]) => childTable !== 'tax_businesses'
        && (rows ?? []).some((row) => row.business_id === supersedesId))) {
      blockers.push(`Phase 3 fact-intake event ${index + 1} supersedes a business that still has linked Schedule C facts.`);
    }
  }

  const completedPaths = new Set<string>();
  let cycleDetected = false;
  for (const start of successorByPrior.keys()) {
    if (completedPaths.has(start)) continue;
    const path: string[] = [];
    const inPath = new Set<string>();
    let current: string | undefined = start;
    while (current && !completedPaths.has(current)) {
      if (inPath.has(current)) {
        cycleDetected = true;
        break;
      }
      inPath.add(current);
      path.push(current);
      current = successorByPrior.get(current);
    }
    for (const node of path) completedPaths.add(node);
  }
  if (cycleDetected) blockers.push('Phase 3 fact supersession history contains a cycle.');

  return { blockers: [...new Set(blockers)], supersededRecordKeys };
}

/**
 * Reads the Phase 3–5 ledgers through the authenticated user's Supabase
 * session. The profile ID and tax year are supplied by the server-side profile
 * loader. Raw rows are returned only to the server-side federal-return fact
 * assembler; the dashboard compatibility wrapper below returns counts and
 * blockers only, never amounts, names, metadata, source identifiers, or rows.
 */
export async function loadPersistedPhase345FactSnapshot(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  taxYear: number,
): Promise<Phase345PersistedFactSnapshot> {
  try {
    const profileFilter: Filter = { column: 'tax_profile_id', operator: 'eq', value: taxProfileId };
    const yearFilter: Filter = { column: 'tax_year', operator: 'eq', value: taxYear };
    const businesses = await readRows(supabase, 'tax_businesses', [profileFilter, yearFilter]);
    const businessIds = new Set(businesses.map((business) => String(business.id)));
    const businessChildren = businessIds.size === 0
      ? {
          forms1099: [], receipts: [], expenses: [], vehicles: [], homeOffices: [], assets: [],
        }
      : await Promise.all([
          readPersistedRowsForValueChunks(
            supabase, 'tax_1099_forms', SELECT_COLUMNS.tax_1099_forms, [profileFilter], 'business_id', [...businessIds],
          ),
          readPersistedRowsForValueChunks(
            supabase, 'tax_business_receipts', SELECT_COLUMNS.tax_business_receipts, [profileFilter], 'business_id', [...businessIds],
          ),
          readPersistedRowsForValueChunks(
            supabase, 'tax_business_expenses', SELECT_COLUMNS.tax_business_expenses, [profileFilter], 'business_id', [...businessIds],
          ),
          readPersistedRowsForValueChunks(
            supabase, 'tax_business_vehicles', SELECT_COLUMNS.tax_business_vehicles, [profileFilter], 'business_id', [...businessIds],
          ),
          readPersistedRowsForValueChunks(
            supabase, 'tax_business_home_offices', SELECT_COLUMNS.tax_business_home_offices, [profileFilter], 'business_id', [...businessIds],
          ),
          readPersistedRowsForValueChunks(
            supabase, 'tax_business_assets', SELECT_COLUMNS.tax_business_assets, [profileFilter], 'business_id', [...businessIds],
          ),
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
    const [yearRows, sourceReviewRows, factIntakeEvents] = await Promise.all([
      Promise.all(yearTables.map((table) =>
        readRows(supabase, table, [profileFilter, yearFilter]),
      )),
      readAllSourceReviewRows(supabase, [profileFilter, yearFilter]),
      readAllFactIntakeEvents(supabase, [profileFilter, yearFilter]),
    ]);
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
    const supersessionEvaluation = validateFactIntakeEvents(
      factIntakeEvents,
      rowsByName,
      taxProfileId,
      taxYear,
    );
    const currentRowsByName = Object.fromEntries(Object.entries(rowsByName).map(([table, rows]) => [
      table,
      (rows ?? []).filter((row) => !isPhase3FactTable(table)
        || typeof row.id !== 'string'
        || !supersessionEvaluation.supersededRecordKeys.has(phase3FactKey(table, row.id))),
    ])) as typeof rowsByName;
    const dataQualityBlockers = Object.entries(rowsByName).flatMap(([table, rows]) =>
      validateRows(rows ?? [], table as keyof typeof SELECT_COLUMNS, taxProfileId, taxYear, businessIds),
    );
    dataQualityBlockers.push(...supersessionEvaluation.blockers);
    dataQualityBlockers.push(...validatePersistedPhase3RowShapes(currentRowsByName));
    dataQualityBlockers.push(...validatePersisted1099CorrectionGraph(businessChildren.forms1099));
    dataQualityBlockers.push(...validatePersisted1099BusinessRecipientConsistency(
      currentRowsByName.tax_businesses ?? [],
      currentRowsByName.tax_1099_forms ?? [],
    ));
    const sourceReviewEvaluation = evaluatePhase3SourceReviews({
      reviewRows: sourceReviewRows,
      factRowsByTable: rowsByName,
      taxProfileId,
      taxYear,
      supersededRecordKeys: supersessionEvaluation.supersededRecordKeys,
    });
    dataQualityBlockers.push(...sourceReviewEvaluation.blockers);
    const unverifiedCount = Object.values(currentRowsByName).reduce(
      (count, rows) => count + findUnverifiedEvidence(rows ?? []),
      0,
    );
    if (unverifiedCount > 0) {
      dataQualityBlockers.push(`${unverifiedCount} persisted record(s) have an explicit false documentation, eligibility, timing, or worksheet verification flag.`);
    }
    dataQualityBlockers.push(...phase3DocumentationVerificationBlockers(
      currentRowsByName.tax_business_expenses ?? [],
      currentRowsByName.tax_business_vehicles ?? [],
    ));

    const recordCounts: Phase345PersistedFactCounts = {
      phase3: {
        businesses: currentRowsByName.tax_businesses?.length ?? 0,
        forms1099: currentRowsByName.tax_1099_forms?.length ?? 0,
        receiptReconciliations: currentRowsByName.tax_business_receipts?.length ?? 0,
        expenses: currentRowsByName.tax_business_expenses?.length ?? 0,
        vehicles: currentRowsByName.tax_business_vehicles?.length ?? 0,
        homeOffices: currentRowsByName.tax_business_home_offices?.length ?? 0,
        capitalAssets: currentRowsByName.tax_business_assets?.length ?? 0,
      },
      phase4: {
        iraContributions: currentRowsByName.tax_ira_contributions?.length ?? 0,
        hsaContributions: currentRowsByName.tax_hsa_contributions?.length ?? 0,
        studentLoanInterest: currentRowsByName.tax_student_loan_interest?.length ?? 0,
        selfEmployedInsurance: currentRowsByName.tax_self_employed_insurance?.length ?? 0,
        selfEmployedRetirement: currentRowsByName.tax_self_employed_retirement?.length ?? 0,
        educatorExpenses: currentRowsByName.tax_educator_expenses?.length ?? 0,
        otherAdjustments: currentRowsByName.tax_other_adjustments?.length ?? 0,
      },
      phase5: {
        medicalExpenses: currentRowsByName.tax_medical_expenses?.length ?? 0,
        saltFacts: currentRowsByName.tax_salt_facts?.length ?? 0,
        mortgageInterest: currentRowsByName.tax_mortgage_interest?.length ?? 0,
        charitableContributions: currentRowsByName.tax_charitable_contributions?.length ?? 0,
        casualtyLosses: currentRowsByName.tax_casualty_losses?.length ?? 0,
        investmentInterest: currentRowsByName.tax_investment_interest?.length ?? 0,
        otherItemizedDeductions: currentRowsByName.tax_other_itemized_deductions?.length ?? 0,
        returnFacts: currentRowsByName.tax_itemized_return_facts?.length ?? 0,
      },
    };

    return {
      review: {
        contractVersion: 'persisted-federal-phase345-review-v1',
        taxYear,
        loadStatus: 'loaded',
        calculationStatus: 'needs_review',
        calculationPermitted: false,
        recordCounts,
        dataQualityBlockers,
        releaseBlockers: phase345ReleaseBlockers,
      },
      recordsByTable: currentRowsByName as Record<keyof typeof SELECT_COLUMNS, readonly FactRow[]>,
      phase3SourceReviews: sourceReviewEvaluation.statuses,
    };
  } catch {
    return {
      review: createUnavailablePhase345FactReview(taxYear),
      recordsByTable: emptyRecordsByTable(),
      phase3SourceReviews: [],
    };
  }
}

/**
 * Compatibility wrapper for UI review surfaces. Raw rows stay inside the
 * server service and are not returned to dashboard callers.
 */
export async function loadPersistedPhase345FactReview(
  supabase: SupabaseClient<Database>,
  taxProfileId: string,
  taxYear: number,
): Promise<Phase345PersistedFactReview> {
  return (await loadPersistedPhase345FactSnapshot(supabase, taxProfileId, taxYear)).review;
}
