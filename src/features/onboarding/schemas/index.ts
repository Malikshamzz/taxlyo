import { z } from 'zod';

export const onboardingSchema = z.object({
  state: z.string().optional(),
  businessType: z.enum(['sole_proprietorship', 'llc', 's_corp', 'c_corp', 'partnership', 'other']).optional(),
  estimatedIncome: z.string().optional(),
  taxOptimizationGoals: z.array(z.string()).optional(),
  aiPersonalizationEnabled: z.boolean().default(true).optional(),
});

export type OnboardingFormData = z.infer<typeof onboardingSchema>;
