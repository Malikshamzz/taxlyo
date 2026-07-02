import { describe, expect, it } from 'vitest';
import { ALL_STATE_CODES } from '../src/data/tax/2026/states/income-tax';
import {
  DEDUCTION_REGISTRY,
  discoverDeductions,
  STATE_DEDUCTION_REGISTRY,
} from '../src/engines/deductions';
import type { DeductionCategory } from '../src/engines/deductions';
import type { ScenarioDetectionProfile } from '../src/engines/scenarios';
import type {
  BusinessProfileEntry,
  DeductionPreferences,
  IncomeSource,
  StateResidencyPeriod,
} from '../src/types/profile.types';

const now = '2026-02-01T00:00:00.000Z';

function income(overrides: Partial<IncomeSource>): IncomeSource {
  return {
    id: 'income_1',
    taxProfileId: 'profile_1',
    businessProfileId: null,
    incomeType: '1099_nec',
    payerName: 'Client',
    amountCents: 12_000_000,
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

function business(overrides: Partial<BusinessProfileEntry>): BusinessProfileEntry {
  return {
    id: 'business_1',
    taxProfileId: 'profile_1',
    businessEntityId: null,
    businessName: 'Taylor Growth Agency LLC',
    entityType: 'llc',
    taxClassification: 'disregarded_entity',
    industry: 'Marketing agency',
    occupation: null,
    naicsCode: null,
    businessActivity: 'Client marketing services',
    isCreator: false,
    isAgency: true,
    isRealtor: false,
    isTrucker: false,
    isFarmer: false,
    isFisherman: false,
    isAirbnbHost: false,
    einLast4: null,
    stateOfFormation: 'TX',
    startDate: '2024-01-01',
    endDate: null,
    usesHomeOffice: true,
    homeOfficeSqft: 120,
    homeTotalSqft: 1200,
    accountingMethod: 'cash',
    hasEmployees: false,
    has1099Contractors: true,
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

describe('phase 3 deduction discovery engine', () => {
  it('builds a centralized 1000+ deduction registry with required categories', () => {
    expect(DEDUCTION_REGISTRY.length).toBeGreaterThanOrEqual(1000);

    const categories = new Set(DEDUCTION_REGISTRY.map((deduction) => deduction.category));
    const requiredCategories: DeductionCategory[] = [
      'personal',
      'itemized',
      'above_the_line',
      'self_employed',
      'business',
      'industry_specific',
      'rental_property',
      'investment',
      'crypto',
      'retirement',
      'education',
      'healthcare',
      'energy',
      'state_specific',
    ];

    for (const category of requiredCategories) {
      expect(categories.has(category), `${category} is represented`).toBe(true);
    }
  });

  it('generates state-specific deduction intelligence for all 50 states plus DC', () => {
    for (const stateCode of ALL_STATE_CODES) {
      const stateNodes = STATE_DEDUCTION_REGISTRY.filter((deduction) => deduction.stateCode === stateCode);
      expect(stateNodes.length, `${stateCode} state deduction nodes`).toBeGreaterThanOrEqual(20);
      expect(stateNodes.every((deduction) => deduction.requiredForms.length > 0)).toBe(true);
    }
  });

  it('discovers agency deductions, evidence confidence, state nodes, and surface outputs', () => {
    const profile: ScenarioDetectionProfile = {
      taxYear: 2026,
      income: {
        sources: [
          income({
            description: 'Marketing agency retainer',
            payerName: 'Acme Client',
            amountCents: 15_000_000,
          }),
        ],
      },
      business: { businesses: [business({})] },
      stateResidency: { periods: [residency()] },
      deductions: { preferences: deductions() },
    };

    const result = discoverDeductions({
      profile,
      claimedDeductions: [{ deductionId: 'business.saas', amountCents: 120_000 }],
      evidence: [
        { deductionId: 'business.saas', evidenceId: 'receipt', status: 'uploaded' },
        { deductionId: 'business.saas', evidenceId: 'payment', status: 'uploaded' },
        { deductionId: 'business.saas', evidenceId: 'business_purpose', status: 'uploaded' },
      ],
      optimization: {
        homeOffice: {
          officeSquareFeet: 120,
          totalSquareFeet: 1200,
          actualExpenseCents: 230_000,
        },
      },
    });

    const saas = result.results.find((deduction) => deduction.deductionId === 'business.saas');
    const contractors = result.results.find((deduction) => deduction.deductionId === 'business.contractors');
    const homeOffice = result.results.find((deduction) => deduction.deductionId === 'business.home_office_actual');

    expect(saas?.eligibilityStatus).toBe('eligible');
    expect(saas?.confidenceBand).toBe('high');
    expect(contractors?.eligibilityStatus).toBe('potential');
    expect(homeOffice?.optimization?.recommendation).toContain('actual home office method');
    expect(result.results.some((deduction) => deduction.deductionId === 'state.tx.business_expense')).toBe(true);
    expect(result.surfaces.dashboard.availableCount).toBeGreaterThan(0);
    expect(result.surfaces.taxReturns.formQueue).toContain('Schedule C');
    expect(result.knowledgeGraph.nodes.deductions.length).toBe(DEDUCTION_REGISTRY.length);
  });

  it('flags high-risk deductions when claimed amounts overwhelm income and evidence is missing', () => {
    const profile: ScenarioDetectionProfile = {
      taxYear: 2026,
      income: {
        sources: [income({ incomeType: 'w2', amountCents: 5_500_000, description: 'W-2 wages' })],
      },
      stateResidency: { periods: [residency()] },
      deductions: { preferences: deductions({ charitableCashCents: 5_000_000 }) },
    };

    const result = discoverDeductions({ profile });
    const charity = result.results.find((deduction) => deduction.deductionId === 'itemized.charitable_cash');

    expect(charity?.eligibilityStatus).toBe('needs_info');
    expect(charity?.riskLevel).toBe('high');
    expect(charity?.missingInformation).toContain('Receipt, invoice, or statement');
  });

  it('optimizes vehicle deduction methods without performing final tax calculations', () => {
    const profile: ScenarioDetectionProfile = {
      taxYear: 2026,
      income: {
        sources: [income({ amountCents: 9_000_000, description: 'Real estate commissions' })],
      },
      business: {
        businesses: [
          business({
            businessName: 'Taylor Realty',
            industry: 'Real estate',
            businessActivity: 'Realtor services',
            isAgency: false,
            isRealtor: true,
          }),
        ],
      },
      stateResidency: { periods: [residency()] },
      deductions: { preferences: deductions({ vehicleDeductionCents: 100_000 }) },
    };

    const result = discoverDeductions({
      profile,
      optimization: {
        vehicle: {
          businessMiles: 5_000,
          actualExpenseCents: 200_000,
          standardMileageRateCents: 72,
        },
      },
    });
    const mileage = result.results.find((deduction) => deduction.deductionId === 'business.mileage');

    expect(mileage?.optimization?.recommendation).toContain('standard mileage method');
    expect(mileage?.optimization?.estimatedBestAmountCents).toBe(360_000);
    expect(result.surfaces.simulations.scenarioAdjustments.some((item) => item.deductionId === 'business.mileage')).toBe(true);
  });
});
