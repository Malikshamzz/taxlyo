import { calculateFederalIncomeTax } from '../federal';
import { calculateStateIncomeTax } from '../state';
import { calculateSelfEmploymentTax } from '../self-employment';
import { FilingStatus } from '../../constants/federal-brackets';

export interface ScenarioComparisonItem {
  entityType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp';
  displayName: string;
  grossIncome: number;
  businessExpenses: number;
  w2Salary: number;
  selfEmploymentTax: number;
  federalIncomeTax: number;
  stateIncomeTax: number;
  corporateTax: number;
  totalTax: number;
  effectiveRate: number;
  netIncome: number;
  savingsVsSoleProp: number;
  isRecommended: boolean;
}

/**
 * Compares tax liabilities across business entity structures (Sole Prop vs. LLC vs. S-Corp vs. C-Corp).
 */
export function runScenarioComparison(
  grossIncome: number,
  businessExpenses: number,
  filingStatus: FilingStatus,
  stateCode: string
): ScenarioComparisonItem[] {
  const netBusinessIncome = Math.max(0, grossIncome - businessExpenses);

  const entities: ('sole_proprietorship' | 'llc' | 's_corp' | 'c_corp')[] = [
    'sole_proprietorship',
    'llc',
    's_corp',
    'c_corp'
  ];

  // 1. Compute Sole Prop Baseline
  const solePropResult = computeEntityTax({
    entityType: 'sole_proprietorship',
    grossIncome,
    businessExpenses,
    filingStatus,
    stateCode
  });

  const results: ScenarioComparisonItem[] = entities.map(entity => {
    const res = computeEntityTax({
      entityType: entity,
      grossIncome,
      businessExpenses,
      filingStatus,
      stateCode
    });

    const savingsVsSoleProp = Number((solePropResult.totalTax - res.totalTax).toFixed(2));

    let displayName = 'Sole Proprietorship';
    if (entity === 'llc') displayName = 'Single-Member LLC';
    if (entity === 's_corp') displayName = 'S-Corporation (60/40 Split)';
    if (entity === 'c_corp') displayName = 'C-Corporation';

    return {
      entityType: entity,
      displayName,
      grossIncome: res.grossIncome,
      businessExpenses: res.businessExpenses,
      w2Salary: res.w2Salary,
      selfEmploymentTax: res.selfEmploymentTax,
      federalIncomeTax: res.federalIncomeTax,
      stateIncomeTax: res.stateIncomeTax,
      corporateTax: res.corporateTax,
      totalTax: res.totalTax,
      effectiveRate: res.effectiveRate,
      netIncome: res.netIncome,
      savingsVsSoleProp,
      isRecommended: false
    };
  });

  // Recommends S-Corp if net business income is > $80,000 and it offers positive savings
  let recommendedEntity: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' = 'sole_proprietorship';
  if (netBusinessIncome > 80000) {
    const sCorp = results.find(r => r.entityType === 's_corp');
    if (sCorp && sCorp.savingsVsSoleProp > 1500) {
      recommendedEntity = 's_corp';
    } else {
      recommendedEntity = 'llc';
    }
  } else if (netBusinessIncome > 20000) {
    recommendedEntity = 'llc';
  }

  results.forEach(r => {
    if (r.entityType === recommendedEntity) {
      r.isRecommended = true;
    }
  });

  return results;
}

function computeEntityTax(props: {
  entityType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp';
  grossIncome: number;
  businessExpenses: number;
  filingStatus: FilingStatus;
  stateCode: string;
}): {
  grossIncome: number;
  businessExpenses: number;
  w2Salary: number;
  selfEmploymentTax: number;
  federalIncomeTax: number;
  stateIncomeTax: number;
  corporateTax: number;
  totalTax: number;
  effectiveRate: number;
  netIncome: number;
} {
  const { entityType, grossIncome, businessExpenses, filingStatus, stateCode } = props;
  const netBusinessIncome = Math.max(0, grossIncome - businessExpenses);

  let w2Salary = 0;
  let selfEmploymentTax = 0;
  let corporateTax = 0;
  let taxableIncome = 0;

  if (entityType === 'sole_proprietorship' || entityType === 'llc') {
    // 100% net business income subject to self-employment tax
    const se = calculateSelfEmploymentTax(netBusinessIncome, filingStatus);
    selfEmploymentTax = se.totalSelfEmploymentTax;
    // Taxable income is net business income minus half of self-employment tax and standard deduction
    taxableIncome = Math.max(0, netBusinessIncome - se.deductiblePortion);
  } else if (entityType === 's_corp') {
    // 60% reasonable salary, 40% distributions
    w2Salary = Number((netBusinessIncome * 0.60).toFixed(2));
    const distributions = Number((netBusinessIncome * 0.40).toFixed(2));
    
    // Self-employment tax applies only to the W-2 salary portion (as standard payroll FICA/Medicare)
    const se = calculateSelfEmploymentTax(w2Salary, filingStatus);
    selfEmploymentTax = se.totalSelfEmploymentTax;

    // S-Corp flows through. The individual pays tax on W2 salary + distributions
    taxableIncome = Math.max(0, w2Salary + distributions - se.deductiblePortion);
  } else if (entityType === 'c_corp') {
    // C-Corp pays flat 21% federal corporate tax on corporate net profit
    corporateTax = Number((netBusinessIncome * 0.21).toFixed(2));

    // Assume all remaining earnings are paid as dividends
    const dividends = Math.max(0, netBusinessIncome - corporateTax);
    // Dividends are taxed at individual federal dividend rates (approx flat 15% for simplicity)
    const federalDividendTax = Number((dividends * 0.15).toFixed(2));

    // Combine liabilities
    const totalTax = Number((corporateTax + federalDividendTax).toFixed(2));
    const effectiveRate = grossIncome > 0 ? Number((totalTax / grossIncome).toFixed(4)) : 0;
    const netIncome = Number((grossIncome - businessExpenses - totalTax).toFixed(2));

    return {
      grossIncome,
      businessExpenses,
      w2Salary: 0,
      selfEmploymentTax: 0,
      federalIncomeTax: federalDividendTax,
      stateIncomeTax: 0,
      corporateTax,
      totalTax,
      effectiveRate,
      netIncome
    };
  }

  // Calculate individual federal and state taxes
  const fedResult = calculateFederalIncomeTax(taxableIncome, filingStatus);
  const stateResult = calculateStateIncomeTax(taxableIncome, stateCode, filingStatus);

  const totalTax = Number((fedResult.grossTax + stateResult.grossTax + selfEmploymentTax + corporateTax).toFixed(2));
  const effectiveRate = grossIncome > 0 ? Number((totalTax / grossIncome).toFixed(4)) : 0;
  const netIncome = Number((grossIncome - businessExpenses - totalTax).toFixed(2));

  return {
    grossIncome,
    businessExpenses,
    w2Salary,
    selfEmploymentTax,
    federalIncomeTax: fedResult.grossTax,
    stateIncomeTax: stateResult.grossTax,
    corporateTax,
    totalTax,
    effectiveRate,
    netIncome
  };
}
