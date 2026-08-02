import { describe, expect, it } from 'vitest';
import { getFederalTaxRules } from '../src/data/tax';
import { createFederalFactsFromProfile, runFederalTaxIntelligence } from '../src/engines/federal';
import type { FederalCalculationEngineId } from '../src/engines/federal';
import type {
  DeductionPreferences,
  FilingProfile,
  IncomeSource,
  StateResidencyPeriod,
} from '../src/types/profile.types';

const now = '2026-03-01T00:00:00.000Z';

function income(overrides: Partial<IncomeSource>): IncomeSource {
  return {
    id: 'income_1',
    taxProfileId: 'profile_1',
    businessProfileId: null,
    incomeType: 'w2',
    payerName: 'Employer',
    amountCents: 0,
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

function filing(overrides: Partial<FilingProfile> = {}): FilingProfile {
  return {
    id: 'filing_1',
    taxProfileId: 'profile_1',
    filingStatus: 'single',
    efileConsent: false,
    priorYearAgiCents: null,
    priorYearPin: null,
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

describe('phase 4 federal tax intelligence engine', () => {
  it('runs every federal sub-engine with traceable audit records', () => {
    const result = runFederalTaxIntelligence({
      facts: {
        taxYear: 2026,
        filingStatus: 'married_jointly',
        w2Wages: 180000,
        selfEmploymentIncome: 40000,
        longTermCapitalGains: 20000,
        qualifiedDividends: 5000,
        interestIncome: 2000,
        itemizedDeductions: 28000,
        qbiW2Wages: 0,
        credits: {
          qualifyingChildrenUnder17: 2,
          dependentCareExpenses: 4000,
          solarCredit: 1200,
        },
      },
    });

    const engines = new Set(result.auditTrail.map((record) => record.engine));
    const requiredEngines: FederalCalculationEngineId[] = [
      'income_classification',
      'taxable_income',
      'federal_brackets',
      'self_employment_tax',
      'qbi',
      'capital_gains',
      'crypto_tax',
      'rental_tax',
      'credits',
      'amt',
      'niit',
      'additional_medicare',
      'loss_carryovers',
      'form_mapping',
      'cross_form_validation',
      'audit_trail',
    ];

    for (const engine of requiredEngines) {
      expect(engines.has(engine), `${engine} audit record exists`).toBe(true);
    }
    expect(result.auditTrail.every((record) => record.ruleReferences.length > 0)).toBe(true);
    expect(result.auditTrail.every((record) => record.formulaLogic.length > 0)).toBe(true);
    expect(result.auditTrail.every((record) => record.confidenceScore > 0)).toBe(true);
    expect(result.taxableIncome).toBeGreaterThan(0);
    expect(result.federalTax).toBeGreaterThan(0);
    expect(result.forms.requiredForms).toContain('Schedule SE');
    expect(result.forms.requiredForms).toContain('Form 8995');
    expect(result.forms.requiredForms).toContain('Schedule D');
    expect(result.forms.requiredForms).toContain('Form 5695');
  });

  it('uses annual IRS rule data for standard deductions and brackets', () => {
    const result = runFederalTaxIntelligence({
      facts: {
        taxYear: 2026,
        filingStatus: 'single',
        w2Wages: 100000,
      },
    });
    const rules = getFederalTaxRules(2026);

    expect(result.taxableIncomeBreakdown.standardDeduction).toBe(rules.standardDeductions.single);
    expect(result.taxableIncome).toBe(100000 - rules.standardDeductions.single);
    expect(result.bracketTax.bracketsApplied.length).toBeGreaterThan(1);
    expect(result.marginalTaxRate).toBeGreaterThan(0);
  });

  it('calculates high-income NIIT and Additional Medicare Tax', () => {
    const result = runFederalTaxIntelligence({
      facts: {
        taxYear: 2026,
        filingStatus: 'single',
        w2Wages: 260000,
        interestIncome: 20000,
        ordinaryDividends: 10000,
        longTermCapitalGains: 90000,
      },
    });

    expect(result.additionalTaxes.netInvestmentIncomeTax).toBeGreaterThan(0);
    expect(result.additionalTaxes.additionalMedicareTax).toBeGreaterThan(0);
    expect(result.forms.requiredForms).toContain('Form 8960 review');
    expect(result.effectiveTaxRate).toBeGreaterThan(0);
  });

  it('flags crypto cost basis gaps through cross-form validation', () => {
    const result = runFederalTaxIntelligence({
      facts: {
        taxYear: 2026,
        filingStatus: 'single',
        w2Wages: 75000,
        cryptoProceeds: 25000,
      },
    });

    expect(result.validation.status).toBe('warning');
    expect(result.validation.issues.some((issue) => issue.id === 'crypto_basis_missing')).toBe(true);
    expect(result.forms.requiredForms).toContain('Form 8949');
    expect(result.crypto.taxableEventsDetected).toContain('sell_or_trade');
  });

  it('adapts canonical profile cents into federal facts', () => {
    const result = runFederalTaxIntelligence({
      profile: {
        taxYear: 2026,
        filing: {
          id: 'filing_1',
          taxProfileId: 'profile_1',
          filingStatus: 'single',
          efileConsent: true,
          priorYearAgiCents: null,
          priorYearPin: null,
          identityProtectionPin: null,
          directDepositRouting: null,
          directDepositAccount: null,
          directDepositType: null,
          metadata: {},
          createdAt: now,
          updatedAt: now,
        },
        income: {
          sources: [
            income({ incomeType: 'w2', amountCents: 8_000_000 }),
            income({ id: 'income_2', incomeType: '1099_nec', amountCents: 2_000_000 }),
          ],
        },
        stateResidency: { periods: [residency()] },
        deductions: {
          preferences: deductions({
            studentLoanInterestCents: 100_000,
            hsaContributionCents: 200_000,
          }),
        },
      },
    });

    expect(result.income.ordinaryIncome).toBe(80000);
    expect(result.income.selfEmploymentIncome).toBe(20000);
    expect(result.taxableIncomeBreakdown.adjustments.hsa).toBe(2000);
    expect(result.taxableIncomeBreakdown.adjustments.studentLoanInterest).toBe(1000);
    expect(result.forms.requiredForms).toContain('Schedule SE');
    expect(result.forms.requiredForms).toContain('Form 8889');
  });

  it('coordinates qualifying surviving spouse with married filing jointly rules', () => {
    const result = runFederalTaxIntelligence({
      facts: {
        taxYear: 2026,
        filingStatus: 'qualifying_surviving_spouse',
        w2Wages: 150000,
      },
    });

    expect(result.filingStatus).toBe('married_jointly');
    expect(result.taxableIncomeBreakdown.standardDeduction).toBe(getFederalTaxRules(2026).standardDeductions.married_jointly);
  });

  it('uses capital-asset proceeds and basis instead of a generic income-row amount', () => {
    const facts = createFederalFactsFromProfile({
      profile: {
        taxYear: 2026,
        filing: filing({ filingStatus: 'single' }),
        income: {
          sources: [
            income({
              incomeType: 'stock_gains',
              amountCents: 999_999,
              metadata: { holdingPeriod: 'long_term', proceedsCents: 8_000_000, costBasisCents: 5_000_000 },
            }),
            income({
              id: 'stock-loss',
              incomeType: 'stock_losses',
              amountCents: 1,
              metadata: { holdingPeriod: 'short_term', proceedsCents: 500_000, costBasisCents: 850_000 },
            }),
            income({
              id: 'crypto-gain',
              incomeType: 'crypto',
              amountCents: 123,
              metadata: { holdingPeriod: 'short_term', proceedsCents: 2_000_000, costBasisCents: 1_500_000 },
            }),
          ],
        },
      },
    });

    expect(facts.longTermCapitalGains).toBe(30_000);
    expect(facts.capitalLossCarryover).toBe(3_500);
    expect(facts.cryptoShortTermGains).toBe(5_000);
    expect(facts.cryptoProceeds).toBe(20_000);
    expect(facts.cryptoCostBasis).toBe(15_000);
  });
});
