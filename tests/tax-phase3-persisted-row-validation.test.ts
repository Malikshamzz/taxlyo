import { describe, expect, it } from 'vitest';
import { validatePersistedPhase3RowShapes } from '@/services/tax-engine/phase3-persisted-row-validation';

describe('persisted Phase 3 row validation', () => {
  it('accepts correctly shaped persisted classifications, reconciliations, and business facts', () => {
    expect(validatePersistedPhase3RowShapes({
      tax_businesses: [{
        business_name: 'Example Consulting',
        recipient: 'primary',
        entity_type: 'sole_proprietorship',
        activity_type: 'consulting',
        accounting_method: 'cash',
        is_specified_service_trade_or_business: false,
        uses_agricultural_or_horticultural_cooperative: false,
      }],
      tax_1099_forms: [{ business_id: 'business-1', payer_name: 'Example Payer', form_type: '1099_nec', recipient: 'primary', reporting_status: 'original' }],
      tax_business_receipts: [{ business_id: 'business-1' }],
      tax_business_expenses: [{
        business_id: 'business-1',
        category: 'supplies',
        payment_source: 'personal_account',
        business_use_percentage: '62.50',
        documentation_verified: false,
        is_personal_disallowed: false,
        capitalization_required: false,
      }],
      tax_business_vehicles: [{
        business_id: 'business-1',
        vehicle_description: 'Business vehicle',
        calculation_method: 'standard_mileage',
        business_miles: 0,
        commuting_miles: 0,
        personal_miles: 0,
        documentation_verified: false,
      }],
      tax_business_home_offices: [{
        business_id: 'business-1',
        calculation_method: 'simplified',
        office_square_footage: 150,
        total_home_square_footage: 1_500,
        is_exclusive_use: true,
        is_regular_use: true,
        is_principal_place_of_business: true,
      }],
      tax_business_assets: [{
        business_id: 'business-1',
        asset_description: 'Work computer',
        asset_type: 'computer',
        is_de_minimis_safe_harbor: false,
        bonus_depreciation_claimed: false,
        depreciation_method: 'macrs_200_db',
        business_use_percentage: 100,
        bonus_depreciation_rate_percent: 100,
        recovery_period_years: '5.0',
        date_placed_in_service: '2025-01-20',
      }],
    })).toEqual([]);
  });

  it('blocks invalid enum, numeric, relationship, and date values without echoing persisted values', () => {
    const issues = validatePersistedPhase3RowShapes({
      tax_businesses: [{
        business_name: 'Example Consulting',
        recipient: 'joint',
        entity_type: 'unrecognized-entity',
        activity_type: 'other',
        accounting_method: 'other',
        is_specified_service_trade_or_business: false,
        uses_agricultural_or_horticultural_cooperative: false,
      }],
      tax_1099_forms: [{ payer_name: 'Example Payer', form_type: 'unknown-form', recipient: 'child', reporting_status: 'original' }],
      tax_business_receipts: [{ business_id: null }],
      tax_business_expenses: [{
        business_id: 'business-1',
        category: 'other_expenses',
        payment_source: 'cash',
        business_use_percentage: 100.001,
        documentation_verified: false,
        is_personal_disallowed: false,
        capitalization_required: false,
      }],
      tax_business_vehicles: [{
        business_id: 'business-1',
        vehicle_description: 'Business vehicle',
        calculation_method: 'standard_mileage',
        business_miles: -1,
        commuting_miles: 0,
        personal_miles: 0,
        documentation_verified: false,
      }],
      tax_business_home_offices: [{
        business_id: 'business-1',
        calculation_method: 'simplified',
        office_square_footage: 200,
        total_home_square_footage: '150',
        is_exclusive_use: true,
        is_regular_use: true,
        is_principal_place_of_business: true,
      }],
      tax_business_assets: [{
        business_id: 'business-1',
        asset_description: 'Work computer',
        asset_type: 'computer',
        depreciation_method: 'macrs_200_db',
        business_use_percentage: 75,
        bonus_depreciation_rate_percent: 101,
        recovery_period_years: 5,
        date_placed_in_service: '2025-02-30',
      }],
    });

    expect(issues).toEqual(expect.arrayContaining([
      'tax_businesses row 1.recipient must be primary or spouse.',
      'tax_businesses row 1.entity_type must be a recognized business entity type.',
      'tax_1099_forms row 1.form_type must be a supported Form 1099 type.',
      'tax_1099_forms row 1.recipient must be primary or spouse.',
      'tax_1099_forms row 1.business_id must identify an owner-scoped business.',
      'tax_business_receipts row 1.business_id must identify an owner-scoped business.',
      'tax_business_expenses row 1.business_use_percentage must be a percentage from 0 through 100 with at most two decimal places.',
      'tax_business_vehicles row 1.business_miles must be a non-negative safe integer mileage amount.',
      'tax_business_home_offices row 1.total_home_square_footage cannot be less than office_square_footage.',
      'tax_business_assets row 1.bonus_depreciation_rate_percent must be an integer percentage from 0 through 100.',
      'tax_business_assets row 1.date_placed_in_service must be a valid ISO calendar date.',
    ]));
    expect(issues.join(' ')).not.toContain('unrecognized-entity');
    expect(issues.join(' ')).not.toContain('2025-02-30');
  });

  it('rejects missing selected fact fields while preserving explicit zero and false values', () => {
    expect(validatePersistedPhase3RowShapes({
      tax_business_vehicles: [{
        business_id: 'business-1',
        vehicle_description: 'Business vehicle',
        calculation_method: 'standard_mileage',
        business_miles: 0,
        commuting_miles: 0,
        personal_miles: 0,
        documentation_verified: false,
      }],
      tax_business_expenses: [{
        business_id: 'business-1',
        category: 'supplies',
        payment_source: 'cash',
        business_use_percentage: 0,
        documentation_verified: false,
        is_personal_disallowed: false,
        capitalization_required: false,
      }],
    })).toEqual([]);

    expect(validatePersistedPhase3RowShapes({
      tax_business_vehicles: [{
        business_id: 'business-1',
        vehicle_description: 'Business vehicle',
        calculation_method: 'standard_mileage',
        commuting_miles: 0,
        personal_miles: 0,
        documentation_verified: false,
      }],
    })).toContain('tax_business_vehicles row 1.business_miles must be a non-negative safe integer mileage amount.');
  });

  it('blocks a legacy business row whose recipient remains unresolved', () => {
    expect(validatePersistedPhase3RowShapes({
      tax_businesses: [{ recipient: null }],
    })).toContain('tax_businesses row 1.recipient must be primary or spouse.');
  });
});
