import { describe, expect, it } from 'vitest';
import {
  getStateIntelligenceRule,
  getStateIntelligenceRules,
  runStateIntelligence,
} from '../src/engines/states';

describe('state intelligence engine', () => {
  it('registers all 50 states plus Washington DC with source-backed annual rules', () => {
    const rules = getStateIntelligenceRules();

    expect(rules).toHaveLength(51);
    expect(rules.every((rule) => rule.taxYear === 2026)).toBe(true);
    expect(rules.every((rule) => rule.sourceReferences.length > 0)).toBe(true);
    expect(getStateIntelligenceRule('CA')?.formRules).toContain('Form 540');
    expect(getStateIntelligenceRule('DC')?.stateName).toBe('District of Columbia');
  });

  it('returns enterprise output fields for a no-income-tax state', () => {
    const result = runStateIntelligence({
      facts: {
        primaryState: 'TX',
        filingStatus: 'single',
        federalAgi: 150000,
        federalTaxableIncome: 135400,
        grossIncome: 150000,
      },
    });
    const texas = result.states.find((state) => state.stateCode === 'TX');

    expect(texas).toBeDefined();
    expect(texas?.stateTaxLiability).toBe(0);
    expect(texas?.effectiveStateTaxRate).toBe(0);
    expect(texas?.requiredForms).toContain('No broad individual income tax return');
    expect(texas?.filingRequirements[0]).toContain('No broad individual income tax');
    expect(texas?.confidenceScore).toBeGreaterThanOrEqual(80);
    expect(texas?.auditTrail.length).toBeGreaterThan(0);
    expect(result.surfaces.stateCompare.rows).toHaveLength(51);
  });

  it('models local tax and return form queue for New York City residents', () => {
    const result = runStateIntelligence({
      facts: {
        primaryState: 'NY',
        filingStatus: 'single',
        federalAgi: 180000,
        federalTaxableIncome: 165400,
        grossIncome: 180000,
        allocations: [
          {
            stateCode: 'NY',
            income: 180000,
            locality: 'NYC',
            residencyType: 'resident',
          },
        ],
      },
    });
    const newYork = result.states.find((state) => state.stateCode === 'NY');

    expect(newYork?.stateTaxLiability).toBeGreaterThan(0);
    expect(newYork?.localTax).toBeGreaterThan(0);
    expect(newYork?.requiredForms.some((form) => form.includes('NYC'))).toBe(true);
    expect(result.surfaces.taxReturns.formQueue.some((form) => form.includes('IT-201'))).toBe(true);
  });

  it('applies PA/NJ wage reciprocity to tax wages in the resident state', () => {
    const result = runStateIntelligence({
      facts: {
        primaryState: 'PA',
        filingStatus: 'single',
        federalAgi: 90000,
        federalTaxableIncome: 75400,
        grossIncome: 90000,
        allocations: [
          {
            stateCode: 'NJ',
            residentStateCode: 'PA',
            workStateCode: 'NJ',
            incomeType: 'w2',
            income: 90000,
          },
        ],
      },
    });

    expect(result.allocations[0]?.reciprocityApplied).toBe(true);
    expect(result.allocations[0]?.taxableStateCode).toBe('PA');
    expect(result.states.some((state) => state.stateCode === 'PA' && state.stateTaxLiability > 0)).toBe(true);
  });

  it('surfaces Washington capital gains filing risk even without ordinary income tax', () => {
    const result = runStateIntelligence({
      facts: {
        primaryState: 'WA',
        filingStatus: 'single',
        federalAgi: 600000,
        federalTaxableIncome: 585400,
        grossIncome: 600000,
        longTermCapitalGains: 500000,
      },
    });
    const washington = result.states.find((state) => state.stateCode === 'WA');

    expect(washington?.capitalGainsTax).toBe(16100);
    expect(washington?.stateTaxLiability).toBe(16100);
    expect(washington?.requiredForms.some((form) => form.toLowerCase().includes('capital gains'))).toBe(true);
  });

  it('builds relocation projections and future state simulations for state compare', () => {
    const result = runStateIntelligence({
      facts: {
        primaryState: 'CA',
        filingStatus: 'single',
        federalAgi: 250000,
        federalTaxableIncome: 235400,
        grossIncome: 250000,
        relocationTargets: ['TX', 'FL'],
        projectionYears: [5],
      },
    });

    expect(result.surfaces.simulations.futureStateSimulations).toHaveLength(2);
    expect(result.surfaces.simulations.relocationProjections).toHaveLength(2);
    expect(result.surfaces.simulations.relocationProjections[0]?.annualTaxDifference).toBeGreaterThan(0);
  });

  it('detects missing local jurisdiction and residency date gaps as readiness warnings', () => {
    const result = runStateIntelligence({
      profile: {
        taxYear: 2026,
        filing: {
          filingStatus: 'single',
        } as never,
        stateResidency: {
          periods: [
            {
              stateCode: 'PA',
              residencyType: 'resident',
              startDate: '',
              endDate: null,
              isDomicile: true,
              isPrimary: true,
              workedInState: true,
              allocationPercent: 1,
              locality: null,
              localTaxJurisdiction: null,
            } as never,
          ],
        },
      },
      facts: {
        federalAgi: 100000,
        grossIncome: 100000,
      },
    });
    const pennsylvania = result.states.find((state) => state.stateCode === 'PA');

    expect(result.validation.status).toBe('warning');
    expect(pennsylvania?.missingInformation).toContain('Residency start date');
    expect(pennsylvania?.missingInformation).toContain('Local tax jurisdiction');
  });
});

