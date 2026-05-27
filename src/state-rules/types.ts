import type { TaxCalculationRequest, TaxCalculationResponse, TaxRuleModuleManifest } from '@/engines/tax';

export interface StateRuleResult {
  stateCode: string;
  taxableIncomeCents: number;
  stateIncomeTaxCents: number;
  localIncomeTaxCents: number;
  payrollTaxCents: number;
  creditsCents: number;
}

export interface StateRuleAdapter {
  manifest: TaxRuleModuleManifest;
  calculate(request: TaxCalculationRequest): TaxCalculationResponse<StateRuleResult>;
}
