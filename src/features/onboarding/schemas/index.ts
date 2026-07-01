import { z } from 'zod';
import {
  personalProfileSchema,
  personalProfileDraftSchema,
  filingProfileSchema,
  filingProfileDraftSchema,
  householdProfileSchema,
  householdProfileDraftSchema,
  incomeProfileSchema,
  incomeProfileDraftSchema,
  businessProfileSchema,
  businessProfileDraftSchema,
  assetProfileSchema,
  assetProfileDraftSchema,
  investmentProfileSchema,
  investmentProfileDraftSchema,
  rentalProfileSchema,
  rentalProfileDraftSchema,
  stateResidencyProfileSchema,
  stateResidencyProfileDraftSchema,
  deductionProfileSchema,
  deductionProfileDraftSchema,
  specialTaxSituationProfileSchema,
  specialTaxSituationProfileDraftSchema,
} from '@/schemas/profile.schemas';

// Composite full schema for the onboarding flow
export const onboardingSchema = z.object({
  taxYear: z.number().int().default(2026),
  personal: personalProfileSchema,
  filing: filingProfileSchema,
  household: householdProfileSchema,
  income: incomeProfileSchema,
  business: businessProfileSchema,
  assets: assetProfileSchema,
  investments: investmentProfileSchema,
  rentals: rentalProfileSchema,
  state_residency: stateResidencyProfileSchema,
  deductions: deductionProfileSchema,
  special_situations: specialTaxSituationProfileSchema,
});

// Composite draft schema for saving incomplete steps
export const onboardingDraftSchema = z.object({
  taxYear: z.number().int().default(2026).optional(),
  personal: personalProfileDraftSchema.partial().optional().nullable(),
  filing: filingProfileDraftSchema.partial().optional().nullable(),
  household: householdProfileDraftSchema.partial().optional(),
  income: incomeProfileDraftSchema.partial().optional(),
  business: businessProfileDraftSchema.partial().optional(),
  assets: assetProfileDraftSchema.partial().optional(),
  investments: investmentProfileDraftSchema.partial().optional(),
  rentals: rentalProfileDraftSchema.partial().optional(),
  state_residency: stateResidencyProfileDraftSchema.partial().optional(),
  deductions: deductionProfileDraftSchema.partial().optional().nullable(),
  special_situations: specialTaxSituationProfileDraftSchema.partial().optional().nullable(),
});

export type OnboardingFormData = z.infer<typeof onboardingSchema>;
export type OnboardingFormRawData = z.input<typeof onboardingSchema>;
export type OnboardingDraftData = z.infer<typeof onboardingDraftSchema>;
