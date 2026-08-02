import { describe, expect, it } from 'vitest';
import { assessTaxCalculationReadiness } from '../src/services/tax-engine/canonical-calculation';
import type {
  DeductionPreferences,
  IncomeSource,
  StateResidencyPeriod,
  TaxIntelligenceProfile,
} from '../src/types/profile.types';

const now = '2026-04-01T00:00:00.000Z';

function income(overrides: Partial<IncomeSource> = {}): IncomeSource {
  return {
    id: 'income-1',
    taxProfileId: 'profile-1',
    businessProfileId: null,
    incomeType: 'w2',
    payerName: 'Taxlyo Test Employer',
    amountCents: 9_000_000,
    federalTaxWithheldCents: 900_000,
    stateTaxWithheldCents: 0,
    currency: 'USD',
    stateCode: 'TX',
    locality: null,
    isRecurring: false,
    recurringFrequency: null,
    taxYearEarned: 2026,
    description: null,
    dataSource: 'user_entered',
    confidenceScore: 1,
    sortOrder: 0,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function residency(overrides: Partial<StateResidencyPeriod> = {}): StateResidencyPeriod {
  return {
    id: 'residency-1',
    taxProfileId: 'profile-1',
    stateCode: 'TX',
    locality: null,
    residencyType: 'resident',
    startDate: '2026-01-01',
    endDate: null,
    isDomicile: true,
    isPrimary: true,
    workedInState: true,
    incomeEarnedInStateCents: null,
    hasLocalIncomeTax: false,
    localTaxJurisdiction: null,
    hasReciprocityAgreement: false,
    reciprocityWithState: null,
    allocationPercent: 1,
    sortOrder: 0,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function deductions(overrides: Partial<DeductionPreferences> = {}): DeductionPreferences {
  return {
    id: 'deductions-1',
    taxProfileId: 'profile-1',
    deductionMethodPreference: 'undecided',
    mortgageInterestCents: 0,
    stateLocalTaxesCents: 0,
    propertyTaxesCents: 0,
    charitableCashCents: 0,
    charitableNoncashCents: 0,
    medicalExpensesCents: 0,
    studentLoanInterestCents: 0,
    educatorExpensesCents: 0,
    homeOfficeDeductionCents: 0,
    vehicleDeductionCents: 0,
    travelDeductionCents: 0,
    equipmentDeductionCents: 0,
    otherBusinessDeductionCents: 0,
    expenseCategories: [],
    hasHsa: false,
    hsaContributionCents: 0,
    hasFsa: false,
    fsaContributionCents: 0,
    metadata: { schedule1AStatus: 'none' },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function profile(overrides: Partial<TaxIntelligenceProfile> = {}): TaxIntelligenceProfile {
  return {
    taxProfileId: 'profile-1',
    userId: 'user-1',
    taxYear: 2026,
    profileStatus: 'complete',
    personal: null,
    filing: { filingStatus: 'single' },
    household: { members: [] },
    income: { sources: [income()] },
    business: { businesses: [] },
    assets: { assets: [] },
    investments: { accounts: [] },
    rentals: { properties: [] },
    stateResidency: { periods: [residency()] },
    deductions: { preferences: deductions() },
    specialSituations: null,
    completeness: {} as TaxIntelligenceProfile['completeness'],
    confidence: {} as TaxIntelligenceProfile['confidence'],
    readiness: {} as TaxIntelligenceProfile['readiness'],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  } as TaxIntelligenceProfile;
}

function issueCodes(value: ReturnType<typeof assessTaxCalculationReadiness>) {
  return value.issues.map((issue) => issue.code);
}

describe('canonical tax calculation readiness boundary', () => {
  it('permits a simple, screen-complete 2026 taxpayer to view liability but never fabricates a balance due', () => {
    const result = assessTaxCalculationReadiness(profile());

    expect(result.canShowTaxLiability).toBe(true);
    expect(result.canShowBalanceDue).toBe(false);
    expect(result.availability).toBe('review_required');
    expect(issueCodes(result)).toContain('payment_data_incomplete');
  });

  it('requires the Schedule 1-A screen before making a liability claim', () => {
    const result = assessTaxCalculationReadiness(profile({
      deductions: { preferences: deductions({ metadata: {} }) },
    }));

    expect(result.canShowTaxLiability).toBe(false);
    expect(issueCodes(result)).toContain('schedule_1a_screening_missing');
  });

  it('does not force a personal 1099-K payment into a business profile', () => {
    const result = assessTaxCalculationReadiness(profile({
      income: { sources: [income({ incomeType: '1099_k', metadata: { isBusinessActivity: false } })] },
    }));

    expect(result.canShowTaxLiability).toBe(true);
    expect(issueCodes(result)).not.toContain('business_profile_missing');
    expect(issueCodes(result)).not.toContain('income_treatment_missing');
  });

  it('requires a creator 1099-K to be confirmed and paired with the correct business profile', () => {
    const missingConfirmation = assessTaxCalculationReadiness(profile({
      income: { sources: [income({ incomeType: '1099_k', metadata: {} })] },
    }));
    expect(issueCodes(missingConfirmation)).toContain('income_treatment_missing');

    const missingBusiness = assessTaxCalculationReadiness(profile({
      income: { sources: [income({ incomeType: '1099_k', metadata: { isBusinessActivity: true } })] },
    }));
    expect(issueCodes(missingBusiness)).toContain('business_profile_missing');

    const confirmedCreator = assessTaxCalculationReadiness(profile({
      income: { sources: [income({ incomeType: '1099_k', metadata: { isBusinessActivity: true } })] },
      business: {
        businesses: [{ taxClassification: 'sole_proprietorship' }] as TaxIntelligenceProfile['business']['businesses'],
      },
    }));
    expect(issueCodes(confirmedCreator)).not.toContain('business_profile_missing');
  });

  it('blocks business-deduction and source-state tax claims until allocation and substantiation facts exist', () => {
    const result = assessTaxCalculationReadiness(profile({
      income: { sources: [income({ incomeType: '1099_nec', amountCents: 10_000_000 })] },
      business: {
        businesses: [{ taxClassification: 'sole_proprietorship' }] as TaxIntelligenceProfile['business']['businesses'],
      },
      deductions: {
        preferences: deductions({ travelDeductionCents: 100_000 }),
      },
    }));

    expect(result.canShowTaxLiability).toBe(false);
    expect(issueCodes(result)).toContain('business_deduction_review_required');
    expect(issueCodes(result)).toContain('state_income_allocation_review_required');
  });

  it('blocks unverified HSA and retirement adjustments instead of silently applying them', () => {
    const hsa = assessTaxCalculationReadiness(profile({
      deductions: { preferences: deductions({ hsaContributionCents: 300_000 }) },
    }));
    expect(issueCodes(hsa)).toContain('hsa_contribution_review_required');

    const retirement = assessTaxCalculationReadiness(profile({
      investments: {
        accounts: [{
          accountType: 'solo_401k',
          annualContributionCents: 2_000_000,
          contributionType: 'owner',
        }] as TaxIntelligenceProfile['investments']['accounts'],
      },
    }));
    expect(issueCodes(retirement)).toContain('retirement_contribution_review_required');
  });

  it('requires basis and holding-period facts for capital assets', () => {
    const result = assessTaxCalculationReadiness(profile({
      income: { sources: [income({ incomeType: 'stock_gains', metadata: {} })] },
    }));

    expect(result.canShowTaxLiability).toBe(false);
    expect(issueCodes(result)).toContain('capital_asset_detail_missing');
  });
});
