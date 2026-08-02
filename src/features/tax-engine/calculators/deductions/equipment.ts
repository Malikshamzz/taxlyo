export interface EquipmentCalculationProps {
  assetCost: number;
  businessUsageRatio: number; // e.g. 0.8 for 80%
  taxYear: number;
  /** The acquisition date is required to apply the post-OBBBA bonus rule. */
  acquiredDate?: string | null;
  /** The placed-in-service date is required to apply the post-OBBBA bonus rule. */
  placedInServiceDate?: string | null;
  /** Taxpayer-confirmed section 168(k) qualified-property determination. */
  isQualifiedBonusProperty?: boolean | null;
  /** Taxpayer-confirmed section 179 eligibility. */
  isSection179Eligible?: boolean | null;
  /** Taxable income limitation for the relevant active trade or business. */
  taxableBusinessIncome?: number | null;
  /** Applicable annual section 179 limit after any phaseout. */
  section179Limit?: number | null;
}

export interface EquipmentDeductionResult {
  /** Null means the required eligibility/limitation facts have not been collected. */
  section179Amount: number | null;
  /** Null because recovery period, convention, and asset class are not collected here. */
  straightLineFirstYearAmount: number | null;
  /** Null means section 168(k) eligibility or the required dates are unresolved. */
  bonusDepreciationAmount: number | null;
  recommendedMethod: 'section179' | 'bonus_depreciation' | 'straight_line' | 'review_required';
  /** Never a fabricated default; null asks the caller to collect the missing facts. */
  appliedDeductionAmount: number | null;
  businessCost: number;
  eligibilityStatus: 'ready' | 'needs_information';
  eligibilityWarnings: string[];
  explanation: string;
}

const OBBBA_EFFECTIVE_DATE = '2025-01-19';

function isDateAfter(value: string | null | undefined, threshold: string): boolean {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return value > threshold;
}

function isNonNegativeFinite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * Evaluates equipment write-off options without pretending that every asset is
 * eligible for every method. The 100% bonus amount is available only when the
 * caller has supplied the post-OBBBA eligibility facts; section 179 also needs
 * its separate taxable-income and annual-limit checks.
 */
export function calculateEquipmentDeduction(
  props: EquipmentCalculationProps,
): EquipmentDeductionResult {
  const { assetCost, businessUsageRatio, taxYear } = props;
  const businessCost = Number((assetCost * Math.min(1, Math.max(0, businessUsageRatio))).toFixed(2));

  if (businessCost <= 0) {
    return {
      section179Amount: 0,
      straightLineFirstYearAmount: 0,
      bonusDepreciationAmount: 0,
      recommendedMethod: 'straight_line',
      appliedDeductionAmount: 0,
      businessCost: 0,
      eligibilityStatus: 'ready',
      eligibilityWarnings: [],
      explanation: 'No business-use cost was supplied.',
    };
  }

  const warnings: string[] = [];
  const hasPostObbbaDates = isDateAfter(props.acquiredDate, OBBBA_EFFECTIVE_DATE)
    && isDateAfter(props.placedInServiceDate, OBBBA_EFFECTIVE_DATE);
  const qualifiesForBonus = taxYear >= 2025
    && props.isQualifiedBonusProperty === true
    && hasPostObbbaDates;

  if (taxYear < 2025) {
    warnings.push('This calculator only verifies the post-January 19, 2025 bonus-depreciation rule.');
  } else if (props.isQualifiedBonusProperty !== true) {
    warnings.push('Confirm that the asset is qualified property for section 168(k) bonus depreciation.');
  } else if (!hasPostObbbaDates) {
    warnings.push('Provide acquisition and placed-in-service dates after January 19, 2025 to apply the 100% bonus rule.');
  }

  const bonusDepreciationAmount = qualifiesForBonus ? businessCost : null;

  const canCalculateSection179 = props.isSection179Eligible === true
    && isNonNegativeFinite(props.taxableBusinessIncome)
    && isNonNegativeFinite(props.section179Limit);
  if (!canCalculateSection179) {
    warnings.push('Section 179 requires asset eligibility, active-business taxable income, and the annual limit after phaseout.');
  }
  const section179Amount = props.isSection179Eligible === true
    && isNonNegativeFinite(props.taxableBusinessIncome)
    && isNonNegativeFinite(props.section179Limit)
    ? Number((Math.min(businessCost, props.taxableBusinessIncome, props.section179Limit)).toFixed(2))
    : null;

  // A first-year straight-line amount also depends on the asset's recovery
  // period and convention. Do not apply the old generic 10% assumption.
  const straightLineFirstYearAmount = null;
  warnings.push('Straight-line depreciation requires the asset class, recovery period, convention, and placed-in-service facts.');

  const appliedDeductionAmount = bonusDepreciationAmount ?? section179Amount;
  const recommendedMethod = bonusDepreciationAmount !== null
    ? 'bonus_depreciation'
    : section179Amount !== null
      ? 'section179'
      : 'review_required';
  const eligibilityStatus = appliedDeductionAmount === null ? 'needs_information' : 'ready';

  return {
    section179Amount,
    straightLineFirstYearAmount,
    bonusDepreciationAmount,
    recommendedMethod,
    appliedDeductionAmount,
    businessCost,
    eligibilityStatus,
    eligibilityWarnings: Array.from(new Set(warnings)),
    explanation: appliedDeductionAmount === null
      ? 'No deduction is recommended until the asset eligibility, dates, and applicable limitations are documented.'
      : `A ${recommendedMethod === 'bonus_depreciation' ? '100% bonus-depreciation' : 'Section 179'} amount of $${appliedDeductionAmount.toLocaleString()} is modeled only from the supplied eligibility facts; retain Form 4562 support.`,
  };
}
