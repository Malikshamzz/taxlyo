import { TaxEngineService } from '../services';
import { SimulationEngine } from '../services/simulation-engine';
import { TaxSimulation } from '../models/simulation';
import { calculateFederalIncomeTax } from '../calculators/federal';
import { calculateStateIncomeTax } from '../calculators/state';
import { calculateSelfEmploymentTax } from '../calculators/self-employment';
import { compareStateTaxes } from '../calculators/state/state-comparison';
import { runScenarioComparison } from '../calculators/comparisons/scenario-comparison';
import { runIncomeComparison } from '../calculators/comparisons/income-comparison';
import {
  calculateHomeOfficeDeduction,
  calculateVehicleDeduction,
  calculateEquipmentDeduction,
  calculateMealsDeduction,
  calculateInternetDeduction,
  calculateTravelDeduction
} from '../calculators/deductions';

/**
 * Self-contained verification suite for the tax engine.
 * Run these assertions manually or integrate with a future test runner.
 */
export function runDiagnostics(): { passed: boolean; logs: string[] } {
  const logs: string[] = [];
  let passed = true;

  const assert = (condition: boolean, message: string) => {
    if (condition) {
      logs.push(`✅ PASS: ${message}`);
    } else {
      logs.push(`❌ FAIL: ${message}`);
      passed = false;
    }
  };

  try {
    logs.push('Starting Tax Engine Diagnostics...\n');

    // 1. Test Federal Bracket Calculation
    // For single filer in 2026, taxable income $50,000 remains inside the 12% marginal tier:
    // - 10% on first $12,400 = $1,240.00
    // - 12% on remaining ($50,000 - $12,400) = $4,512.00
    // Total gross tax = $5,752.00
    const fedResult = calculateFederalIncomeTax(50000, 'single');
    assert(fedResult.grossTax === 5752, `Federal tax for $50k single filer should be $5,752.00, got: $${fedResult.grossTax}`);
    assert(fedResult.marginalRate === 0.12, `Federal marginal rate should be 12% (0.12), got: ${fedResult.marginalRate}`);

    // 2. Test State Tax Calculation
    // For single filer in California (CA) with $10,000 taxable income:
    // - 1% on first $10,412. CA taxable is $10k, so tax is 1% of $10,000 = $100.
    const caResult = calculateStateIncomeTax(10000, 'CA', 'single');
    assert(caResult.grossTax === 100, `CA State tax for $10k single filer should be $100.00, got: $${caResult.grossTax}`);

    // TX has no income tax, should return 0
    const txResult = calculateStateIncomeTax(100000, 'TX', 'single');
    assert(txResult.grossTax === 0, `TX State tax for any filer should be 0, got: $${txResult.grossTax}`);

    // FL has no income tax, should return 0
    const flResult = calculateStateIncomeTax(100000, 'FL', 'single');
    assert(flResult.grossTax === 0, `FL State tax for any filer should be 0, got: $${flResult.grossTax}`);

    // 3. Test Self-Employment Tax
    // Net earnings factor: 92.35%
    // $100,000 net SE income:
    // Net earnings = $92,350
    // SS tax = $92,350 * 12.4% = $11,451.40
    // Medicare tax = $92,350 * 2.9% = $2,678.15
    // Total SE tax = $14,129.55
    // Deductible portion = $7,064.78
    const seResult = calculateSelfEmploymentTax(100000, 'single');
    assert(seResult.totalSelfEmploymentTax === 14129.55, `SE tax for $100k net income should be $14,129.55, got: $${seResult.totalSelfEmploymentTax}`);
    assert(seResult.deductiblePortion === 7064.78, `Deductible SE tax portion should be $7,064.78, got: $${seResult.deductiblePortion}`);

    // 4. Test State Comparison (STEP 8)
    const comparisons = compareStateTaxes(100000, 80000, 'single');
    assert(comparisons.length === 51, `compareStateTaxes should return results for 50 states plus DC, got: ${comparisons.length}`);
    const caComp = comparisons.find(c => c.stateCode === 'CA');
    assert((caComp?.stateIncomeTax ?? 0) > 0, 'CA should have state income tax liability.');
    const flComp = comparisons.find(c => c.stateCode === 'FL');
    assert(flComp?.stateIncomeTax === 0, 'FL should have 0 state income tax.');

    // 5. Test Deduction Calculators (STEP 9)
    // Home office: 100 sqft in 1000 sqft home. Rent = $2000/mo, Util = $300/mo, Internet = $100/mo. Total monthly = $2400. Total annual = $28800.
    // Business ratio = 10%. Actual deduction = $2,880. Simplified deduction = 100 * $5 = $500.
    const homeOffice = calculateHomeOfficeDeduction({
      officeSquareFootage: 100,
      totalSquareFootage: 1000,
      rentOrMortgageInterest: 24000,
      utilities: 3600,
      internetAndPhone: 1200
    });
    assert(homeOffice.simplifiedAmount === 500, `Home office simplified should be $500, got: $${homeOffice.simplifiedAmount}`);
    assert(homeOffice.actualAmount === 2880, `Home office actual should be $2,880, got: $${homeOffice.actualAmount}`);
    assert(homeOffice.optimalMethod === 'actual', 'Actual method should be recommended.');
    assert(homeOffice.appliedDeductionAmount === 2880, `Applied amount should be $2,880, got: $${homeOffice.appliedDeductionAmount}`);

    // Vehicle: 5,000 business miles, 10,000 total miles. Total expenses (gas, repairs, insurance) = $6,000.
    // Mileage deduction = 5,000 * 0.725 = $3,625. Actual = $6,000 * 50% = $3,000.
    const vehicle = calculateVehicleDeduction({
      businessMiles: 5000,
      totalMiles: 10000,
      gasAndOil: 3000,
      maintenanceAndRepairs: 1000,
      insurance: 2000,
      leasePayments: 0
    });
    assert(vehicle.standardMileageAmount === 3625, `Standard mileage amount should be $3,625, got: $${vehicle.standardMileageAmount}`);
    assert(vehicle.actualExpenseAmount === 3000, `Actual expense vehicle deduction should be $3,000, got: $${vehicle.actualExpenseAmount}`);
    assert(vehicle.optimalMethod === 'standard_mileage', 'Standard mileage method should be recommended.');

    // Equipment: Cost = $3,000. Business usage = 80%.
    // Section 179: 100% write-off = $2,400.
    const equipment = calculateEquipmentDeduction({
      assetCost: 3000,
      businessUsageRatio: 0.80,
      taxYear: 2026
    });
    assert(equipment.appliedDeductionAmount === 2400, `Equipment deduction should be $2,400, got: $${equipment.appliedDeductionAmount}`);

    // Meals: Meals cost = $500. Entertainment = $1000.
    // Eligible Meals = $250. Entertainment = $0. Total = $250.
    const meals = calculateMealsDeduction({
      businessMealsCost: 500,
      entertainmentCost: 1000
    });
    assert(meals.appliedDeductionAmount === 250, `Deductible meals amount should be $250, got: $${meals.appliedDeductionAmount}`);
    assert(meals.disallowedAmount === 1250, `Disallowed meals/entertainment should be $1,250, got: $${meals.disallowedAmount}`);

    // Internet: Internet = $100/mo, Mobile = $80/mo. Business ratio: Internet 80%, Mobile 60%.
    // Total internet = $1,200 * 80% = $960. Total mobile = $960 * 60% = $576. Total = $1,536.
    const internet = calculateInternetDeduction({
      monthlyInternetCost: 100,
      monthlyMobileCost: 80,
      internetBusinessUsagePercent: 0.80,
      mobileBusinessUsagePercent: 0.60
    });
    assert(internet.appliedDeductionAmount === 1536, `Telecom/Internet deduction should be $1,536, got: $${internet.appliedDeductionAmount}`);

    // Travel: Flights = $600. Lodging = $400. Meals = $200. businessDays = 4, personalDays = 1. Primarily business = true.
    // Flight = 100% = $600. Lodging = 4/5 * $400 = $320. Meals = 4/5 * $200 * 50% = $80. Total = $1,000.
    const travel = calculateTravelDeduction({
      transportationCost: 600,
      lodgingCost: 400,
      mealsCostDuringTravel: 200,
      businessDays: 4,
      personalDays: 1
    });
    assert(travel.isPrimarilyBusiness === true, 'Mixed trip should be categorized as primarily business.');
    assert(travel.appliedDeductionAmount === 1000, `Travel deduction should be $1,000, got: $${travel.appliedDeductionAmount}`);

    // 6. Orchestrated Tax Engine Service Test
    const sim = new TaxSimulation({
      id: 'f87a8a0b-e487-43cf-bf29-e854d92a0001',
      name: 'Freelancer Baseline Simulation',
      taxYear: 2026,
      filingStatus: 'single',
      businessType: 'sole_proprietorship',
      state: 'CA',
      incomeSources: [
        {
          id: 'b75f92de-5246-4e50-bd74-325bdf130001',
          type: '1099_nec',
          amount: 85000,
          description: 'Software Consulting Work'
        }
      ],
      deductions: [
        {
          id: 'c8a2bde7-3140-424a-8d7b-eb14e1a00001',
          category: 'business',
          amount: 5000,
          description: 'Laptops and Subscriptions',
          isAiGenerated: false
        }
      ],
      isPrimary: true
    });

    const calculated = TaxEngineService.calculate(sim);
    assert(calculated.grossIncome === 85000, `Simulation gross income should be $85,000, got: $${calculated.grossIncome}`);
    assert(calculated.totalTaxLiability > 0, `Total tax liability should be positive, got: $${calculated.totalTaxLiability}`);
    assert(calculated.netAfterTaxIncome > 0, `Net after tax income should be positive, got: $${calculated.netAfterTaxIncome}`);

    // 7. Test SimulationEngine orchestrator (STEP 11)
    const simulationEngineResult = SimulationEngine.simulate({
      incomeSources: [{ type: '1099_nec', amount: 120000, description: 'Design Work' }],
      deductions: [{ category: 'home_office', amount: 1500, description: 'Office Space' }],
      state: 'NY',
      businessType: 'llc',
      filingStatus: 'single',
      taxYear: 2026,
      lastYearTaxLiability: 15000
    });

    assert(simulationEngineResult.grossIncome === 120000, `SimulationEngine gross income should be $120,000, got: $${simulationEngineResult.grossIncome}`);
    assert(simulationEngineResult.estimatedTaxes.totalTaxLiability > 0, `SimulationEngine total tax liability should be positive, got: $${simulationEngineResult.estimatedTaxes.totalTaxLiability}`);
    assert(simulationEngineResult.projections.paymentDeterminationStatus === 'needs_review', 'SimulationEngine must not turn generic totals into a payment recommendation.');
    assert(simulationEngineResult.projections.quarterlyPaymentSchedule.length === 0, `SimulationEngine payment schedule must stay empty until worksheet review, got: ${simulationEngineResult.projections.quarterlyPaymentSchedule.length}`);
    assert(simulationEngineResult.comparisonData.scenarioComparisons.length === 4, `SimulationEngine scenario comparisons should cover 4 entity structures, got: ${simulationEngineResult.comparisonData.scenarioComparisons.length}`);
    assert(simulationEngineResult.riskLevel === 'medium' || simulationEngineResult.riskLevel === 'low', 'SimulationEngine risk level calculation successful.');

    // 8. Test Scenario and Income Comparisons (STEP 12)
    const scenarios = runScenarioComparison(100000, 10000, 'single', 'CA');
    assert(scenarios.length === 4, `runScenarioComparison should compare 4 structures, got: ${scenarios.length}`);
    const sCorpScenario = scenarios.find(s => s.entityType === 's_corp');
    assert((sCorpScenario?.netIncome ?? 0) > 0, 'S-Corp scenario net income should be calculated.');

    const incomeComp = runIncomeComparison(100000, 80000, 'single', 'CA');
    assert(incomeComp.length === 4, `runIncomeComparison should output 4 projection tiers, got: ${incomeComp.length}`);

  } catch (caught: unknown) {
    const error = caught instanceof Error ? caught : new Error(String(caught));
    logs.push(`💥 EXCEPTION during diagnostics: ${error.message || error}`);
    passed = false;
  }

  return { passed, logs };
}
