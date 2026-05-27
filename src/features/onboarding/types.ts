import { z } from 'zod';

export const STEP_ORDER = [
  'welcome',
  'state',
  'business',
  'income',
  'goals',
  'complete'
] as const;

export type OnboardingStep = typeof STEP_ORDER[number];

// Raw Layer: Flexible Input (JSONB Staging)
export const rawOnboardingMetadataSchema = z.object({
  state: z.string().optional(),
  city: z.string().optional(),
  filingStatus: z.enum(['single', 'married_jointly', 'married_separately', 'head_of_household']).optional(),
  businessType: z.string().optional(),
  estimatedIncome: z.string().optional(),
  retirementPlanType: z.string().optional(),
  annualRetirementContribution: z.number().nonnegative().optional(),
  healthcareDeductionEstimate: z.number().nonnegative().optional(),
  quarterlyPaymentPreference: z.enum(['safe_harbor', 'current_year', 'manual', 'none']).optional(),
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
  filing_status?: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household';
  locality?: string | null;
  quarterly_preference?: 'safe_harbor' | 'current_year' | 'manual' | 'none';
  ai_preferences: {
    enabled: boolean;
    goals: string[];
  };
}
