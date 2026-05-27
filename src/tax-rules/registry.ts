import type { TaxRuleSetDescriptor } from './types';
import { FEDERAL_TAX_RULES_BY_YEAR, SUPPORTED_FEDERAL_TAX_YEARS } from '@/data/tax';

export const FEDERAL_TAX_RULE_REGISTRY: TaxRuleSetDescriptor[] = SUPPORTED_FEDERAL_TAX_YEARS.map((taxYear) => ({
    manifest: {
      id: `federal-income-tax-${taxYear}`,
      layer: 'tax-rule-engine',
      taxYear,
      jurisdiction: { country: 'US' },
      availability: 'loaded',
      sourceCount: FEDERAL_TAX_RULES_BY_YEAR[taxYear].sources.length,
      modulePath: `@/data/tax/${taxYear}/federal`,
    },
    sources: FEDERAL_TAX_RULES_BY_YEAR[taxYear].sources.map((source) => ({
      ...source,
      jurisdiction: { country: 'US' },
    })),
  }));

export function getFederalTaxRuleDescriptor(id: string): TaxRuleSetDescriptor | undefined {
  return FEDERAL_TAX_RULE_REGISTRY.find((ruleSet) => ruleSet.manifest.id === id);
}
