import type { TaxRuleModuleManifest, TaxRuleSource } from '@/engines/tax';
import type { FilingStatus, TaxYear } from '@/shared/types/domain';

export interface FederalTaxRuleContext {
  taxYear: TaxYear;
  filingStatus: FilingStatus;
}

export interface TaxRuleSetDescriptor {
  manifest: TaxRuleModuleManifest;
  sources: TaxRuleSource[];
}
