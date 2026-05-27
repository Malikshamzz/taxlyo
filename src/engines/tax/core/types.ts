import type { TaxProfileEntity } from '@/entities/tax-profile';
import type { RuleDataAvailability, TaxJurisdiction, TaxYear } from '@/shared/types/domain';

export type TaxEngineLayer =
  | 'calculation-engine'
  | 'tax-rule-engine'
  | 'state-rule-engine'
  | 'simulation-engine'
  | 'reporting-engine'
  | 'ai-insight-engine';

export interface TaxRuleSource {
  authority: 'IRS' | 'SSA' | 'STATE' | 'LOCAL' | 'TAX_FOUNDATION' | 'INTERNAL_POLICY';
  jurisdiction: TaxJurisdiction;
  title: string;
  url?: string;
  effectiveTaxYear: TaxYear;
  retrievedAt?: string;
}

export interface TaxRuleModuleManifest {
  id: string;
  layer: TaxEngineLayer;
  taxYear: TaxYear;
  jurisdiction: TaxJurisdiction;
  availability: RuleDataAvailability;
  sourceCount: number;
  modulePath: string;
}

export interface TaxCalculationRequest {
  profile: TaxProfileEntity;
  traceId: string;
  requestedAt: string;
}

export interface TaxCalculationExplanation {
  label: string;
  formula: string;
  sources: TaxRuleSource[];
}

export interface TaxCalculationResponse<TResult> {
  result: TResult;
  explanations: TaxCalculationExplanation[];
  warnings: string[];
  traceId: string;
}

export interface TaxEnginePort<TResult> {
  calculate(request: TaxCalculationRequest): TaxCalculationResponse<TResult>;
}
