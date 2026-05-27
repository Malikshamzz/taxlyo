import { z } from 'zod';

export const onboardingSchema = z.object({
  state: z.string().optional(),
  city: z.string().trim().min(1).max(120).optional().or(z.literal('')),
  filingStatus: z.enum(['single', 'married_jointly', 'married_separately', 'head_of_household']).default('single').optional(),
  businessType: z.enum(['sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other']).optional(),
  estimatedIncome: z.string().optional(),
  retirementPlanType: z.enum(['none', 'traditional_ira', 'sep_ira', 'solo_401k', 'employer_401k', 'other']).default('none').optional(),
  annualRetirementContribution: z.coerce.number().min(0).default(0).optional(),
  healthcareDeductionEstimate: z.coerce.number().min(0).default(0).optional(),
  quarterlyPaymentPreference: z.enum(['safe_harbor', 'current_year', 'manual', 'none']).default('safe_harbor').optional(),
  taxOptimizationGoals: z.array(z.string()).optional(),
  aiPersonalizationEnabled: z.boolean().default(true).optional(),
});

export type OnboardingFormData = z.infer<typeof onboardingSchema>;
export type OnboardingFormRawData = z.input<typeof onboardingSchema>;
