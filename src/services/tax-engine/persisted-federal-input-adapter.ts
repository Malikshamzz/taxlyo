import type {
  AssetRecord,
  BusinessProfileEntry,
  DeductionPreferences,
  FilingProfile,
  HouseholdMember,
  IncomeSource,
  InvestmentAccount,
  PersonalProfile,
  RentalProperty,
  SpecialTaxSituation,
  StateResidencyPeriod,
  TaxIntelligenceProfile,
} from '@/types/profile.types';
import { determineAgeForTaxYear } from '@/engines/tax/accuracy/family-status';

type FederalInputFacts = {
  profileStatus: TaxIntelligenceProfile['profileStatus'];
  personal: Pick<
    PersonalProfile,
    | 'id'
    | 'isBlind'
    | 'isDisabled'
    | 'isUsCitizen'
    | 'isResidentAlien'
    | 'hasItin'
    | 'canBeClaimedAsDependent'
    | 'hasValidTaxpayerIdentification'
    | 'hasValidSocialSecurityNumber'
  > & { ageAtTaxYearEnd: number | null } | null;
  filing: Pick<
    FilingProfile,
    | 'id'
    | 'filingStatus'
    | 'maritalStatusAtYearEnd'
    | 'spouseDeathDate'
    | 'remarriageDate'
    | 'filesJointReturn'
    | 'livedApartFromSpouseLastSixMonths'
    | 'spouseWasNonresidentAlien'
    | 'electedToTreatNonresidentSpouseAsResident'
    | 'spouseItemizesDeductions'
    | 'eligibleToFileJointInYearOfSpouseDeath'
    | 'taxpayerPaidHomeCostsCents'
    | 'totalHomeCostsCents'
    | 'priorYearAgiCents'
  > | null;
  household: Array<
    Pick<
      HouseholdMember,
      | 'id'
      | 'relationship'
      | 'dateOfDeath'
      | 'wasAliveAtTaxYearEnd'
      | 'qualifyingChildResidencyException'
      | 'qualifyingChildPlacementType'
      | 'qualifyingChildPlacementDate'
      | 'residencyNightsWithTaxpayerSincePlacement'
      | 'qualifyingChildRequiredHospitalStay'
      | 'qualifyingChildHospitalFirstNight'
      | 'qualifyingChildFirstNightHomeAfterHospital'
      | 'qualifyingChildHospitalNightsWithTaxpayer'
      | 'qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization'
      | 'qualifyingChildTiebreakerNightsWithTaxpayer'
      | 'qualifyingChildOtherClaimantsInventoryComplete'
      | 'qualifyingChildOtherClaimants'
      | 'isTaxpayerBiologicalOrAdoptiveParent'
      | 'isSpouseBiologicalOrAdoptiveParent'
      | 'isDependent'
      | 'isQualifyingChild'
      | 'isQualifyingRelative'
      | 'isDisabled'
      | 'isBlind'
      | 'isStudent'
      | 'monthsLivedInHome'
      | 'grossIncomeCents'
      | 'livesWithTaxpayer'
      | 'citizenship'
      | 'residencyNightsWithTaxpayer'
      | 'fullTimeStudentMonths'
      | 'isPermanentlyAndTotallyDisabled'
      | 'totalSupportCents'
      | 'supportProvidedByTaxpayerCents'
      | 'supportProvidedByMemberCents'
      | 'filedJointReturn'
      | 'jointReturnOnlyForRefund'
      | 'hasValidTaxpayerIdentification'
      | 'hasValidSocialSecurityNumber'
      | 'relationshipValidUnderLocalLaw'
      | 'isQualifyingChildOfAnotherTaxpayer'
      | 'isDesignatedClaimantUnderMultipleSupportAgreement'
    > & { ageAtTaxYearEnd: number | null }
  >;
  incomeSources: Array<
    Pick<
      IncomeSource,
      | 'id'
      | 'businessProfileId'
      | 'incomeType'
      | 'amountCents'
      | 'federalTaxWithheldCents'
      | 'stateTaxWithheldCents'
      | 'currency'
      | 'stateCode'
      | 'locality'
      | 'isRecurring'
      | 'recurringFrequency'
      | 'taxYearEarned'
      | 'dataSource'
      | 'confidenceScore'
    >
  >;
  businesses: Array<
    Pick<
      BusinessProfileEntry,
      | 'id'
      | 'businessEntityId'
      | 'entityType'
      | 'taxClassification'
      | 'industry'
      | 'occupation'
      | 'naicsCode'
      | 'businessActivity'
      | 'isCreator'
      | 'isAgency'
      | 'isRealtor'
      | 'isTrucker'
      | 'isFarmer'
      | 'isFisherman'
      | 'isAirbnbHost'
      | 'stateOfFormation'
      | 'startDate'
      | 'endDate'
      | 'usesHomeOffice'
      | 'homeOfficeSqft'
      | 'homeTotalSqft'
      | 'accountingMethod'
      | 'hasEmployees'
      | 'has1099Contractors'
    >
  >;
  assets: Array<
    Pick<
      AssetRecord,
      | 'id'
      | 'assetType'
      | 'acquisitionDate'
      | 'acquisitionCostCents'
      | 'currentValueCents'
      | 'vehicleYear'
      | 'businessUsePercentage'
      | 'totalMilesDriven'
      | 'businessMilesDriven'
      | 'isDepreciable'
      | 'depreciationMethod'
      | 'usefulLifeYears'
      | 'accumulatedDepreciationCents'
    >
  >;
  investments: Array<
    Pick<
      InvestmentAccount,
      | 'id'
      | 'accountType'
      | 'balanceCents'
      | 'costBasisCents'
      | 'annualContributionCents'
      | 'employerMatchCents'
      | 'catchUpContributionCents'
      | 'contributionType'
      | 'distributionAmountCents'
      | 'isEarlyDistribution'
      | 'isRothConversion'
      | 'realizedGainsCents'
      | 'realizedLossesCents'
      | 'hasWashSales'
      | 'currency'
    >
  >;
  rentals: Array<
    Pick<
      RentalProperty,
      | 'id'
      | 'assetRecordId'
      | 'propertyType'
      | 'grossRentalIncomeCents'
      | 'mortgageInterestCents'
      | 'propertyTaxCents'
      | 'insuranceCents'
      | 'repairsMaintenanceCents'
      | 'hoaFeesCents'
      | 'managementFeesCents'
      | 'utilitiesCents'
      | 'otherExpensesCents'
      | 'acquisitionDate'
      | 'acquisitionCostCents'
      | 'landValueCents'
      | 'depreciationStartDate'
      | 'accumulatedDepreciationCents'
      | 'personalUseDays'
      | 'rentalDays'
      | 'isActive'
    >
  >;
  stateResidency: Array<
    Pick<
      StateResidencyPeriod,
      | 'id'
      | 'stateCode'
      | 'locality'
      | 'residencyType'
      | 'startDate'
      | 'endDate'
      | 'isDomicile'
      | 'isPrimary'
      | 'workedInState'
      | 'incomeEarnedInStateCents'
      | 'hasLocalIncomeTax'
      | 'localTaxJurisdiction'
      | 'hasReciprocityAgreement'
      | 'reciprocityWithState'
      | 'allocationPercent'
    >
  >;
  deductions: Pick<
    DeductionPreferences,
    | 'id'
    | 'deductionMethodPreference'
    | 'mortgageInterestCents'
    | 'stateLocalTaxesCents'
    | 'propertyTaxesCents'
    | 'charitableCashCents'
    | 'charitableNoncashCents'
    | 'medicalExpensesCents'
    | 'studentLoanInterestCents'
    | 'educatorExpensesCents'
    | 'homeOfficeDeductionCents'
    | 'vehicleDeductionCents'
    | 'travelDeductionCents'
    | 'equipmentDeductionCents'
    | 'otherBusinessDeductionCents'
    | 'expenseCategories'
    | 'hasHsa'
    | 'hsaContributionCents'
    | 'hasFsa'
    | 'fsaContributionCents'
  > | null;
  specialSituations: Pick<
    SpecialTaxSituation,
    | 'id'
    | 'hasForeignAccounts'
    | 'hasFbarRequirement'
    | 'hasFatcaRequirement'
    | 'isClergy'
    | 'isMilitary'
    | 'isActiveDuty'
    | 'militaryCombatZone'
    | 'isEducator'
    | 'isFirstResponder'
    | 'hadHealthCoverageGap'
    | 'receivedAdvancePtc'
    | 'hadStudentLoans'
    | 'hadEducationExpenses'
    | 'adoptedChild'
    | 'receivedEip'
    | 'isAmtLikely'
    | 'exercisedIso'
    | 'hasNetOperatingLoss'
    | 'nolCarryforwardCents'
    | 'hasEstimatedTaxPenaltyRisk'
    | 'hasHobbyIncome'
    | 'hasGamblingIncome'
    | 'hasAlimony'
    | 'alimonyPaidCents'
    | 'alimonyReceivedCents'
    | 'divorceDateBefore2019'
  > | null;
};

export interface PersistedFederalInputAssessment {
  contractVersion: 'persisted-federal-facts-v1';
  taxYear: number;
  facts: FederalInputFacts;
  calculationStatus: 'needs_review';
  calculationPermitted: false;
  phaseBlockers: {
    phase3ScheduleC: readonly string[];
    phase4Adjustments: readonly string[];
    phase5ItemizedDeductions: readonly string[];
  };
  dataQualityBlockers: readonly string[];
  releaseBlockers: readonly string[];
}

function getAgeAtTaxYearEnd(dateOfBirth: string | null | undefined, taxYear: number): number | null {
  if (!dateOfBirth) return null;
  const age = determineAgeForTaxYear(dateOfBirth, taxYear);
  return age.status === 'known' ? age.taxAgeAtYearEnd ?? null : null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function findUnsafeCentFields(value: unknown, path = 'facts'): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => findUnsafeCentFields(item, `${path}[${index}]`));
  }

  if (!isObject(value)) return [];

  return Object.entries(value).flatMap(([key, nestedValue]) => {
    const nestedPath = `${path}.${key}`;
    if (key.endsWith('Cents') && nestedValue !== null && nestedValue !== undefined) {
      return typeof nestedValue === 'number' && Number.isSafeInteger(nestedValue)
        ? []
        : [nestedPath];
    }
    return findUnsafeCentFields(nestedValue, nestedPath);
  });
}

function copyFederalInputFacts(profile: TaxIntelligenceProfile): FederalInputFacts {
  return {
    profileStatus: profile.profileStatus,
    personal: profile.personal
      ? {
          id: profile.personal.id,
          ageAtTaxYearEnd: getAgeAtTaxYearEnd(profile.personal.dateOfBirth, profile.taxYear),
          isBlind: profile.personal.isBlind,
          isDisabled: profile.personal.isDisabled,
          isUsCitizen: profile.personal.isUsCitizen,
          isResidentAlien: profile.personal.isResidentAlien,
          hasItin: profile.personal.hasItin,
          canBeClaimedAsDependent: profile.personal.canBeClaimedAsDependent ?? null,
          hasValidTaxpayerIdentification: profile.personal.hasValidTaxpayerIdentification ?? null,
          hasValidSocialSecurityNumber: profile.personal.hasValidSocialSecurityNumber ?? null,
        }
      : null,
    filing: profile.filing
      ? {
          id: profile.filing.id,
          filingStatus: profile.filing.filingStatus,
          maritalStatusAtYearEnd: profile.filing.maritalStatusAtYearEnd ?? null,
          spouseDeathDate: profile.filing.spouseDeathDate ?? null,
          remarriageDate: profile.filing.remarriageDate ?? null,
          filesJointReturn: profile.filing.filesJointReturn ?? null,
          livedApartFromSpouseLastSixMonths: profile.filing.livedApartFromSpouseLastSixMonths ?? null,
          spouseWasNonresidentAlien: profile.filing.spouseWasNonresidentAlien ?? null,
          electedToTreatNonresidentSpouseAsResident: profile.filing.electedToTreatNonresidentSpouseAsResident ?? null,
          spouseItemizesDeductions: profile.filing.spouseItemizesDeductions ?? null,
          eligibleToFileJointInYearOfSpouseDeath: profile.filing.eligibleToFileJointInYearOfSpouseDeath ?? null,
          taxpayerPaidHomeCostsCents: profile.filing.taxpayerPaidHomeCostsCents ?? null,
          totalHomeCostsCents: profile.filing.totalHomeCostsCents ?? null,
          priorYearAgiCents: profile.filing.priorYearAgiCents,
        }
      : null,
    household: profile.household.members.map((member) => ({
      id: member.id,
      ageAtTaxYearEnd: getAgeAtTaxYearEnd(member.dateOfBirth, profile.taxYear),
      relationship: member.relationship,
      dateOfDeath: member.dateOfDeath ?? null,
      wasAliveAtTaxYearEnd: member.wasAliveAtTaxYearEnd ?? null,
      qualifyingChildResidencyException: member.qualifyingChildResidencyException ?? null,
      qualifyingChildPlacementType: member.qualifyingChildPlacementType ?? null,
      qualifyingChildPlacementDate: member.qualifyingChildPlacementDate ?? null,
      residencyNightsWithTaxpayerSincePlacement: member.residencyNightsWithTaxpayerSincePlacement ?? null,
      qualifyingChildRequiredHospitalStay: member.qualifyingChildRequiredHospitalStay ?? null,
      qualifyingChildHospitalFirstNight: member.qualifyingChildHospitalFirstNight ?? null,
      qualifyingChildFirstNightHomeAfterHospital: member.qualifyingChildFirstNightHomeAfterHospital ?? null,
      qualifyingChildHospitalNightsWithTaxpayer: member.qualifyingChildHospitalNightsWithTaxpayer ?? null,
      qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization: member.qualifyingChildWouldHaveResidedWithTaxpayerButForHospitalization ?? null,
      qualifyingChildTiebreakerNightsWithTaxpayer: member.qualifyingChildTiebreakerNightsWithTaxpayer ?? null,
      qualifyingChildOtherClaimantsInventoryComplete: member.qualifyingChildOtherClaimantsInventoryComplete ?? null,
      qualifyingChildOtherClaimants: member.qualifyingChildOtherClaimants?.map((claimant) => ({
        claimantId: claimant.claimantId,
        qualifiesAsQualifyingChild: claimant.qualifiesAsQualifyingChild,
        biologicalOrAdoptiveParentCount: claimant.biologicalOrAdoptiveParentCount,
        jointReturnOfBothParents: claimant.jointReturnOfBothParents,
        claimsChild: claimant.claimsChild,
        adjustedGrossIncomeDollars: claimant.adjustedGrossIncomeDollars,
        nightsWithChild: claimant.nightsWithChild,
      })) ?? null,
      isTaxpayerBiologicalOrAdoptiveParent: member.isTaxpayerBiologicalOrAdoptiveParent ?? null,
      isSpouseBiologicalOrAdoptiveParent: member.isSpouseBiologicalOrAdoptiveParent ?? null,
      isDependent: member.isDependent,
      isQualifyingChild: member.isQualifyingChild,
      isQualifyingRelative: member.isQualifyingRelative,
      isDisabled: member.isDisabled,
      isBlind: member.isBlind,
      isStudent: member.isStudent,
      monthsLivedInHome: member.monthsLivedInHome,
      grossIncomeCents: member.grossIncomeCents,
      livesWithTaxpayer: member.livesWithTaxpayer,
      citizenship: member.citizenship,
      residencyNightsWithTaxpayer: member.residencyNightsWithTaxpayer ?? null,
      fullTimeStudentMonths: member.fullTimeStudentMonths ?? null,
      isPermanentlyAndTotallyDisabled: member.isPermanentlyAndTotallyDisabled ?? null,
      totalSupportCents: member.totalSupportCents ?? null,
      supportProvidedByTaxpayerCents: member.supportProvidedByTaxpayerCents ?? null,
      supportProvidedByMemberCents: member.supportProvidedByMemberCents ?? null,
      filedJointReturn: member.filedJointReturn ?? null,
      jointReturnOnlyForRefund: member.jointReturnOnlyForRefund ?? null,
      hasValidTaxpayerIdentification: member.hasValidTaxpayerIdentification ?? null,
      hasValidSocialSecurityNumber: member.hasValidSocialSecurityNumber ?? null,
      relationshipValidUnderLocalLaw: member.relationshipValidUnderLocalLaw ?? null,
      isQualifyingChildOfAnotherTaxpayer: member.isQualifyingChildOfAnotherTaxpayer ?? null,
      isDesignatedClaimantUnderMultipleSupportAgreement: member.isDesignatedClaimantUnderMultipleSupportAgreement ?? null,
    })),
    incomeSources: profile.income.sources.map((source) => ({
      id: source.id,
      businessProfileId: source.businessProfileId,
      incomeType: source.incomeType,
      amountCents: source.amountCents,
      federalTaxWithheldCents: source.federalTaxWithheldCents,
      stateTaxWithheldCents: source.stateTaxWithheldCents,
      currency: source.currency,
      stateCode: source.stateCode,
      locality: source.locality,
      isRecurring: source.isRecurring,
      recurringFrequency: source.recurringFrequency,
      taxYearEarned: source.taxYearEarned,
      dataSource: source.dataSource,
      confidenceScore: source.confidenceScore,
    })),
    businesses: profile.business.businesses.map((business) => ({
      id: business.id,
      businessEntityId: business.businessEntityId,
      entityType: business.entityType,
      taxClassification: business.taxClassification,
      industry: business.industry,
      occupation: business.occupation,
      naicsCode: business.naicsCode,
      businessActivity: business.businessActivity,
      isCreator: business.isCreator,
      isAgency: business.isAgency,
      isRealtor: business.isRealtor,
      isTrucker: business.isTrucker,
      isFarmer: business.isFarmer,
      isFisherman: business.isFisherman,
      isAirbnbHost: business.isAirbnbHost,
      stateOfFormation: business.stateOfFormation,
      startDate: business.startDate,
      endDate: business.endDate,
      usesHomeOffice: business.usesHomeOffice,
      homeOfficeSqft: business.homeOfficeSqft,
      homeTotalSqft: business.homeTotalSqft,
      accountingMethod: business.accountingMethod,
      hasEmployees: business.hasEmployees,
      has1099Contractors: business.has1099Contractors,
    })),
    assets: profile.assets.assets.map((asset) => ({
      id: asset.id,
      assetType: asset.assetType,
      acquisitionDate: asset.acquisitionDate,
      acquisitionCostCents: asset.acquisitionCostCents,
      currentValueCents: asset.currentValueCents,
      vehicleYear: asset.vehicleYear,
      businessUsePercentage: asset.businessUsePercentage,
      totalMilesDriven: asset.totalMilesDriven,
      businessMilesDriven: asset.businessMilesDriven,
      isDepreciable: asset.isDepreciable,
      depreciationMethod: asset.depreciationMethod,
      usefulLifeYears: asset.usefulLifeYears,
      accumulatedDepreciationCents: asset.accumulatedDepreciationCents,
    })),
    investments: profile.investments.accounts.map((account) => ({
      id: account.id,
      accountType: account.accountType,
      balanceCents: account.balanceCents,
      costBasisCents: account.costBasisCents,
      annualContributionCents: account.annualContributionCents,
      employerMatchCents: account.employerMatchCents,
      catchUpContributionCents: account.catchUpContributionCents,
      contributionType: account.contributionType,
      distributionAmountCents: account.distributionAmountCents,
      isEarlyDistribution: account.isEarlyDistribution,
      isRothConversion: account.isRothConversion,
      realizedGainsCents: account.realizedGainsCents,
      realizedLossesCents: account.realizedLossesCents,
      hasWashSales: account.hasWashSales,
      currency: account.currency,
    })),
    rentals: profile.rentals.properties.map((rental) => ({
      id: rental.id,
      assetRecordId: rental.assetRecordId,
      propertyType: rental.propertyType,
      grossRentalIncomeCents: rental.grossRentalIncomeCents,
      mortgageInterestCents: rental.mortgageInterestCents,
      propertyTaxCents: rental.propertyTaxCents,
      insuranceCents: rental.insuranceCents,
      repairsMaintenanceCents: rental.repairsMaintenanceCents,
      hoaFeesCents: rental.hoaFeesCents,
      managementFeesCents: rental.managementFeesCents,
      utilitiesCents: rental.utilitiesCents,
      otherExpensesCents: rental.otherExpensesCents,
      acquisitionDate: rental.acquisitionDate,
      acquisitionCostCents: rental.acquisitionCostCents,
      landValueCents: rental.landValueCents,
      depreciationStartDate: rental.depreciationStartDate,
      accumulatedDepreciationCents: rental.accumulatedDepreciationCents,
      personalUseDays: rental.personalUseDays,
      rentalDays: rental.rentalDays,
      isActive: rental.isActive,
    })),
    stateResidency: profile.stateResidency.periods.map((period) => ({
      id: period.id,
      stateCode: period.stateCode,
      locality: period.locality,
      residencyType: period.residencyType,
      startDate: period.startDate,
      endDate: period.endDate,
      isDomicile: period.isDomicile,
      isPrimary: period.isPrimary,
      workedInState: period.workedInState,
      incomeEarnedInStateCents: period.incomeEarnedInStateCents,
      hasLocalIncomeTax: period.hasLocalIncomeTax,
      localTaxJurisdiction: period.localTaxJurisdiction,
      hasReciprocityAgreement: period.hasReciprocityAgreement,
      reciprocityWithState: period.reciprocityWithState,
      allocationPercent: period.allocationPercent,
    })),
    deductions: profile.deductions
      ? {
          id: profile.deductions.preferences.id,
          deductionMethodPreference: profile.deductions.preferences.deductionMethodPreference,
          mortgageInterestCents: profile.deductions.preferences.mortgageInterestCents,
          stateLocalTaxesCents: profile.deductions.preferences.stateLocalTaxesCents,
          propertyTaxesCents: profile.deductions.preferences.propertyTaxesCents,
          charitableCashCents: profile.deductions.preferences.charitableCashCents,
          charitableNoncashCents: profile.deductions.preferences.charitableNoncashCents,
          medicalExpensesCents: profile.deductions.preferences.medicalExpensesCents,
          studentLoanInterestCents: profile.deductions.preferences.studentLoanInterestCents,
          educatorExpensesCents: profile.deductions.preferences.educatorExpensesCents,
          homeOfficeDeductionCents: profile.deductions.preferences.homeOfficeDeductionCents,
          vehicleDeductionCents: profile.deductions.preferences.vehicleDeductionCents,
          travelDeductionCents: profile.deductions.preferences.travelDeductionCents,
          equipmentDeductionCents: profile.deductions.preferences.equipmentDeductionCents,
          otherBusinessDeductionCents: profile.deductions.preferences.otherBusinessDeductionCents,
          expenseCategories: [...profile.deductions.preferences.expenseCategories],
          hasHsa: profile.deductions.preferences.hasHsa,
          hsaContributionCents: profile.deductions.preferences.hsaContributionCents,
          hasFsa: profile.deductions.preferences.hasFsa,
          fsaContributionCents: profile.deductions.preferences.fsaContributionCents,
        }
      : null,
    specialSituations: profile.specialSituations
      ? {
          id: profile.specialSituations.situation.id,
          hasForeignAccounts: profile.specialSituations.situation.hasForeignAccounts,
          hasFbarRequirement: profile.specialSituations.situation.hasFbarRequirement,
          hasFatcaRequirement: profile.specialSituations.situation.hasFatcaRequirement,
          isClergy: profile.specialSituations.situation.isClergy,
          isMilitary: profile.specialSituations.situation.isMilitary,
          isActiveDuty: profile.specialSituations.situation.isActiveDuty,
          militaryCombatZone: profile.specialSituations.situation.militaryCombatZone,
          isEducator: profile.specialSituations.situation.isEducator,
          isFirstResponder: profile.specialSituations.situation.isFirstResponder,
          hadHealthCoverageGap: profile.specialSituations.situation.hadHealthCoverageGap,
          receivedAdvancePtc: profile.specialSituations.situation.receivedAdvancePtc,
          hadStudentLoans: profile.specialSituations.situation.hadStudentLoans,
          hadEducationExpenses: profile.specialSituations.situation.hadEducationExpenses,
          adoptedChild: profile.specialSituations.situation.adoptedChild,
          receivedEip: profile.specialSituations.situation.receivedEip,
          isAmtLikely: profile.specialSituations.situation.isAmtLikely,
          exercisedIso: profile.specialSituations.situation.exercisedIso,
          hasNetOperatingLoss: profile.specialSituations.situation.hasNetOperatingLoss,
          nolCarryforwardCents: profile.specialSituations.situation.nolCarryforwardCents,
          hasEstimatedTaxPenaltyRisk: profile.specialSituations.situation.hasEstimatedTaxPenaltyRisk,
          hasHobbyIncome: profile.specialSituations.situation.hasHobbyIncome,
          hasGamblingIncome: profile.specialSituations.situation.hasGamblingIncome,
          hasAlimony: profile.specialSituations.situation.hasAlimony,
          alimonyPaidCents: profile.specialSituations.situation.alimonyPaidCents,
          alimonyReceivedCents: profile.specialSituations.situation.alimonyReceivedCents,
          divorceDateBefore2019: profile.specialSituations.situation.divorceDateBefore2019,
        }
      : null,
  };
}

/**
 * Normalizes owner-scoped profile facts for review while keeping amounts in
 * cents and preserving income classifications. It intentionally does not
 * create Phase 3–5 calculator inputs: the persisted profile lacks line-level
 * source records and the corresponding rule packages are not released.
 *
 * Identity, contact, payer, account, address, and freeform metadata fields are
 * omitted from this review envelope. Call only with a profile loaded through
 * the authenticated owner-scoped profile query.
 */
export function adaptPersistedFederalInputFacts(
  profile: TaxIntelligenceProfile,
): PersistedFederalInputAssessment {
  const facts = copyFederalInputFacts(profile);
  const unsafeCentPaths = findUnsafeCentFields(facts);
  const mismatchedIncomeYears = facts.incomeSources.filter(
    (source) => source.taxYearEarned !== null && source.taxYearEarned !== profile.taxYear,
  );
  const missingIncomeYears = facts.incomeSources.filter((source) => source.taxYearEarned === null);
  const missingIncomeCurrencies = facts.incomeSources.filter(
    (source) => typeof source.currency !== 'string' || source.currency.trim().length === 0,
  );
  const nonUsdIncomeSources = facts.incomeSources.filter(
    (source) => typeof source.currency === 'string'
      && source.currency.trim().length > 0
      && source.currency.trim().toUpperCase() !== 'USD',
  );
  const businessIds = new Set(facts.businesses.map((business) => business.id));
  const unlinkedBusinessIncome = facts.incomeSources.filter(
    (source) => source.businessProfileId !== null && !businessIds.has(source.businessProfileId),
  );
  const dataQualityBlockers = [
    ...(unsafeCentPaths.length > 0
      ? [`Persisted money values are not safe integer cents at: ${unsafeCentPaths.join(', ')}.`]
      : []),
    ...(mismatchedIncomeYears.length > 0
      ? [`${mismatchedIncomeYears.length} income record(s) explicitly name a tax year different from profile year ${profile.taxYear}.`]
      : []),
    ...(missingIncomeYears.length > 0
      ? [`${missingIncomeYears.length} income record(s) do not establish the tax year earned.`]
      : []),
    ...(missingIncomeCurrencies.length > 0
      ? [`${missingIncomeCurrencies.length} income record(s) do not establish a currency; dollar conversion and federal form treatment require review.`]
      : []),
    ...(nonUsdIncomeSources.length > 0
      ? [`${nonUsdIncomeSources.length} income record(s) use a currency other than USD and require an approved conversion policy.`]
      : []),
    ...(unlinkedBusinessIncome.length > 0
      ? [`${unlinkedBusinessIncome.length} income record(s) point to a business absent from the owner-scoped profile.`]
      : []),
    ...(!profile.personal
      ? ['Taxpayer personal facts are not established in this profile.']
      : getAgeAtTaxYearEnd(profile.personal.dateOfBirth, profile.taxYear) === null
        ? ['Taxpayer age on the last day of the tax year is missing or invalid.']
        : []),
    ...(!profile.filing ? ['Filing facts are not established in this profile.'] : []),
    ...profile.household.members.flatMap((member, index) =>
      getAgeAtTaxYearEnd(member.dateOfBirth, profile.taxYear) === null
        ? [`Household member ${index + 1} age is missing or invalid; age-dependent eligibility is unresolved.`]
        : [],
    ),
  ];

  const commonReleaseBlockers = [
    'The Phase 3–5 federal rule packages remain draft/blocked and have no released calculation status.',
    'Persisted profile values have no tax-document identifier, retained source snapshot, or line-level source reconciliation in this profile contract.',
  ];
  const phaseBlockers = {
    phase3ScheduleC: [
      ...commonReleaseBlockers,
      'Income-source classifications and totals do not by themselves reconcile Forms 1099-NEC, 1099-K, 1099-MISC, W-2 boxes, returns, allowances, or duplicate reports.',
      'Business profile records do not contain a complete Schedule C receipts, inventory/cost-of-goods-sold, expense, vehicle, home-office, and depreciation ledger.',
      'The profile does not load typed W-2 box records or prove recipient/employment attribution for a business-linked income record.',
    ],
    phase4Adjustments: [
      ...commonReleaseBlockers,
      'Schedule 1 adjustment facts lack form-level eligibility and source details, including IRA coverage/contribution facts, HSA monthly coverage and distribution facts, student-loan borrower/interest facts, and self-employed health/retirement plan limits.',
      'The persisted profile has no Schedule 1-A fact contract for the 2025 additional deductions or the corresponding eligibility/worksheet facts.',
      'Phase 4 requires released Schedule C net earnings and reconciled W-2/Form 8959 withholding inputs; neither is supplied by this profile object.',
    ],
    phase5ItemizedDeductions: [
      ...commonReleaseBlockers,
      'Deduction preferences are aggregate buckets; they do not establish payment year, taxpayer ownership, substantiation, allocation, statutory limit facts, or worksheet inputs for Schedule A.',
      'The persisted preferences cannot establish mortgage acquisition/debt limits, medical eligibility/reimbursements, charitable recipient/substantiation/carryover, casualty basis/reimbursement, or investment-interest elections and carryovers.',
      'Phase 5 depends on a released, complete Phase 4 AGI calculation and does not include all Schedule 1-A or downstream limitation facts.',
    ],
  } as const;

  const releaseBlockers = Array.from(
    new Set([
      ...phaseBlockers.phase3ScheduleC,
      ...phaseBlockers.phase4Adjustments,
      ...phaseBlockers.phase5ItemizedDeductions,
      ...dataQualityBlockers,
    ]),
  );

  return {
    contractVersion: 'persisted-federal-facts-v1',
    taxYear: profile.taxYear,
    facts,
    calculationStatus: 'needs_review',
    calculationPermitted: false,
    phaseBlockers,
    dataQualityBlockers,
    releaseBlockers,
  };
}
