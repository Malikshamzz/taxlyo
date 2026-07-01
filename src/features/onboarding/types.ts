import { z } from 'zod';
import type {
  PersonalProfile,
  FilingProfile,
  HouseholdProfile,
  IncomeProfile,
  BusinessProfile,
  AssetProfile,
  InvestmentProfile,
  RentalProfile,
  StateResidencyProfile,
  DeductionProfile,
  SpecialTaxSituationProfile,
} from '@/types/profile.types';

export const STEP_ORDER = [
  'welcome',
  'personal',
  'filing',
  'household',
  'state-residency',
  'income',
  'business',
  'assets-investments',
  'rentals',
  'deductions',
  'special-situations',
  'complete'
] as const;

export type OnboardingStep = typeof STEP_ORDER[number];

// Raw Layer: Flexible Input (JSONB Staging)
export const rawOnboardingMetadataSchema = z.record(z.string(), z.unknown());

export type RawOnboardingMetadata = Record<string, unknown>;

// DB Representation (onboarding_sessions table)
export interface OnboardingSessionRecord {
  id: string;
  user_id: string;
  tax_profile_id: string | null;
  organization_id: string | null;
  current_step: OnboardingStep;
  status: 'not_started' | 'in_progress' | 'completed' | 'abandoned';
  version: number;
  payload: RawOnboardingMetadata;
  started_at: string;
  completed_at: string | null;
  updated_at: string;
}

// Derived Layer: Structured Profile
export interface DerivedProfile {
  taxYear: number;
  personal: PersonalProfile | null;
  filing: FilingProfile | null;
  household: HouseholdProfile;
  income: IncomeProfile;
  business: BusinessProfile;
  assets: AssetProfile;
  investments: InvestmentProfile;
  rentals: RentalProfile;
  state_residency: StateResidencyProfile;
  deductions: DeductionProfile | null;
  special_situations: SpecialTaxSituationProfile | null;
}
