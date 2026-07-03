import { describe, expect, it } from 'vitest';
import { discoverDeductions } from '../src/engines/deductions';
import { runFederalTaxIntelligence } from '../src/engines/federal';
import { detectTaxpayerScenarios } from '../src/engines/scenarios';
import { runStateIntelligence } from '../src/engines/states';
import { getValidationRulesForEngine, runValidationAuditConfidence } from '../src/engines/validation';
import type {
  BusinessProfileEntry,
  DeductionPreferences,
  FilingProfile,
  HouseholdMember,
  IncomeSource,
  InvestmentAccount,
  PersonalProfile,
  RentalProperty,
  StateResidencyPeriod,
} from '../src/types/profile.types';

const now = '2026-03-01T00:00:00.000Z';

function personal(overrides: Partial<PersonalProfile> = {}): PersonalProfile {
  return {
    id: 'personal_1',
    taxProfileId: 'profile_1',
    firstName: 'Avery',
    middleName: null,
    lastName: 'Stone',
    suffix: null,
    dateOfBirth: '1988-05-01',
    ssnLast4: '1234',
    phone: null,
    email: 'avery@example.com',
    isBlind: false,
    isDisabled: false,
    isUsCitizen: true,
    isResidentAlien: false,
    hasItin: false,
    itinLast4: null,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function filing(overrides: Partial<FilingProfile> = {}): FilingProfile {
  return {
    id: 'filing_1',
    taxProfileId: 'profile_1',
    filingStatus: 'single',
    efileConsent: true,
    priorYearAgiCents: 8_000_000,
    priorYearPin: '12345',
    identityProtectionPin: null,
    directDepositRouting: null,
    directDepositAccount: null,
    directDepositType: null,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function income(overrides: Partial<IncomeSource> = {}): IncomeSource {
  return {
    id: 'income_1',
    taxProfileId: 'profile_1',
    businessProfileId: null,
    incomeType: 'w2',
    payerName: 'Employer',
    amountCents: 9_000_000,
    federalTaxWithheldCents: 0,
    stateTaxWithheldCents: 0,
    currency: 'USD',
    stateCode: 'TX',
    locality: null,
    isRecurring: false,
    recurringFrequency: null,
    taxYearEarned: 2026,
    description: null,
    dataSource: 'user_entered',
    confidenceScore: 0.9,
    sortOrder: 0,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function spouse(overrides: Partial<HouseholdMember> = {}): HouseholdMember {
  return {
    id: 'spouse_1',
    taxProfileId: 'profile_1',
    relationship: 'spouse',
    firstName: 'Jordan',
    middleName: null,
    lastName: 'Stone',
    suffix: null,
    dateOfBirth: '1989-01-01',
    ssnLast4: '5678',
    isDependent: false,
    isQualifyingChild: false,
    isQualifyingRelative: false,
    isDisabled: false,
    isBlind: false,
    isStudent: false,
    monthsLivedInHome: 12,
    grossIncomeCents: null,
    livesWithTaxpayer: true,
    citizenship: 'us_citizen',
    sortOrder: 0,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function residency(overrides: Partial<StateResidencyPeriod> = {}): StateResidencyPeriod {
  return {
    id: 'state_1',
    taxProfileId: 'profile_1',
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

function business(overrides: Partial<BusinessProfileEntry> = {}): BusinessProfileEntry {
  return {
    id: 'business_1',
    taxProfileId: 'profile_1',
    businessEntityId: null,
    businessName: 'Avery Studio',
    entityType: 'sole_proprietorship',
    taxClassification: 'sole_proprietorship',
    industry: 'Consulting',
    occupation: 'Consultant',
    naicsCode: null,
    businessActivity: 'Consulting',
    isCreator: false,
    isAgency: false,
    isRealtor: false,
    isTrucker: false,
    isFarmer: false,
    isFisherman: false,
    isAirbnbHost: false,
    einLast4: null,
    stateOfFormation: 'TX',
    startDate: '2026-01-01',
    endDate: null,
    usesHomeOffice: false,
    homeOfficeSqft: null,
    homeTotalSqft: null,
    accountingMethod: 'cash',
    hasEmployees: false,
    has1099Contractors: false,
    sortOrder: 0,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function rental(overrides: Partial<RentalProperty> = {}): RentalProperty {
  return {
    id: 'rental_1',
    taxProfileId: 'profile_1',
    assetRecordId: null,
    propertyType: 'residential',
    addressLine1: '10 Main St',
    addressLine2: null,
    city: 'Austin',
    stateCode: 'TX',
    zipCode: '78701',
    grossRentalIncomeCents: 3_000_000,
    mortgageInterestCents: 500_000,
    propertyTaxCents: 300_000,
    insuranceCents: 100_000,
    repairsMaintenanceCents: 150_000,
    hoaFeesCents: 0,
    managementFeesCents: 100_000,
    utilitiesCents: 100_000,
    otherExpensesCents: 0,
    acquisitionDate: '2020-01-01',
    acquisitionCostCents: 30_000_000,
    landValueCents: 6_000_000,
    depreciationStartDate: '2020-01-01',
    accumulatedDepreciationCents: 0,
    personalUseDays: 0,
    rentalDays: 365,
    isActive: true,
    sortOrder: 0,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function investment(overrides: Partial<InvestmentAccount> = {}): InvestmentAccount {
  return {
    id: 'investment_1',
    taxProfileId: 'profile_1',
    accountType: 'brokerage',
    institutionName: 'Broker',
    accountNickname: null,
    accountLast4: null,
    balanceCents: null,
    costBasisCents: null,
    annualContributionCents: 0,
    employerMatchCents: 0,
    catchUpContributionCents: 0,
    contributionType: null,
    distributionAmountCents: 0,
    isEarlyDistribution: false,
    isRothConversion: false,
    realizedGainsCents: 0,
    realizedLossesCents: 0,
    hasWashSales: false,
    currency: 'USD',
    sortOrder: 0,
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function deductions(overrides: Partial<DeductionPreferences> = {}): DeductionPreferences {
  return {
    id: 'deductions_1',
    taxProfileId: 'profile_1',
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
    metadata: {},
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function baseProfile() {
  return {
    taxYear: 2026,
    personal: personal(),
    filing: filing(),
    household: { members: [] },
    income: { sources: [income()] },
    business: { businesses: [] },
    assets: { assets: [] },
    investments: { accounts: [] },
    rentals: { properties: [] },
    stateResidency: { periods: [residency()] },
    deductions: { preferences: deductions() },
    specialSituations: null,
  };
}

describe('phase 6 validation, audit, and confidence system', () => {
  it('registers all phase 6 sub-engines as versioned validation rules', () => {
    expect(getValidationRulesForEngine('input_validation').length).toBeGreaterThan(0);
    expect(getValidationRulesForEngine('audit_exposure').length).toBeGreaterThan(0);
    expect(getValidationRulesForEngine('analytics_dashboard').length).toBe(0);
  });

  it('blocks filing when identity is missing and explains the blocker', () => {
    const result = runValidationAuditConfidence({
      profile: {
        ...baseProfile(),
        personal: personal({ firstName: '', ssnLast4: null }),
      },
    });

    expect(result.canFile).toBe(false);
    expect(result.validationStatus).toBe('blocked');
    expect(result.filingBlockers.some((blocker) => blocker.includes('Taxpayer legal name'))).toBe(true);
    expect(result.resultGuards.taxReturn.validationStatus).toBe('blocked');
    expect(result.explanationTrail.length).toBeGreaterThan(0);
  });

  it('detects filing status contradictions between single status and spouse data', () => {
    const result = runValidationAuditConfidence({
      profile: {
        ...baseProfile(),
        filing: filing({ filingStatus: 'single' }),
        household: { members: [spouse()] },
      },
    });

    expect(result.canFile).toBe(false);
    expect(result.contradictionIssues.some((item) => item.id === 'single_with_spouse')).toBe(true);
  });

  it('flags crypto proceeds without basis as a cross-form filing blocker', () => {
    const profile = {
      ...baseProfile(),
      income: { sources: [income({ incomeType: 'crypto', amountCents: 2_500_000 })] },
      investments: { accounts: [investment({ accountType: 'crypto_exchange', realizedGainsCents: 2_500_000 })] },
    };
    const federal = runFederalTaxIntelligence({
      profile,
      facts: {
        taxYear: 2026,
        filingStatus: 'single',
        w2Wages: 90000,
        cryptoProceeds: 25000,
      },
    });
    const result = runValidationAuditConfidence({ profile, federal });

    expect(result.canFile).toBe(false);
    expect(result.validationIssues.some((item) => item.id === 'crypto_basis_cross_form_missing')).toBe(true);
    expect(result.resultGuards.federal.validationStatus).not.toBe('valid');
  });

  it('scores deduction risk and evidence gaps for high vehicle deductions', () => {
    const profile = {
      ...baseProfile(),
      income: { sources: [income({ incomeType: '1099_nec', amountCents: 4_000_000 })] },
      business: { businesses: [business()] },
      deductions: { preferences: deductions({ vehicleDeductionCents: 1_800_000 }) },
    };
    const scenarios = detectTaxpayerScenarios(profile);
    const deductionSummary = discoverDeductions({ profile, scenarios });
    const result = runValidationAuditConfidence({
      profile,
      scenarios,
      deductions: deductionSummary,
    });

    expect(result.auditRiskScore).toBeGreaterThanOrEqual(35);
    expect(result.validationIssues.some((item) => item.id === 'vehicle_deduction_high_ratio')).toBe(true);
    expect(result.surfaces.deductions.missingEvidenceDeductionIds.length).toBeGreaterThan(0);
    expect(result.evidence.missingCount).toBeGreaterThan(0);
  });

  it('validates rental depreciation basis and state readiness together', () => {
    const profile = {
      ...baseProfile(),
      income: { sources: [income({ incomeType: 'rental', amountCents: 3_000_000 })] },
      rentals: {
        properties: [
          rental({
            acquisitionDate: null,
            acquisitionCostCents: null,
            landValueCents: null,
            depreciationStartDate: null,
            stateCode: 'NY',
            city: 'New York',
          }),
        ],
      },
      stateResidency: { periods: [residency({ stateCode: 'NY', locality: 'NYC', localTaxJurisdiction: 'NYC' })] },
    };
    const federal = runFederalTaxIntelligence({ profile });
    const states = runStateIntelligence({ profile, federal });
    const result = runValidationAuditConfidence({ profile, federal, states });

    expect(result.canFile).toBe(false);
    expect(result.validationIssues.some((item) => item.id.includes('basis_missing'))).toBe(true);
    expect(result.surfaces.stateCompare.canCompareStates).toBe(true);
    expect(result.surfaces.taxReturns.formQueue.length).toBeGreaterThan(0);
  });

  it('allows a clean simple return to remain fileable with high confidence', () => {
    const profile = baseProfile();
    const scenarios = detectTaxpayerScenarios(profile);
    const federal = runFederalTaxIntelligence({ profile });
    const states = runStateIntelligence({ profile, federal });
    const result = runValidationAuditConfidence({
      profile,
      scenarios,
      federal,
      states,
      evidence: [
        {
          entityType: 'income',
          entityId: 'income_1',
          label: 'Form W-2',
          status: 'verified',
          source: 'document',
          updatedAt: now,
        },
      ],
    });

    expect(result.canFile).toBe(true);
    expect(result.confidenceScore).toBeGreaterThanOrEqual(70);
    expect(result.readinessScore).toBeGreaterThanOrEqual(70);
    expect(result.surfaces.dashboard.filingBlocked).toBe(false);
  });
});

