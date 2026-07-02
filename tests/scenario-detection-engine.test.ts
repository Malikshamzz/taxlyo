import { describe, expect, it } from 'vitest';
import { detectTaxpayerScenarios, SCENARIO_REGISTRY } from '../src/engines/scenarios';
import type { ScenarioCategory, ScenarioDetectionProfile } from '../src/engines/scenarios';
import type {
  BusinessProfileEntry,
  DeductionPreferences,
  IncomeSource,
  StateResidencyPeriod,
} from '../src/types/profile.types';

const now = '2026-01-15T00:00:00.000Z';

function income(overrides: Partial<IncomeSource>): IncomeSource {
  return {
    id: 'income_1',
    taxProfileId: 'profile_1',
    businessProfileId: null,
    incomeType: 'w2',
    payerName: null,
    amountCents: 0,
    federalTaxWithheldCents: 0,
    stateTaxWithheldCents: 0,
    currency: 'USD',
    stateCode: null,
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
    businessName: 'Test Business',
    entityType: 'sole_proprietorship',
    taxClassification: 'sole_proprietorship',
    industry: null,
    occupation: null,
    naicsCode: null,
    businessActivity: null,
    isCreator: false,
    isAgency: false,
    isRealtor: false,
    isTrucker: false,
    isFarmer: false,
    isFisherman: false,
    isAirbnbHost: false,
    einLast4: null,
    stateOfFormation: null,
    startDate: null,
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

function residency(overrides: Partial<StateResidencyPeriod>): StateResidencyPeriod {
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

describe('phase 2 scenario detection engine', () => {
  it('ships a broad master registry with every required scenario category', () => {
    expect(SCENARIO_REGISTRY.length).toBeGreaterThanOrEqual(100);

    const categories = new Set(SCENARIO_REGISTRY.map((scenario) => scenario.category));
    const requiredCategories: ScenarioCategory[] = [
      'employment',
      'self_employment',
      'gig_economy',
      'business_entity',
      'real_estate',
      'investment',
      'family',
      'housing',
      'retirement',
      'education',
      'farm',
      'fishing',
      'military',
      'foreign_income',
      'energy_credit',
      'healthcare',
    ];

    for (const category of requiredCategories) {
      expect(categories.has(category), `${category} category is registered`).toBe(true);
    }
  });

  it('detects an agency owner single-member LLC in Texas and expands only relevant questions', () => {
    const profile: ScenarioDetectionProfile = {
      taxYear: 2026,
      income: {
        sources: [
          income({
            incomeType: '1099_nec',
            payerName: 'Acme Client',
            amountCents: 15_000_000,
            stateCode: 'TX',
            description: 'Marketing agency retainer',
          }),
        ],
      },
      business: {
        businesses: [
          business({
            businessName: 'Taylor Growth Agency LLC',
            entityType: 'llc',
            taxClassification: 'disregarded_entity',
            industry: 'Marketing agency',
            businessActivity: 'Client marketing services',
            isAgency: true,
            usesHomeOffice: true,
            has1099Contractors: true,
            stateOfFormation: 'TX',
          }),
        ],
      },
      stateResidency: { periods: [residency({ stateCode: 'TX' })] },
      deductions: { preferences: deductions() },
    };

    const result = detectTaxpayerScenarios(profile);
    const scenarioIds = result.scenarios.map((scenario) => scenario.scenarioId);

    expect(scenarioIds).toContain('self.agency_owner');
    expect(scenarioIds).toContain('entity.single_member_llc');
    expect(scenarioIds).toContain('entity.contractor_payer');
    expect(result.requiredForms).toContain('Schedule C');
    expect(result.requiredForms).toContain('Schedule SE');
    expect(result.eligibleDeductions).toContain('Contractors');
    expect(result.eligibleDeductions).toContain('Software');
    expect(result.eligibleCredits).toContain('Qualified Business Income deduction review');
    expect(result.stateConsiderations.some((item) => item.includes('Texas: no broad individual income tax'))).toBe(true);
    expect(result.missingInformation).toContain('Home office square footage and total home square footage');
    expect(result.dynamicQuestions.map((question) => question.id)).toContain('home-office');
    expect(result.dynamicQuestions.map((question) => question.id)).not.toContain('rental-property');
  });

  it('detects rental property intelligence without running tax calculations', () => {
    const profile: ScenarioDetectionProfile = {
      taxYear: 2026,
      income: {
        sources: [
          income({
            incomeType: 'rental',
            payerName: 'Tenant',
            amountCents: 36_000_00,
            stateCode: 'CA',
            description: 'Residential rental income',
          }),
        ],
      },
      rentals: {
        properties: [
          {
            id: 'rental_1',
            taxProfileId: 'profile_1',
            assetRecordId: null,
            propertyType: 'residential',
            addressLine1: '10 Main St',
            addressLine2: null,
            city: 'Los Angeles',
            stateCode: 'CA',
            zipCode: '90001',
            grossRentalIncomeCents: 36_000_00,
            mortgageInterestCents: 12_000_00,
            propertyTaxCents: 5_000_00,
            insuranceCents: 1_200_00,
            repairsMaintenanceCents: 3_000_00,
            hoaFeesCents: 0,
            managementFeesCents: 0,
            utilitiesCents: 0,
            otherExpensesCents: 0,
            acquisitionDate: null,
            acquisitionCostCents: null,
            landValueCents: null,
            depreciationStartDate: null,
            accumulatedDepreciationCents: 0,
            personalUseDays: 0,
            rentalDays: 365,
            isActive: true,
            sortOrder: 0,
            metadata: {},
            createdAt: now,
            updatedAt: now,
          },
        ],
      },
      stateResidency: { periods: [residency({ stateCode: 'CA' })] },
    };

    const result = detectTaxpayerScenarios(profile);
    const rental = result.scenarios.find((scenario) => scenario.scenarioId === 'real_estate.rental_owner');

    expect(rental).toBeDefined();
    expect(rental?.requiredForms).toContain('Schedule E');
    expect(rental?.eligibleDeductions).toContain('Depreciation');
    expect(rental?.missingInformation).toContain('Purchase date, cost basis, land value, and depreciation start date');
    expect(result.dynamicQuestions.map((question) => question.id)).toContain('rental-depreciation');
    expect(result.stateConsiderations.some((item) => item.includes('California: state income tax filing'))).toBe(true);
  });
});
