import { SELF_EMPLOYMENT_TAX_CONSTANTS } from '../../constants/deduction-limits';
import { FilingStatus } from '../../constants/federal-brackets';
import { SelfEmploymentTaxResult } from '../../types/tax-result';

export function calculateSelfEmploymentTax(
  netSelfEmploymentIncome: number,
  filingStatus: FilingStatus
): SelfEmploymentTaxResult {
  if (netSelfEmploymentIncome <= 0) {
    return {
      netEarnings: 0,
      taxableEarnings: 0,
      socialSecurityTax: 0,
      medicareTax: 0,
      additionalMedicareTax: 0,
      totalSelfEmploymentTax: 0,
      deductiblePortion: 0
    };
  }

  const {
    netEarningsMultiplier,
    socialSecurityRate,
    medicareRate,
    socialSecurityWageCeiling,
    additionalMedicareThresholdSingle,
    additionalMedicareThresholdMarried,
    additionalMedicareRate
  } = SELF_EMPLOYMENT_TAX_CONSTANTS;

  // 1. Net earnings subject to SE tax
  const netEarnings = Number((netSelfEmploymentIncome * netEarningsMultiplier).toFixed(2));

  // 2. Social Security Tax (capped at the wage base limit)
  const taxableForSocialSecurity = Math.min(netEarnings, socialSecurityWageCeiling);
  const socialSecurityTax = Number((taxableForSocialSecurity * socialSecurityRate).toFixed(2));

  // 3. Medicare Tax (uncapped)
  const medicareTax = Number((netEarnings * medicareRate).toFixed(2));

  // 4. Additional Medicare Tax (0.9% on income above thresholds)
  const threshold = filingStatus === 'married_jointly'
    ? additionalMedicareThresholdMarried
    : additionalMedicareThresholdSingle;

  let additionalMedicareTax = 0;
  if (netEarnings > threshold) {
    const excess = netEarnings - threshold;
    additionalMedicareTax = Number((excess * additionalMedicareRate).toFixed(2));
  }

  // 5. Totals
  const totalSelfEmploymentTax = Number(
    (socialSecurityTax + medicareTax + additionalMedicareTax).toFixed(2)
  );
  const deductiblePortion = Math.round((totalSelfEmploymentTax * 0.5 + Number.EPSILON) * 100) / 100;

  return {
    netEarnings,
    taxableEarnings: netEarnings,
    socialSecurityTax,
    medicareTax,
    additionalMedicareTax,
    totalSelfEmploymentTax,
    deductiblePortion
  };
}
