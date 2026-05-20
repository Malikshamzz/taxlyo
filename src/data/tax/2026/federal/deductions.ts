import type { FilingStatus } from "../../types";

export const STANDARD_DEDUCTION_LIMITS: Record<FilingStatus, number> = {
  single: 15400,
  married_jointly: 30800,
  married_separately: 15400,
  head_of_household: 23100,
};

export const SELF_EMPLOYMENT_TAX_CONSTANTS = {
  netEarningsMultiplier: 0.9235,
  socialSecurityRate: 0.124,
  medicareRate: 0.029,
  socialSecurityWageCeiling: 174900,
  additionalMedicareThresholdSingle: 200000,
  additionalMedicareThresholdMarried: 250000,
  additionalMedicareRate: 0.009,
};

export const QBI_DEDUCTION_CONSTANTS = {
  standardRate: 0.2,
  thresholdSingle: 191950,
  thresholdMarried: 383900,
  phaseOutRangeSingle: 50000,
  phaseOutRangeMarried: 100000,
};
