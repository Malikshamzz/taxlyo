import { describe, expect, it } from 'vitest';
import { householdMemberSchema, filingProfileSchema } from '../src/schemas/profile.schemas';
import { mapHouseholdMemberTsToDb } from '../src/services/profile/profile.service';
import { adaptTaxIntelligenceProfileToFederalFamilyFacts } from '../src/engines/tax';
import type { TaxIntelligenceProfile } from '../src/types/profile.types';

describe('Phase 1 durable taxpayer-fact contract', () => {
  it('preserves explicit zero income and household facts instead of turning them into unresolved nulls', () => {
    const parsed = householdMemberSchema.parse({
      relationship: 'parent',
      firstName: 'Pat',
      lastName: 'Parent',
      grossIncomeCents: 0,
      monthsLivedInHome: 0,
      totalSupportCents: 100,
      supportProvidedByTaxpayerCents: 0,
      supportProvidedByMemberCents: 0,
    });
    const persistence = mapHouseholdMemberTsToDb({
      grossIncomeCents: parsed.grossIncomeCents,
      monthsLivedInHome: parsed.monthsLivedInHome,
    });

    expect(persistence.gross_income_cents).toBe(0);
    expect(persistence.months_lived_in_home).toBe(0);
  });

  it('enforces JavaScript-safe cents while retaining the database household-share contract', () => {
    expect(filingProfileSchema.safeParse({
      filingStatus: 'single',
      taxpayerPaidHomeCostsCents: Number.MAX_SAFE_INTEGER,
      totalHomeCostsCents: Number.MAX_SAFE_INTEGER,
    }).success).toBe(true);
    expect(filingProfileSchema.safeParse({
      filingStatus: 'single',
      taxpayerPaidHomeCostsCents: Number.MAX_SAFE_INTEGER + 1,
      totalHomeCostsCents: Number.MAX_SAFE_INTEGER + 1,
    }).success).toBe(false);
  });

  it('does not treat a general TIN verification as a verified SSN for the senior deduction', () => {
    const profile = {
      taxYear: 2026,
      personal: {
        dateOfBirth: '1960-12-31',
        isBlind: false,
        isUsCitizen: true,
        isResidentAlien: false,
        canBeClaimedAsDependent: false,
        hasValidTaxpayerIdentification: true,
        hasValidSocialSecurityNumber: undefined,
      },
      filing: null,
      household: { members: [] },
    } as unknown as TaxIntelligenceProfile;

    const facts = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    expect(facts.taxpayer.hasValidTaxpayerIdentification).toBe(true);
    expect(facts.taxpayer.hasValidSocialSecurityNumber).toBeNull();
  });
});
