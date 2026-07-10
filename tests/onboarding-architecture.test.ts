import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildOnboardingProfilePatch } from '@/features/onboarding/sync-profile';
import {
  getCompletedStepsForSave,
  getCompletionPercentage,
} from '@/features/onboarding/progress';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20260711000000_onboarding_profile_checkpoint.sql'),
  'utf8',
);

describe('onboarding production architecture migration', () => {
  it('makes profiles the durable onboarding source of truth', () => {
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS first_name text');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS profile_data jsonb NOT NULL DEFAULT');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS profile_completion numeric(5,2)');
  });

  it('tracks resumable progress without depending on session payloads', () => {
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS completed_steps text[]');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS completion_percentage numeric(5,2)');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS last_saved_at timestamptz');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS draft_data jsonb');
    expect(migration).toContain('ADD COLUMN IF NOT EXISTS is_completed boolean');
  });

  it('uses an authenticated atomic checkpoint RPC with concurrency protection', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.save_onboarding_checkpoint');
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('SET search_path = public, auth, pg_temp');
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.save_onboarding_checkpoint');
    expect(migration).toContain('TO authenticated');
  });

  it('expands event analytics and guards duplicate active rows', () => {
    expect(migration).toContain("'AUTO_SAVE'");
    expect(migration).toContain("'ONBOARDING_FINISHED'");
    expect(migration).toContain('idx_onboarding_events_idempotency');
    expect(migration).toContain('idx_tax_profiles_one_open_individual');
    expect(migration).toContain('idx_onboarding_sessions_one_open_user');
  });
});

describe('onboarding profile synchronization helpers', () => {
  it('maps onboarding form data into a permanent profile patch', () => {
    const patch = buildOnboardingProfilePatch({
      taxYear: 2026,
      personal: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
      },
      filing: { filingStatus: 'single' },
      state_residency: {
        periods: [{ stateCode: 'CA', isPrimary: true }],
      },
      income: {
        sources: [{ amountCents: 125_000_00 }],
      },
      business: {
        businesses: [{ entityType: 'llc' }],
      },
    });

    expect(patch).toMatchObject({
      taxYear: 2026,
      personal: {
        firstName: 'Ada',
        lastName: 'Lovelace',
      },
      summary: {
        primaryState: 'CA',
        businessType: 'llc',
        filingStatus: 'single',
        totalIncomeCents: 125_000_00,
        incomeRange: '100k_250k',
      },
    });
  });

  it('computes completed steps and completion percentage deterministically', () => {
    const steps = getCompletedStepsForSave([], 'personal', 'filing', 'advance');

    expect(steps).toEqual(['personal']);
    expect(getCompletionPercentage(steps, 'filing')).toBeGreaterThan(0);
    expect(getCompletionPercentage([...steps, 'complete'], 'complete')).toBe(100);
  });
});
