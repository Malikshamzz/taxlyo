import { DeductionInput } from '../schemas/deduction-schema';
import { TaxSimulation } from '../models/simulation';

export interface TaxRule {
  id: string;
  name: string;
  description: string;
  evaluate(simulation: TaxSimulation): TaxRuleEvaluationResult;
}

export interface TaxRuleEvaluationResult {
  ruleId: string;
  passed: boolean;
  message: string;
  estimatedTaxSavings?: number;
}

export class HomeOfficeRule implements TaxRule {
  public readonly id = 'RULE-001';
  public readonly name = 'Home Office Deduction Eligibility';
  public readonly description = 'Checks if user qualifies for the simplified home office deduction ($5 per sq ft up to 300 sq ft).';

  public evaluate(simulation: TaxSimulation): TaxRuleEvaluationResult {
    const hasHomeOfficeExpense = simulation.deductions.some(d => d.category === 'home_office');
    const isSelfEmployed = ['sole_proprietorship', 'llc', 'partnership', 's_corp'].includes(simulation.businessType);

    if (hasHomeOfficeExpense && isSelfEmployed) {
      const deductionAmount = simulation.getDeductionsByCategory('home_office');
      return {
        ruleId: this.id,
        passed: true,
        message: `Eligible for home office deduction. Total claimed: $${deductionAmount}.`,
        estimatedTaxSavings: Number((deductionAmount * 0.15).toFixed(2)) // Estimated marginal tax saving rate
      };
    }

    return {
      ruleId: this.id,
      passed: false,
      message: 'To claim the home office deduction, you must have self-employment income and a dedicated workspace used exclusively for business purposes.'
    };
  }
}

export class QbiEligibilityRule implements TaxRule {
  public readonly id = 'RULE-002';
  public readonly name = 'QBI Deduction Eligibility';
  public readonly description = 'Checks if business qualifies for Section 199A QBI deduction.';

  public evaluate(simulation: TaxSimulation): TaxRuleEvaluationResult {
    const isEligibleEntity = ['sole_proprietorship', 'llc', 'partnership', 's_corp'].includes(simulation.businessType);
    const grossIncome = simulation.getTotalGrossIncome();

    if (isEligibleEntity && grossIncome > 0) {
      return {
        ruleId: this.id,
        passed: true,
        message: 'Qualified for Section 199A QBI deduction. 20% of net business income may be excluded from federal income tax.',
        estimatedTaxSavings: Number((grossIncome * 0.20 * 0.15).toFixed(2))
      };
    }

    return {
      ruleId: this.id,
      passed: false,
      message: 'C-Corporations and individuals with zero business income are not eligible for the QBI deduction.'
    };
  }
}

export const ACTIVE_TAX_RULES: TaxRule[] = [
  new HomeOfficeRule(),
  new QbiEligibilityRule()
];
