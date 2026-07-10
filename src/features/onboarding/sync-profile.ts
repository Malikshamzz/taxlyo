import type { Json } from '@/types/database';
import type { OnboardingFormRawData } from './schemas';

type JsonRecord = { [key: string]: Json | undefined };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pruneUndefined(value: unknown): Json | undefined {
  if (value === undefined) {
    return undefined;
  }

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
      if (pruned !== undefined) {
        output[key] = pruned;
      }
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

export function buildOnboardingProfilePatch(
  formData: Partial<OnboardingFormRawData> | Record<string, unknown>,
): Json {
  const data = formData as Partial<OnboardingFormRawData>;
  const totalIncomeCents = getTotalIncomeCents(data);
  const primaryState = getPrimaryState(data);
  const businessType = getBusinessType(data);
  const filingStatus = data.filing?.filingStatus ?? null;

  const patch = {
    source: 'onboarding',
    taxYear: data.taxYear ?? 2026,
    personal: data.personal ?? null,
    filing: data.filing ?? null,
    household: data.household ?? { members: [] },
    state_residency: data.state_residency ?? { periods: [] },
    income: data.income ?? { sources: [] },
    business: data.business ?? { businesses: [] },
    assets: data.assets ?? { assets: [] },
    investments: data.investments ?? { accounts: [] },
    rentals: data.rentals ?? { properties: [] },
    deductions: data.deductions ?? null,
    special_situations: data.special_situations ?? null,
    summary: {
      primaryState,
      businessType,
      filingStatus,
      totalIncomeCents,
      incomeRange: getIncomeRange(totalIncomeCents),
      lastSyncedAt: new Date().toISOString(),
    },
  };

  return (pruneUndefined(patch) ?? {}) as Json;
}
