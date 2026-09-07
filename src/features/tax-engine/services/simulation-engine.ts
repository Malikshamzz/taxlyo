import { calculateFederalIncomeTax } from '../calculators/federal';
import { calculateStateIncomeTax } from '../calculators/state';
import { calculateSelfEmploymentTax } from '../calculators/self-employment';
import { calculateDeductions } from '../calculators/deductions';
import { calculateSavingsProjection } from '../calculators/projections/savings-projection';
import { calculateQuarterlyEstimates } from '../calculators/projections/quarterly-estimates';
import { generateAnnualForecast, AnnualForecastItem } from '../calculators/projections/annual-forecast';
import { runScenarioComparison, ScenarioComparisonItem } from '../calculators/comparisons/scenario-comparison';
import { runStateTaxComparison } from '../calculators/comparisons/state-comparison';
import { StateComparisonItem } from '../calculators/state/state-comparison';
import { FilingStatus } from '../constants/federal-brackets';
import { SavingsProjectionResult } from '../calculators/projections/savings-projection';
import { EstimatedQuarterlyPayment } from '../types/projection-result';

export interface SimulationEngineInput {
  incomeSources: { type: string; amount: number; description: string }[];
  deductions: { category: string; amount: number; description: string }[];
  state: string;
  businessType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
  filingStatus: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household';
  taxYear: number;
  lastYearTaxLiability?: number;
}

export interface SimulationEngineResult {
  grossIncome: number;
  totalExpenses: number;
  taxableIncome: number;
  estimatedTaxes: {
    federalIncomeTax: number;
    stateIncomeTax: number;
    selfEmploymentTax: number;
    totalTaxLiability: number;
  };
  effectiveRates: {
    federalEffectiveRate: number;
    stateEffectiveRate: number;
    overallEffectiveRate: number;
  };
  savingsOpportunities: SavingsProjectionResult;
  optimizationRecommendations: string[];
  riskLevel: 'low' | 'medium' | 'high';
  projections: {
    quarterlyPaymentSchedule: EstimatedQuarterlyPayment[];
    paymentDeterminationStatus: "needs_review";
    paymentReviewReasons: readonly string[];
    annualForecast: AnnualForecastItem[];
  };
  comparisonData: {
    stateComparisons: StateComparisonItem[];
    scenarioComparisons: ScenarioComparisonItem[];
  };
}

export class SimulationEngine {
  /**
   * Run the full tax simulation orchestrator to calculate estimates, savings opportunities,
   * risk levels, estimated quarterly schedules, entity comparisons, and multi-year forecasts.
   */
  public static simulate(input: SimulationEngineInput): SimulationEngineResult {
    const { incomeSources, deductions, state, businessType, filingStatus, taxYear, lastYearTaxLiability = 0 } = input;
    const filingStatusEnum = filingStatus as FilingStatus;

    // 1. Calculate Gross Income and total claimed expenses
    const grossIncome = incomeSources.reduce((sum, inc) => sum + inc.amount, 0);
    const totalExpenses = deductions.reduce((sum, ded) => sum + ded.amount, 0);

    // 2. Self-Employment Tax
    let netSeIncome = 0;
    let w2Salary = 0;
    if (businessType === 'sole_proprietorship' || businessType === 'llc') {
      netSeIncome = grossIncome;
    } else if (businessType === 's_corp') {
      // 60/40 Split
      w2Salary = grossIncome * 0.60;
    }
    const selfEmploymentTaxResult = calculateSelfEmploymentTax(netSeIncome, filingStatusEnum, {
      taxYear,
      w2SocialSecurityWages: w2Salary,
      w2MedicareWages: w2Salary,
    });

    // 3. Deductions & QBI
    const agiBeforeDeductions = grossIncome + w2Salary - selfEmploymentTaxResult.deductiblePortion;
    const deductionsResult = calculateDeductions({
      taxYear,
      filingStatus: filingStatusEnum,
      businessType,
      claimedDeductions: deductions,
      netSelfEmploymentIncome: netSeIncome,
      seTaxDeductiblePortion: selfEmploymentTaxResult.deductiblePortion,
      agiBeforeDeduction: agiBeforeDeductions
    });

    // 4. Taxable income after deductions
    const taxableIncome = Math.max(0, agiBeforeDeductions - deductionsResult.totalDeductionsValue);

    // 5. Federal & State progressive taxes
    const federalResult = calculateFederalIncomeTax(taxableIncome, filingStatusEnum, taxYear);
    const stateResult = calculateStateIncomeTax(taxableIncome, state, filingStatusEnum, {
      taxYear,
    });

    const totalTaxLiability = Number(
      (federalResult.grossTax + stateResult.grossTax + selfEmploymentTaxResult.totalSelfEmploymentTax).toFixed(2)
    );

    // 6. Effective rates
    const federalEffectiveRate = federalResult.effectiveRate;
    const stateEffectiveRate = stateResult.effectiveRate;
    const overallEffectiveRate = grossIncome > 0 ? Number((totalTaxLiability / grossIncome).toFixed(4)) : 0;

    // 7. Savings Opportunities & Audit Risk
    const hasHomeOffice = deductions.some(d => d.category === 'home_office');
    const hasVehicle = deductions.some(d => d.category === 'travel'); // mileage/vehicle categories
    const hasEquipment = deductions.some(d => d.category === 'equipment');

    const savingsOpportunities = calculateSavingsProjection({
      grossIncome,
      currentDeductions: totalExpenses,
      hasHomeOffice,
      hasVehicleExpenses: hasVehicle,
      hasEquipmentExpenses: hasEquipment,
      businessType: businessType === 'partnership' || businessType === 'other' ? 'sole_proprietorship' : businessType
    });

    // 8. Quarterly Payments & Multi-Year Forecasts
    const {
      paymentSchedule,
      determinationStatus,
      reviewReasons,
    } = calculateQuarterlyEstimates({
      projectedTaxLiability: totalTaxLiability,
      lastYearTaxLiability,
      grossIncome
    });

    const annualForecast = generateAnnualForecast({
      baseIncome: grossIncome,
      baseDeductions: deductionsResult.totalDeductionsValue,
      growthRate: 0.05, // Assumed 5% annual growth rate
      baseFederalTax: federalResult.grossTax,
      baseStateTax: stateResult.grossTax,
      baseSeTax: selfEmploymentTaxResult.totalSelfEmploymentTax
    }, 3);

    // 9. Comparison engines
    const stateComparisons = runStateTaxComparison(grossIncome, taxableIncome, filingStatusEnum);
    const scenarioComparisons = runScenarioComparison(
      grossIncome,
      totalExpenses,
      filingStatusEnum,
      state
    );

    // 10. Generate Optimization Ideas
    const optimizationRecommendations: string[] = [];
    if (selfEmploymentTaxResult.totalSelfEmploymentTax > 4000 && (businessType === 'sole_proprietorship' || businessType === 'llc')) {
      optimizationRecommendations.push(
        'Switch to S-Corporation tax status. This could reduce your self-employment tax burden by paying a portion of earnings as distributions.'
      );
    }
    if (!hasHomeOffice) {
      optimizationRecommendations.push(
        'Claim the Home Office deduction. You can use the Simplified Method for a hassle-free write-off of up to $1,500.'
      );
    }
    if (grossIncome > 60000) {
      optimizationRecommendations.push(
        'Set up a Solo 401(k) or SEP IRA to make tax-deductible retirement contributions, which reduces your federal AGI.'
      );
    }

    return {
      grossIncome,
      totalExpenses,
      taxableIncome,
      estimatedTaxes: {
        federalIncomeTax: federalResult.grossTax,
        stateIncomeTax: stateResult.grossTax,
        selfEmploymentTax: selfEmploymentTaxResult.totalSelfEmploymentTax,
        totalTaxLiability
      },
      effectiveRates: {
        federalEffectiveRate,
        stateEffectiveRate,
        overallEffectiveRate
      },
      savingsOpportunities,
      optimizationRecommendations,
      riskLevel: savingsOpportunities.riskLevel,
      projections: {
        quarterlyPaymentSchedule: paymentSchedule,
        paymentDeterminationStatus: determinationStatus,
        paymentReviewReasons: reviewReasons,
        annualForecast
      },
      comparisonData: {
        stateComparisons,
        scenarioComparisons
      }
    };
  }
}
