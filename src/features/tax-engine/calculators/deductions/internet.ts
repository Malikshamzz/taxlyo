export interface InternetCalculationProps {
  monthlyInternetCost: number;
  monthlyMobileCost: number;
  internetBusinessUsagePercent: number; // e.g. 0.8 for 80%
  mobileBusinessUsagePercent: number;
  monthsActive?: number; // defaults to 12
}

export interface InternetDeductionResult {
  totalInternetCost: number;
  totalMobileCost: number;
  deductibleInternet: number;
  deductibleMobile: number;
  appliedDeductionAmount: number;
  explanation: string;
}

/**
 * Calculates telecom and internet deductions based on business usage percentages.
 */
export function calculateInternetDeduction(
  props: InternetCalculationProps
): InternetDeductionResult {
  const {
    monthlyInternetCost,
    monthlyMobileCost,
    internetBusinessUsagePercent,
    mobileBusinessUsagePercent,
    monthsActive = 12
  } = props;

  const totalInternetCost = monthlyInternetCost * monthsActive;
  const totalMobileCost = monthlyMobileCost * monthsActive;

  const deductibleInternet = Number((totalInternetCost * Math.min(1, Math.max(0, internetBusinessUsagePercent))).toFixed(2));
  const deductibleMobile = Number((totalMobileCost * Math.min(1, Math.max(0, mobileBusinessUsagePercent))).toFixed(2));

  const appliedDeductionAmount = Number((deductibleInternet + deductibleMobile).toFixed(2));

  const averageUsage = (internetBusinessUsagePercent + mobileBusinessUsagePercent) / 2;
  const auditRiskWarning = averageUsage > 0.85
    ? ' Note: claiming over 85% business use may trigger IRS audit attention; ensure you have documented logs of business tasks performed.'
    : '';

  const explanation = `You can write off $${deductibleInternet} for internet (${Number((internetBusinessUsagePercent * 100).toFixed(0))}% business use) and $${deductibleMobile} for mobile (${Number((mobileBusinessUsagePercent * 100).toFixed(0))}% business use) for a total of $${appliedDeductionAmount}.${auditRiskWarning}`;

  return {
    totalInternetCost,
    totalMobileCost,
    deductibleInternet,
    deductibleMobile,
    appliedDeductionAmount,
    explanation
  };
}
