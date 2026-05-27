import { TaxSimulation } from '../models/simulation';
import { TaxCalculationResult } from '../types/tax-result';
import { calculateSelfEmploymentTax } from '../calculators/self-employment';
import { calculateDeductions } from '../calculators/deductions';
import { calculateFederalIncomeTax } from '../calculators/federal';
import { calculateStateIncomeTax } from '../calculators/state';

export class TaxEngineService {
  /**
   * Orchestrates and runs full tax calculations for a given TaxSimulation.
   */
  public static calculate(simulation: TaxSimulation): TaxCalculationResult {
    const grossIncome = simulation.getTotalGrossIncome();
    const claimedDeductions = simulation.deductions;

    // 1. Calculate self-employment tax
    let netSeIncome = 0;
    let w2Salary = 0;

    if (simulation.businessType === 'sole_proprietorship' || simulation.businessType === 'llc') {
      netSeIncome = grossIncome;
    } else if (simulation.businessType === 's_corp') {
      w2Salary = grossIncome * 0.60;
      netSeIncome = 0;
    }

    const selfEmploymentTax = calculateSelfEmploymentTax(netSeIncome, simulation.filingStatus, {
      taxYear: simulation.taxYear,
      w2SocialSecurityWages: w2Salary,
      w2MedicareWages: w2Salary,
    });

    // 2. Calculate deductions (includes standard vs itemized decision and QBI)
    const agiBeforeDeductions = grossIncome + w2Salary - selfEmploymentTax.deductiblePortion;
    const deductionsResult = calculateDeductions({
      taxYear: simulation.taxYear,
      filingStatus: simulation.filingStatus,
      businessType: simulation.businessType,
      claimedDeductions,
      netSelfEmploymentIncome: netSeIncome,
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

    const effectiveTaxRate = grossIncome > 0 ? Number((totalTaxLiability / grossIncome).toFixed(4)) : 0;
    const netAfterTaxIncome = Number((grossIncome - totalDeductions - totalTaxLiability).toFixed(2));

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
