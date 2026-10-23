import { describe, expect, it } from 'vitest';
import {
  PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS,
  PHASE3_PERSISTED_ENGINE_MAPPING_CONTRACT_VERSION,
  PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS,
  PHASE3_PERSISTED_ENGINE_SELECT_COLUMNS,
  PHASE3_PERSISTED_EXPENSE_CATEGORY_MAPPING,
  PHASE3_PERSISTED_PAYMENT_SOURCE_MAPPING,
  summarizePhase3PersistedEngineMapping,
} from '@/services/tax-engine/phase3-persisted-engine-mapping';

describe('Phase 3 persisted-to-engine mapping contract', () => {
  it('defines one reviewed mapping for every Phase 3 field projected by the loader', () => {
    for (const [table, mappings] of Object.entries(PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS)) {
      const fields = mappings.map(({ field }) => field);
      expect(new Set(fields).size, `${table} has duplicate mapping entries`).toBe(fields.length);
      expect(PHASE3_PERSISTED_ENGINE_SELECT_COLUMNS[table as keyof typeof PHASE3_PERSISTED_ENGINE_SELECT_COLUMNS]
        .split(',')).toEqual(fields);
    }

    expect(Object.keys(PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS)).toEqual([
      'tax_businesses',
      'tax_1099_forms',
      'tax_business_receipts',
      'tax_business_expenses',
      'tax_business_vehicles',
      'tax_business_home_offices',
      'tax_business_assets',
    ]);
  });

  it('keeps structurally mapped fields separate from classification and evidence approval', () => {
    const summary = summarizePhase3PersistedEngineMapping();
    expect(summary).toMatchObject({
      contractVersion: PHASE3_PERSISTED_ENGINE_MAPPING_CONTRACT_VERSION,
      status: 'blocked',
      calculationPermitted: false,
    });
    expect(summary.projectedFieldCount).toBeGreaterThan(80);
    expect(summary.dispositionCounts.candidate).toBeGreaterThan(0);
    expect(summary.dispositionCounts.classification_required).toBeGreaterThan(0);
    expect(summary.dispositionCounts.not_representable).toBeGreaterThan(0);

    const mappingText = JSON.stringify(PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS);
    expect(mappingText).not.toContain('calculationPermitted":true');
    expect(mappingText).not.toContain('verifiedFactCount');
    expect(PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS.length).toBeGreaterThanOrEqual(7);
  });

  it('makes every persisted expense category and payment-source conversion explicit', () => {
    expect(Object.keys(PHASE3_PERSISTED_EXPENSE_CATEGORY_MAPPING).sort()).toEqual([
      'advertising',
      'bank_and_processing_fees',
      'car_and_truck',
      'commissions_and_fees',
      'contract_labor',
      'deductible_meals',
      'depletion',
      'employee_benefits',
      'insurance',
      'internet_and_phone',
      'legal_and_professional',
      'office_expense',
      'other_expenses',
      'pension_profit_sharing',
      'rent_lease_other_business_property',
      'rent_lease_vehicles_machinery_equipment',
      'repairs_and_maintenance',
      'software_subscriptions',
      'supplies',
      'taxes_and_licenses',
      'travel',
      'utilities',
    ]);
    expect(PHASE3_PERSISTED_PAYMENT_SOURCE_MAPPING).toEqual({
      business_account: 'business_bank_account',
      personal_account: 'personal_bank_account',
      credit_card: 'credit_card',
      cash: 'cash',
      other: null,
    });
    expect(PHASE3_PERSISTED_EXPENSE_CATEGORY_MAPPING.car_and_truck.engineCategory).toBeNull();
    expect(PHASE3_PERSISTED_EXPENSE_CATEGORY_MAPPING.depletion.engineCategory).toBeNull();
    expect(PHASE3_PERSISTED_EXPENSE_CATEGORY_MAPPING.pension_profit_sharing.engineCategory).toBeNull();
    expect(PHASE3_PERSISTED_EXPENSE_CATEGORY_MAPPING.internet_and_phone.engineCategory).toBeNull();
  });

  it('blocks known lossy mappings instead of silently coercing persisted amounts', () => {
    const mappings = PHASE3_PERSISTED_ENGINE_FIELD_MAPPINGS;
    const field = (
      table: keyof typeof mappings,
      name: string,
    ) => mappings[table].find((mapping) => mapping.field === name);

    expect(field('tax_business_receipts', 'payment_platform_gross_cents')?.disposition).toBe('not_representable');
    expect(field('tax_businesses', 'recipient')?.disposition).toBe('classification_required');
    expect(field('tax_business_expenses', 'deductible_amount_cents')?.disposition).toBe('not_representable');
    expect(field('tax_business_home_offices', 'indirect_utilities_insurance_cents')?.disposition).toBe('not_representable');
    expect(field('tax_business_assets', 'section_1245_recapture_cents')?.disposition).toBe('not_representable');
    expect(field('tax_1099_forms', 'misc_box3_other_income_cents')?.disposition).toBe('classification_required');
    expect(field('tax_business_vehicles', 'documentation_verified')?.disposition).toBe('classification_required');

    const releaseBlockers = PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS.join(' ');
    expect(PHASE3_PERSISTED_ENGINE_MAPPING_RELEASE_BLOCKERS.every((blocker) => blocker.startsWith('Phase 3'))).toBe(true);
    expect(releaseBlockers).toContain('no Schedule C inputs');
    expect(releaseBlockers).toContain('Schedule C Part III worksheet');
    expect(releaseBlockers).toContain('Form 4562');
  });
});
