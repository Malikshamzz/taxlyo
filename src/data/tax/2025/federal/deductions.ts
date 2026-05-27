import { getFederalTaxRules } from "../../federal-rules";
import type { FilingStatus } from "../../types";

const rules = getFederalTaxRules(2025);

export const STANDARD_DEDUCTION_LIMITS: Record<FilingStatus, number> =
  rules.standardDeductions;

export const SELF_EMPLOYMENT_TAX_CONSTANTS = {
  netEarningsMultiplier: rules.payrollTax.netEarningsMultiplier,
  socialSecurityRate: rules.payrollTax.socialSecuritySelfEmploymentRate,
  medicareRate: rules.payrollTax.medicareSelfEmploymentRate,
  socialSecurityWageCeiling: rules.payrollTax.socialSecurityWageBase,
  additionalMedicareThresholdSingle: rules.payrollTax.additionalMedicareThresholds.single,
  additionalMedicareThresholdMarried: rules.payrollTax.additionalMedicareThresholds.married_jointly,
  additionalMedicareRate: rules.payrollTax.additionalMedicareRate,
};

export const QBI_DEDUCTION_CONSTANTS = {
  standardRate: rules.qbi.deductionRate,
  thresholdSingle: rules.qbi.threshold.single,
  thresholdMarried: rules.qbi.threshold.married_jointly,
  phaseOutRangeSingle: rules.qbi.phaseInEnd.single - rules.qbi.threshold.single,
  phaseOutRangeMarried: rules.qbi.phaseInEnd.married_jointly - rules.qbi.threshold.married_jointly,
};
