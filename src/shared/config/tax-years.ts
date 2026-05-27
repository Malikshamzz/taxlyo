import type { RuleDataAvailability, TaxYear } from '../types/domain';

export interface TaxYearConfig {
  year: TaxYear;
  isDefault: boolean;
  acceptsProfiles: boolean;
  federalRuleData: RuleDataAvailability;
  stateRuleData: RuleDataAvailability;
  dataNamespace: string;
  notes: string;
}

export const SUPPORTED_TAX_YEARS = [2024, 2025, 2026] as const satisfies readonly TaxYear[];
export const DEFAULT_TAX_YEAR = 2026 satisfies TaxYear;

export const TAX_YEAR_CONFIGS = {
  2024: {
    year: 2024,
    isDefault: false,
    acceptsProfiles: true,
    federalRuleData: 'not_loaded',
    stateRuleData: 'not_loaded',
    dataNamespace: '@/data/tax/2024',
    notes: 'Architecture-ready. Calculation data must be loaded before enabling filings or simulations.',
  },
  2025: {
    year: 2025,
    isDefault: false,
    acceptsProfiles: true,
    federalRuleData: 'not_loaded',
    stateRuleData: 'not_loaded',
    dataNamespace: '@/data/tax/2025',
    notes: 'Architecture-ready. Calculation data must be loaded before enabling filings or simulations.',
  },
  2026: {
    year: 2026,
    isDefault: true,
    acceptsProfiles: true,
    federalRuleData: 'partial',
    stateRuleData: 'partial',
    dataNamespace: '@/data/tax/2026',
    notes: 'Current app calculation year. Existing state data covers a limited set of states.',
  },
} as const satisfies Record<TaxYear, TaxYearConfig>;

export function isSupportedTaxYear(year: number): year is TaxYear {
  return SUPPORTED_TAX_YEARS.includes(year as TaxYear);
}

export function getTaxYearConfig(year: TaxYear): TaxYearConfig {
  return TAX_YEAR_CONFIGS[year];
}

export function hasLoadedCalculationRules(year: TaxYear): boolean {
  const config = getTaxYearConfig(year);
  return config.federalRuleData === 'loaded' && config.stateRuleData === 'loaded';
}
