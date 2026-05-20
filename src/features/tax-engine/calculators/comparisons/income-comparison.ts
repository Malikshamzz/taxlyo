import { calculateFederalIncomeTax } from '../federal';
import { calculateStateIncomeTax } from '../state';
import { calculateSelfEmploymentTax } from '../self-employment';
import { FilingStatus } from '../../constants/federal-brackets';

export interface IncomeComparisonTier {
  scenarioName: string;
  grossIncome: number;
  taxableIncome: number;
  federalTax: number;
  stateTax: number;
  selfEmploymentTax: number;
  totalTax: number;
  effectiveRate: number;
  netIncome: number;
  marginalRate: number;
}

/**
 * Projects tax liabilities across multiple income scaling levels (+0%, +25%, +50%, +100%)
 * to illustrate progressive rate scaling for tax optimization modeling.
 */
export function runIncomeComparison(
  baseGrossIncome: number,
  baseTaxableIncome: number,
  filingStatus: FilingStatus,
  stateCode: string
): IncomeComparisonTier[] {
  const multipliers = [
    { name: 'Current Income', factor: 1.0 },
    { name: 'Income +25%', factor: 1.25 },
    { name: 'Income +50%', factor: 1.50 },
    { name: 'Double Income (+100%)', factor: 2.0 }
  ];

  return multipliers.map(m => {
    const grossIncome = Number((baseGrossIncome * m.factor).toFixed(2));
    const taxableIncome = Number((baseTaxableIncome * m.factor).toFixed(2));

    const fedResult = calculateFederalIncomeTax(taxableIncome, filingStatus);
    const stateResult = calculateStateIncomeTax(taxableIncome, stateCode, filingStatus);
    
    // Assume proportional SE income
    const seResult = calculateSelfEmploymentTax(grossIncome, filingStatus);

    const totalTax = Number((fedResult.grossTax + stateResult.grossTax + seResult.totalSelfEmploymentTax).toFixed(2));
    const effectiveRate = grossIncome > 0 ? Number((totalTax / grossIncome).toFixed(4)) : 0;
    const netIncome = Number((grossIncome - totalTax).toFixed(2));

    return {
      scenarioName: m.name,
      grossIncome,
      taxableIncome,
      federalTax: fedResult.grossTax,
      stateTax: stateResult.grossTax,
      selfEmploymentTax: seResult.totalSelfEmploymentTax,
      totalTax,
      effectiveRate,
      netIncome,
      marginalRate: fedResult.marginalRate
    };
  });
}
