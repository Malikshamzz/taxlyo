export interface MealsCalculationProps {
  businessMealsCost: number;
  entertainmentCost: number;
  hasSpecialClientPitch?: boolean; // Highlight that standard rules still apply 50%
}

export interface MealsDeductionResult {
  totalSpent: number;
  eligibleMealsDeduction: number;
  eligibleEntertainmentDeduction: number;
  disallowedAmount: number;
  appliedDeductionAmount: number;
  explanation: string;
}

/**
 * Calculates deductible meals and entertainment expenses (50% meals rule, 0% entertainment rule).
 */
export function calculateMealsDeduction(
  props: MealsCalculationProps
): MealsDeductionResult {
  const { businessMealsCost, entertainmentCost } = props;

  const totalSpent = businessMealsCost + entertainmentCost;

  // IRS rule: meals are 50% deductible
  const eligibleMealsDeduction = Number((businessMealsCost * 0.50).toFixed(2));

  // Entertainment is 0% deductible under the Tax Cuts and Jobs Act (TCJA)
  const eligibleEntertainmentDeduction = 0;

  const appliedDeductionAmount = eligibleMealsDeduction;
  const disallowedAmount = totalSpent - appliedDeductionAmount;

  const explanation = `Business meals are subject to a 50% deduction limit, giving you a $${eligibleMealsDeduction} write-off. Note that business entertainment expenses (e.g. concert tickets, sporting events) are 100% disallowed by the IRS.`;

  return {
    totalSpent,
    eligibleMealsDeduction,
    eligibleEntertainmentDeduction,
    disallowedAmount,
    appliedDeductionAmount,
    explanation
  };
}
