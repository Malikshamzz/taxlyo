import { describe, expect, it } from 'vitest';
import { assessFederalFamilyProfile, assessFederalProfileWageScope } from '@/engines/tax/accuracy/profile-family-assessment';
import type { TaxIntelligenceProfile } from '@/types/profile.types';
import { adaptTaxIntelligenceProfileToFederalFamilyFacts } from '@/engines/tax/accuracy/family-profile-adapter';
import type { HouseholdMember } from '@/types/profile.types';

function profileFixture(): TaxIntelligenceProfile {
  return {
    taxProfileId: 'profile-2026',
    userId: 'user-2026',
    taxYear: 2026,
    profileStatus: 'draft',
    personal: {
      id: 'personal-2026',
      taxProfileId: 'profile-2026',
      firstName: 'Avery',
      middleName: null,
      lastName: 'Taxpayer',
      suffix: null,
      dateOfBirth: '1980-05-01',
      ssnLast4: null,
      taxCitizenshipStatus: 'us_citizen',
      taxIsBlind: false,
      phone: null,
      email: null,
      isBlind: false,
      isDisabled: false,
      isUsCitizen: true,
      isResidentAlien: false,
      hasItin: false,
      itinLast4: null,
      canBeClaimedAsDependent: false,
      hasValidTaxpayerIdentification: true,
      hasValidSocialSecurityNumber: true,
      metadata: {},
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    filing: {
      id: 'filing-2026',
      taxProfileId: 'profile-2026',
      filingStatus: 'single',
      efileConsent: true,
      priorYearAgiCents: null,
      priorYearPin: null,
      identityProtectionPin: null,
      directDepositRouting: null,
      directDepositAccount: null,
      directDepositType: null,
      maritalStatusAtYearEnd: 'unmarried',
      spouseDeathDate: null,
      remarriageDate: null,
      filesJointReturn: null,
      livedApartFromSpouseLastSixMonths: null,
      spouseWasNonresidentAlien: null,
      electedToTreatNonresidentSpouseAsResident: null,
      spouseItemizesDeductions: null,
      eligibleToFileJointInYearOfSpouseDeath: null,
      taxpayerPaidHomeCostsCents: null,
      totalHomeCostsCents: null,
      metadata: {},
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    household: { members: [] },
    income: {
      sources: [
        {
          id: 'w2-2026',
          taxProfileId: 'profile-2026',
          businessProfileId: null,
          incomeType: 'w2',
          payerName: 'Example Employer',
          amountCents: 7_500_000,
          federalTaxWithheldCents: 0,
          stateTaxWithheldCents: 0,
          currency: 'USD',
          stateCode: null,
          locality: null,
          isRecurring: false,
          recurringFrequency: null,
          taxYearEarned: 2026,
          description: null,
          dataSource: 'document_extracted',
          confidenceScore: 1,
          sortOrder: 0,
          metadata: {},
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    },
    business: { businesses: [] },
    assets: { assets: [] },
    investments: { accounts: [] },
    rentals: { properties: [] },
    stateResidency: { periods: [] },
    deductions: {
      preferences: {
        id: 'deductions-2026',
        taxProfileId: 'profile-2026',
        deductionMethodPreference: 'standard',
        mortgageInterestCents: 0,
        stateLocalTaxesCents: 0,
        propertyTaxesCents: 0,
        charitableCashCents: 0,
        charitableNoncashCents: 0,
        medicalExpensesCents: 0,
        hasHsa: false,
        hsaContributionCents: 0,
        studentLoanInterestCents: 0,
        educatorExpensesCents: 0,
        homeOfficeDeductionCents: 0,
        vehicleDeductionCents: 0,
        travelDeductionCents: 0,
        equipmentDeductionCents: 0,
        otherBusinessDeductionCents: 0,
        expenseCategories: [],
        hasFsa: false,
        fsaContributionCents: 0,
        metadata: {},
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    },
    specialSituations: null,
    completeness: {
      overallScore: 0,
      modules: [],
      missingRequiredFields: [],
      missingOptionalFields: [],
      completedModules: 0,
      totalModules: 0,
    },
    confidence: { overallScore: 0, entries: [], lowConfidenceCount: 0, highConfidenceCount: 0 },
    readiness: { overallScore: 0, isReadyToFile: false, blockers: [], warnings: [], requiredFormsDetected: [] },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('profile-backed federal family assessment', () => {
  it('uses only supplied internal status reviews for kidnapped-child HOH/QSS flags', () => {
    const profile = profileFixture();
    profile.household.members.push({
      id: 'child-kidnapped',
      taxProfileId: profile.taxProfileId,
      relationship: 'daughter',
      dateOfBirth: '2010-01-01',
      qualifyingChildResidencyException: 'kidnapping',
      qualifyingChildKidnappingFacts: {
        kidnappingDate: '2026-04-01',
        returnDate: '2026-10-01',
        lawEnforcementPresumesNonFamilyKidnapping: true,
        nightsWithTaxpayerBeforeKidnapping: 90,
        nightsWithTaxpayerAfterReturn: 60,
      },
    } as unknown as HouseholdMember);

    const unreviewed = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile);
    expect(unreviewed.dependents[0]).toMatchObject({
      qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: undefined,
      qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: undefined,
    });
    const reviewed = adaptTaxIntelligenceProfileToFederalFamilyFacts(profile, null, new Map([
      ['child-kidnapped', {
        kidnappingEvidenceReviewed: true,
        headOfHouseholdEligibilityReviewed: true,
        survivingSpouseEligibilityReviewed: false,
      }],
    ]));
    expect(reviewed.dependents[0]).toMatchObject({
      qualifyingChildKidnappingEvidenceReviewed: true,
      qualifyingChildKidnappingHeadOfHouseholdEligibilityReviewed: true,
      qualifyingChildKidnappingSurvivingSpouseEligibilityReviewed: false,
    });
  });

  it('uses persisted W-2 facts and a resolved filing status, without claiming a completed return', () => {
    const assessment = assessFederalFamilyProfile(profileFixture());

    expect(assessment.calculationScope).toMatchObject({
      id: 'federal_w2_standard_deduction_v1',
      status: 'ready',
      w2IncomeCents: 7_500_000,
    });
    expect(assessment.filingStatus).toMatchObject({ status: 'resolved', filingStatus: 'single' });
    expect(assessment.federalWageCalculation).toMatchObject({
      status: 'needs_review',
      outputs: {},
      blockers: [expect.stringContaining('only draft 2026 Form 1040 tax-table materials')],
    });
    expect(assessment.federalWageCalculation?.trace).toBeUndefined();
    expect(assessment.support.band).toBe('needs_review');
    expect(assessment.support.reasons).toContain(
      'The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.',
    );
  });

  it('does not silently omit non-W-2 income from the narrow wage calculation', () => {
    const profile = profileFixture();
    profile.income.sources.push({
      ...profile.income.sources[0],
      id: 'interest-2026',
      incomeType: 'interest',
      amountCents: 10_000,
    });

    const assessment = assessFederalFamilyProfile(profile);

    expect(assessment.calculationScope.status).toBe('out_of_scope');
    expect(assessment.federalWageCalculation).toBeUndefined();
    expect(assessment.support.band).toBe('unsupported');
    expect(assessment.calculationScope.blockers).toContain(
      'The profile contains non-W-2 income, which is outside the W-2-only federal calculation scope.',
    );
  });

  it('requires tax-year-specific, non-estimated W-2 evidence before calculating', () => {
    const profile = profileFixture();
    profile.income.sources[0] = {
      ...profile.income.sources[0],
      taxYearEarned: null,
      dataSource: 'estimated',
    };

    const scope = assessFederalProfileWageScope(profile);

    expect(scope.status).toBe('needs_review');
    expect(scope.w2IncomeCents).toBeUndefined();
    expect(scope.blockers).toEqual(expect.arrayContaining([
      'Each W-2 source must identify the same tax year as the profile.',
      'Estimated W-2 income requires review before a tax result is calculated.',
    ]));
  });
});
