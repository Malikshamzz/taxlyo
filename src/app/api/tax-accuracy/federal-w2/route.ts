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
  type FederalW2Schedule1AMagiAddbacks,
} from '@/engines/tax/accuracy/federal-w2-accuracy';
import type { FederalForm4137RecipientInput } from '@/engines/tax/accuracy/federal-form-4137';
import type { FederalForm8919RecipientFacts } from '@/schemas/federal-form-8919.schemas';
import { assessFederalW2AllocatedTipScope } from '@/engines/tax/accuracy/federal-w2-allocated-tip-scope';
import { W2_COMPENSATION_KINDS } from '@/engines/tax/accuracy/federal-w2-compensation';
import { federalForm4137RecipientFactsSchema } from '@/schemas/federal-form-4137.schemas';
import { federalForm8919RecipientFactsSchema } from '@/schemas/federal-form-8919.schemas';
import { form8919CoverageBlockers } from '@/engines/tax/accuracy/phase2-form8919-coverage';
import {
  adaptTaxIntelligenceProfileToFederalFamilyFacts,
  resolveFederalFamilyStatusFromProfile,
} from '@/engines/tax/accuracy/family-profile-adapter';
import { loadFullProfile } from '@/services/profile/profile.service';
import { loadPersistedPhase1KidnappingStatusReviewFlags } from '@/services/tax-engine/persisted-phase1-kidnapping-status-review-service';
import { loadPersistedSchedule1ATipCandidateReadiness } from '@/services/tax-engine/persisted-phase2-schedule1a-tip-candidate-service';
import { loadPersistedReturnSourceArtifacts } from '@/services/tax-engine/persisted-return-source-artifact-service';
import { loadPersistedPhase2Schedule1AMagiIndependentReviewSummary } from '@/services/tax-engine/persisted-phase2-schedule1a-magi-independent-review-service';
import { loadPersistedPhase2Form4137QualifiedTipReviewSummary } from '@/services/tax-engine/persisted-phase2-form4137-qualified-tip-review-service';
import { loadPersistedPhase2Form4137TipEligibilitySummary } from '@/services/tax-engine/persisted-phase2-form4137-tip-eligibility-service';
import { loadPersistedPhase2Form4137EmployerIdentitySummary } from '@/services/tax-engine/persisted-phase2-form4137-employer-identity-service';
import { loadPersistedPhase2Form4137Line1CReviewSummary } from '@/services/tax-engine/persisted-phase2-form4137-line1c-review-service';
import { loadPersistedPhase2W2QualifiedTipEligibilitySummary } from '@/services/tax-engine/persisted-phase2-w2-qualified-tip-service';
import { loadPersistedPhase2Schedule1ABusinessTipReviewSummary } from '@/services/tax-engine/persisted-phase2-schedule1a-business-tip-review-service';
import { loadPersistedPhase2Schedule1ABusinessTipCandidateReview } from '@/services/tax-engine/persisted-phase2-schedule1a-business-tip-candidate-service';
import type { PersistedPhase2BusinessTipCandidateReview } from '@/services/tax-engine/persisted-phase2-schedule1a-business-tip-candidate-service';
import { qualifiedTipEligibilityBlockers } from '@/engines/tax/accuracy/phase2-qualified-tip-calculation-gate';

export const dynamic = 'force-dynamic';

const taxYearQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((value) => value >= 2024 && value <= 2026, {
    message: 'Phase 2 supports tax years 2024, 2025, and 2026 only.',
  }),
});

function publicBusinessTipCandidateReview(review: PersistedPhase2BusinessTipCandidateReview) {
  return {
    taxYear: review.taxYear,
    status: review.status,
    calculationPermitted: review.calculationPermitted,
    verifiedFactCount: review.verifiedFactCount,
    currentPositiveBusinessCount: review.currentPositiveBusinessCount,
    currentAdjudicatedBusinessCount: review.currentAdjudicatedBusinessCount,
    blockers: review.blockers,
  };
}

const centsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const tippedOccupationCodesSchema = z.array(z.string().regex(/^\d{3}$/, 'Use a three-digit Treasury tipped-occupation code.'))
  .max(2, 'Enter no more than two Treasury tipped-occupation codes.')
  .refine((codes) => new Set(codes).size === codes.length, 'Do not enter the same tipped-occupation code twice.');
const compensationLineSchema = z.object({
  kind: z.enum(W2_COMPENSATION_KINDS),
  amountCents: centsSchema,
  tippedOccupationIsListed: z.boolean().optional(),
  qualifiedOvertimePremiumCents: centsSchema.optional(),
  supportingStatementAvailable: z.boolean().optional(),
}).strict();

const w2RecordBodySchema = z.object({
  id: z.uuid().optional(),
  employerId: z.string().trim().min(1).max(180),
  employerName: z.string().trim().min(1).max(200).nullable(),
  employerEin: z.string().regex(/^\d{9}$/, 'Enter the nine-digit employer EIN without punctuation.').nullable(),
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
  box8AllocatedTipsCents: centsSchema.nullable().optional(),
  box14RrtaCompensationCents: centsSchema.nullable().optional(),
  box14AdditionalMedicareTaxWithheldCents: centsSchema.nullable().optional(),
  box12CodeTpTipsCents: centsSchema.nullable().optional(),
  box14bTippedOccupationCodes: tippedOccupationCodesSchema.nullable().optional(),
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
}).strict().superRefine((payload, context) => {
  if (payload.taxYear !== 2026
    && ((payload.record.box12CodeTpTipsCents !== undefined && payload.record.box12CodeTpTipsCents !== null)
      || (payload.record.box14bTippedOccupationCodes !== undefined && payload.record.box14bTippedOccupationCodes !== null))) {
    context.addIssue({
      code: 'custom',
      path: ['record'],
      message: 'W-2 box 12 code TP and box 14b tipped-occupation codes apply only to tax year 2026.',
    });
  }
});

type StoredForm4137Row = {
  id: string;
  tax_profile_id: string;
  tax_year: number;
  recipient: 'primary' | 'spouse';
  rrta_compensation_cents: number;
  employers: unknown;
  data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
};

type StoredForm8919Row = {
  recipient: 'primary' | 'spouse';
  filing_status: 'filed' | 'not_filed';
  employers: unknown;
  data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
};

interface StoredSchedule1AMagiRow {
  id: string;
  tax_profile_id: string;
  tax_year: number;
  puerto_rico_excluded_income_cents: number | string | null;
  form2555_line45_cents: number | string | null;
  form2555_line50_cents: number | string | null;
  form4563_line15_cents: number | string | null;
}

interface StoredW2Record {
  id: string;
  tax_profile_id: string;
  income_source_id: string;
  employer_id: string;
  employer_name: string | null;
  employer_ein: string | null;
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
  box8_allocated_tips_cents: number | string | null;
  box12_code_tp_tips_cents: number | string | null;
  box14b_tipped_occupation_codes: unknown;
  box14_rrta_compensation_cents: number | string | null;
  box14_additional_medicare_tax_withheld_cents: number | string | null;
  compensation_lines: unknown;
  supplemental_withholding_method: 'aggregate' | 'flat_rate' | 'other' | null;
  data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
  source_document_reference: string | null;
  metadata: unknown;
}

function storedCents(value: number | string, field: string): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Persisted ${field} is not a valid non-negative safe-integer cent amount.`);
  }
  return parsed;
}

function parseStoredSchedule1AMagiFacts(
  row: StoredSchedule1AMagiRow | null,
  taxProfileId: string,
  taxYear: number,
): {
  readonly addbacks?: FederalW2Schedule1AMagiAddbacks;
  readonly blockers: readonly string[];
  readonly facts: Record<string, number | null> | null;
} {
  if (!row) return { blockers: [], facts: null };
  const fields = [
    ['puerto_rico_excluded_income_cents', row.puerto_rico_excluded_income_cents],
    ['form2555_line45_cents', row.form2555_line45_cents],
    ['form2555_line50_cents', row.form2555_line50_cents],
    ['form4563_line15_cents', row.form4563_line15_cents],
  ] as const;
  const blockers: string[] = [];
  if (row.tax_profile_id !== taxProfileId || row.tax_year !== taxYear || taxYear !== 2025) {
    blockers.push('Persisted Schedule 1-A MAGI facts do not match the authenticated tax profile and supported 2025 tax year.');
  }
  const parsed = fields.map(([field, value]) => {
    if (value === null) return null;
    const cents = typeof value === 'number' ? value : /^\d+$/.test(value) ? Number(value) : Number.NaN;
    if (!Number.isSafeInteger(cents) || cents < 0 || cents % 100 !== 0) {
      blockers.push(`Persisted tax_phase2_schedule1a_magi_facts.${field} is not a valid whole-dollar cent amount.`);
      return undefined;
    }
    return cents;
  });
  const facts = Object.fromEntries(fields.map(([field], index) => [field, parsed[index] ?? null]));
  const allReported = parsed.every((value): value is number => typeof value === 'number');
  return {
    ...(allReported && blockers.length === 0 ? {
      addbacks: {
        puertoRicoExcludedIncomeCents: parsed[0] as number,
        form2555Line45Cents: parsed[1] as number,
        form2555Line50Cents: parsed[2] as number,
        form4563Line15Cents: parsed[3] as number,
      },
    } : {}),
    blockers,
    facts,
  };
}

function storedTippedOccupationCodes(value: unknown): readonly string[] | null {
  if (value === null) return null;
  if (!Array.isArray(value)
    || value.length > 2
    || value.some((code) => typeof code !== 'string' || !/^\d{3}$/.test(code))
    || new Set(value).size !== value.length) {
    throw new Error('Persisted tax_w2_records.box14b_tipped_occupation_codes is malformed.');
  }
  return value;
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
    box8AllocatedTipsCents: row.box8_allocated_tips_cents === null
      ? null
      : storedCents(row.box8_allocated_tips_cents, 'tax_w2_records.box8_allocated_tips_cents'),
    box12CodeTpTipsCents: row.box12_code_tp_tips_cents === null
      ? null
      : storedCents(row.box12_code_tp_tips_cents, 'tax_w2_records.box12_code_tp_tips_cents'),
    box14bTippedOccupationCodes: storedTippedOccupationCodes(row.box14b_tipped_occupation_codes),
    box14RrtaCompensationCents: row.box14_rrta_compensation_cents === null
      ? null
      : storedCents(row.box14_rrta_compensation_cents, 'tax_w2_records.box14_rrta_compensation_cents'),
    box14AdditionalMedicareTaxWithheldCents: row.box14_additional_medicare_tax_withheld_cents === null
      ? null
      : storedCents(row.box14_additional_medicare_tax_withheld_cents, 'tax_w2_records.box14_additional_medicare_tax_withheld_cents'),
    ...(Array.isArray(row.compensation_lines) && row.compensation_lines.length > 0
      ? { compensationLines: row.compensation_lines }
      : {}),
    ...(row.supplemental_withholding_method ? { supplementalWithholdingMethod: row.supplemental_withholding_method } : {}),
  } as FederalW2Record;
}

function mapStoredW2RecordForIntake(row: StoredW2Record) {
  return {
    id: row.id,
    employerId: row.employer_id,
    employerName: row.employer_name,
    employerEin: row.employer_ein,
    employmentRelationshipId: row.employment_relationship_id,
    recipient: row.recipient,
    reportingStatus: row.reporting_status,
    correctsW2Id: row.corrects_w2_id,
    box1FederalTaxableWagesCents: row.box1_federal_taxable_wages_cents,
    box2FederalIncomeTaxWithheldCents: row.box2_federal_income_tax_withheld_cents,
    box3SocialSecurityWagesCents: row.box3_social_security_wages_cents,
    box4SocialSecurityTaxWithheldCents: row.box4_social_security_tax_withheld_cents,
    box5MedicareWagesCents: row.box5_medicare_wages_cents,
    box6MedicareTaxWithheldCents: row.box6_medicare_tax_withheld_cents,
    box7SocialSecurityTipsCents: row.box7_social_security_tips_cents,
    box8AllocatedTipsCents: row.box8_allocated_tips_cents,
    box12CodeTpTipsCents: row.box12_code_tp_tips_cents,
    box14bTippedOccupationCodes: storedTippedOccupationCodes(row.box14b_tipped_occupation_codes),
    box14RrtaCompensationCents: row.box14_rrta_compensation_cents,
    box14AdditionalMedicareTaxWithheldCents: row.box14_additional_medicare_tax_withheld_cents,
    compensationLines: row.compensation_lines,
    supplementalWithholdingMethod: row.supplemental_withholding_method,
    dataSource: row.data_source,
    sourceDocumentReference: row.source_document_reference,
    metadata: row.metadata,
  };
}

function activeStoredW2Rows(rows: readonly StoredW2Record[]): readonly StoredW2Record[] {
  const supersededIds = new Set(rows.flatMap((row) => row.corrects_w2_id ? [row.corrects_w2_id] : []));
  return rows.filter((row) => !supersededIds.has(row.id));
}

function parseStoredForm4137RecipientFacts(
  row: StoredForm4137Row,
): FederalForm4137RecipientInput | null {
  const parsed = federalForm4137RecipientFactsSchema.safeParse({
    recipient: row.recipient,
    rrtaCompensationCents: row.rrta_compensation_cents,
    employers: row.employers,
    dataSource: row.data_source,
  });
  if (!parsed.success) return null;
  return {
    recipient: parsed.data.recipient,
    dataSource: parsed.data.dataSource,
    rrtaCompensationCents: parsed.data.rrtaCompensationCents,
    employers: parsed.data.employers,
  };
}

function parseStoredForm8919RecipientFacts(
  row: StoredForm8919Row,
): FederalForm8919RecipientFacts | null {
  const parsed = federalForm8919RecipientFactsSchema.safeParse({
    recipient: row.recipient,
    filingStatus: row.filing_status,
    employers: row.employers,
    dataSource: row.data_source,
  });
  return parsed.success ? parsed.data : null;
}

function form4137CoverageBlockers(
  taxYear: number,
  w2Rows: readonly StoredW2Record[],
  facts: readonly FederalForm4137RecipientInput[],
  invalidRecordCount: number,
): readonly string[] {
  const blockers: string[] = [];
  if (invalidRecordCount > 0) {
    blockers.push('Persisted Form 4137 facts are malformed; no Phase 2 calculation was produced.');
  }
  const expectedByRecipient: Record<'primary' | 'spouse', Set<string>> = {
    primary: new Set(),
    spouse: new Set(),
  };
  for (const row of w2Rows) expectedByRecipient[row.recipient].add(row.employer_id);
  for (const recipient of ['primary', 'spouse'] as const) {
    const expected = expectedByRecipient[recipient];
    if (expected.size === 0) continue;
    const record = facts.find((candidate) => candidate.recipient === recipient);
    if (!record) {
      blockers.push(`Persisted ${taxYear} Form 4137 facts are missing for ${recipient}; enter explicit monthly zeroes when there were no unreported tips.`);
      continue;
    }
    const actual = new Set(record.employers.map((employer) => employer.employerId));
    for (const employerId of expected) {
      if (!actual.has(employerId)) blockers.push(`Persisted Form 4137 employer facts are missing for ${recipient} employer ${employerId}.`);
    }
    for (const employerId of actual) {
      if (!expected.has(employerId)) blockers.push(`Persisted Form 4137 contains employer ${employerId} without a matching Form W-2 record.`);
    }
  }
  return blockers;
}

function phase2W2RrtaCoverageBlockers(
  rows: readonly StoredW2Record[],
  form4137Facts: readonly FederalForm4137RecipientInput[],
  taxYear: number,
): readonly string[] {
  const blockers: string[] = [];
  const compensationByRecipient: Record<'primary' | 'spouse', number> = { primary: 0, spouse: 0 };
  for (const row of rows) {
    if (row.box14_rrta_compensation_cents === null) {
      blockers.push(`Form W-2 box 14 RRTA compensation is unresolved for ${row.employer_id} (${row.recipient}); enter an explicit amount, including zero.`);
    } else {
      compensationByRecipient[row.recipient] += storedCents(row.box14_rrta_compensation_cents, 'tax_w2_records.box14_rrta_compensation_cents');
    }
    if (row.box14_additional_medicare_tax_withheld_cents === null) {
      blockers.push(`Form W-2 box 14 RRTA Additional Medicare withholding is unresolved for ${row.employer_id} (${row.recipient}); enter an explicit amount, including zero.`);
    }
    if (taxYear !== 2025
      && ((row.box14_rrta_compensation_cents !== null && storedCents(row.box14_rrta_compensation_cents, 'tax_w2_records.box14_rrta_compensation_cents') > 0)
        || (row.box14_additional_medicare_tax_withheld_cents !== null && storedCents(row.box14_additional_medicare_tax_withheld_cents, 'tax_w2_records.box14_additional_medicare_tax_withheld_cents') > 0))) {
      blockers.push(`RRTA Form 8959 calculation is implemented only for tax year 2025; ${row.employer_id} has a nonzero W-2 box 14 RRTA amount.`);
    }
  }
  if (taxYear === 2024 || taxYear === 2025) {
    for (const recipient of ['primary', 'spouse'] as const) {
      const facts = form4137Facts.find((row) => row.recipient === recipient);
      if (facts && facts.rrtaCompensationCents !== compensationByRecipient[recipient]) {
        blockers.push(`Form 4137 RRTA compensation for ${recipient} must equal the sum of active Form W-2 box 14 RRTA compensation amounts.`);
      }
    }
  }
  return blockers;
}

function asW2FilingStatus(status: string | undefined): FederalW2FilingStatus | undefined {
  return status === 'single' || status === 'married_jointly' || status === 'married_separately' || status === 'head_of_household' || status === 'qualifying_surviving_spouse'
    ? status
    : undefined;
}

function profileScopeBlockers(
  profile: Awaited<ReturnType<typeof loadFullProfile>>,
  w2Rows: readonly StoredW2Record[],
  resolvedFilingStatus: FederalW2FilingStatus | undefined,
  familyBlockers: readonly string[],
  allocatedTipBlockers: readonly string[],
): readonly string[] {
  const blockers: string[] = [...familyBlockers];
  if (!resolvedFilingStatus) {
    blockers.push('Phase 1 must resolve a supported filing status before Phase 2 can calculate W-2 tax.');
  }
  if (!profile.personal?.dateOfBirth) {
    blockers.push('The taxpayer date of birth is required to determine the standard-deduction age adjustment without assuming it is zero.');
  }
  if (profile.personal?.canBeClaimedAsDependent !== false) {
    blockers.push('The taxpayer dependency claimability fact must be resolved before applying a full standard deduction.');
  }
  if (resolvedFilingStatus === 'married_jointly') {
    const spouse = profile.household.members.find((member) => member.relationship === 'spouse');
    if (!spouse?.dateOfBirth) blockers.push('A joint W-2 calculation requires the spouse date of birth for the standard-deduction age adjustment.');
  }
  blockers.push(...allocatedTipBlockers);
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
    const [w2Result, form4137Result, form8919Result, schedule1AMagiResult] = await Promise.all([
      supabase
        .from('tax_w2_records')
        .select('*')
        .eq('tax_profile_id', profile.taxProfileId)
        .order('created_at', { ascending: true }),
      supabase.from('tax_form_4137_recipient_facts').select('*')
        .eq('tax_profile_id', profile.taxProfileId)
        .eq('tax_year', payload.taxYear),
      supabase.from('tax_form_8919_recipient_facts').select('*')
        .eq('tax_profile_id', profile.taxProfileId)
        .eq('tax_year', payload.taxYear),
      supabase.from('tax_phase2_schedule1a_magi_facts').select('*')
        .eq('tax_profile_id', profile.taxProfileId)
        .maybeSingle(),
    ]);
    if (w2Result.error) throw w2Result.error;
    if (form4137Result.error) throw form4137Result.error;
    if (form8919Result.error) throw form8919Result.error;
    if (schedule1AMagiResult.error) throw schedule1AMagiResult.error;

    const sourceArtifacts = await loadPersistedReturnSourceArtifacts(supabase, profile.taxProfileId, payload.taxYear, req.user.id);
    const schedule1ABusinessTipSourceReview = payload.taxYear === 2025
      ? await loadPersistedPhase2Schedule1ABusinessTipReviewSummary({
        supabase,
        taxProfileId: profile.taxProfileId,
        taxYear: payload.taxYear,
        ownerUserId: req.user.id,
        sourceArtifacts: sourceArtifacts ?? { loadStatus: 'unavailable', records: [], blockers: [] },
      })
      : null;
    const schedule1ABusinessTipCandidateReview = await loadPersistedPhase2Schedule1ABusinessTipCandidateReview({
      supabase,
      taxProfileId: profile.taxProfileId,
      ownerUserId: req.user.id,
      taxYear: payload.taxYear,
      sourceArtifacts: sourceArtifacts ?? { loadStatus: 'unavailable', records: [], blockers: [] },
      businessTipSourceReview: schedule1ABusinessTipSourceReview ?? undefined,
    });
    const schedule1ABusinessTipFactsReviewedZero = schedule1ABusinessTipCandidateReview?.status === 'all_zero';

    const w2Rows = (w2Result.data ?? []) as StoredW2Record[];
    const activeW2Rows = activeStoredW2Rows(w2Rows);
    const storedForm4137Rows = (form4137Result.data ?? []) as StoredForm4137Row[];
    const storedForm8919Rows = (form8919Result.data ?? []) as StoredForm8919Row[];
    const schedule1AMagi = parseStoredSchedule1AMagiFacts(
      (schedule1AMagiResult.data ?? null) as StoredSchedule1AMagiRow | null,
      profile.taxProfileId,
      payload.taxYear,
    );
    const schedule1AMagiSourceReview = payload.taxYear === 2025 && schedule1AMagiResult.data
      ? await loadPersistedPhase2Schedule1AMagiIndependentReviewSummary({
        supabase,
        taxProfileId: profile.taxProfileId,
        taxYear: payload.taxYear,
        ownerUserId: req.user.id,
        row: schedule1AMagiResult.data as StoredSchedule1AMagiRow,
        rowLoadStatus: 'loaded',
        sourceArtifacts: sourceArtifacts ?? { loadStatus: 'unavailable', records: [], blockers: [] },
      })
      : null;
    const schedule1AMagiSourceReviewBlockers = schedule1AMagi.addbacks
      && !schedule1AMagiSourceReview?.summary.completeCurrentMatchSet
      ? [
        'The saved 2025 Schedule 1-A Part I addbacks are not used by the active W-2 path until all four fields have current checksum-bound independent source matches.',
        ...(schedule1AMagiSourceReview?.summary.blockers ?? ['The separate-account MAGI source-review ledger was not available.']),
      ]
      : [];
    const schedule1ATipCandidateReadiness = payload.taxYear === 2026
      ? await loadPersistedSchedule1ATipCandidateReadiness({
        supabase,
        ownerUserId: req.user.id,
        taxProfileId: profile.taxProfileId,
        taxYear: payload.taxYear,
        w2Records: activeW2Rows,
      })
      : null;
    const parsedForm4137Facts = storedForm4137Rows.map(parseStoredForm4137RecipientFacts)
      .filter((facts): facts is FederalForm4137RecipientInput => facts !== null);
    const form4137QualifiedTipSourceReview = sourceArtifacts && (payload.taxYear === 2025 || payload.taxYear === 2026)
      ? await loadPersistedPhase2Form4137QualifiedTipReviewSummary({
        supabase,
        taxProfileId: profile.taxProfileId,
        taxYear: payload.taxYear,
        ownerUserId: req.user.id,
        recipientFacts: storedForm4137Rows,
        sourceArtifacts,
      })
      : null;
    const form4137TipEligibilityReview = sourceArtifacts && (payload.taxYear === 2025 || payload.taxYear === 2026)
      ? await loadPersistedPhase2Form4137TipEligibilitySummary({
        supabase,
        taxProfileId: profile.taxProfileId,
        taxYear: payload.taxYear,
        ownerUserId: req.user.id,
        recipientFacts: storedForm4137Rows,
        sourceArtifacts,
        currentMatchingAmountEmployerKeys: form4137QualifiedTipSourceReview?.currentMatchingEmployerKeys ?? [],
      })
      : null;
    const form4137EmployerIdentityReview = await loadPersistedPhase2Form4137EmployerIdentitySummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear: payload.taxYear,
      ownerUserId: req.user.id,
      w2Rows: activeW2Rows as unknown as readonly Record<string, unknown>[],
      recipientFacts: storedForm4137Rows,
      sourceArtifacts,
    });
    const form4137Line1CSourceReview = await loadPersistedPhase2Form4137Line1CReviewSummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear: payload.taxYear,
      ownerUserId: req.user.id,
      recipientFacts: storedForm4137Rows,
      sourceArtifacts: sourceArtifacts ?? { loadStatus: 'unavailable', records: [] },
    });
    const w2QualifiedTipEligibilityReview = await loadPersistedPhase2W2QualifiedTipEligibilitySummary({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear: payload.taxYear,
      ownerUserId: req.user.id,
      w2Records: activeW2Rows,
      sourceArtifacts: sourceArtifacts ?? { loadStatus: 'loaded', records: [] },
    });
    const hasPositiveForm4137QualifiedTipClaim = parsedForm4137Facts.some((record) => record.employers.some((employer) => employer.qualifiedUnreportedTipsCents > 0));
    const qualifiedTipEligibilityReviewBlockers = qualifiedTipEligibilityBlockers({
      taxYear: payload.taxYear,
      w2Rows: activeW2Rows,
      form4137Facts: parsedForm4137Facts,
      eligibilityReview: form4137TipEligibilityReview?.summary ?? null,
      w2EligibilityReview: w2QualifiedTipEligibilityReview.summary,
      currentEligibleW2RecordIds: w2QualifiedTipEligibilityReview.currentEligibleW2RecordIds,
    });
    const form4137FactsForCalculation = storedForm4137Rows.flatMap((row) => {
      const facts = parseStoredForm4137RecipientFacts(row);
      if (!facts) return [];
      const eligibilityAdjudicatedEmployerIds = facts.employers.flatMap((employer) => (
        form4137TipEligibilityReview?.currentEligibleEmployerKeys.includes(`${row.id}:${row.recipient}:${employer.employerId}`)
          ? [employer.employerId]
          : []
      ));
      return [{ ...facts, eligibilityAdjudicatedEmployerIds }];
    });
    const form4137QualifiedTipReviewBlockers = payload.taxYear === 2025
      && hasPositiveForm4137QualifiedTipClaim
      && !form4137QualifiedTipSourceReview?.summary.completeCurrentMatchSet
      ? [
        'The active 2025 Schedule 1-A path does not use positive Form 4137 qualified-tip subsets until each has a current checksum-bound independent source match.',
        ...(form4137QualifiedTipSourceReview?.summary.blockers ?? ['The separate Form 4137 qualified-tip comparison ledger was unavailable.']),
      ]
      : [];
    const parsedForm8919Facts = storedForm8919Rows.map(parseStoredForm8919RecipientFacts)
      .filter((facts): facts is FederalForm8919RecipientFacts => facts !== null);
    const hasForm4137YearSupport = payload.taxYear === 2024 || payload.taxYear === 2025;
    const form4137Blockers = hasForm4137YearSupport
      ? form4137CoverageBlockers(payload.taxYear, activeW2Rows, parsedForm4137Facts, storedForm4137Rows.length - parsedForm4137Facts.length)
      : [];
    const form4137Line1CSourceReviewBlockers = hasForm4137YearSupport
      ? form4137Line1CSourceReview.summary.blockers
      : [];
    const rrtaBlockers = phase2W2RrtaCoverageBlockers(activeW2Rows, parsedForm4137Facts, payload.taxYear);
    const form4137FactsResolved = hasForm4137YearSupport && form4137Blockers.length === 0;
    const baselineFamilyFacts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    const kidnappingStatusReviews = await loadPersistedPhase1KidnappingStatusReviewFlags({
      supabase,
      taxProfileId: profile.taxProfileId,
      taxYear: profile.taxYear,
      ownerUserId: req.user.id,
      facts: baselineFamilyFacts,
    }).catch(() => new Map());
    const family = resolveFederalFamilyStatusFromProfile(profile, null, kidnappingStatusReviews);
    const familyResolved = family.resolution.status === 'resolved'
      && family.propagation.status === 'supported';
    // Keep the resolved legal status for provisions where QSS differs from
    // MFJ (for example, Form 8959 and EITC); engineFilingStatus is the rate /
    // basic-deduction mapping and is intentionally MFJ for QSS.
    const phase2Status = family.resolution.filingStatus === 'qualifying_surviving_spouse'
      ? family.resolution.filingStatus
      : family.propagation.engineFilingStatus;
    const filingStatus = familyResolved
      ? asW2FilingStatus(phase2Status)
      : undefined;
    const form8919TaxYear = payload.taxYear === 2024 || payload.taxYear === 2025 || payload.taxYear === 2026
      ? payload.taxYear
      : undefined;
    const form8919Blockers = form8919TaxYear !== undefined
      ? form8919CoverageBlockers(parsedForm8919Facts, storedForm8919Rows.length - parsedForm8919Facts.length, filingStatus, form8919TaxYear)
      : [];
    const familyBlockers = [
      ...family.resolution.blockers,
      ...family.propagation.blockers,
    ];
    const allocatedTipScope = assessFederalW2AllocatedTipScope(activeW2Rows.map((row) => ({
      box8AllocatedTipsCents: row.box8_allocated_tips_cents,
    })), form4137FactsResolved);
    const scopeBlockers = profileScopeBlockers(
      profile,
      w2Rows,
      filingStatus,
      familyBlockers,
      [...allocatedTipScope.blockers, ...form4137Blockers, ...form4137EmployerIdentityReview.blockers, ...form4137Line1CSourceReviewBlockers, ...form4137QualifiedTipReviewBlockers, ...qualifiedTipEligibilityReviewBlockers, ...form8919Blockers, ...rrtaBlockers, ...schedule1AMagi.blockers, ...schedule1AMagiSourceReviewBlockers],
    );
    if (!filingStatus || allocatedTipScope.blockers.length > 0 || form4137Blockers.length > 0 || form4137EmployerIdentityReview.blockers.length > 0 || form4137Line1CSourceReviewBlockers.length > 0 || form4137QualifiedTipReviewBlockers.length > 0 || qualifiedTipEligibilityReviewBlockers.length > 0 || form8919Blockers.length > 0 || rrtaBlockers.length > 0 || schedule1AMagi.blockers.length > 0 || schedule1AMagiSourceReviewBlockers.length > 0) {
      return NextResponse.json({
        engine: { id: FEDERAL_W2_ACCURACY_ENGINE_ID, version: FEDERAL_W2_ACCURACY_ENGINE_VERSION },
        taxYear: payload.taxYear,
        status: 'needs_review',
        profileBlockers: scopeBlockers,
        calculation: null,
        persistedW2RecordCount: w2Rows.length,
        w2Records: w2Rows.map(mapStoredW2RecordForIntake),
        ...(schedule1AMagiSourceReview ? { schedule1AMagiSourceReview: schedule1AMagiSourceReview.summary } : {}),
        ...(schedule1ABusinessTipSourceReview ? { schedule1ABusinessTipSourceReview } : {}),
        ...(schedule1ABusinessTipCandidateReview
          ? { schedule1ABusinessTipCandidateReview: publicBusinessTipCandidateReview(schedule1ABusinessTipCandidateReview) }
          : {}),
        ...(form4137QualifiedTipSourceReview ? { form4137QualifiedTipSourceReview: form4137QualifiedTipSourceReview.summary } : {}),
        ...(form4137TipEligibilityReview ? { form4137TipEligibilityReview: form4137TipEligibilityReview.summary } : {}),
        form4137EmployerIdentityReview,
        form4137Line1CSourceReview: form4137Line1CSourceReview.summary,
        w2QualifiedTipEligibilityReview: w2QualifiedTipEligibilityReview.summary,
        ...(schedule1ATipCandidateReadiness ? { schedule1ATipCandidateReadiness } : {}),
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const spouse = profile.household.members.find((member) => member.relationship === 'spouse');
    const primaryAge65OrOlder = family.resolution.taxpayerAge.status === 'known'
      ? family.resolution.taxpayerAge.isAge65OrOlderForTaxYear
      : undefined;
    const spouseAge65OrOlder = family.resolution.spouseAge?.status === 'known'
      ? family.resolution.spouseAge.isAge65OrOlderForTaxYear
      : undefined;
    const calculationInput: FederalW2AccuracyInput = {
      taxYear: payload.taxYear,
      filingStatus,
      w2Records: w2Rows.map(mapStoredW2Record),
      primaryHasValidEmploymentSsn: profile.personal?.hasValidSocialSecurityNumber === true,
      ...(hasForm4137YearSupport ? { form4137Facts: form4137FactsForCalculation } : {}),
      ...(form8919TaxYear !== undefined
        ? { form8919Facts: parsedForm8919Facts.filter((record) => filingStatus === 'married_jointly' || record.recipient === 'primary') }
        : {}),
        ...(schedule1AMagi.addbacks ? { schedule1AMagiAddbacks: schedule1AMagi.addbacks } : {}),
      ...(schedule1ABusinessTipSourceReview
        ? { schedule1ABusinessTipFactsReviewedZero }
        : {}),
      ...(payload.taxYear === 2025 && schedule1ABusinessTipCandidateReview.status !== 'all_zero'
        ? {
          schedule1ABusinessTipCandidateEvidence: schedule1ABusinessTipCandidateReview.candidateEvidence ?? {
            completeBusinessActivityInventory: false,
            completeCurrentBusinessSourceMatches: false,
            allPotentialTipActivitiesSupported: false,
            businesses: [],
          },
        }
        : {}),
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
    const businessTipCandidateReviewBlockers = payload.taxYear === 2025
      && schedule1ABusinessTipCandidateReview.status !== 'candidate_ready'
      && schedule1ABusinessTipCandidateReview.status !== 'all_zero'
      ? schedule1ABusinessTipCandidateReview.blockers
      : [];
    const combinedBlockers = [...new Set([
      ...scopeBlockers,
      ...calculation.blockers,
      ...businessTipCandidateReviewBlockers,
    ])];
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
      w2Records: w2Rows.map(mapStoredW2RecordForIntake),
      ...(schedule1AMagiSourceReview ? { schedule1AMagiSourceReview: schedule1AMagiSourceReview.summary } : {}),
      ...(schedule1ABusinessTipSourceReview ? { schedule1ABusinessTipSourceReview } : {}),
      ...(schedule1ABusinessTipCandidateReview
        ? { schedule1ABusinessTipCandidateReview: publicBusinessTipCandidateReview(schedule1ABusinessTipCandidateReview) }
        : {}),
      ...(form4137QualifiedTipSourceReview ? { form4137QualifiedTipSourceReview: form4137QualifiedTipSourceReview.summary } : {}),
      ...(form4137TipEligibilityReview ? { form4137TipEligibilityReview: form4137TipEligibilityReview.summary } : {}),
      form4137EmployerIdentityReview,
      form4137Line1CSourceReview: form4137Line1CSourceReview.summary,
      w2QualifiedTipEligibilityReview: w2QualifiedTipEligibilityReview.summary,
      ...(schedule1ATipCandidateReadiness ? { schedule1ATipCandidateReadiness } : {}),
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
    const { data, error } = await supabase.rpc('save_tax_w2_record_with_employer_identity', {
      p_tax_profile_id: profile.taxProfileId,
      p_record_id: record.id ?? null,
      p_employer_id: record.employerId,
      p_employer_name: record.employerName,
      p_employer_ein: record.employerEin,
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
      p_box8_allocated_tips_cents: record.box8AllocatedTipsCents ?? null,
      p_box14_rrta_compensation_cents: record.box14RrtaCompensationCents ?? null,
      p_box14_additional_medicare_tax_withheld_cents: record.box14AdditionalMedicareTaxWithheldCents ?? null,
      p_box12_code_tp_tips_cents: record.box12CodeTpTipsCents ?? null,
      p_box14b_tipped_occupation_codes: record.box14bTippedOccupationCodes ?? null,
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
