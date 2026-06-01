import { getFederalTaxRules } from '@/data/tax';
import { normalizeFilingStatus, type FilingStatusInput } from '../../constants/filing-status';
import { SelfEmploymentTaxResult } from '../../types/tax-result';

export function calculateSelfEmploymentTax(
  netSelfEmploymentIncome: number,
  filingStatus: FilingStatusInput,
  options: {
    taxYear?: number;
    w2SocialSecurityWages?: number;
    w2MedicareWages?: number;
  } = {}
): SelfEmploymentTaxResult {
  const status = normalizeFilingStatus(filingStatus);

  if (netSelfEmploymentIncome <= 0) {
    return {
      netEarnings: 0,
      taxableEarnings: 0,
      socialSecurityTax: 0,
      medicareTax: 0,
      additionalMedicareTax: 0,
      totalSelfEmploymentTax: 0,
      deductiblePortion: 0,
      socialSecurityWageBase: getFederalTaxRules(options.taxYear).payrollTax.socialSecurityWageBase,
      additionalMedicareTaxableEarnings: 0,
      deductibleSocialSecurityAndMedicareTax: 0
    };
  }

  const rules = getFederalTaxRules(options.taxYear).payrollTax;
  const w2SocialSecurityWages = Math.max(0, options.w2SocialSecurityWages ?? 0);
  const w2MedicareWages = Math.max(0, options.w2MedicareWages ?? w2SocialSecurityWages);

  // 1. Net earnings subject to SE tax
  const netEarnings = Number((netSelfEmploymentIncome * rules.netEarningsMultiplier).toFixed(2));

  // 2. Social Security Tax (capped after W-2 Social Security wages)
  const remainingSocialSecurityBase = Math.max(0, rules.socialSecurityWageBase - w2SocialSecurityWages);
  const taxableForSocialSecurity = Math.min(netEarnings, remainingSocialSecurityBase);
  const socialSecurityTax = Number(
    (taxableForSocialSecurity * rules.socialSecuritySelfEmploymentRate).toFixed(2)
  );

  // 3. Medicare Tax (uncapped)
  const medicareTax = Number((netEarnings * rules.medicareSelfEmploymentRate).toFixed(2));

  // 4. Additional Medicare Tax (0.9% on income above thresholds)
  const threshold = rules.additionalMedicareThresholds[status];
  const combinedMedicareIncome = w2MedicareWages + netEarnings;
  const excessAfterSelfEmployment = Math.max(0, combinedMedicareIncome - threshold);
  const excessBeforeSelfEmployment = Math.max(0, w2MedicareWages - threshold);
  const additionalMedicareTaxableEarnings = Number(
    (excessAfterSelfEmployment - excessBeforeSelfEmployment).toFixed(2)
  );
  const additionalMedicareTax = Number(
    (additionalMedicareTaxableEarnings * rules.additionalMedicareRate).toFixed(2)
  );

  // 5. Totals
  const totalSelfEmploymentTax = Number(
    (socialSecurityTax + medicareTax + additionalMedicareTax).toFixed(2)
  );
  const deductibleSocialSecurityAndMedicareTax = Number((socialSecurityTax + medicareTax).toFixed(2));
  const deductiblePortion = Math.round((deductibleSocialSecurityAndMedicareTax * 0.5 + Number.EPSILON) * 100) / 100;

  return {
    netEarnings,
    taxableEarnings: netEarnings,
    socialSecurityTax,
    medicareTax,
    additionalMedicareTax,
    totalSelfEmploymentTax,
    deductiblePortion,
    socialSecurityWageBase: rules.socialSecurityWageBase,
    additionalMedicareTaxableEarnings,
    deductibleSocialSecurityAndMedicareTax
  };
}
