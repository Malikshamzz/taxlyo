export type RiskLevel = 'low' | 'medium' | 'high';

export interface SavingsProjectionInput {
  grossIncome: number;
  currentDeductions: number;
  hasHomeOffice: boolean;
  hasVehicleExpenses: boolean;
  hasEquipmentExpenses: boolean;
  businessType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp';
}

export interface SavingsProjectionResult {
  estimatedSavings: number;
  riskLevel: RiskLevel;
  confidenceLevel: number; // 0.0 to 1.0
  optimizationPotential: number;
  breakdown: {
    homeOfficePotential: number;
    vehiclePotential: number;
    equipmentPotential: number;
    sCorpPotential: number;
    retirementPotential: number;
  };
}

/**
 * Calculates estimated tax savings from advanced optimizations.
 * Assigns risk levels and confidence scores based on user configuration.
 */
export function calculateSavingsProjection(
  input: SavingsProjectionInput
): SavingsProjectionResult {
  const { grossIncome, currentDeductions, hasHomeOffice, hasVehicleExpenses, hasEquipmentExpenses, businessType } = input;

  let homeOfficePotential = 0;
  let vehiclePotential = 0;
  let equipmentPotential = 0;
  let sCorpPotential = 0;
  let retirementPotential = 0;

  // 1. Home Office Optimization (Simplified vs Actual)
  if (!hasHomeOffice && grossIncome > 10000) {
    homeOfficePotential = 1500 * 0.15; // Estimated savings from a standard $1,500 home office write-off at 15% marginal rate
  }

  // 2. Vehicle Optimization (Standard Mileage)
  if (!hasVehicleExpenses && grossIncome > 20000) {
    vehiclePotential = 3350 * 0.15; // Estimate of standard 5k miles write-off
  }

  // 3. Section 179 / Equipment
  if (!hasEquipmentExpenses && grossIncome > 30000) {
    equipmentPotential = 2500 * 0.15; // Estimate of standard $2,500 equipment write-off
  }

  // 4. S-Corp Optimization
  // S-Corp split creates savings on Self-Employment taxes (15.3% SE tax on 40% distribution of net income)
  if ((businessType === 'sole_proprietorship' || businessType === 'llc') && grossIncome > 100000) {
    const distributions = grossIncome * 0.40;
    // Save 15.3% on distributions (capped around Social Security wage ceilings)
    sCorpPotential = Number((distributions * 0.153).toFixed(2));
  }

  // 5. Retirement Optimization (SEP IRA / Solo 401k)
  if (grossIncome > 50000) {
    // Standard contribution is up to 25% of net income
    const potentialContribution = Math.min(69000, grossIncome * 0.20);
    retirementPotential = Number((potentialContribution * 0.22).toFixed(2)); // Savings at 22% federal marginal bracket
  }

  const optimizationPotential = Number(
    (homeOfficePotential + vehiclePotential + equipmentPotential + sCorpPotential + retirementPotential).toFixed(2)
  );

  const estimatedSavings = Number(
    (homeOfficePotential * 0.9 + vehiclePotential * 0.8 + equipmentPotential * 0.7 + sCorpPotential * 0.85 + retirementPotential * 0.95).toFixed(2)
  );

  // Risk profiling:
  // - High-income transitions to S-Corp have moderate risk of audit (IRS reasonable salary check).
  // - High home office or mileage write-offs without receipts increase audit risk.
  let riskLevel: RiskLevel = 'low';
  let confidenceLevel = 0.95;

  if (sCorpPotential > 5000) {
    riskLevel = 'medium';
    confidenceLevel = 0.85;
  }
  if (currentDeductions > grossIncome * 0.50) {
    riskLevel = 'high';
    confidenceLevel = 0.70;
  }

  return {
    estimatedSavings,
    riskLevel,
    confidenceLevel,
    optimizationPotential,
    breakdown: {
      homeOfficePotential,
      vehiclePotential,
      equipmentPotential,
      sCorpPotential,
      retirementPotential
    }
  };
}
