import { z } from 'zod';

// ─── Shared Validators ──────────────────────────────────────

export const ssnLast4Schema = z.string().regex(/^\d{4}$/, 'SSN must be exactly 4 digits');
export const itinLast4Schema = z.string().regex(/^\d{4}$/, 'ITIN must be exactly 4 digits');
export const einLast4Schema = z.string().regex(/^\d{4}$/, 'EIN must be exactly 4 digits');
export const zipCodeSchema = z.string().regex(/^\d{5}(-\d{4})?$/, 'Invalid zip code format');
export const stateCodeSchema = z.string().length(2, 'State code must be exactly 2 letters').toUpperCase();

function isValidProfileCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  if (year < 1) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const profileCalendarDateSchema = z.string().refine(isValidProfileCalendarDate, 'Date must be a real YYYY-MM-DD calendar date');
const taxCitizenshipStatusSchema = z.enum([
  'us_citizen', 'us_national', 'resident_alien', 'nonresident_alien', 'unknown',
] as const);

// Helper to make fields optional and nullable for drafts, but validate format if present
const draftOptionalString = (schema: z.ZodString) =>
  z.union([z.string().length(0), schema]).optional().nullable();

const metadataSchema = z.record(z.string(), z.unknown()).default({});
const maxSafeCents = Number.MAX_SAFE_INTEGER;
const nonnegativeSafeCents = z.number().int().min(0).max(maxSafeCents, 'Amount exceeds supported cents precision');
const positiveSafeCents = z.number().int().positive().max(maxSafeCents, 'Amount exceeds supported cents precision');
const safeIntegerDollars = z.number().int().min(-maxSafeCents).max(maxSafeCents);

// ─── 1. Personal Profile ────────────────────────────────────

export const personalProfileSchema = z.object({
  firstName: z.string().min(1, 'First name is required').max(120, 'First name is too long'),
  middleName: z.string().max(120, 'Middle name is too long').optional().nullable(),
  lastName: z.string().min(1, 'Last name is required').max(120, 'Last name is too long'),
  suffix: z.enum(['Jr', 'Sr', 'II', 'III', 'IV']).optional().nullable(),
  dateOfBirth: profileCalendarDateSchema.optional().nullable(),
  ssnLast4: ssnLast4Schema.optional().nullable(),
  taxCitizenshipStatus: taxCitizenshipStatusSchema.optional().nullable(),
  taxIsBlind: z.boolean().optional().nullable(),
  phone: z.string().max(20, 'Phone number is too long').optional().nullable(),
  email: z.string().email('Invalid email address').max(254).optional().nullable(),
  isBlind: z.boolean().default(false),
  isDisabled: z.boolean().default(false),
  isUsCitizen: z.boolean().default(true),
  isResidentAlien: z.boolean().default(false),
  hasItin: z.boolean().default(false),
  itinLast4: itinLast4Schema.optional().nullable(),
  canBeClaimedAsDependent: z.boolean().optional().nullable(),
  metadata: metadataSchema,
});

export const personalProfileDraftSchema = personalProfileSchema.extend({
  firstName: z.string().max(120).optional().nullable(),
  lastName: z.string().max(120).optional().nullable(),
  email: draftOptionalString(z.string().email('Invalid email address').max(254)),
  ssnLast4: draftOptionalString(ssnLast4Schema),
  itinLast4: draftOptionalString(itinLast4Schema),
});

// ─── 2. Filing Profile ──────────────────────────────────────

export const filingProfileSchema = z.object({
  filingStatus: z.enum([
    'single',
    'married_jointly',
    'married_separately',
    'head_of_household',
    'qualifying_surviving_spouse',
  ] as const).optional().nullable(),
  efileConsent: z.boolean().default(false),
  priorYearAgiCents: z.number().int().nonnegative('AGI must be non-negative').optional().nullable(),
  priorYearPin: z.string().regex(/^\d{5}$/, 'PIN must be exactly 5 digits').optional().nullable(),
  identityProtectionPin: z.string().regex(/^\d{6}$/, 'IP PIN must be exactly 6 digits').optional().nullable(),
  directDepositRouting: z.string().regex(/^\d{9}$/, 'Routing number must be exactly 9 digits').optional().nullable(),
  directDepositAccount: z.string().min(4, 'Account number is too short').max(17, 'Account number is too long').optional().nullable(),
  directDepositType: z.enum(['checking', 'savings'] as const).optional().nullable(),
  maritalStatusAtYearEnd: z.enum([
    'unmarried', 'married', 'divorced', 'legally_separated', 'widowed', 'unknown',
  ] as const).optional().nullable(),
  spouseDeathDate: profileCalendarDateSchema.optional().nullable(),
  remarriageDate: profileCalendarDateSchema.optional().nullable(),
  filesJointReturn: z.boolean().optional().nullable(),
  livedApartFromSpouseLastSixMonths: z.boolean().optional().nullable(),
  spouseWasNonresidentAlien: z.boolean().optional().nullable(),
  electedToTreatNonresidentSpouseAsResident: z.boolean().optional().nullable(),
  spouseItemizesDeductions: z.boolean().optional().nullable(),
  eligibleToFileJointInYearOfSpouseDeath: z.boolean().optional().nullable(),
  taxpayerPaidHomeCostsCents: nonnegativeSafeCents.optional().nullable(),
  totalHomeCostsCents: positiveSafeCents.optional().nullable(),
  metadata: metadataSchema,
});

export const filingProfileDraftSchema = filingProfileSchema.extend({
  priorYearPin: draftOptionalString(z.string().regex(/^\d{5}$/)),
  identityProtectionPin: draftOptionalString(z.string().regex(/^\d{6}$/)),
  directDepositRouting: draftOptionalString(z.string().regex(/^\d{9}$/)),
  directDepositAccount: draftOptionalString(z.string().min(4).max(17)),
});

// ─── 3. Household Profile ───────────────────────────────────

const qualifyingChildOtherClaimantSchema = z.object({
  claimantId: z.string().min(1).max(80),
  qualifiesAsQualifyingChild: z.boolean().nullable(),
  biologicalOrAdoptiveParentCount: z.union([z.literal(0), z.literal(1), z.literal(2)]).nullable(),
  jointReturnOfBothParents: z.boolean().nullable(),
  claimsChild: z.boolean().nullable(),
  adjustedGrossIncomeDollars: safeIntegerDollars.nullable(),
  nightsWithChild: z.number().int().min(0).max(366).nullable(),
}).strict();

export const qualifyingChildOtherClaimantsSchema = z.array(qualifyingChildOtherClaimantSchema)
  .max(16)
  .superRefine((claimants, context) => {
    const ids = claimants.map((claimant) => claimant.claimantId);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: 'custom', message: 'Competing claimant IDs must be unique.' });
    }
  });

const profileOptionalNullableBoolean = z.boolean().optional().nullable();

const qualifyingChildTemporaryAbsencePeriodSchema = z.object({
  firstNight: profileCalendarDateSchema,
  lastNight: profileCalendarDateSchema,
  absentPerson: z.enum(['taxpayer', 'dependent', 'both'] as const),
  reason: z.enum([
    'illness', 'education', 'business', 'vacation', 'military_service', 'juvenile_facility',
  ] as const),
  returnExpected: profileOptionalNullableBoolean,
  homeMaintained: profileOptionalNullableBoolean,
}).strict().superRefine((period, context) => {
  if (!isValidProfileCalendarDate(period.firstNight)) {
    context.addIssue({ code: 'custom', path: ['firstNight'], message: 'First absence night must be a real calendar date.' });
  }
  if (!isValidProfileCalendarDate(period.lastNight)) {
    context.addIssue({ code: 'custom', path: ['lastNight'], message: 'Last absence night must be a real calendar date.' });
  }
  if (isValidProfileCalendarDate(period.firstNight)
    && isValidProfileCalendarDate(period.lastNight)
    && period.lastNight < period.firstNight) {
    context.addIssue({ code: 'custom', path: ['lastNight'], message: 'Last absence night must not precede the first absence night.' });
  }
});

export const qualifyingChildTemporaryAbsencePeriodsSchema = z.array(qualifyingChildTemporaryAbsencePeriodSchema)
  .max(32)
  .superRefine((periods, context) => {
    for (let index = 1; index < periods.length; index += 1) {
      const previous = periods[index - 1]!;
      const current = periods[index]!;
      if (current.firstNight <= previous.lastNight) {
        context.addIssue({
          code: 'custom',
          path: [index, 'firstNight'],
          message: 'Temporary-absence periods must be chronological and cannot overlap.',
        });
      }
    }
  })
  .optional()
  .nullable();

export const qualifyingChildKidnappingFactsSchema = z.object({
  kidnappingDate: profileCalendarDateSchema.optional().nullable(),
  returnDate: profileCalendarDateSchema.optional().nullable(),
  deathDeterminationDate: profileCalendarDateSchema.optional().nullable(),
  lawEnforcementPresumesNonFamilyKidnapping: profileOptionalNullableBoolean,
  nightsWithTaxpayerBeforeKidnapping: z.number().int().min(0).max(366).optional().nullable(),
  nightsWithTaxpayerAfterReturn: z.number().int().min(0).max(366).optional().nullable(),
}).strict().superRefine((facts, context) => {
  for (const [field, value] of [
    ['kidnappingDate', facts.kidnappingDate],
    ['returnDate', facts.returnDate],
    ['deathDeterminationDate', facts.deathDeterminationDate],
  ] as const) {
    if (value != null && !isValidProfileCalendarDate(value)) {
      context.addIssue({ code: 'custom', path: [field], message: `${field} must be a real calendar date.` });
    }
  }
  if (facts.kidnappingDate != null && facts.returnDate != null
    && isValidProfileCalendarDate(facts.kidnappingDate)
    && isValidProfileCalendarDate(facts.returnDate)
    && facts.returnDate < facts.kidnappingDate) {
    context.addIssue({ code: 'custom', path: ['returnDate'], message: 'Return date must not precede the kidnapping date.' });
  }
  if (facts.kidnappingDate != null && facts.deathDeterminationDate != null
    && isValidProfileCalendarDate(facts.kidnappingDate)
    && isValidProfileCalendarDate(facts.deathDeterminationDate)
    && facts.deathDeterminationDate < facts.kidnappingDate) {
    context.addIssue({
      code: 'custom',
      path: ['deathDeterminationDate'],
      message: 'Death determination date must not precede the kidnapping date.',
    });
  }
});

const section152eTaxYear = z.number().int().min(1900).max(9999);
const section152eTaxYears = z.array(section152eTaxYear)
  .max(100)
  .superRefine((years, context) => {
    if (new Set(years).size !== years.length) {
      context.addIssue({ code: 'custom', message: 'IRC § 152(e) tax years must be unique.' });
    }
  })
  .optional()
  .nullable();

/**
 * Nullable taxpayer-reported IRC § 152(e) facts. This contract deliberately
 * excludes review/evidence decisions; those are populated only by the
 * separately authorized server-side evidence-review path.
 */
export const qualifyingChildSection152eFactsSchema = z.object({
  separationBasis: z.enum([
    'divorce_or_separate_maintenance_decree',
    'written_separation_agreement',
    'lived_apart_last_six_months',
    'no_qualifying_separation',
  ] as const).optional().nullable(),
  parent1: z.object({
    isBiologicalOrAdoptiveParent: profileOptionalNullableBoolean,
    adjustedGrossIncomeDollars: safeIntegerDollars.optional().nullable(),
  }).strict().optional().nullable(),
  parent2: z.object({
    isBiologicalOrAdoptiveParent: profileOptionalNullableBoolean,
    adjustedGrossIncomeDollars: safeIntegerDollars.optional().nullable(),
  }).strict().optional().nullable(),
  currentTaxpayerParent: z.enum(['parent_1', 'parent_2'] as const).optional().nullable(),
  currentReturnIncludesBothParents: profileOptionalNullableBoolean,
  totalChildSupportCents: nonnegativeSafeCents.optional().nullable(),
  supportProvidedByOneOrBothParentsCents: nonnegativeSafeCents.optional().nullable(),
  multipleSupportAgreementApplies: profileOptionalNullableBoolean,
  custody: z.object({
    nightsWithParent1: z.number().int().min(0).max(366).optional().nullable(),
    nightsWithParent2: z.number().int().min(0).max(366).optional().nullable(),
    nightsInCustodyOfEitherParent: z.number().int().min(0).max(366).optional().nullable(),
    separationOccurredDuringTaxYear: profileOptionalNullableBoolean,
    childLivedWithBothParentsBeforeSeparation: profileOptionalNullableBoolean,
    postSeparationPeriodNights: z.number().int().min(0).max(366).optional().nullable(),
    postSeparationNightsWithParent1: z.number().int().min(0).max(366).optional().nullable(),
    postSeparationNightsWithParent2: z.number().int().min(0).max(366).optional().nullable(),
    temporaryAbsencesAllocated: profileOptionalNullableBoolean,
    nightWorkScheduleAffectsCustodialParent: profileOptionalNullableBoolean,
    childEmancipatedDuringTaxYear: profileOptionalNullableBoolean,
    nightsExcludeTimeAfterEmancipation: profileOptionalNullableBoolean,
  }).strict().optional().nullable(),
  release: z.object({
    method: z.enum([
      'form_8332_or_similar_statement',
      'post_1984_pre_2009_decree',
      'pre_1985_decree',
      'no_release',
    ] as const).optional().nullable(),
    releaseTaxYears: section152eTaxYears,
    releaseAllFutureYears: profileOptionalNullableBoolean,
    releaseSignedYear: section152eTaxYear.optional().nullable(),
    releaseIdentifiesThisChild: profileOptionalNullableBoolean,
    releaseContainsRequiredFormInformation: profileOptionalNullableBoolean,
    releaseOnlyPurposeIsClaimRelease: profileOptionalNullableBoolean,
    signedByCustodialParent: profileOptionalNullableBoolean,
    releaseIsUnconditional: profileOptionalNullableBoolean,
    attachedToCurrentReturn: profileOptionalNullableBoolean,
    decreeEffectiveYear: section152eTaxYear.optional().nullable(),
    decreeStatesNoncustodialParentMayClaim: profileOptionalNullableBoolean,
    decreeStatesCustodialParentWillNotClaim: profileOptionalNullableBoolean,
    decreePagesAndSignatureAttached: profileOptionalNullableBoolean,
    decreeChangedAfter1984ToDisallowClaim: profileOptionalNullableBoolean,
    noncustodialParentSupportCents: nonnegativeSafeCents.optional().nullable(),
    revocationStatusReviewed: profileOptionalNullableBoolean,
    revocationPresent: profileOptionalNullableBoolean,
    revocationTaxYears: section152eTaxYears,
    revocationNoticeYear: section152eTaxYear.optional().nullable(),
    revocationNoticeProvidedOrReasonablyAttempted: profileOptionalNullableBoolean,
  }).strict().optional().nullable(),
}).strict();

export const householdMemberSchema = z.object({
  id: z.string().uuid().optional(),
  relationship: z.enum([
    'spouse', 'son', 'daughter', 'stepson', 'stepdaughter',
    'foster_child', 'sibling', 'parent', 'grandparent',
    'grandchild', 'niece', 'nephew', 'uncle', 'aunt',
    'other_relative', 'none_of_above',
  ] as const),
  firstName: z.string().min(1, 'First name is required').max(120),
  middleName: z.string().max(120).optional().nullable(),
  lastName: z.string().min(1, 'Last name is required').max(120),
  suffix: z.enum(['Jr', 'Sr', 'II', 'III', 'IV']).optional().nullable(),
  dateOfBirth: profileCalendarDateSchema.optional().nullable(),
  dateOfDeath: profileCalendarDateSchema.optional().nullable(),
  taxCitizenshipStatus: taxCitizenshipStatusSchema.optional().nullable(),
  taxIsBlind: z.boolean().optional().nullable(),
  wasAliveAtTaxYearEnd: z.boolean().optional().nullable(),
  qualifyingChildResidencyException: z.enum([
    'none', 'adoption_or_foster_placement', 'required_birth_hospital_stay', 'temporary_absence', 'kidnapping', 'divorced_or_separated_parents',
  ] as const).optional().nullable(),
  qualifyingChildPlacementType: z.enum(['lawful_adoption', 'eligible_foster'] as const).optional().nullable(),
  qualifyingChildPlacementDate: profileCalendarDateSchema.optional().nullable(),
  residencyNightsWithTaxpayerSincePlacement: z.number().int().min(0).max(366).optional().nullable(),
  qualifyingChildRequiredHospitalStay: z.boolean().optional().nullable(),
  qualifyingChildHospitalFirstNight: profileCalendarDateSchema.optional().nullable(),
  qualifyingChildFirstNightHomeAfterHospital: profileCalendarDateSchema.optional().nullable(),
  qualifyingChildHospitalNightsWithTaxpayer: z.number().int().min(0).max(366).optional().nullable(),
  qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: z.boolean().optional().nullable(),
  qualifyingChildTemporaryAbsencePeriods: qualifyingChildTemporaryAbsencePeriodsSchema,
  qualifyingChildKidnappingFacts: qualifyingChildKidnappingFactsSchema.optional().nullable(),
  qualifyingChildTiebreakerNightsWithTaxpayer: z.number().int().min(0).max(366).optional().nullable(),
  qualifyingChildOtherClaimantsInventoryComplete: z.boolean().optional().nullable(),
  qualifyingChildOtherClaimants: qualifyingChildOtherClaimantsSchema.optional().nullable(),
  qualifyingChildSection152eFacts: qualifyingChildSection152eFactsSchema.optional().nullable(),
  isTaxpayerBiologicalOrAdoptiveParent: z.boolean().optional().nullable(),
  isSpouseBiologicalOrAdoptiveParent: z.boolean().optional().nullable(),
  ssnLast4: ssnLast4Schema.optional().nullable(),
  isDependent: z.boolean().default(false),
  isQualifyingChild: z.boolean().default(false),
  isQualifyingRelative: z.boolean().default(false),
  isDisabled: z.boolean().default(false),
  isBlind: z.boolean().default(false),
  isStudent: z.boolean().default(false),
  monthsLivedInHome: z.number().int().min(0).max(12).optional().nullable(),
  grossIncomeCents: nonnegativeSafeCents.optional().nullable(),
  livesWithTaxpayer: z.boolean().default(true),
  citizenship: z.enum(['us_citizen', 'us_national', 'resident_alien', 'nonresident_alien'] as const).default('us_citizen'),
  residencyNightsWithTaxpayer: z.number().int().min(0).max(366).optional().nullable(),
  fullTimeStudentMonths: z.number().int().min(0).max(12).optional().nullable(),
  isPermanentlyAndTotallyDisabled: z.boolean().optional().nullable(),
  totalSupportCents: positiveSafeCents.optional().nullable(),
  supportProvidedByTaxpayerCents: nonnegativeSafeCents.optional().nullable(),
  supportProvidedByMemberCents: nonnegativeSafeCents.optional().nullable(),
  filedJointReturn: z.boolean().optional().nullable(),
  jointReturnOnlyForRefund: z.boolean().optional().nullable(),
  relationshipValidUnderLocalLaw: z.boolean().optional().nullable(),
  isQualifyingChildOfAnotherTaxpayer: z.boolean().optional().nullable(),
  isDesignatedClaimantUnderMultipleSupportAgreement: z.boolean().optional().nullable(),
  sortOrder: z.number().int().default(0),
  metadata: metadataSchema,
});

export const householdMemberDraftSchema = householdMemberSchema.extend({
  firstName: z.string().max(120).optional().nullable(),
  lastName: z.string().max(120).optional().nullable(),
  ssnLast4: draftOptionalString(ssnLast4Schema),
});

export const householdProfileSchema = z.object({
  members: z.array(householdMemberSchema),
});

export const householdProfileDraftSchema = z.object({
  members: z.array(householdMemberDraftSchema),
});

/**
 * Partial taxpayer-reported facts used by the owner-scoped Phase 1 intake API.
 * Classification outputs and independently verified identity flags are deliberately excluded.
 */
export const personalTaxFactsPatchSchema = personalProfileSchema.pick({
  firstName: true,
  middleName: true,
  lastName: true,
  suffix: true,
  dateOfBirth: true,
  ssnLast4: true,
  itinLast4: true,
  taxCitizenshipStatus: true,
  taxIsBlind: true,
  canBeClaimedAsDependent: true,
}).partial().strict();

export const filingTaxFactsPatchSchema = filingProfileSchema.pick({
  maritalStatusAtYearEnd: true,
  spouseDeathDate: true,
  remarriageDate: true,
  filesJointReturn: true,
  livedApartFromSpouseLastSixMonths: true,
  spouseWasNonresidentAlien: true,
  electedToTreatNonresidentSpouseAsResident: true,
  spouseItemizesDeductions: true,
  eligibleToFileJointInYearOfSpouseDeath: true,
  taxpayerPaidHomeCostsCents: true,
  totalHomeCostsCents: true,
}).partial().strict();

export const householdMemberTaxFactsPatchSchema = householdMemberSchema.pick({
  relationship: true,
  firstName: true,
  middleName: true,
  lastName: true,
  suffix: true,
  dateOfBirth: true,
  dateOfDeath: true,
  taxCitizenshipStatus: true,
  taxIsBlind: true,
  wasAliveAtTaxYearEnd: true,
  qualifyingChildResidencyException: true,
  qualifyingChildPlacementType: true,
  qualifyingChildPlacementDate: true,
  residencyNightsWithTaxpayerSincePlacement: true,
  qualifyingChildRequiredHospitalStay: true,
  qualifyingChildHospitalFirstNight: true,
  qualifyingChildFirstNightHomeAfterHospital: true,
  qualifyingChildHospitalNightsWithTaxpayer: true,
  qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: true,
  qualifyingChildTemporaryAbsencePeriods: true,
  qualifyingChildKidnappingFacts: true,
  qualifyingChildTiebreakerNightsWithTaxpayer: true,
  qualifyingChildOtherClaimantsInventoryComplete: true,
  qualifyingChildOtherClaimants: true,
  qualifyingChildSection152eFacts: true,
  isTaxpayerBiologicalOrAdoptiveParent: true,
  isSpouseBiologicalOrAdoptiveParent: true,
  ssnLast4: true,
  monthsLivedInHome: true,
  grossIncomeCents: true,
  residencyNightsWithTaxpayer: true,
  fullTimeStudentMonths: true,
  isPermanentlyAndTotallyDisabled: true,
  totalSupportCents: true,
  supportProvidedByTaxpayerCents: true,
  supportProvidedByMemberCents: true,
  filedJointReturn: true,
  jointReturnOnlyForRefund: true,
  isQualifyingChildOfAnotherTaxpayer: true,
  isDesignatedClaimantUnderMultipleSupportAgreement: true,
  relationshipValidUnderLocalLaw: true,
}).partial().strict();

// ─── 4. Income Profile ──────────────────────────────────────

export const incomeSourceSchema = z.object({
  id: z.string().uuid().optional(),
  businessProfileId: z.string().uuid().optional().nullable(),
  incomeType: z.enum([
    'w2', '1099_nec', '1099_k', '1099_misc',
    'self_employment', 'rental', 'royalties',
    'dividends_ordinary', 'dividends_qualified',
    'interest', 'crypto', 'stock_gains', 'stock_losses',
    'foreign_income', 'unemployment', 'retirement_distribution',
    'social_security', 'alimony', 'gambling',
    'partnership_k1', 's_corp_k1', 'trust_k1',
    'other',
  ] as const),
  payerName: z.string().max(180).optional().nullable(),
  amountCents: z.number().int().nonnegative('Amount must be non-negative'),
  federalTaxWithheldCents: z.number().int().nonnegative('Withholding must be non-negative').default(0),
  stateTaxWithheldCents: z.number().int().nonnegative('Withholding must be non-negative').default(0),
  currency: z.string().length(3).default('USD'),
  stateCode: stateCodeSchema.optional().nullable(),
  locality: z.string().optional().nullable(),
  isRecurring: z.boolean().default(false),
  recurringFrequency: z.enum(['weekly', 'biweekly', 'monthly', 'quarterly', 'annual'] as const).optional().nullable(),
  taxYearEarned: z.number().int().optional().nullable(),
  description: z.string().optional().nullable(),
  dataSource: z.enum(['user_entered', 'document_extracted', 'estimated', 'imported'] as const).default('user_entered'),
  confidenceScore: z.number().min(0).max(1).optional().nullable(),
  sortOrder: z.number().int().default(0),
  metadata: metadataSchema,
});

export const incomeSourceDraftSchema = incomeSourceSchema.extend({
  amountCents: z.number().int().optional().nullable(),
  federalTaxWithheldCents: z.number().int().optional().nullable(),
  stateTaxWithheldCents: z.number().int().optional().nullable(),
  stateCode: draftOptionalString(stateCodeSchema),
});

export const incomeProfileSchema = z.object({
  sources: z.array(incomeSourceSchema),
});

export const incomeProfileDraftSchema = z.object({
  sources: z.array(incomeSourceDraftSchema),
});

// ─── 5. Business Profile ────────────────────────────────────

export const businessProfileEntrySchema = z.object({
  id: z.string().uuid().optional(),
  businessEntityId: z.string().uuid().optional().nullable(),
  businessName: z.string().max(180).optional().nullable(),
  entityType: z.enum(['sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other'] as const),
  taxClassification: z.enum(['disregarded_entity', 'partnership', 's_corp', 'c_corp', 'sole_proprietorship', 'other'] as const),
  industry: z.string().optional().nullable(),
  occupation: z.string().optional().nullable(),
  naicsCode: z.string().regex(/^\d{2,6}$/, 'NAICS code must be 2 to 6 digits').optional().nullable(),
  businessActivity: z.string().optional().nullable(),
  isCreator: z.boolean().default(false),
  isAgency: z.boolean().default(false),
  isRealtor: z.boolean().default(false),
  isTrucker: z.boolean().default(false),
  isFarmer: z.boolean().default(false),
  isFisherman: z.boolean().default(false),
  isAirbnbHost: z.boolean().default(false),
  einLast4: einLast4Schema.optional().nullable(),
  stateOfFormation: stateCodeSchema.optional().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  usesHomeOffice: z.boolean().default(false),
  homeOfficeSqft: z.number().int().positive().optional().nullable(),
  homeTotalSqft: z.number().int().positive().optional().nullable(),
  accountingMethod: z.enum(['cash', 'accrual', 'other'] as const).default('cash'),
  hasEmployees: z.boolean().default(false),
  has1099Contractors: z.boolean().default(false),
  sortOrder: z.number().int().default(0),
  metadata: metadataSchema,
});

export const businessProfileEntryDraftSchema = businessProfileEntrySchema.extend({
  naicsCode: draftOptionalString(z.string().regex(/^\d{2,6}$/)),
  einLast4: draftOptionalString(einLast4Schema),
  stateOfFormation: draftOptionalString(stateCodeSchema),
});

export const businessProfileSchema = z.object({
  businesses: z.array(businessProfileEntrySchema),
});

export const businessProfileDraftSchema = z.object({
  businesses: z.array(businessProfileEntryDraftSchema),
});

// ─── 6. Asset Profile ───────────────────────────────────────

export const assetRecordSchema = z.object({
  id: z.string().uuid().optional(),
  assetType: z.enum(['primary_home', 'second_home', 'rental_property', 'vehicle', 'equipment', 'land', 'other'] as const),
  description: z.string().min(1, 'Description is required').max(300),
  acquisitionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  acquisitionCostCents: z.number().int().nonnegative().optional().nullable(),
  currentValueCents: z.number().int().nonnegative().optional().nullable(),
  addressLine1: z.string().optional().nullable(),
  addressLine2: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  stateCode: stateCodeSchema.optional().nullable(),
  zipCode: zipCodeSchema.optional().nullable(),
  vehicleYear: z.number().int().min(1900).max(2100).optional().nullable(),
  vehicleMake: z.string().optional().nullable(),
  vehicleModel: z.string().optional().nullable(),
  businessUsePercentage: z.number().min(0).max(100).optional().nullable(),
  totalMilesDriven: z.number().int().nonnegative().optional().nullable(),
  businessMilesDriven: z.number().int().nonnegative().optional().nullable(),
  isDepreciable: z.boolean().default(false),
  depreciationMethod: z.enum(['straight_line', 'macrs', 'section_179', 'bonus', 'none'] as const).optional().nullable(),
  usefulLifeYears: z.number().int().positive().optional().nullable(),
  accumulatedDepreciationCents: z.number().int().nonnegative().optional().nullable(),
  sortOrder: z.number().int().default(0),
  metadata: metadataSchema,
});

export const assetRecordDraftSchema = assetRecordSchema.extend({
  description: z.string().max(300).optional().nullable(),
  stateCode: draftOptionalString(stateCodeSchema),
  zipCode: draftOptionalString(zipCodeSchema),
});

export const assetProfileSchema = z.object({
  assets: z.array(assetRecordSchema),
});

export const assetProfileDraftSchema = z.object({
  assets: z.array(assetRecordDraftSchema),
});

// ─── 7. Investment Profile ──────────────────────────────────

export const investmentAccountSchema = z.object({
  id: z.string().uuid().optional(),
  accountType: z.enum([
    'brokerage', 'crypto_wallet', 'crypto_exchange',
    'mutual_fund', 'bond', 'options',
    'traditional_ira', 'roth_ira', 'sep_ira',
    'solo_401k', 'employer_401k', 'simple_ira',
    '403b', '457b', 'hsa', 'esa',
    'other',
  ] as const),
  institutionName: z.string().max(180).optional().nullable(),
  accountNickname: z.string().max(120).optional().nullable(),
  accountLast4: z.string().regex(/^\d{4}$/, 'Account last 4 must be 4 digits').optional().nullable(),
  balanceCents: z.number().int().nonnegative().optional().nullable(),
  costBasisCents: z.number().int().nonnegative().optional().nullable(),
  annualContributionCents: z.number().int().nonnegative().default(0),
  employerMatchCents: z.number().int().nonnegative().default(0),
  catchUpContributionCents: z.number().int().nonnegative().default(0),
  contributionType: z.enum(['employee', 'employer', 'owner', 'rollover', 'other'] as const).optional().nullable(),
  distributionAmountCents: z.number().int().nonnegative().default(0),
  isEarlyDistribution: z.boolean().default(false),
  isRothConversion: z.boolean().default(false),
  realizedGainsCents: z.number().int().default(0),
  realizedLossesCents: z.number().int().default(0),
  hasWashSales: z.boolean().default(false),
  currency: z.string().length(3).default('USD'),
  sortOrder: z.number().int().default(0),
  metadata: metadataSchema,
});

export const investmentAccountDraftSchema = investmentAccountSchema.extend({
  accountLast4: draftOptionalString(z.string().regex(/^\d{4}$/)),
});

export const investmentProfileSchema = z.object({
  accounts: z.array(investmentAccountSchema),
});

export const investmentProfileDraftSchema = z.object({
  accounts: z.array(investmentAccountDraftSchema),
});

// ─── 8. Rental Profile ──────────────────────────────────────

export const rentalPropertySchema = z.object({
  id: z.string().uuid().optional(),
  assetRecordId: z.string().uuid().optional().nullable(),
  propertyType: z.enum(['residential', 'commercial', 'vacation', 'airbnb', 'other'] as const).default('residential'),
  addressLine1: z.string().optional().nullable(),
  addressLine2: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  stateCode: stateCodeSchema.optional().nullable(),
  zipCode: zipCodeSchema.optional().nullable(),
  grossRentalIncomeCents: z.number().int().nonnegative().default(0),
  mortgageInterestCents: z.number().int().nonnegative().default(0),
  propertyTaxCents: z.number().int().nonnegative().default(0),
  insuranceCents: z.number().int().nonnegative().default(0),
  repairsMaintenanceCents: z.number().int().nonnegative().default(0),
  hoaFeesCents: z.number().int().nonnegative().default(0),
  managementFeesCents: z.number().int().nonnegative().default(0),
  utilitiesCents: z.number().int().nonnegative().default(0),
  otherExpensesCents: z.number().int().nonnegative().default(0),
  acquisitionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  acquisitionCostCents: z.number().int().nonnegative().optional().nullable(),
  landValueCents: z.number().int().nonnegative().optional().nullable(),
  depreciationStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  accumulatedDepreciationCents: z.number().int().nonnegative().default(0),
  personalUseDays: z.number().int().nonnegative().default(0),
  rentalDays: z.number().int().nonnegative().default(0),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().default(0),
  metadata: metadataSchema,
});

export const rentalPropertyDraftSchema = rentalPropertySchema.extend({
  stateCode: draftOptionalString(stateCodeSchema),
  zipCode: draftOptionalString(zipCodeSchema),
});

export const rentalProfileSchema = z.object({
  properties: z.array(rentalPropertySchema),
});

export const rentalProfileDraftSchema = z.object({
  properties: z.array(rentalPropertyDraftSchema),
});

// ─── 9. State Residency Profile ─────────────────────────────

export const stateResidencyPeriodBaseSchema = z.object({
  id: z.string().uuid().optional(),
  stateCode: stateCodeSchema,
  locality: z.string().optional().nullable(),
  residencyType: z.enum(['resident', 'part_year_resident', 'nonresident'] as const),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD').optional().nullable(),
  isDomicile: z.boolean().default(false),
  isPrimary: z.boolean().default(false),
  workedInState: z.boolean().default(false),
  incomeEarnedInStateCents: z.number().int().nonnegative().optional().nullable(),
  hasLocalIncomeTax: z.boolean().default(false),
  localTaxJurisdiction: z.string().optional().nullable(),
  hasReciprocityAgreement: z.boolean().default(false),
  reciprocityWithState: stateCodeSchema.optional().nullable(),
  allocationPercent: z.number().min(0).max(1).default(1.0),
  sortOrder: z.number().int().default(0),
  metadata: metadataSchema,
});

export const stateResidencyPeriodSchema = stateResidencyPeriodBaseSchema.refine(
  (data) => {
    if (!data.endDate) return true;
    return new Date(data.endDate) >= new Date(data.startDate);
  },
  {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  }
);

export const stateResidencyPeriodDraftSchema = stateResidencyPeriodBaseSchema.extend({
  stateCode: draftOptionalString(stateCodeSchema),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  reciprocityWithState: draftOptionalString(stateCodeSchema),
});

export const stateResidencyProfileSchema = z.object({
  periods: z.array(stateResidencyPeriodSchema),
});

export const stateResidencyProfileDraftSchema = z.object({
  periods: z.array(stateResidencyPeriodDraftSchema),
});

// ─── 10. Deduction Profile ──────────────────────────────────

export const deductionPreferencesSchema = z.object({
  deductionMethodPreference: z.enum(['standard', 'itemized', 'undecided'] as const).default('undecided'),
  mortgageInterestCents: z.number().int().nonnegative().default(0),
  stateLocalTaxesCents: z.number().int().nonnegative().default(0),
  propertyTaxesCents: z.number().int().nonnegative().default(0),
  charitableCashCents: z.number().int().nonnegative().default(0),
  charitableNoncashCents: z.number().int().nonnegative().default(0),
  medicalExpensesCents: z.number().int().nonnegative().default(0),
  studentLoanInterestCents: z.number().int().nonnegative().default(0),
  educatorExpensesCents: z.number().int().nonnegative().default(0),
  homeOfficeDeductionCents: z.number().int().nonnegative().default(0),
  vehicleDeductionCents: z.number().int().nonnegative().default(0),
  travelDeductionCents: z.number().int().nonnegative().default(0),
  equipmentDeductionCents: z.number().int().nonnegative().default(0),
  otherBusinessDeductionCents: z.number().int().nonnegative().default(0),
  expenseCategories: z.array(z.string()).default([]),
  hasHsa: z.boolean().default(false),
  hsaContributionCents: z.number().int().nonnegative().default(0),
  hasFsa: z.boolean().default(false),
  fsaContributionCents: z.number().int().nonnegative().default(0),
  metadata: metadataSchema,
});

export const deductionPreferencesDraftSchema = deductionPreferencesSchema;

export const deductionProfileSchema = z.object({
  preferences: deductionPreferencesSchema,
});

export const deductionProfileDraftSchema = z.object({
  preferences: deductionPreferencesDraftSchema,
});

// ─── 11. Special Tax Situations ─────────────────────────────

export const specialTaxSituationSchema = z.object({
  hasForeignAccounts: z.boolean().default(false),
  foreignAccountMaxValueCents: z.number().int().nonnegative().optional().nullable(),
  hasFbarRequirement: z.boolean().default(false),
  hasFatcaRequirement: z.boolean().default(false),
  foreignCountryCodes: z.array(stateCodeSchema).default([]), // using stateCodeSchema validator for 2-letter codes
  isClergy: z.boolean().default(false),
  isMilitary: z.boolean().default(false),
  isActiveDuty: z.boolean().default(false),
  militaryCombatZone: z.boolean().default(false),
  isEducator: z.boolean().default(false),
  isFirstResponder: z.boolean().default(false),
  hadHealthCoverageGap: z.boolean().default(false),
  receivedAdvancePtc: z.boolean().default(false),
  hadStudentLoans: z.boolean().default(false),
  hadEducationExpenses: z.boolean().default(false),
  adoptedChild: z.boolean().default(false),
  receivedEip: z.boolean().default(false),
  isAmtLikely: z.boolean().default(false),
  exercisedIso: z.boolean().default(false),
  hasNetOperatingLoss: z.boolean().default(false),
  nolCarryforwardCents: z.number().int().nonnegative().optional().nullable(),
  hasEstimatedTaxPenaltyRisk: z.boolean().default(false),
  hasHobbyIncome: z.boolean().default(false),
  hasGamblingIncome: z.boolean().default(false),
  hasAlimony: z.boolean().default(false),
  alimonyPaidCents: z.number().int().nonnegative().default(0),
  alimonyReceivedCents: z.number().int().nonnegative().default(0),
  divorceDateBefore2019: z.boolean().default(false),
  metadata: metadataSchema,
});

export const specialTaxSituationDraftSchema = specialTaxSituationSchema;

export const specialTaxSituationProfileSchema = z.object({
  situation: specialTaxSituationSchema,
});

export const specialTaxSituationProfileDraftSchema = z.object({
  situation: specialTaxSituationDraftSchema,
});

// ─── Composite: Tax Intelligence Profile ────────────────────

export const taxIntelligenceProfileSchema = z.object({
  taxProfileId: z.string().uuid(),
  userId: z.string().uuid(),
  taxYear: z.number().int().min(2020).max(2100),
  profileStatus: z.enum(['draft', 'complete', 'needs_review'] as const),
  personal: personalProfileSchema.nullable(),
  filing: filingProfileSchema.nullable(),
  household: householdProfileSchema,
  income: incomeProfileSchema,
  business: businessProfileSchema,
  assets: assetProfileSchema,
  investments: investmentProfileSchema,
  rentals: rentalProfileSchema,
  stateResidency: stateResidencyProfileSchema,
  deductions: deductionProfileSchema.nullable(),
  specialSituations: specialTaxSituationProfileSchema.nullable(),
});

export const taxIntelligenceProfileDraftSchema = z.object({
  taxProfileId: z.string().uuid(),
  userId: z.string().uuid(),
  taxYear: z.number().int().min(2020).max(2100),
  profileStatus: z.enum(['draft', 'complete', 'needs_review'] as const),
  personal: personalProfileDraftSchema.nullable(),
  filing: filingProfileDraftSchema.nullable(),
  household: householdProfileDraftSchema,
  income: incomeProfileDraftSchema,
  business: businessProfileDraftSchema,
  assets: assetProfileDraftSchema,
  investments: investmentProfileDraftSchema,
  rentals: rentalProfileDraftSchema,
  stateResidency: stateResidencyProfileDraftSchema,
  deductions: deductionProfileDraftSchema.nullable(),
  specialSituations: specialTaxSituationProfileDraftSchema.nullable(),
});
