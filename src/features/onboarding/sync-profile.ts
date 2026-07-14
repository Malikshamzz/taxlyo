import type { Json } from '@/types/database';
import type { OnboardingFormRawData } from './schemas';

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

  const patch = {
    source: 'onboarding',
    taxYear: data.taxYear ?? 2026,
    personal: data.personal ? {
      firstName: data.personal.firstName,
      lastName: data.personal.lastName,
      phone: data.personal.phone,
      email: data.personal.email,
    } : null,
    filing: data.filing ? {
      // This value is needed by the calculator; this is not an e-file setting.
      filingStatus: data.filing.filingStatus,
    } : null,
    state_residency: {
      periods: (data.state_residency?.periods ?? []).map((period) => ({
        stateCode: period?.stateCode,
        residencyType: period?.residencyType,
        isPrimary: period?.isPrimary,
        workedInState: period?.workedInState,
      })),
    },
    income: {
      sources: (data.income?.sources ?? []).map((source) => ({
        incomeType: source?.incomeType,
        payerName: source?.payerName,
        amountCents: source?.amountCents,
        stateCode: source?.stateCode,
        isRecurring: source?.isRecurring,
        recurringFrequency: source?.recurringFrequency,
      })),
    },
    business: {
      businesses: (data.business?.businesses ?? []).map((business) => ({
        businessName: business?.businessName,
        entityType: business?.entityType,
        industry: business?.industry,
        occupation: business?.occupation,
        stateOfFormation: business?.stateOfFormation,
        usesHomeOffice: business?.usesHomeOffice,
      })),
    },
    assets: {
      assets: (data.assets?.assets ?? []).map((asset) => ({
        assetType: asset?.assetType,
        description: asset?.description,
        acquisitionCostCents: asset?.acquisitionCostCents,
        currentValueCents: asset?.currentValueCents,
        businessUsePercentage: asset?.businessUsePercentage,
        isDepreciable: asset?.isDepreciable,
      })),
    },
    investments: {
      accounts: (data.investments?.accounts ?? []).map((account) => ({
        accountType: account?.accountType,
        balanceCents: account?.balanceCents,
        annualContributionCents: account?.annualContributionCents,
        employerMatchCents: account?.employerMatchCents,
      })),
    },
    rentals: {
      properties: (data.rentals?.properties ?? []).map((property) => ({
        propertyType: property?.propertyType,
        stateCode: property?.stateCode,
        grossRentalIncomeCents: property?.grossRentalIncomeCents,
        mortgageInterestCents: property?.mortgageInterestCents,
        propertyTaxCents: property?.propertyTaxCents,
        insuranceCents: property?.insuranceCents,
        repairsMaintenanceCents: property?.repairsMaintenanceCents,
        managementFeesCents: property?.managementFeesCents,
        utilitiesCents: property?.utilitiesCents,
        otherExpensesCents: property?.otherExpensesCents,
      })),
    },
    deductions: data.deductions ? {
      preferences: {
        deductionMethodPreference: data.deductions.preferences?.deductionMethodPreference,
        homeOfficeDeductionCents: data.deductions.preferences?.homeOfficeDeductionCents,
        vehicleDeductionCents: data.deductions.preferences?.vehicleDeductionCents,
        travelDeductionCents: data.deductions.preferences?.travelDeductionCents,
        equipmentDeductionCents: data.deductions.preferences?.equipmentDeductionCents,
        otherBusinessDeductionCents: data.deductions.preferences?.otherBusinessDeductionCents,
        expenseCategories: data.deductions.preferences?.expenseCategories,
        hasHsa: data.deductions.preferences?.hasHsa,
        hsaContributionCents: data.deductions.preferences?.hsaContributionCents,
      },
    } : null,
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
