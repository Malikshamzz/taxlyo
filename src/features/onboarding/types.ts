import { z } from 'zod';

export const STEP_ORDER = [
  'welcome',
  'state',
  'business',
  'income',
  'expenses',
  'goals',
  'complete'
] as const;

export type OnboardingStep = typeof STEP_ORDER[number];

// Raw Layer: Flexible Input (JSONB Staging)
export const rawOnboardingMetadataSchema = z.object({
  state: z.string().optional(),
  businessType: z.string().optional(),
  estimatedIncome: z.string().optional(),
  expenseCategories: z.array(z.string()).optional(),
  deductionHabits: z.string().optional(),
  taxOptimizationGoals: z.array(z.string()).optional(),
  aiPersonalizationEnabled: z.boolean().optional(),
});

export type RawOnboardingMetadata = z.infer<typeof rawOnboardingMetadataSchema>;

// DB Representation
export interface OnboardingProgressRecord {
  user_id: string;
  current_step: OnboardingStep;
  metadata: RawOnboardingMetadata;
  version: number;
  completed_at: string | null;
  updated_at: string;
}

// Derived Layer: Structured Profile (After Completion)
export interface DerivedProfile {
  income_band: string;
  business_type: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
  deduction_profile: string;
  ai_preferences: {
    enabled: boolean;
    goals: string[];
  };
}
