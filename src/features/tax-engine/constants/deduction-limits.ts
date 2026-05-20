import { FilingStatus } from './federal-brackets';

// Standard Deduction amounts for Tax Year 2026 (estimated inflation adjusted values)
export const STANDARD_DEDUCTION_LIMITS: Record<FilingStatus, number> = {
  single: 15400,
  married_jointly: 30800,
  married_separately: 15400,
  head_of_household: 23100
};

// Self-Employment Tax constants
export const SELF_EMPLOYMENT_TAX_CONSTANTS = {
  netEarningsMultiplier: 0.9235, // 92.35% of net self-employment earnings are subject to tax
  socialSecurityRate: 0.124, // 12.4% SS tax rate
  medicareRate: 0.029, // 2.9% Medicare tax rate
  socialSecurityWageCeiling: 174900, // Maximum earnings subject to Social Security tax in 2026
  additionalMedicareThresholdSingle: 200000, // Threshold for 0.9% additional Medicare tax
  additionalMedicareThresholdMarried: 250000,
  additionalMedicareRate: 0.009
};

// Qualified Business Income (QBI) / Section 199A deduction constants
export const QBI_DEDUCTION_CONSTANTS = {
  standardRate: 0.20, // 20% of qualified business income
  thresholdSingle: 191950, // 2026 QBI phase-out threshold start for Single
  thresholdMarried: 383900, // 2026 QBI phase-out threshold start for Married Jointly
  phaseOutRangeSingle: 50000, // Phase-out range of $50,000 for single filers
  phaseOutRangeMarried: 100000 // Phase-out range of $100,000 for married filing jointly
};
