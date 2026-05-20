export interface TravelCalculationProps {
  transportationCost: number; // e.g. flights, train, Uber
  lodgingCost: number;
  mealsCostDuringTravel: number;
  businessDays: number;
  personalDays: number;
}

export interface TravelDeductionResult {
  totalSpent: number;
  appliedDeductionAmount: number;
  transportationDeduction: number;
  lodgingDeduction: number;
  mealsDeduction: number;
  isPrimarilyBusiness: boolean;
  explanation: string;
}

/**
 * Calculates travel expense deductions including domestic flight apportionment and the 50% meals rule.
 */
export function calculateTravelDeduction(
  props: TravelCalculationProps
): TravelDeductionResult {
  const { transportationCost, lodgingCost, mealsCostDuringTravel, businessDays, personalDays } = props;

  const totalSpent = transportationCost + lodgingCost + mealsCostDuringTravel;
  const totalDays = businessDays + personalDays;

  if (totalDays <= 0) {
    return {
      totalSpent,
      appliedDeductionAmount: 0,
      transportationDeduction: 0,
      lodgingDeduction: 0,
      mealsDeduction: 0,
      isPrimarilyBusiness: false,
      explanation: 'No travel days specified.'
    };
  }

  // IRS rule: if the domestic trip is primarily business (>50% business days),
  // flights/transportation are 100% deductible. Otherwise, 0% of transportation is deductible.
  const isPrimarilyBusiness = businessDays >= personalDays;
  const transportationDeduction = isPrimarilyBusiness ? transportationCost : 0;

  // Lodging is deductible only for business days
  const businessDayRatio = businessDays / totalDays;
  const lodgingDeduction = Number((lodgingCost * businessDayRatio).toFixed(2));

  // Meals during business days are 50% deductible
  const mealsAllocatedToBusiness = mealsCostDuringTravel * businessDayRatio;
  const mealsDeduction = Number((mealsAllocatedToBusiness * 0.50).toFixed(2));

  const appliedDeductionAmount = Number(
    (transportationDeduction + lodgingDeduction + mealsDeduction).toFixed(2)
  );

  const explanation = isPrimarilyBusiness
    ? `Since your trip was primarily business (${businessDays} business days vs ${personalDays} personal days), your transportation ($${transportationDeduction}) is 100% write-off. Lodging ($${lodgingDeduction}) and meals ($${mealsDeduction}) are prorated to business days.`
    : `Since your trip was primarily personal (${personalDays} personal days vs ${businessDays} business days), your transportation is non-deductible. Lodging ($${lodgingDeduction}) and meals ($${mealsDeduction}) on the business days are still deductible.`;

  return {
    totalSpent,
    appliedDeductionAmount,
    transportationDeduction,
    lodgingDeduction,
    mealsDeduction,
    isPrimarilyBusiness,
    explanation
  };
}
