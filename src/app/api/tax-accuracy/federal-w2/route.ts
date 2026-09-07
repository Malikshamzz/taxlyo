import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import {
  assessFederalW2AccuracySupport,
  calculateFederalW2Accuracy,
  FEDERAL_W2_ACCURACY_ENGINE_ID,
  FEDERAL_W2_ACCURACY_ENGINE_VERSION,
  type FederalW2AccuracyInput,
  type FederalW2FilingStatus,
  type FederalW2Record,
} from '@/engines/tax/accuracy/federal-w2-accuracy';
import { loadFullProfile } from '@/services/profile/profile.service';

export const dynamic = 'force-dynamic';

const taxYearQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((value) => value >= 2024 && value <= 2026, {
    message: 'Phase 2 supports tax years 2024, 2025, and 2026 only.',
  }),
});

const centsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const compensationLineSchema = z.object({
  kind: z.enum([
    'salary', 'bonus', 'commission', 'ordinary_overtime', 'qualified_overtime_wages',
    'qualified_tip', 'nonqualified_tip', 'taxable_fringe_benefit',
    'taxable_group_term_life', 'w2_reported_stock_compensation', 'severance',
    'supplemental_compensation', 'traditional_401k_deferral',
    'eligible_hsa_cafeteria_contribution', 'employer_retirement_contribution',
    'dependent_care_excluded_benefit', 'dependent_care_taxable_excess',
    'employer_health_insurance',
  ]),
  amountCents: centsSchema,
  tippedOccupationIsListed: z.boolean().optional(),
  qualifiedOvertimePremiumCents: centsSchema.optional(),
  supportingStatementAvailable: z.boolean().optional(),
}).strict();

const w2RecordBodySchema = z.object({
  id: z.uuid().optional(),
  employerId: z.string().trim().min(1).max(180),
  employmentRelationshipId: z.string().trim().min(1).max(180),
  recipient: z.enum(['primary', 'spouse']),
  reportingStatus: z.enum(['original', 'corrected_replacement']),
  correctsW2Id: z.uuid().optional().nullable(),
  box1FederalTaxableWagesCents: centsSchema,
  box2FederalIncomeTaxWithheldCents: centsSchema,
  box3SocialSecurityWagesCents: centsSchema,
  box4SocialSecurityTaxWithheldCents: centsSchema,
  box5MedicareWagesCents: centsSchema,
  box6MedicareTaxWithheldCents: centsSchema,
  box7SocialSecurityTipsCents: centsSchema,
  compensationLines: z.array(compensationLineSchema).max(250).optional(),
  supplementalWithholdingMethod: z.enum(['aggregate', 'flat_rate', 'other']).optional().nullable(),
  dataSource: z.enum(['user_entered', 'document_extracted', 'estimated', 'imported']).default('user_entered'),
  sourceDocumentReference: z.string().trim().min(1).max(240).optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).default({}),
}).strict().superRefine((record, context) => {
  if (record.reportingStatus === 'original' && record.correctsW2Id) {
    context.addIssue({ code: 'custom', path: ['correctsW2Id'], message: 'An original Form W-2 cannot replace another W-2.' });
  }
  if (record.reportingStatus === 'corrected_replacement' && !record.correctsW2Id) {
    context.addIssue({ code: 'custom', path: ['correctsW2Id'], message: 'A corrected replacement must identify the original Form W-2.' });
  }
});

const saveW2Schema = z.object({
  taxYear: z.number().int().refine((value) => value >= 2024 && value <= 2026, {
    message: 'Phase 2 supports tax years 2024, 2025, and 2026 only.',
  }),
  record: w2RecordBodySchema,
}).strict();

interface StoredW2Record {
  id: string;
  income_source_id: string;
  employer_id: string;
  employment_relationship_id: string;
  recipient: 'primary' | 'spouse';
  reporting_status: 'original' | 'corrected_replacement';
  corrects_w2_id: string | null;
  box1_federal_taxable_wages_cents: number | string;
  box2_federal_income_tax_withheld_cents: number | string;
  box3_social_security_wages_cents: number | string;
  box4_social_security_tax_withheld_cents: number | string;
  box5_medicare_wages_cents: number | string;
  box6_medicare_tax_withheld_cents: number | string;
  box7_social_security_tips_cents: number | string;
  compensation_lines: unknown;
  supplemental_withholding_method: 'aggregate' | 'flat_rate' | 'other' | null;
}

function storedCents(value: number | string, field: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Persisted ${field} is not a valid non-negative safe-integer cent amount.`);
  }
  return parsed;
}

function mapStoredW2Record(row: StoredW2Record): FederalW2Record {
  return {
    id: row.id,
    employerId: row.employer_id,
    employmentRelationshipId: row.employment_relationship_id,
    recipient: row.recipient,
    reportingStatus: row.reporting_status,
    ...(row.corrects_w2_id ? { correctsW2Id: row.corrects_w2_id } : {}),
    box1FederalTaxableWagesCents: storedCents(row.box1_federal_taxable_wages_cents, 'tax_w2_records.box1_federal_taxable_wages_cents'),
    box2FederalIncomeTaxWithheldCents: storedCents(row.box2_federal_income_tax_withheld_cents, 'tax_w2_records.box2_federal_income_tax_withheld_cents'),
    box3SocialSecurityWagesCents: storedCents(row.box3_social_security_wages_cents, 'tax_w2_records.box3_social_security_wages_cents'),
    box4SocialSecurityTaxWithheldCents: storedCents(row.box4_social_security_tax_withheld_cents, 'tax_w2_records.box4_social_security_tax_withheld_cents'),
    box5MedicareWagesCents: storedCents(row.box5_medicare_wages_cents, 'tax_w2_records.box5_medicare_wages_cents'),
    box6MedicareTaxWithheldCents: storedCents(row.box6_medicare_tax_withheld_cents, 'tax_w2_records.box6_medicare_tax_withheld_cents'),
    box7SocialSecurityTipsCents: storedCents(row.box7_social_security_tips_cents, 'tax_w2_records.box7_social_security_tips_cents'),
    ...(Array.isArray(row.compensation_lines) ? { compensationLines: row.compensation_lines } : {}),
    ...(row.supplemental_withholding_method ? { supplementalWithholdingMethod: row.supplemental_withholding_method } : {}),
  } as FederalW2Record;
}

function age65AtYearEnd(dateOfBirth: string | null, taxYear: number): boolean | undefined {
  if (!dateOfBirth) return undefined;
  const parsed = new Date(`${dateOfBirth}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return undefined;
  const endOfYear = new Date(Date.UTC(taxYear, 11, 31));
  let age = endOfYear.getUTCFullYear() - parsed.getUTCFullYear();
  const birthdayHasOccurred = endOfYear.getUTCMonth() > parsed.getUTCMonth()
    || (endOfYear.getUTCMonth() === parsed.getUTCMonth() && endOfYear.getUTCDate() >= parsed.getUTCDate());
  if (!birthdayHasOccurred) age -= 1;
  return age >= 65;
}

function asW2FilingStatus(status: string | undefined): FederalW2FilingStatus | undefined {
  return status === 'single' || status === 'married_jointly' || status === 'married_separately' || status === 'head_of_household'
    ? status
    : undefined;
}

function profileScopeBlockers(
  profile: Awaited<ReturnType<typeof loadFullProfile>>,
  w2Rows: readonly StoredW2Record[],
): readonly string[] {
  const blockers: string[] = [];
  if (!asW2FilingStatus(profile.filing?.filingStatus)) {
    blockers.push('A resolved single, married-joint, married-separate, or head-of-household filing status is required.');
  }
  if (!profile.personal?.dateOfBirth) {
    blockers.push('The taxpayer date of birth is required to determine the standard-deduction age adjustment without assuming it is zero.');
  }
  if (profile.personal?.canBeClaimedAsDependent !== false) {
    blockers.push('The taxpayer dependency claimability fact must be resolved before applying a full standard deduction.');
  }
  if (profile.filing?.filingStatus === 'married_jointly') {
    const spouse = profile.household.members.find((member) => member.relationship === 'spouse');
    if (!spouse?.dateOfBirth) blockers.push('A joint W-2 calculation requires the spouse date of birth for the standard-deduction age adjustment.');
  }
  const linkedIncomeSourceIds = new Set(w2Rows.map((row) => row.income_source_id));
  const unresolvedIncome = profile.income.sources.filter((source) =>
    source.incomeType !== 'w2' || !linkedIncomeSourceIds.has(source.id),
  );
  if (unresolvedIncome.length > 0) {
    blockers.push('The profile contains income that is not reconciled to Phase 2 Form W-2 records; this endpoint will not omit it from a federal result.');
  }
  if (profile.household.members.some((member) => member.relationship !== 'spouse')) {
    blockers.push('Dependency and credit facts require their dedicated Phase 1/credit worksheet reconciliation before a W-2 result can be treated as complete.');
  }
  if (profile.business.businesses.length > 0 || profile.rentals.properties.length > 0 || profile.investments.accounts.length > 0) {
    blockers.push('Business, rental, or investment profile facts require their dedicated form adapters and are not silently omitted from the W-2 result.');
  }
  const deductions = profile.deductions?.preferences;
  if (deductions) {
    // A profile preference is not a Schedule A worksheet. In particular, the
    // Phase 2 W-2 adapter cannot derive the verified tax-payment, election,
    // modified-AGI, mortgage, charitable, casualty, and Form 4952 facts that
    // Phase 5 needs. Do not turn a couple of preference fields into a false
    // itemized deduction or let its standard-deduction replay look final.
    const candidateScheduleAFields = [
      deductions.stateLocalTaxesCents, deductions.propertyTaxesCents,
      deductions.mortgageInterestCents, deductions.charitableCashCents,
      deductions.charitableNoncashCents, deductions.medicalExpensesCents,
    ];
    if (candidateScheduleAFields.some((value) => value > 0)) {
      blockers.push('The profile contains candidate Schedule A deduction facts. The Phase 5 Schedule A package is not release-approved, so this W-2 endpoint will not synthesize an itemized deduction or present its standard-deduction replay as a complete federal result.');
    }
    const unsupportedSchedule1AndBusinessDeductionFields = [
      deductions.studentLoanInterestCents, deductions.educatorExpensesCents,
      deductions.homeOfficeDeductionCents, deductions.vehicleDeductionCents, deductions.travelDeductionCents,
      deductions.equipmentDeductionCents, deductions.otherBusinessDeductionCents,
      deductions.hsaContributionCents, deductions.fsaContributionCents,
    ];
    if (unsupportedSchedule1AndBusinessDeductionFields.some((value) => value > 0)) {
      blockers.push('The profile contains deduction facts outside the current Schedule A/Schedule 1 W-2 adapter and they will not be omitted silently.');
    }
  }
  const special = profile.specialSituations?.situation;
  if (special && (
    special.hasForeignAccounts || special.hasFbarRequirement || special.hasFatcaRequirement
    || special.isClergy || special.isMilitary || special.receivedAdvancePtc || special.isAmtLikely
    || special.exercisedIso || special.hasNetOperatingLoss || special.hasGamblingIncome || special.hasAlimony
  )) {
    blockers.push('A special tax situation is recorded on the profile and requires its dedicated federal form path before this result can be complete.');
  }
  return blockers;
}

/**
 * Computes a Phase 2 result from RLS-protected W-2 facts already persisted for
 * the authenticated taxpayer. Query parameters may choose only a tax year;
 * no wage, payroll, filing-status, or household amount is accepted from the caller.
 */
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: taxYearQuerySchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const { data, error } = await supabase
      .from('tax_w2_records')
      .select('*')
      .eq('tax_profile_id', profile.taxProfileId)
      .order('created_at', { ascending: true });
    if (error) throw error;

    const w2Rows = (data ?? []) as StoredW2Record[];
    const scopeBlockers = profileScopeBlockers(profile, w2Rows);
    const filingStatus = asW2FilingStatus(profile.filing?.filingStatus);
    if (!filingStatus) {
      return NextResponse.json({
        engine: { id: FEDERAL_W2_ACCURACY_ENGINE_ID, version: FEDERAL_W2_ACCURACY_ENGINE_VERSION },
        taxYear: payload.taxYear,
        status: 'needs_review',
        profileBlockers: scopeBlockers,
        calculation: null,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const spouse = profile.household.members.find((member) => member.relationship === 'spouse');
    const primaryAge65OrOlder = age65AtYearEnd(profile.personal?.dateOfBirth ?? null, payload.taxYear);
    const spouseAge65OrOlder = age65AtYearEnd(spouse?.dateOfBirth ?? null, payload.taxYear);
    const calculationInput: FederalW2AccuracyInput = {
      taxYear: payload.taxYear,
      filingStatus,
      w2Records: w2Rows.map(mapStoredW2Record),
      primaryHasValidEmploymentSsn: profile.personal?.hasValidSocialSecurityNumber === true,
      ...(filingStatus === 'married_jointly' ? { spouseHasValidEmploymentSsn: spouse?.hasValidSocialSecurityNumber === true } : {}),
      ...(filingStatus === 'married_separately' && profile.filing?.spouseItemizesDeductions !== null && profile.filing?.spouseItemizesDeductions !== undefined
        ? { mfsSpouseItemizes: profile.filing.spouseItemizesDeductions }
        : {}),
      ...(primaryAge65OrOlder !== undefined ? { primaryAge65OrOlder } : {}),
      ...(spouseAge65OrOlder !== undefined ? { spouseAge65OrOlder } : {}),
      primaryIsBlind: profile.personal?.isBlind ?? false,
      ...(filingStatus === 'married_jointly' ? { spouseIsBlind: spouse?.isBlind ?? false } : {}),
    };
    const calculation = calculateFederalW2Accuracy(calculationInput);
    const calculationSupport = assessFederalW2AccuracySupport(calculationInput);
    const combinedBlockers = [...new Set([...scopeBlockers, ...calculation.blockers])];
    // Preserve a W-2-only replay for diagnostic visibility, but never allow
    // the nested object to advertise a final/supported answer after the
    // profile has supplied tax facts that the adapter intentionally excludes.
    const calculationForResponse = combinedBlockers.length > 0
      ? { ...calculation, status: 'needs_review' as const, blockers: combinedBlockers }
      : calculation;
    const status = calculationForResponse.status;

    return NextResponse.json({
      engine: { id: FEDERAL_W2_ACCURACY_ENGINE_ID, version: FEDERAL_W2_ACCURACY_ENGINE_VERSION },
      taxYear: payload.taxYear,
      status,
      profileBlockers: scopeBlockers,
      calculation: calculationForResponse,
      support: {
        band: combinedBlockers.length > 0 ? 'needs_review' : calculationSupport.band,
        reasons: combinedBlockers.length > 0 ? combinedBlockers : calculationSupport.reasons,
      },
      persistedW2RecordCount: w2Rows.length,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

/** Persists one Form W-2 and its matching income-source summary atomically. */
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: saveW2Schema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (req, { payload, supabase }) => {
    const profile = await loadFullProfile(supabase, req.user.id, payload.taxYear);
    const record = payload.record;
    const { data, error } = await supabase.rpc('save_tax_w2_record', {
      p_tax_profile_id: profile.taxProfileId,
      p_record_id: record.id ?? null,
      p_employer_id: record.employerId,
      p_employment_relationship_id: record.employmentRelationshipId,
      p_recipient: record.recipient,
      p_reporting_status: record.reportingStatus,
      p_corrects_w2_id: record.correctsW2Id ?? null,
      p_box1_federal_taxable_wages_cents: record.box1FederalTaxableWagesCents,
      p_box2_federal_income_tax_withheld_cents: record.box2FederalIncomeTaxWithheldCents,
      p_box3_social_security_wages_cents: record.box3SocialSecurityWagesCents,
      p_box4_social_security_tax_withheld_cents: record.box4SocialSecurityTaxWithheldCents,
      p_box5_medicare_wages_cents: record.box5MedicareWagesCents,
      p_box6_medicare_tax_withheld_cents: record.box6MedicareTaxWithheldCents,
      p_box7_social_security_tips_cents: record.box7SocialSecurityTipsCents,
      p_compensation_lines: record.compensationLines ?? [],
      p_supplemental_withholding_method: record.supplementalWithholdingMethod ?? null,
      p_data_source: record.dataSource,
      p_source_document_reference: record.sourceDocumentReference ?? null,
      p_metadata: record.metadata,
    });
    if (error) throw error;

    return NextResponse.json(
      { record: data, created: !record.id },
      { status: record.id ? 200 : 201, headers: { 'Cache-Control': 'private, no-store' } },
    );
  },
);
