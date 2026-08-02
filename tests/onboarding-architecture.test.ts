import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildOnboardingEditDraft, buildOnboardingProfilePatch } from '@/features/onboarding/sync-profile';
import type { TaxIntelligenceProfile } from '@/types/profile.types';
import {
  getCompletedStepsForSave,
  getCompletionPercentage,
} from '@/features/onboarding/progress';

const repoRoot = path.resolve(__dirname, '..');
const migration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20260711000000_onboarding_profile_checkpoint.sql'),
  'utf8',
);
const simplificationMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20260711010000_simplify_profile_and_lock_onboarding_writes.sql'),
  'utf8',
);
const terminalCompletionMigration = readFileSync(
  path.join(repoRoot, 'supabase', 'migrations', '20260711020000_prevent_onboarding_reopen.sql'),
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

  it('persists planning inputs without filing identity, credentials, or bank data', () => {
    const patch = buildOnboardingProfilePatch({
      personal: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        ssnLast4: '1234',
        itinLast4: '5678',
      },
      filing: {
        filingStatus: 'single',
        efileConsent: true,
        priorYearPin: '12345',
        identityProtectionPin: '123456',
        directDepositRouting: '123456789',
        directDepositAccount: '1234567890',
      },
    });

    expect(patch).toMatchObject({
      personal: { firstName: 'Ada', lastName: 'Lovelace' },
      filing: { filingStatus: 'single' },
    });
    expect(JSON.stringify(patch)).not.toMatch(/1234|5678|12345|123456789/);
  });

  it('hydrates completed-profile editing from normalized modules without exposing filing or account credentials', () => {
    const editDraft = buildOnboardingEditDraft({
      taxYear: 2026,
      personal: {
        firstName: 'Ada',
        lastName: 'Lovelace',
        ssnLast4: '1234',
        phone: '+15555550123',
        email: 'ada@example.com',
        metadata: {},
      },
      filing: {
        filingStatus: 'head_of_household',
        efileConsent: true,
        priorYearPin: '12345',
        identityProtectionPin: '123456',
        directDepositRouting: '123456789',
        directDepositAccount: '1234567890',
        metadata: {},
      },
      household: { members: [] },
      income: { sources: [] },
      business: { businesses: [] },
      assets: { assets: [] },
      investments: {
        accounts: [{
          accountType: 'hsa',
          annualContributionCents: 300_000,
          accountLast4: '9876',
          metadata: {},
        }],
      },
      rentals: { properties: [] },
      stateResidency: { periods: [] },
      deductions: {
        preferences: {
          hsaContributionCents: 300_000,
          metadata: { schedule1AStatus: 'none' },
        },
      },
      specialSituations: null,
    } as unknown as TaxIntelligenceProfile);

    expect(editDraft.filing?.filingStatus).toBe('head_of_household');
    expect(editDraft.deductions?.preferences?.metadata).toMatchObject({ schedule1AStatus: 'none' });
    expect(editDraft.investments?.accounts?.[0]?.annualContributionCents).toBe(300_000);
    expect(JSON.stringify(editDraft)).not.toMatch(/1234|12345|123456789|9876/);
  });
});

describe('onboarding profile simplification migration', () => {
  it('adds current-product profile fields and removes direct lifecycle writes', () => {
    expect(simplificationMigration).toContain('ADD COLUMN IF NOT EXISTS country text');
    expect(simplificationMigration).toContain('ADD COLUMN IF NOT EXISTS timezone text');
    expect(simplificationMigration).toContain('ADD COLUMN IF NOT EXISTS tax_residency text');
    expect(simplificationMigration).toContain('REVOKE INSERT, UPDATE, DELETE ON public.onboarding_progress FROM authenticated');
    expect(simplificationMigration).toContain('REVOKE INSERT, UPDATE, DELETE ON public.onboarding_events FROM authenticated');
    expect(simplificationMigration).toContain('REVOKE INSERT, UPDATE, DELETE ON public.onboarding_sessions FROM authenticated');
    expect(simplificationMigration).toContain('FOR SELECT TO authenticated USING (auth.uid() = user_id)');
  });

  it('makes completed onboarding terminal against late autosaves', () => {
    expect(terminalCompletionMigration).toContain('prevent_completed_onboarding_reopen');
    expect(terminalCompletionMigration).toContain("NEW.current_step <> 'complete'");
  });
});
