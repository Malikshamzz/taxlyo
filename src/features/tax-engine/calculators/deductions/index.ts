export * from './home-office';
export * from './vehicle';
export * from './equipment';
export * from './meals';
export * from './internet';
export * from './travel';

import { getFederalTaxRules } from '@/data/tax';
import { FilingStatus } from '../../constants/federal-brackets';
import { DeductionCalculationResult, QbiCalculationResult, DeductionCategoryBreakdown } from '../../types/deduction-result';

const BUSINESS_DEDUCTION_CATEGORIES = new Set(['business', 'home_office', 'travel', 'equipment']);

type HouseholdDeductionMetadata = {
  type?: string | null;
  amount?: string | number | null;
};

function isHouseholdDeductionMetadata(value: unknown): value is HouseholdDeductionMetadata {
  return typeof value === 'object' && value !== null;
}

export function isBusinessDeductionCategory(category: string): boolean {
  return BUSINESS_DEDUCTION_CATEGORIES.has(category);
}

export function calculateDeductions(
  props: {
    taxYear?: number;
    filingStatus: FilingStatus;
    businessType: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
    claimedDeductions: { category: string; amount: number; description?: string | null }[];
    netSelfEmploymentIncome: number;
    qualifiedBusinessIncome?: number;
    seTaxDeductiblePortion: number;
    agiBeforeDeduction: number;
    householdMetadata?: string; // JSON string of household items
  }
): DeductionCalculationResult {
  const {
    filingStatus,
    businessType,
    claimedDeductions,
    netSelfEmploymentIncome,
    seTaxDeductiblePortion,
    agiBeforeDeduction,
    householdMetadata,
  } = props;

  // Parse household metadata into deductions
  const householdItems = householdMetadata
    ? (JSON.parse(householdMetadata) as unknown[])
        .filter(isHouseholdDeductionMetadata)
        .map((item) => ({
        category: 'other',
        amount: Number(String(item.amount ?? 0).replace(/[^0-9.-]+/g, '')),
        description: item.type ?? null,
      }))
    : [];

  const federalRules = getFederalTaxRules(props.taxYear);
  const standardDeductionAmount = federalRules.standardDeductions[filingStatus];

  // 1. Group and calculate itemized deductions
  // Standard itemizable categories include medical, charity, education, etc.
  // Business deductions are usually deducted directly from self-employment income,
  // but some personal/itemized deductions are claimed here.
  let totalItemizedDeductionsClaimed = 0;
  const categoryBreakdowns: DeductionCategoryBreakdown[] = [];

  const allDeductions = [...claimedDeductions, ...(householdItems || [])];
  const categoryMap = new Map<string, number>();
  let businessExpenseDeductionAmount = 0;
  for (const ded of allDeductions) {
    const amount = Math.max(0, ded.amount);
    categoryMap.set(ded.category, (categoryMap.get(ded.category) || 0) + amount);

    if (isBusinessDeductionCategory(ded.category)) {
      businessExpenseDeductionAmount += amount;
    } else {
      totalItemizedDeductionsClaimed += amount;
    }
  }

  // Calculate eligible amounts (e.g. medical deduction has a threshold, but for simplified dashboard we take 100%)
  let totalItemizedDeductionsEligible = 0;
  categoryMap.forEach((amount, category) => {
    if (isBusinessDeductionCategory(category)) {
      categoryBreakdowns.push({
        category,
        totalClaimed: amount,
        eligibleAmount: amount,
        disallowedAmount: 0,
        reason: 'Business expense deducted against business gross income before AGI.',
      });
      return;
    }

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

  const qualifiedBusinessIncome = Math.max(0, props.qualifiedBusinessIncome ?? netSelfEmploymentIncome);

  if (businessType !== 'c_corp' && qualifiedBusinessIncome > 0) {
    // QBI base is net income minus deductible portion of SE tax
    const qbiBase = Math.max(0, qualifiedBusinessIncome - seTaxDeductiblePortion);
    const rawQbiDeduction = qbiBase * federalRules.qbi.deductionRate;

    const threshold = federalRules.qbi.threshold[filingStatus];

    const range = federalRules.qbi.phaseInEnd[filingStatus] - federalRules.qbi.threshold[filingStatus];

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
    const qbiTaxableIncomeLimit = taxableIncomeBeforeQbi * federalRules.qbi.deductionRate;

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
    businessExpenseDeductionAmount: Number(businessExpenseDeductionAmount.toFixed(2)),
    totalItemizedDeductionsClaimed: Number(totalItemizedDeductionsClaimed.toFixed(2)),
    totalItemizedDeductionsEligible: Number(totalItemizedDeductionsEligible.toFixed(2)),
    chosenDeductionType,
    appliedIncomeDeductionAmount,
    qbiDeduction,
    totalDeductionsValue,
    categoryBreakdowns
  };
}
