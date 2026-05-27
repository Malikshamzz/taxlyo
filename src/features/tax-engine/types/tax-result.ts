export interface FederalTaxResult {
  taxableIncome: number;
  grossTax: number;
  effectiveRate: number;
  marginalRate: number;
  bracketsApplied: {
    rate: number;
    taxableAmountInBracket: number;
    taxCharged: number;
  }[];
}

export interface StateTaxResult {
  stateCode: string;
  taxableIncome: number;
  grossTax: number;
  effectiveRate: number;
  marginalRate: number;
  bracketsApplied: {
    rate: number;
    taxableAmountInBracket: number;
    taxCharged: number;
  }[];
  stateIncomeTax?: number;
  localIncomeTax?: number;
  payrollTax?: number;
  capitalGainsTax?: number;
  creditsApplied?: number;
  allocationPercent?: number;
  warnings?: string[];
}

export interface SelfEmploymentTaxResult {
  netEarnings: number;
  taxableEarnings: number;
  socialSecurityTax: number;
  medicareTax: number;
  additionalMedicareTax: number;
  totalSelfEmploymentTax: number;
  deductiblePortion: number; // 50% of SE tax, deductible on Form 1040 Schedule 1
  socialSecurityWageBase?: number;
  additionalMedicareTaxableEarnings?: number;
  deductibleSocialSecurityAndMedicareTax?: number;
}

export interface TaxCalculationResult {
  grossIncome: number;
  totalDeductions: number;
  taxableIncome: number;
  federalTax: FederalTaxResult;
  stateTax: StateTaxResult;
  selfEmploymentTax: SelfEmploymentTaxResult;
  totalTaxLiability: number;
  effectiveTaxRate: number;
  netAfterTaxIncome: number;
}
