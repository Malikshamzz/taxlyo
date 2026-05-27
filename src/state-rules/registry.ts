import type { TaxRuleModuleManifest } from "@/engines/tax";
import { ALL_STATE_CODES } from "@/data/tax/2026/states/income-tax";

export const REGISTERED_STATE_RULE_MODULES: TaxRuleModuleManifest[] = ALL_STATE_CODES.map((stateCode) => ({
  id: `${stateCode.toLowerCase()}-income-tax-2026`,
  layer: "state-rule-engine",
  taxYear: 2026,
  jurisdiction: { country: "US", stateCode },
  availability: "partial",
  sourceCount: 2,
  modulePath: "@/data/tax/2026/states/income-tax",
}));

export function getRegisteredStateRuleDescriptor(stateCode: string, taxYear: number) {
  return REGISTERED_STATE_RULE_MODULES.find(
    (module) => module.jurisdiction.stateCode === stateCode.toUpperCase() && module.taxYear === taxYear,
  );
}
