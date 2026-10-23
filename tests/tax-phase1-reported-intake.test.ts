import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  loadFullProfile: vi.fn(),
  logProfileChange: vi.fn(),
}));

vi.mock('@/services/profile/profile.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/profile/profile.service')>();
  return { ...actual, loadFullProfile: mocks.loadFullProfile };
});
vi.mock('@/services/profile/profile-audit.service', () => ({
  logProfileChange: mocks.logProfileChange,
}));

import {
  filingProfileSchema,
  householdMemberSchema,
  householdMemberTaxFactsPatchSchema,
  personalProfileSchema,
  personalTaxFactsPatchSchema,
} from '@/schemas/profile.schemas';
import { phase1TaxFactIntakeRequestSchema } from '@/schemas/phase1-tax-facts.schemas';
import { adaptTaxIntelligenceProfileToFederalFamilyFacts } from '@/engines/tax/accuracy/family-profile-adapter';
import {
  mapHouseholdMemberDbToTs,
  mapHouseholdMemberTsToDb,
} from '@/services/profile/profile.service';
import {
  savePhase1TaxFactIntake,
} from '@/services/profile/phase1-tax-facts.service';
import type { TaxIntelligenceProfile } from '@/types/profile.types';

const userId = '00000000-0000-4000-8000-000000000001';
const taxProfileId = '00000000-0000-4000-8000-000000000002';
const memberId = '00000000-0000-4000-8000-000000000003';

function createSupabaseDouble({ ownerHasMember = true } = {}) {
  const calls: Array<{ table: string; operation: string; filters: Record<string, unknown>; payload?: unknown }> = [];
  const supabase = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let operation = 'select';
      let payload: unknown;
      const query = {
        select() { return query; },
        eq(column: string, value: unknown) { filters[column] = value; return query; },
        neq(column: string, value: unknown) { filters[`!${column}`] = value; return query; },
        order() { return query; },
        limit() { return query; },
        update(data: unknown) { operation = 'update'; payload = data; return query; },
        insert(data: unknown) { operation = 'insert'; payload = data; return query; },
        delete() { operation = 'delete'; return query; },
        async maybeSingle() {
          calls.push({ table, operation, filters: { ...filters }, payload });
          if (table === 'tax_profiles'
            && filters.user_id === userId
            && filters.tax_year === 2025) {
            return { data: { id: taxProfileId }, error: null };
          }
          if (table === 'household_members'
            && filters.id === memberId
            && filters.tax_profile_id === taxProfileId
            && ownerHasMember) {
            return { data: { id: memberId }, error: null };
          }
          return { data: null, error: null };
        },
        async single() {
          calls.push({ table, operation, filters: { ...filters }, payload });
          return { data: { id: memberId }, error: null };
        },
        then(resolve: (value: unknown) => void) {
          calls.push({ table, operation, filters: { ...filters }, payload });
          resolve({ data: [], error: null });
        },
      };
      return query;
    },
  };
  return { supabase, calls };
}

describe('Phase 1 taxpayer-reported fact intake', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadFullProfile.mockResolvedValue({ taxProfileId });
    mocks.logProfileChange.mockResolvedValue(undefined);
  });

  it('accepts unknown citizenship and nullable blindness without inventing a tax fact', () => {
    expect(personalTaxFactsPatchSchema.parse({
      taxCitizenshipStatus: 'unknown',
      taxIsBlind: null,
    })).toEqual({ taxCitizenshipStatus: 'unknown', taxIsBlind: null });

    expect(householdMemberTaxFactsPatchSchema.safeParse({
      dateOfBirth: '2025-02-30',
    }).success).toBe(false);
    expect(householdMemberTaxFactsPatchSchema.safeParse({
      isQualifyingChild: true,
    }).success).toBe(false);
    expect(personalTaxFactsPatchSchema.safeParse({
      hasValidSocialSecurityNumber: true,
    }).success).toBe(false);
    expect(phase1TaxFactIntakeRequestSchema.safeParse({
      section: 'personal',
      taxYear: 2025,
      data: { firstName: 'Alex', userId },
    }).success).toBe(false);

    const profileWrite = personalProfileSchema.parse({
      firstName: 'Alex',
      lastName: 'Taxpayer',
      hasValidTaxpayerIdentification: true,
      hasValidSocialSecurityNumber: true,
    }) as unknown as Record<string, unknown>;
    expect(profileWrite.hasValidTaxpayerIdentification).toBeUndefined();
    expect(profileWrite.hasValidSocialSecurityNumber).toBeUndefined();

    const memberWrite = householdMemberSchema.parse({
      relationship: 'daughter',
      firstName: 'Sam',
      lastName: 'Child',
      hasValidTaxpayerIdentification: true,
      hasValidSocialSecurityNumber: true,
    }) as unknown as Record<string, unknown>;
    expect(memberWrite.hasValidTaxpayerIdentification).toBeUndefined();
    expect(memberWrite.hasValidSocialSecurityNumber).toBeUndefined();
    expect(filingProfileSchema.parse({}).efileConsent).toBe(false);
  });

  it('round-trips explicit citizenship and blindness without using legacy defaults', () => {
    const persisted = mapHouseholdMemberTsToDb({
      taxCitizenshipStatus: 'nonresident_alien',
      taxIsBlind: false,
    });
    expect(persisted.tax_citizenship_status).toBe('nonresident_alien');
    expect(persisted.tax_is_blind).toBe(false);

    const member = mapHouseholdMemberDbToTs({
      id: memberId,
      tax_profile_id: taxProfileId,
      relationship: 'daughter',
      first_name: 'Sam',
      last_name: 'Child',
      citizenship: 'us_citizen',
      is_blind: false,
      is_student: false,
      tax_citizenship_status: null,
      tax_is_blind: null,
    } as never);
    expect(member.taxCitizenshipStatus).toBeNull();
    expect(member.taxIsBlind).toBeNull();
  });

  it('preserves the taxpayer name suffix in the owner-scoped identity record', async () => {
    const { supabase, calls } = createSupabaseDouble();
    await savePhase1TaxFactIntake(supabase as never, userId, {
      section: 'personal',
      taxYear: 2025,
      data: { firstName: 'Alex', lastName: 'Taxpayer', suffix: 'Jr' },
    });

    const insert = calls.find((call) => call.table === 'personal_profiles' && call.operation === 'insert');
    expect(insert?.payload).toMatchObject({
      tax_profile_id: taxProfileId,
      first_name: 'Alex',
      last_name: 'Taxpayer',
      suffix: 'Jr',
    });
  });

  it('does not infer citizenship, blindness, or student status from legacy defaults', () => {
    const profile = {
      taxYear: 2025,
      personal: {
        isUsCitizen: true,
        isResidentAlien: false,
        isBlind: false,
        taxCitizenshipStatus: null,
        taxIsBlind: null,
        dateOfBirth: null,
        hasValidTaxpayerIdentification: true,
        hasValidSocialSecurityNumber: true,
      },
      filing: null,
      household: { members: [{
        id: memberId,
        relationship: 'daughter',
        dateOfBirth: '2008-01-01',
        citizenship: 'us_citizen',
        isBlind: false,
        isStudent: false,
        taxCitizenshipStatus: null,
        taxIsBlind: null,
        fullTimeStudentMonths: null,
        hasValidTaxpayerIdentification: true,
        hasValidSocialSecurityNumber: true,
      }] },
    } as unknown as TaxIntelligenceProfile;

    const facts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    expect(facts.taxpayer.citizenship).toBeNull();
    expect(facts.taxpayer.isBlind).toBeNull();
    expect(facts.dependents[0]?.citizenship).toBeNull();
    expect(facts.dependents[0]?.isFullTimeStudent).toBeNull();
    expect(facts.taxpayer.hasValidTaxpayerIdentification).toBeNull();
    expect(facts.dependents[0]?.hasValidTaxpayerIdentification).toBeNull();
  });

  it('updates only the owner-scoped household row and leaves other records untouched', async () => {
    const { supabase, calls } = createSupabaseDouble();
    const result = await savePhase1TaxFactIntake(supabase as never, userId, {
      section: 'household',
      action: 'save',
      taxYear: 2025,
      memberId,
      data: { firstName: 'Updated', ssnLast4: '1234' },
    });

    const update = calls.find((call) => call.table === 'household_members' && call.operation === 'update');
    expect(update).toMatchObject({
      filters: { id: memberId, tax_profile_id: taxProfileId },
      payload: { first_name: 'Updated', ssn_last4: '1234' },
    });
    expect(calls.some((call) => call.operation === 'delete')).toBe(false);
    expect(result).toMatchObject({
      status: 'reported_needs_review',
      verifiedFactCount: 0,
      memberId,
    });
    expect(JSON.stringify(mocks.logProfileChange.mock.calls)).not.toContain('Updated');
    expect(JSON.stringify(mocks.logProfileChange.mock.calls)).not.toContain('1234');
    expect(mocks.loadFullProfile).toHaveBeenCalledWith(supabase, userId, 2025);
  });

  it('persists every special household schedule through its owner-scoped JSON column', async () => {
    const { supabase, calls } = createSupabaseDouble();
    const temporaryAbsences = [{
      firstNight: '2025-02-01',
      lastNight: '2025-02-10',
      absentPerson: 'dependent' as const,
      reason: 'education' as const,
      returnExpected: true,
      homeMaintained: true,
    }];
    const kidnapping = {
      kidnappingDate: '2025-03-01',
      returnDate: '2025-08-01',
      lawEnforcementPresumesNonFamilyKidnapping: true,
      nightsWithTaxpayerBeforeKidnapping: 60,
      nightsWithTaxpayerAfterReturn: 60,
    };
    const claimants = [{
      claimantId: 'claimant-opaque-1',
      qualifiesAsQualifyingChild: true,
      biologicalOrAdoptiveParentCount: 2 as const,
      jointReturnOfBothParents: false,
      claimsChild: true,
      adjustedGrossIncomeDollars: 80_000,
      nightsWithChild: 180,
    }];
    const section152e = {
      separationBasis: 'lived_apart_last_six_months' as const,
      parent1: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 80_000 },
      parent2: { isBiologicalOrAdoptiveParent: true, adjustedGrossIncomeDollars: 75_000 },
      currentTaxpayerParent: 'parent_1' as const,
      currentReturnIncludesBothParents: false,
      totalChildSupportCents: 2_000_000,
      supportProvidedByOneOrBothParentsCents: 1_200_000,
      multipleSupportAgreementApplies: false,
      custody: { nightsWithParent1: 200, nightsWithParent2: 165 },
      release: { method: 'form_8332_or_similar_statement' as const, releaseTaxYears: [2025], releaseIsUnconditional: true },
    };

    await savePhase1TaxFactIntake(supabase as never, userId, {
      section: 'household',
      action: 'save',
      taxYear: 2025,
      memberId,
      data: {
        qualifyingChildTemporaryAbsencePeriods: temporaryAbsences,
        qualifyingChildKidnappingFacts: kidnapping,
        qualifyingChildOtherClaimants: claimants,
        qualifyingChildSection152eFacts: section152e,
      },
    });

    const update = calls.find((call) => call.table === 'household_members' && call.operation === 'update');
    expect(update).toMatchObject({
      filters: { id: memberId, tax_profile_id: taxProfileId },
      payload: {
        qualifying_child_temporary_absence_periods: temporaryAbsences,
        qualifying_child_kidnapping_facts: kidnapping,
        qualifying_child_other_claimants: claimants,
        qualifying_child_section152e_facts: section152e,
      },
    });
  });

  it('rejects a member ID that is not in the selected owner profile', async () => {
    const { supabase, calls } = createSupabaseDouble({ ownerHasMember: false });
    await expect(savePhase1TaxFactIntake(supabase as never, userId, {
      section: 'household',
      action: 'save',
      taxYear: 2025,
      memberId,
      data: { firstName: 'Updated' },
    })).rejects.toMatchObject({ statusCode: 404 });

    expect(calls.some((call) => call.operation === 'update' || call.operation === 'delete')).toBe(false);
  });

  it('rejects taxpayer and household-member support amounts that exceed the reported total', async () => {
    const { supabase, calls } = createSupabaseDouble();
    await expect(savePhase1TaxFactIntake(supabase as never, userId, {
      section: 'household',
      action: 'save',
      taxYear: 2025,
      memberId,
      data: {
        totalSupportCents: 100_000,
        supportProvidedByTaxpayerCents: 60_000,
        supportProvidedByMemberCents: 50_000,
      },
    })).rejects.toMatchObject({ statusCode: 400 });

    expect(calls.some((call) => call.operation === 'update')).toBe(false);
  });
});
