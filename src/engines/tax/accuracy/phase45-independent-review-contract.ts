import { createHash } from 'node:crypto';

export type Phase45ReviewFieldKind = 'cents' | 'integer' | 'boolean' | 'choice' | 'date' | 'text';

export interface Phase45ReviewFieldDefinition {
  readonly field: string;
  readonly label: string;
  readonly kind: Phase45ReviewFieldKind;
  readonly nullable?: true;
  readonly unit?: 'months';
  readonly options?: readonly string[];
}

const fieldsByTable = {
  tax_businesses: [
    { field: 'recipient', label: 'Reported business recipient', kind: 'choice', options: ['primary', 'spouse'] },
  ],
  tax_ira_contributions: [
    { field: 'recipient', label: 'Contribution recipient', kind: 'choice', options: ['primary', 'spouse'] },
    { field: 'contribution_amount_cents', label: 'IRA contribution amount', kind: 'cents' },
    { field: 'is_covered_by_employer_plan', label: 'Recipient covered by an employer retirement plan', kind: 'boolean' },
    { field: 'spouse_is_covered_by_employer_plan', label: 'Spouse covered by an employer retirement plan', kind: 'boolean' },
    { field: 'is_spousal_ira', label: 'Spousal IRA contribution', kind: 'boolean' },
    { field: 'is_recharacterized', label: 'Contribution was recharacterized', kind: 'boolean' },
    { field: 'nondeductible_basis_cents', label: 'Reported nondeductible IRA basis', kind: 'cents' },
  ],
  tax_hsa_contributions: [
    { field: 'recipient', label: 'HSA recipient', kind: 'choice', options: ['primary', 'spouse'] },
    { field: 'coverage_type', label: 'HDHP coverage type', kind: 'choice', options: ['individual', 'family'] },
    { field: 'self_funded_contribution_cents', label: 'Self-funded HSA contributions', kind: 'cents' },
    { field: 'employer_contribution_cents', label: 'Employer HSA contributions', kind: 'cents' },
    { field: 'eligible_months_count', label: 'Eligible coverage months', kind: 'integer', unit: 'months' },
    { field: 'is_enrolled_in_medicare', label: 'Enrolled in Medicare', kind: 'boolean' },
    { field: 'has_disqualifying_non_hdhp_coverage', label: 'Had disqualifying non-HDHP coverage', kind: 'boolean' },
  ],
  tax_student_loan_interest: [
    { field: 'interest_paid_cents', label: 'Student loan interest paid', kind: 'cents' },
    { field: 'is_qualifying_borrower', label: 'Reported as a qualifying borrower', kind: 'boolean' },
    { field: 'is_qualified_student_loan', label: 'Reported as a qualified student loan', kind: 'boolean' },
    { field: 'paid_by_third_party_non_dependent', label: 'Paid by a third party who is not a dependent', kind: 'boolean' },
  ],
  tax_self_employed_insurance: [
    { field: 'annual_premium_paid_cents', label: 'Annual health-insurance premiums paid', kind: 'cents' },
    { field: 'eligible_months_count', label: 'Eligible coverage months', kind: 'integer', unit: 'months' },
    { field: 'taxpayer_or_spouse_eligible_for_employer_plan', label: 'Taxpayer or spouse eligible for an employer plan', kind: 'boolean' },
    { field: 'policy_type', label: 'Insurance policy type', kind: 'choice', options: ['medical', 'dental', 'long_term_care', 'vision', 'other'] },
  ],
  tax_self_employed_retirement: [
    { field: 'plan_type', label: 'Retirement plan type', kind: 'choice', options: ['sep_ira', 'solo_401k', 'simple_ira'] },
    { field: 'sep_ira_contribution_cents', label: 'SEP IRA contributions', kind: 'cents' },
    { field: 'solo_401k_elective_deferral_cents', label: 'Solo 401(k) elective deferrals', kind: 'cents' },
    { field: 'solo_401k_employer_profit_sharing_cents', label: 'Solo 401(k) employer profit-sharing contributions', kind: 'cents' },
  ],
  tax_educator_expenses: [
    { field: 'recipient', label: 'Educator expense recipient', kind: 'choice', options: ['primary', 'spouse'] },
    { field: 'qualified_expenses_cents', label: 'Reported qualified educator expenses', kind: 'cents' },
    { field: 'non_qualified_expenses_cents', label: 'Reported nonqualified educator expenses', kind: 'cents' },
    { field: 'meets_k12_hours_requirement', label: 'Reported K–12 hours requirement met', kind: 'boolean' },
  ],
  tax_other_adjustments: [
    { field: 'early_withdrawal_penalty_cents', label: 'Early withdrawal penalty', kind: 'cents' },
    { field: 'alimony_paid_cents', label: 'Alimony paid', kind: 'cents' },
    { field: 'alimony_agreement_date', label: 'Alimony agreement date', kind: 'date', nullable: true },
    { field: 'military_reservist_travel_cents', label: 'Military reservist travel expenses', kind: 'cents' },
    { field: 'armed_forces_moving_expenses_cents', label: 'Armed Forces moving expenses', kind: 'cents' },
  ],
  tax_medical_expenses: [
    { field: 'recipient', label: 'Expense recipient', kind: 'choice', options: ['primary', 'spouse', 'dependent'] },
    { field: 'qualified_expenses_cents', label: 'Reported qualified medical expenses', kind: 'cents' },
    { field: 'reimbursements_cents', label: 'Reimbursements', kind: 'cents' },
    { field: 'amount_already_deducted_or_excluded_cents', label: 'Amount already deducted or excluded', kind: 'cents' },
    { field: 'is_qualified_expense', label: 'Reported as a qualified expense', kind: 'boolean' },
    { field: 'recipient_eligibility_verified', label: 'Taxpayer-reported recipient eligibility assertion', kind: 'boolean' },
    { field: 'payment_and_reimbursement_timing_verified', label: 'Taxpayer-reported payment and reimbursement timing assertion', kind: 'boolean' },
    { field: 'description', label: 'Reported expense description', kind: 'text', nullable: true },
  ],
  tax_salt_facts: [
    { field: 'state_income_tax_cents', label: 'State income taxes paid', kind: 'cents' },
    { field: 'local_income_tax_cents', label: 'Local income taxes paid', kind: 'cents' },
    { field: 'real_property_tax_cents', label: 'Real property taxes paid', kind: 'cents' },
    { field: 'personal_property_tax_cents', label: 'Personal property taxes paid', kind: 'cents' },
    { field: 'itemized_eligibility_verified', label: 'Taxpayer-reported itemized eligibility assertion', kind: 'boolean' },
    { field: 'using_sales_tax_election', label: 'Sales-tax election reported', kind: 'boolean' },
    { field: 'state_and_local_sales_tax_cents', label: 'State and local sales taxes', kind: 'cents' },
    { field: 'modified_adjusted_gross_income_cents', label: 'Reported modified adjusted gross income', kind: 'cents', nullable: true },
  ],
  tax_mortgage_interest: [
    { field: 'debt_outstanding_average_cents', label: 'Average mortgage debt outstanding', kind: 'cents' },
    { field: 'annual_interest_paid_cents', label: 'Mortgage interest paid', kind: 'cents' },
    { field: 'debt_classification', label: 'Mortgage debt classification', kind: 'choice', options: ['acquisition_post_tcja', 'acquisition_pre_tcja', 'grandfathered_requires_worksheet', 'refinance_requires_worksheet', 'home_equity_non_qualifying'] },
    { field: 'is_qualified_home', label: 'Reported as a qualified home', kind: 'boolean' },
    { field: 'lender_name', label: 'Lender name', kind: 'text', nullable: true },
  ],
  tax_charitable_contributions: [
    { field: 'amount_cents', label: 'Contribution amount', kind: 'cents' },
    { field: 'contribution_type', label: 'Contribution type', kind: 'choice', options: ['cash', 'ordinary_income_property', 'capital_gain_property', 'non_cash_other'] },
    { field: 'recipient_type', label: 'Recipient organization type', kind: 'choice', options: ['qualified_50pct_org', 'qualified_30pct_org', 'non_qualifying'] },
    { field: 'recipient_name', label: 'Recipient name', kind: 'text', nullable: true },
    { field: 'has_written_acknowledgment', label: 'Written acknowledgment reported', kind: 'boolean' },
    { field: 'has_required_substantiation', label: 'Required substantiation reported', kind: 'boolean' },
    { field: 'non_cash_valuation_and_condition_verified', label: 'Taxpayer-reported noncash valuation and condition assertion', kind: 'boolean' },
    { field: 'recipient_eligibility_verified', label: 'Taxpayer-reported recipient eligibility assertion', kind: 'boolean' },
    { field: 'contribution_timing_verified', label: 'Taxpayer-reported contribution timing assertion', kind: 'boolean' },
    { field: 'reported_prior_year_carryover_cents', label: 'Reported prior-year charitable carryover', kind: 'cents' },
  ],
  tax_casualty_losses: [
    { field: 'gross_loss_cents', label: 'Gross casualty loss', kind: 'cents' },
    { field: 'insurance_reimbursement_cents', label: 'Insurance reimbursement', kind: 'cents' },
    { field: 'loss_computation_verified', label: 'Taxpayer-reported loss computation assertion', kind: 'boolean' },
    { field: 'reimbursement_recovery_facts_verified', label: 'Taxpayer-reported reimbursement and recovery assertion', kind: 'boolean' },
    { field: 'is_federally_declared_disaster_area', label: 'Federal disaster-area claim', kind: 'boolean' },
    { field: 'is_state_declared_disaster_area', label: 'State disaster-area claim', kind: 'boolean' },
    { field: 'is_qualified_disaster', label: 'Qualified-disaster claim', kind: 'boolean' },
    { field: 'disaster_declaration_number', label: 'Disaster declaration number', kind: 'text', nullable: true },
    { field: 'event_description', label: 'Event description', kind: 'text', nullable: true },
  ],
  tax_investment_interest: [
    { field: 'interest_paid_cents', label: 'Investment interest paid', kind: 'cents' },
    { field: 'net_investment_income_cents', label: 'Net investment income', kind: 'cents' },
    { field: 'form_4952_computation_verified', label: 'Taxpayer-reported Form 4952 computation assertion', kind: 'boolean' },
    { field: 'prior_year_carryforward_cents', label: 'Reported prior-year investment-interest carryforward', kind: 'cents' },
  ],
  tax_other_itemized_deductions: [
    { field: 'amount_cents', label: 'Reported other itemized amount', kind: 'cents' },
    { field: 'category', label: 'Reported deduction category', kind: 'choice', options: ['unreimbursed_employee_expense', 'tax_preparation_fee', 'miscellaneous_2_percent', 'gambling_loss_requires_winnings_worksheet', 'net_qualified_disaster_loss_requires_form_4684', 'income_producing_property_casualty_or_theft_loss_requires_form_4684_or_4797', 'federal_estate_tax_on_income_in_respect_of_decedent', 'amortizable_bond_premium', 'ordinary_loss_contingent_or_inflation_indexed_debt', 'claim_of_right_repayment_over_3000', 'unrecovered_investment_in_pension', 'impairment_related_work_expense_disabled_person', 'other_unclassified'] },
    { field: 'documentation_verified', label: 'Taxpayer-reported documentation assertion', kind: 'boolean' },
    { field: 'description', label: 'Reported deduction description', kind: 'text', nullable: true },
  ],
  tax_itemized_return_facts: [
    { field: 'noncash_form_8283_verification_status', label: 'Reported Form 8283 status', kind: 'choice', options: ['not_required', 'required_not_verified', 'verified'] },
    { field: 'noncash_form_8283_verification_reference', label: 'Reported Form 8283 verification reference', kind: 'text', nullable: true },
    { field: 'standard_deduction_eligibility_status', label: 'Reported standard-deduction eligibility status', kind: 'choice', options: ['needs_review', 'verified'] },
    { field: 'standard_deduction_eligibility_reference', label: 'Reported standard-deduction eligibility reference', kind: 'text', nullable: true },
  ],
} as const satisfies Record<string, readonly Phase45ReviewFieldDefinition[]>;

export const PHASE45_INDEPENDENT_REVIEW_TABLES = Object.keys(fieldsByTable) as (keyof typeof fieldsByTable)[];
export type Phase45SourceTable = keyof typeof fieldsByTable;
export type Phase45IndependentReviewField = (typeof fieldsByTable)[Phase45SourceTable][number]['field'];
export type Phase45IndependentReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export interface Phase45IndependentSourceReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly linkedSourceCount: number | null;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

export function isPhase45SourceTable(table: string): table is Phase45SourceTable {
  return Object.prototype.hasOwnProperty.call(fieldsByTable, table);
}

export function getPhase45ReviewFields(table: string): readonly Phase45ReviewFieldDefinition[] {
  return isPhase45SourceTable(table) ? fieldsByTable[table] : [];
}

export function getPhase45ReviewField(table: string, field: string): Phase45ReviewFieldDefinition | null {
  return getPhase45ReviewFields(table).find((definition) => definition.field === field) ?? null;
}

export function phase45SourceKind(table: string): 'schedule_c' | 'adjustment' | 'itemized_deduction' | null {
  if (!isPhase45SourceTable(table)) return null;
  if (table === 'tax_businesses') return 'schedule_c';
  return table.startsWith('tax_ira_')
    || table === 'tax_hsa_contributions'
    || table === 'tax_student_loan_interest'
    || table === 'tax_self_employed_insurance'
    || table === 'tax_self_employed_retirement'
    || table === 'tax_educator_expenses'
    || table === 'tax_other_adjustments'
    ? 'adjustment'
    : 'itemized_deduction';
}

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

/** Hashes one persisted Phase 3/4/5 field. A match detects equality, not tax correctness. */
export function phase45ReportedValueDigest(args: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly sourceRecordTable: string;
  readonly sourceRecordId: string;
  readonly sourceField: string;
  readonly value: unknown;
}): string | null {
  if (!args.taxProfileId.trim() || !args.sourceRecordId.trim()
    || !Number.isInteger(args.taxYear) || args.taxYear < 2024 || args.taxYear > 2026) return null;
  const definition = getPhase45ReviewField(args.sourceRecordTable, args.sourceField);
  if (!definition) return null;

  let canonical: string;
  if (args.value === null) {
    if (definition.nullable !== true) return null;
    canonical = 'null';
  } else if (definition.kind === 'cents' || definition.kind === 'integer') {
    const raw = typeof args.value === 'number' || typeof args.value === 'string' ? String(args.value) : '';
    if (!/^\d+$/.test(raw)) return null;
    const numeric = BigInt(raw);
    if (numeric > BigInt(Number.MAX_SAFE_INTEGER)
      || (definition.unit === 'months' && numeric > 12n)) return null;
    canonical = `${definition.kind}:${numeric}`;
  } else if (definition.kind === 'boolean') {
    if (typeof args.value !== 'boolean') return null;
    canonical = `boolean:${args.value ? 'true' : 'false'}`;
  } else if (definition.kind === 'choice') {
    if (typeof args.value !== 'string' || !definition.options?.some((option) => option === args.value)) return null;
    canonical = `choice:${args.value}`;
  } else if (definition.kind === 'date') {
    if (typeof args.value !== 'string' || !validIsoDate(args.value)) return null;
    canonical = `date:${args.value}`;
  } else {
    if (typeof args.value !== 'string' || args.value.length > 500) return null;
    canonical = `text:${args.value.normalize('NFC').trim()}`;
  }

  return createHash('sha256')
    .update(JSON.stringify([
      'phase45-independent-source-field-v1',
      args.taxProfileId,
      args.taxYear,
      args.sourceRecordTable,
      args.sourceRecordId,
      args.sourceField,
      canonical,
    ]), 'utf8')
    .digest('hex');
}
