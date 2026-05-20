export interface EquipmentCalculationProps {
  assetCost: number;
  businessUsageRatio: number; // e.g. 0.8 for 80%
  taxYear: number;
}

export interface EquipmentDeductionResult {
  section179Amount: number;
  straightLineFirstYearAmount: number;
  bonusDepreciationAmount: number; // 60% in 2026/current phase-outs
  recommendedMethod: 'section179' | 'bonus_depreciation' | 'straight_line';
  appliedDeductionAmount: number;
  businessCost: number;
  explanation: string;
}

/**
 * Calculates depreciation deductions for business equipment (Section 179 vs Bonus vs MACRS Straight-Line).
 */
export function calculateEquipmentDeduction(
  props: EquipmentCalculationProps
): EquipmentDeductionResult {
  const { assetCost, businessUsageRatio, taxYear } = props;

  // Business portion of the asset cost
  const businessCost = Number((assetCost * Math.min(1, Math.max(0, businessUsageRatio))).toFixed(2));

  if (businessCost <= 0) {
    return {
      section179Amount: 0,
      straightLineFirstYearAmount: 0,
      bonusDepreciationAmount: 0,
      recommendedMethod: 'straight_line',
      appliedDeductionAmount: 0,
      businessCost: 0,
      explanation: 'No business usage specified.'
    };
  }

  // 1. Section 179: Immediate 100% deduction of the business cost
  const section179Amount = businessCost;

  // 2. Bonus Depreciation: Phase-out under current rules
  // 2023 was 80%, 2024 was 60%, 2025 was 40%, 2026 is 20%
  const bonusPercent = taxYear === 2024 ? 0.60 : taxYear === 2025 ? 0.40 : taxYear >= 2026 ? 0.20 : 1.0;
  const bonusDepreciationAmount = Number((businessCost * bonusPercent).toFixed(2));

  // 3. Straight-line 5-year MACRS (typical for tech equipment/laptops)
  // First year straight-line assumes half-year convention = 10%
  const straightLineFirstYearAmount = Number((businessCost * 0.10).toFixed(2));

  // Section 179 is almost always recommended to maximize current year savings for freelancers
  const recommendedMethod = 'section179';
  const appliedDeductionAmount = section179Amount;

  const explanation = `Section 179 allows you to write off the entire business cost of $${section179Amount} (based on ${Number((businessUsageRatio * 100).toFixed(0))}% business use) in the year of purchase. If you expect your tax bracket to be higher next year, standard MACRS depreciation may be preferred.`;

  return {
    section179Amount,
    straightLineFirstYearAmount,
    bonusDepreciationAmount,
    recommendedMethod,
    appliedDeductionAmount,
    businessCost,
    explanation
  };
}
