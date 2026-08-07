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

/**
 * `welcome`, `special-situations`, and `complete` were originally rendered as
 * wizard screens even though none of them collects a user decision. Keep them
 * in STEP_ORDER so existing progress rows remain readable, but never expose
 * them as steps in the live input flow.
 */
export const NON_INPUT_STEPS = ['welcome', 'special-situations', 'complete'] as const;

export const INPUT_STEP_ORDER = [
  'personal',
  'filing',
  'household',
  'state-residency',
  'income',
  'business',
  'assets-investments',
  'rentals',
  'deductions',
] as const;

export type InputOnboardingStep = typeof INPUT_STEP_ORDER[number];

export function isInputOnboardingStep(step: OnboardingStep): step is InputOnboardingStep {
  return (INPUT_STEP_ORDER as readonly string[]).includes(step);
}

/**
 * Maps legacy persisted positions to the first/last real input step. This
 * prevents an old `welcome` or `complete` checkpoint from rendering an empty
 * page after the input-only flow ships.
 */
export function normalizeOnboardingInputStep(step: OnboardingStep | undefined): InputOnboardingStep {
  if (step && isInputOnboardingStep(step)) return step;
  return step === 'complete' || step === 'special-situations'
    ? 'deductions'
    : 'personal';
}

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
