export * from './home-office';
export * from './vehicle';
export * from './equipment';
export * from './meals';
export * from './internet';
export * from './travel';

import { STANDARD_DEDUCTION_LIMITS, QBI_DEDUCTION_CONSTANTS } from '../../constants/deduction-limits';
import { FilingStatus } from '../../constants/federal-brackets';
import { DeductionCalculationResult, QbiCalculationResult, DeductionCategoryBreakdown } from '../../types/deduction-result';

export function calculateDeductions(
  props: {
    filingStatus: FilingStatus;
    businessType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
    claimedDeductions: { category: string; amount: number; description?: string | null }[];
    netSelfEmploymentIncome: number;
    seTaxDeductiblePortion: number;
    agiBeforeDeduction: number;
  }
): DeductionCalculationResult {
  const {
    filingStatus,
    businessType,
    claimedDeductions,
    netSelfEmploymentIncome,
    seTaxDeductiblePortion,
    agiBeforeDeduction
  } = props;

  const standardDeductionAmount = STANDARD_DEDUCTION_LIMITS[filingStatus];

  // 1. Group and calculate itemized deductions
  // Standard itemizable categories include medical, charity, education, etc.
  // Business deductions are usually deducted directly from self-employment income,
  // but some personal/itemized deductions are claimed here.
  let totalItemizedDeductionsClaimed = 0;
  const categoryBreakdowns: DeductionCategoryBreakdown[] = [];

  const categoryMap = new Map<string, number>();
  for (const ded of claimedDeductions) {
    categoryMap.set(ded.category, (categoryMap.get(ded.category) || 0) + ded.amount);
    totalItemizedDeductionsClaimed += ded.amount;
  }

  // Calculate eligible amounts (e.g. medical deduction has a threshold, but for simplified dashboard we take 100%)
  let totalItemizedDeductionsEligible = 0;
  categoryMap.forEach((amount, category) => {
    let eligible = amount;
    let reason = 'Fully eligible.';

    if (category === 'medical') {
      // IRS rule: medical expenses exceeding 7.5% of AGI are deductible
      const threshold = Number((agiBeforeDeduction * 0.075).toFixed(2));
      if (amount > threshold) {
        eligible = Number((amount - threshold).toFixed(2));
        reason = `Amount exceeding 7.5% of AGI ($${threshold}) is eligible.`;
      } else {
        eligible = 0;
        reason = `Medical expenses did not exceed 7.5% of AGI ($${threshold}).`;
      }
    }

    totalItemizedDeductionsEligible += eligible;
    categoryBreakdowns.push({
      category,
      totalClaimed: amount,
      eligibleAmount: eligible,
      disallowedAmount: Number((amount - eligible).toFixed(2)),
      reason
    });
  });

  // 2. Select standard vs itemized deduction
  const chosenDeductionType = totalItemizedDeductionsEligible > standardDeductionAmount ? 'itemized' : 'standard';
  const appliedIncomeDeductionAmount = chosenDeductionType === 'itemized' ? totalItemizedDeductionsEligible : standardDeductionAmount;

  // 3. QBI (Qualified Business Income) deduction (Section 199A)
  // Not available for C-Corps
  let qbiDeduction: QbiCalculationResult = {
    qualifiedBusinessIncome: 0,
    deductionAmount: 0,
    isPhaseOutRange: false,
    wageLimitReduction: 0
  };

  if (businessType !== 'c_corp' && netSelfEmploymentIncome > 0) {
    // QBI base is net income minus deductible portion of SE tax
    const qbiBase = Math.max(0, netSelfEmploymentIncome - seTaxDeductiblePortion);
    const rawQbiDeduction = qbiBase * QBI_DEDUCTION_CONSTANTS.standardRate;

    const threshold = filingStatus === 'married_jointly'
      ? QBI_DEDUCTION_CONSTANTS.thresholdMarried
      : QBI_DEDUCTION_CONSTANTS.thresholdSingle;

    const range = filingStatus === 'married_jointly'
      ? QBI_DEDUCTION_CONSTANTS.phaseOutRangeMarried
      : QBI_DEDUCTION_CONSTANTS.phaseOutRangeSingle;

    let finalQbiDeduction = rawQbiDeduction;
    let isPhaseOutRange = false;

    // Apply QBI threshold rules
    if (agiBeforeDeduction > threshold) {
      isPhaseOutRange = true;
      if (agiBeforeDeduction > threshold + range) {
        // High income limitation - for simple stub, reduce by 50% or cap based on wages
        finalQbiDeduction = rawQbiDeduction * 0.5;
      } else {
        // Linear phase out
        const phaseOutPercent = (agiBeforeDeduction - threshold) / range;
        finalQbiDeduction = rawQbiDeduction * (1 - (phaseOutPercent * 0.5));
      }
    }

    // QBI is also limited to 20% of taxable income (AGI - standard/itemized deduction)
    const taxableIncomeBeforeQbi = Math.max(0, agiBeforeDeduction - appliedIncomeDeductionAmount);
    const qbiTaxableIncomeLimit = taxableIncomeBeforeQbi * QBI_DEDUCTION_CONSTANTS.standardRate;

    finalQbiDeduction = Math.min(finalQbiDeduction, qbiTaxableIncomeLimit);

    qbiDeduction = {
      qualifiedBusinessIncome: Number(qbiBase.toFixed(2)),
      deductionAmount: Number(finalQbiDeduction.toFixed(2)),
      isPhaseOutRange,
      wageLimitReduction: Number((rawQbiDeduction - finalQbiDeduction).toFixed(2))
    };
  }

  const totalDeductionsValue = Number((appliedIncomeDeductionAmount + qbiDeduction.deductionAmount).toFixed(2));

  return {
    standardDeductionAmount,
    totalItemizedDeductionsClaimed: Number(totalItemizedDeductionsClaimed.toFixed(2)),
    totalItemizedDeductionsEligible: Number(totalItemizedDeductionsEligible.toFixed(2)),
    chosenDeductionType,
    appliedIncomeDeductionAmount,
    qbiDeduction,
    totalDeductionsValue,
    categoryBreakdowns
  };
}
