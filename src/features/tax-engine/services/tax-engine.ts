import { TaxSimulation } from '../models/simulation';
import { TaxCalculationResult } from '../types/tax-result';
import { calculateSelfEmploymentTax } from '../calculators/self-employment';
import { calculateDeductions, isBusinessDeductionCategory } from '../calculators/deductions';
import { calculateFederalIncomeTax } from '../calculators/federal';
import { calculateStateIncomeTax } from '../calculators/state';

function money(value: number): number {
  return Number((value + Number.EPSILON).toFixed(2));
}

export class TaxEngineService {
  /**
   * Orchestrates and runs full tax calculations for a given TaxSimulation.
   */
  public static calculate(simulation: TaxSimulation): TaxCalculationResult {
    const grossIncome = simulation.getTotalGrossIncome();
    const claimedDeductions = simulation.deductions;
    const w2Income = simulation.getIncomeBySourceType('w2');
    const selfEmploymentGrossIncome =
      simulation.getIncomeBySourceType('1099_misc') +
      simulation.getIncomeBySourceType('1099_nec') +
      simulation.getIncomeBySourceType('other');
    const nonBusinessIncome = Math.max(0, grossIncome - selfEmploymentGrossIncome);
    const businessExpenseDeductions = claimedDeductions
      .filter((deduction) => isBusinessDeductionCategory(deduction.category))
      .reduce((sum, deduction) => sum + deduction.amount, 0);
    const netBusinessProfit = Math.max(0, selfEmploymentGrossIncome - businessExpenseDeductions);

    // 1. Calculate self-employment tax
    let netSeIncome = 0;
    let ownerW2Salary = 0;
    let qualifiedBusinessIncome = 0;
    let personalOrdinaryIncome = nonBusinessIncome + netBusinessProfit;

    if (
      simulation.businessType === 'sole_proprietorship' ||
      simulation.businessType === 'llc' ||
      simulation.businessType === 'partnership' ||
      simulation.businessType === 'other'
    ) {
      netSeIncome = netBusinessProfit;
      qualifiedBusinessIncome = netBusinessProfit;
    } else if (simulation.businessType === 's_corp') {
      ownerW2Salary = money(netBusinessProfit * 0.60);
      qualifiedBusinessIncome = Math.max(0, netBusinessProfit - ownerW2Salary);
      netSeIncome = 0;
      personalOrdinaryIncome = nonBusinessIncome + ownerW2Salary + qualifiedBusinessIncome;
    } else if (simulation.businessType === 'c_corp') {
      ownerW2Salary = money(netBusinessProfit * 0.60);
      qualifiedBusinessIncome = 0;
      netSeIncome = 0;
      personalOrdinaryIncome = nonBusinessIncome + ownerW2Salary;
    }

    const selfEmploymentTax = calculateSelfEmploymentTax(netSeIncome, simulation.filingStatus, {
      taxYear: simulation.taxYear,
      w2SocialSecurityWages: w2Income + ownerW2Salary,
      w2MedicareWages: w2Income + ownerW2Salary,
    });

    // 2. Calculate deductions (includes standard vs itemized decision and QBI)
    const agiBeforeDeductions = Math.max(0, personalOrdinaryIncome - selfEmploymentTax.deductiblePortion);
    const deductionsResult = calculateDeductions({
      taxYear: simulation.taxYear,
      filingStatus: simulation.filingStatus,
      businessType: simulation.businessType,
      claimedDeductions,
      netSelfEmploymentIncome: netSeIncome,
      qualifiedBusinessIncome,
      seTaxDeductiblePortion: selfEmploymentTax.deductiblePortion,
      agiBeforeDeduction: agiBeforeDeductions
    });

    const totalDeductions = deductionsResult.totalDeductionsValue;

    // 3. Compute taxable income
    const taxableIncome = Math.max(0, agiBeforeDeductions - totalDeductions);

    // 4. Calculate federal & state progressive income taxes
    const federalResult = calculateFederalIncomeTax(taxableIncome, simulation.filingStatus, simulation.taxYear);
    const stateResult = calculateStateIncomeTax(taxableIncome, simulation.state, simulation.filingStatus, {
      taxYear: simulation.taxYear,
    });

    const totalTaxLiability = Number(
      (federalResult.grossTax + stateResult.grossTax + selfEmploymentTax.totalSelfEmploymentTax).toFixed(2)
    );

    const effectiveTaxRate = personalOrdinaryIncome > 0
      ? Number((totalTaxLiability / personalOrdinaryIncome).toFixed(4))
      : 0;
    const netAfterTaxIncome = money(personalOrdinaryIncome - totalTaxLiability);

    return {
      grossIncome,
      totalDeductions,
      taxableIncome,
      federalTax: federalResult,
      stateTax: stateResult,
      selfEmploymentTax,
      totalTaxLiability,
      effectiveTaxRate,
      netAfterTaxIncome
    };
  }
}
