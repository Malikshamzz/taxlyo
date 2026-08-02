import type { Json } from '@/types/database';
import type { ProfileModuleName, TaxIntelligenceProfile } from '@/types/profile.types';
import { onboardingDraftSchema, type OnboardingDraftData, type OnboardingFormRawData } from './schemas';

type JsonRecord = { [key: string]: Json | undefined };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pruneUndefined(value: unknown): Json | undefined {
  if (value === undefined) return undefined;

  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .map((item) => pruneUndefined(item))
      .filter((item): item is Json => item !== undefined);
  }

  if (isRecord(value)) {
    const output: JsonRecord = {};
    for (const [key, nestedValue] of Object.entries(value)) {
      const pruned = pruneUndefined(nestedValue);
      if (pruned !== undefined) output[key] = pruned;
    }
    return output;
  }

  return undefined;
}

function getPrimaryState(data: Partial<OnboardingFormRawData>) {
  const periods = data.state_residency?.periods ?? [];
  const primary = periods.find((period) => period?.isPrimary) ?? periods[0];
  return primary?.stateCode ?? null;
}

function getBusinessType(data: Partial<OnboardingFormRawData>) {
  return data.business?.businesses?.[0]?.entityType ?? null;
}

function getTotalIncomeCents(data: Partial<OnboardingFormRawData>) {
  return (data.income?.sources ?? []).reduce((total, source) => {
    const amount = Number(source?.amountCents ?? 0);
    return Number.isFinite(amount) ? total + amount : total;
  }, 0);
}

function getIncomeRange(totalIncomeCents: number) {
  const dollars = totalIncomeCents / 100;
  if (dollars <= 0) return null;
  if (dollars < 50_000) return 'under_50k';
  if (dollars < 100_000) return '50k_100k';
  if (dollars < 250_000) return '100k_250k';
  if (dollars < 500_000) return '250k_500k';
  return 'over_500k';
}

/**
 * The onboarding checkpoint and the normalized tax profile are deliberately
 * separate stores: the former supports resume/offline recovery, while the
 * latter is the only input accepted by the tax engines. Keep the safe planning
 * fields in one mapping so the two stores cannot drift field-by-field.
 *
 * Do not add SSNs, bank details, identity-protection PINs, or e-file
 * credentials here. Those are outside Taxlyo's planning scope and are
 * intentionally excluded from both profile_data and onboarding sync.
 */
export type OnboardingProfileModulePayloads = Partial<Record<ProfileModuleName, unknown>>;

export function buildOnboardingProfileModulePayloads(
  formData: Partial<OnboardingFormRawData> | Record<string, unknown>,
): OnboardingProfileModulePayloads {
  const data = formData as Partial<OnboardingFormRawData>;

  return {
    personal: data.personal ? {
      firstName: data.personal.firstName,
      lastName: data.personal.lastName,
      phone: data.personal.phone,
      email: data.personal.email,
      metadata: data.personal.metadata,
    } : undefined,
    filing: data.filing ? {
      filingStatus: data.filing.filingStatus,
      metadata: data.filing.metadata,
    } : undefined,
    state_residency: data.state_residency ? {
      periods: (data.state_residency.periods ?? []).map((period) => ({
        id: period?.id,
        stateCode: period?.stateCode,
        locality: period?.locality,
        residencyType: period?.residencyType,
        startDate: period?.startDate,
        endDate: period?.endDate,
        isDomicile: period?.isDomicile,
        isPrimary: period?.isPrimary,
        workedInState: period?.workedInState,
        incomeEarnedInStateCents: period?.incomeEarnedInStateCents,
        hasLocalIncomeTax: period?.hasLocalIncomeTax,
        localTaxJurisdiction: period?.localTaxJurisdiction,
        hasReciprocityAgreement: period?.hasReciprocityAgreement,
        reciprocityWithState: period?.reciprocityWithState,
        allocationPercent: period?.allocationPercent,
        sortOrder: period?.sortOrder,
        metadata: period?.metadata,
      })),
    } : undefined,
    income: data.income ? {
      sources: (data.income.sources ?? []).map((source) => ({
        id: source?.id,
        businessProfileId: source?.businessProfileId,
        incomeType: source?.incomeType,
        payerName: source?.payerName,
        amountCents: source?.amountCents,
        federalTaxWithheldCents: source?.federalTaxWithheldCents,
        stateTaxWithheldCents: source?.stateTaxWithheldCents,
        currency: source?.currency,
        stateCode: source?.stateCode,
        locality: source?.locality,
        isRecurring: source?.isRecurring,
        recurringFrequency: source?.recurringFrequency,
        taxYearEarned: source?.taxYearEarned,
        description: source?.description,
        dataSource: source?.dataSource,
        confidenceScore: source?.confidenceScore,
        sortOrder: source?.sortOrder,
        metadata: source?.metadata,
      })),
    } : undefined,
    business: data.business ? {
      businesses: (data.business.businesses ?? []).map((business) => ({
        id: business?.id,
        businessName: business?.businessName,
        entityType: business?.entityType,
        taxClassification: business?.taxClassification,
        industry: business?.industry,
        occupation: business?.occupation,
        naicsCode: business?.naicsCode,
        businessActivity: business?.businessActivity,
        isCreator: business?.isCreator,
        isAgency: business?.isAgency,
        isRealtor: business?.isRealtor,
        isTrucker: business?.isTrucker,
        isFarmer: business?.isFarmer,
        isFisherman: business?.isFisherman,
        isAirbnbHost: business?.isAirbnbHost,
        stateOfFormation: business?.stateOfFormation,
        startDate: business?.startDate,
        endDate: business?.endDate,
        usesHomeOffice: business?.usesHomeOffice,
        homeOfficeSqft: business?.homeOfficeSqft,
        homeTotalSqft: business?.homeTotalSqft,
        accountingMethod: business?.accountingMethod,
        hasEmployees: business?.hasEmployees,
        has1099Contractors: business?.has1099Contractors,
        sortOrder: business?.sortOrder,
        metadata: business?.metadata,
      })),
    } : undefined,
    assets: data.assets ? {
      assets: (data.assets.assets ?? []).map((asset) => ({
        id: asset?.id,
        assetType: asset?.assetType,
        description: asset?.description,
        acquisitionDate: asset?.acquisitionDate,
        acquisitionCostCents: asset?.acquisitionCostCents,
        currentValueCents: asset?.currentValueCents,
        addressLine1: asset?.addressLine1,
        addressLine2: asset?.addressLine2,
        city: asset?.city,
        stateCode: asset?.stateCode,
        zipCode: asset?.zipCode,
        vehicleYear: asset?.vehicleYear,
        vehicleMake: asset?.vehicleMake,
        vehicleModel: asset?.vehicleModel,
        businessUsePercentage: asset?.businessUsePercentage,
        totalMilesDriven: asset?.totalMilesDriven,
        businessMilesDriven: asset?.businessMilesDriven,
        isDepreciable: asset?.isDepreciable,
        depreciationMethod: asset?.depreciationMethod,
        usefulLifeYears: asset?.usefulLifeYears,
        accumulatedDepreciationCents: asset?.accumulatedDepreciationCents,
        sortOrder: asset?.sortOrder,
        metadata: asset?.metadata,
      })),
    } : undefined,
    investments: data.investments ? {
      accounts: (data.investments.accounts ?? []).map((account) => ({
        id: account?.id,
        accountType: account?.accountType,
        institutionName: account?.institutionName,
        accountNickname: account?.accountNickname,
        accountLast4: account?.accountLast4,
        balanceCents: account?.balanceCents,
        costBasisCents: account?.costBasisCents,
        annualContributionCents: account?.annualContributionCents,
        employerMatchCents: account?.employerMatchCents,
        catchUpContributionCents: account?.catchUpContributionCents,
        contributionType: account?.contributionType,
        distributionAmountCents: account?.distributionAmountCents,
        isEarlyDistribution: account?.isEarlyDistribution,
        isRothConversion: account?.isRothConversion,
        realizedGainsCents: account?.realizedGainsCents,
        realizedLossesCents: account?.realizedLossesCents,
        hasWashSales: account?.hasWashSales,
        currency: account?.currency,
        sortOrder: account?.sortOrder,
        metadata: account?.metadata,
      })),
    } : undefined,
    rentals: data.rentals ? {
      properties: (data.rentals.properties ?? []).map((property) => ({
        id: property?.id,
        assetRecordId: property?.assetRecordId,
        propertyType: property?.propertyType,
        addressLine1: property?.addressLine1,
        addressLine2: property?.addressLine2,
        city: property?.city,
        stateCode: property?.stateCode,
        zipCode: property?.zipCode,
        grossRentalIncomeCents: property?.grossRentalIncomeCents,
        mortgageInterestCents: property?.mortgageInterestCents,
        propertyTaxCents: property?.propertyTaxCents,
        insuranceCents: property?.insuranceCents,
        repairsMaintenanceCents: property?.repairsMaintenanceCents,
        hoaFeesCents: property?.hoaFeesCents,
        managementFeesCents: property?.managementFeesCents,
        utilitiesCents: property?.utilitiesCents,
        otherExpensesCents: property?.otherExpensesCents,
        acquisitionDate: property?.acquisitionDate,
        acquisitionCostCents: property?.acquisitionCostCents,
        landValueCents: property?.landValueCents,
        depreciationStartDate: property?.depreciationStartDate,
        accumulatedDepreciationCents: property?.accumulatedDepreciationCents,
        personalUseDays: property?.personalUseDays,
        rentalDays: property?.rentalDays,
        isActive: property?.isActive,
        sortOrder: property?.sortOrder,
        metadata: property?.metadata,
      })),
    } : undefined,
    deductions: data.deductions ? {
      preferences: {
        deductionMethodPreference: data.deductions.preferences?.deductionMethodPreference,
        mortgageInterestCents: data.deductions.preferences?.mortgageInterestCents,
        stateLocalTaxesCents: data.deductions.preferences?.stateLocalTaxesCents,
        propertyTaxesCents: data.deductions.preferences?.propertyTaxesCents,
        charitableCashCents: data.deductions.preferences?.charitableCashCents,
        charitableNoncashCents: data.deductions.preferences?.charitableNoncashCents,
        medicalExpensesCents: data.deductions.preferences?.medicalExpensesCents,
        studentLoanInterestCents: data.deductions.preferences?.studentLoanInterestCents,
        educatorExpensesCents: data.deductions.preferences?.educatorExpensesCents,
        homeOfficeDeductionCents: data.deductions.preferences?.homeOfficeDeductionCents,
        vehicleDeductionCents: data.deductions.preferences?.vehicleDeductionCents,
        travelDeductionCents: data.deductions.preferences?.travelDeductionCents,
        equipmentDeductionCents: data.deductions.preferences?.equipmentDeductionCents,
        otherBusinessDeductionCents: data.deductions.preferences?.otherBusinessDeductionCents,
        expenseCategories: data.deductions.preferences?.expenseCategories,
        hasHsa: data.deductions.preferences?.hasHsa,
        hsaContributionCents: data.deductions.preferences?.hsaContributionCents,
        hasFsa: data.deductions.preferences?.hasFsa,
        fsaContributionCents: data.deductions.preferences?.fsaContributionCents,
        metadata: data.deductions.preferences?.metadata,
      },
    } : undefined,
  };
}

/**
 * Keeps onboarding aligned with the product's planning scope. Filing identity,
 * submission credentials, and bank details are intentionally excluded even if
 * an older browser cache still contains them.
 */
export function buildOnboardingProfilePatch(
  formData: Partial<OnboardingFormRawData> | Record<string, unknown>,
): Json {
  const data = formData as Partial<OnboardingFormRawData>;
  const totalIncomeCents = getTotalIncomeCents(data);
  const primaryState = getPrimaryState(data);
  const businessType = getBusinessType(data);
  const modules = buildOnboardingProfileModulePayloads(data);

  const patch = {
    source: 'onboarding',
    taxYear: data.taxYear ?? 2026,
    personal: modules.personal ?? null,
    filing: modules.filing ?? null,
    state_residency: modules.state_residency ?? { periods: [] },
    income: modules.income ?? { sources: [] },
    business: modules.business ?? { businesses: [] },
    assets: modules.assets ?? { assets: [] },
    investments: modules.investments ?? { accounts: [] },
    rentals: modules.rentals ?? { properties: [] },
    deductions: modules.deductions ?? null,
    summary: {
      primaryState,
      businessType,
      filingStatus: data.filing?.filingStatus ?? null,
      totalIncomeCents,
      incomeRange: getIncomeRange(totalIncomeCents),
      lastSyncedAt: new Date().toISOString(),
    },
  };

  return (pruneUndefined(patch) ?? {}) as Json;
}

/**
 * Editing an already-completed profile must hydrate the wizard from the
 * normalized calculation contract, not from a potentially stale browser
 * cache or a presentation-only profile summary. Sensitive filing credentials
 * are intentionally omitted from the browser-editable planning flow.
 */
export function buildOnboardingEditDraft(profile: TaxIntelligenceProfile): OnboardingDraftData {
  const personal = profile.personal;
  const filing = profile.filing;

  const omitPersistedFields = <T extends object, K extends keyof T>(
    value: T,
    keys: readonly K[],
  ): Omit<T, K> => {
    const sanitized = { ...value } as Record<PropertyKey, unknown>;
    for (const key of keys) delete sanitized[key];
    return sanitized as Omit<T, K>;
  };

  return onboardingDraftSchema.parse({
    taxYear: profile.taxYear,
    personal: personal ? {
      firstName: personal.firstName,
      middleName: personal.middleName,
      lastName: personal.lastName,
      suffix: personal.suffix,
      dateOfBirth: personal.dateOfBirth,
      phone: personal.phone,
      email: personal.email,
      isBlind: personal.isBlind,
      isDisabled: personal.isDisabled,
      isUsCitizen: personal.isUsCitizen,
      isResidentAlien: personal.isResidentAlien,
      hasItin: personal.hasItin,
      metadata: personal.metadata,
    } : null,
    filing: filing ? {
      filingStatus: filing.filingStatus,
      efileConsent: filing.efileConsent,
      metadata: filing.metadata,
    } : null,
    household: {
      members: profile.household.members.map((member) => omitPersistedFields(member, ['ssnLast4', 'taxProfileId', 'createdAt', 'updatedAt'])),
    },
    income: {
      sources: profile.income.sources.map((source) => omitPersistedFields(source, ['taxProfileId', 'createdAt', 'updatedAt'])),
    },
    business: {
      businesses: profile.business.businesses.map((business) => omitPersistedFields(business, ['einLast4', 'taxProfileId', 'createdAt', 'updatedAt'])),
    },
    assets: {
      assets: profile.assets.assets.map((asset) => omitPersistedFields(asset, ['taxProfileId', 'createdAt', 'updatedAt'])),
    },
    investments: {
      accounts: profile.investments.accounts.map((account) => omitPersistedFields(account, ['accountLast4', 'taxProfileId', 'createdAt', 'updatedAt'])),
    },
    rentals: {
      properties: profile.rentals.properties.map((property) => omitPersistedFields(property, ['taxProfileId', 'createdAt', 'updatedAt'])),
    },
    state_residency: {
      periods: profile.stateResidency.periods.map((period) => omitPersistedFields(period, ['taxProfileId', 'createdAt', 'updatedAt'])),
    },
    deductions: profile.deductions ? {
      preferences: omitPersistedFields(profile.deductions.preferences, ['taxProfileId', 'createdAt', 'updatedAt']),
    } : null,
    special_situations: profile.specialSituations ? {
      situation: omitPersistedFields(profile.specialSituations.situation, ['taxProfileId', 'createdAt', 'updatedAt']),
    } : null,
  });
}
