import { TaxCalculationResult } from './tax-result';

export interface StateTaxComparisonItem {
  stateCode: string;
  totalTaxLiability: number;
  stateTaxLiability: number;
  effectiveTaxRate: number;
  netAfterTaxIncome: number;
  annualSavingsVsBase: number;
}

export interface EntityTaxComparisonItem {
  entityType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp';
  grossIncome: number;
  businessExpenses: number;
  selfEmploymentTax: number;
  federalIncomeTax: number;
  stateIncomeTax: number;
  corporateTax: number;
  totalTaxLiability: number;
  netAfterTaxIncome: number;
  effectiveTaxRate: number;
  savingsVsBase: number;
  isOptimal: boolean;
  recommendations: string[];
}

export interface ComparisonReportResult {
  baseState: string;
  baseEntityType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp';
  baseResult: TaxCalculationResult;
  stateComparisons: StateTaxComparisonItem[];
  entityComparisons: EntityTaxComparisonItem[];
  optimalStateCode: string;
  optimalEntityType: string;
  maxPotentialSavings: number;
  strategicInsight: string;
}
