type Phase3FactRow = Readonly<Record<string, unknown>>;

export type Phase3PersistedFactTable =
  | 'tax_businesses'
  | 'tax_1099_forms'
  | 'tax_business_receipts'
  | 'tax_business_expenses'
  | 'tax_business_vehicles'
  | 'tax_business_home_offices'
  | 'tax_business_assets';

export type Phase3PersistedFactRows = Readonly<Partial<
  Record<Phase3PersistedFactTable, readonly Phase3FactRow[]>
>>;

type RowRule = {
  readonly field: string;
  readonly description: string;
  readonly valid: (value: unknown, row: Phase3FactRow) => boolean;
};

const valuesAre = (allowed: readonly string[]) => (value: unknown): boolean =>
  typeof value === 'string' && allowed.includes(value);

const isBoolean = (value: unknown): boolean => typeof value === 'boolean';

function readFiniteNumber(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && value.trim().length === 0) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function isSafeNonNegativeInteger(value: unknown): boolean {
  const number = readFiniteNumber(value);
  return number !== null && Number.isSafeInteger(number) && number >= 0;
}

function isNonNegativeIntegerAtMost(maximum: number) {
  return (value: unknown): boolean => {
    const number = readFiniteNumber(value);
    return number !== null && Number.isSafeInteger(number) && number >= 0 && number <= maximum;
  };
}

function isPositiveIntegerAtMost(maximum: number) {
  return (value: unknown): boolean => {
    const number = readFiniteNumber(value);
    return number !== null && Number.isSafeInteger(number) && number > 0 && number <= maximum;
  };
}

function isPercentage(value: unknown): boolean {
  const number = readFiniteNumber(value);
  return number !== null
    && number >= 0
    && number <= 100
    && Number.isSafeInteger(number * 100);
}

function isPositiveOneDecimalNumber(value: unknown): boolean {
  const number = readFiniteNumber(value);
  return number !== null && number > 0 && number <= 999.9 && Number.isSafeInteger(number * 10);
}

function isIsoDate(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

const enumRules: Readonly<Partial<Record<Phase3PersistedFactTable, readonly RowRule[]>>> = {
  tax_businesses: [
    {
      field: 'recipient',
      description: 'primary or spouse',
      valid: valuesAre(['primary', 'spouse']),
    },
    {
      field: 'entity_type',
      description: 'a recognized business entity type',
      valid: valuesAre(['sole_proprietorship', 'single_member_llc', 'partnership_activity', 'statutory_employee']),
    },
    {
      field: 'activity_type',
      description: 'a recognized business activity type',
      valid: valuesAre(['freelance', 'creator', 'gig_economy', 'contractor', 'consulting', 'retail', 'service', 'other']),
    },
    {
      field: 'accounting_method',
      description: 'cash, accrual, or other',
      valid: valuesAre(['cash', 'accrual', 'other']),
    },
  ],
  tax_1099_forms: [
    { field: 'form_type', description: 'a supported Form 1099 type', valid: valuesAre(['1099_nec', '1099_k', '1099_misc']) },
    { field: 'recipient', description: 'primary or spouse', valid: valuesAre(['primary', 'spouse']) },
    {
      field: 'reporting_status',
      description: 'a supported original, corrected, or disputed status',
      valid: valuesAre(['original', 'corrected_replacement', 'duplicate_disputed']),
    },
  ],
  tax_business_receipts: [{
    field: 'inventory_valuation_method',
    description: 'null or a supported Schedule C Part III inventory valuation method',
    valid: (value) => value === null || value === undefined || ['cost', 'lower_of_cost_or_market', 'other'].includes(String(value)),
  }],
  tax_business_expenses: [
    {
      field: 'category',
      description: 'a supported Schedule C expense category',
      valid: valuesAre([
        'advertising', 'car_and_truck', 'commissions_and_fees', 'contract_labor', 'depletion',
        'employee_benefits', 'insurance', 'legal_and_professional', 'office_expense',
        'pension_profit_sharing', 'rent_lease_vehicles_machinery_equipment', 'rent_lease_other_business_property',
        'repairs_and_maintenance', 'supplies', 'taxes_and_licenses', 'travel', 'deductible_meals',
        'utilities', 'software_subscriptions', 'internet_and_phone', 'bank_and_processing_fees', 'other_expenses',
      ]),
    },
    {
      field: 'payment_source',
      description: 'a supported payment source',
      valid: valuesAre(['business_account', 'personal_account', 'credit_card', 'cash', 'other']),
    },
  ],
  tax_business_vehicles: [
    {
      field: 'calculation_method',
      description: 'a supported vehicle-expense method',
      valid: valuesAre(['standard_mileage', 'actual_expenses']),
    },
  ],
  tax_business_home_offices: [
    {
      field: 'calculation_method',
      description: 'a supported home-office method',
      valid: valuesAre(['simplified', 'actual_expenses']),
    },
  ],
  tax_business_assets: [
    {
      field: 'asset_type',
      description: 'a supported depreciable-asset type',
      valid: valuesAre(['computer', 'camera_equipment', 'furniture', 'machinery', 'software', 'vehicle', 'other']),
    },
    {
      field: 'depreciation_method',
      description: 'a supported depreciation method',
      valid: valuesAre(['macrs_200_db', 'straight_line', 'section_179_only', 'de_minimis_safe_harbor']),
    },
  ],
};

const booleanFields: Readonly<Partial<Record<Phase3PersistedFactTable, readonly string[]>>> = {
  tax_businesses: ['is_specified_service_trade_or_business', 'uses_agricultural_or_horticultural_cooperative'],
  tax_1099_forms: [],
  tax_business_receipts: [],
  tax_business_expenses: ['documentation_verified', 'is_personal_disallowed', 'capitalization_required'],
  tax_business_vehicles: ['documentation_verified'],
  tax_business_home_offices: ['is_exclusive_use', 'is_regular_use', 'is_principal_place_of_business'],
  tax_business_assets: ['is_de_minimis_safe_harbor', 'bonus_depreciation_claimed'],
};

const numericRules: Readonly<Partial<Record<Phase3PersistedFactTable, readonly RowRule[]>>> = {
  tax_business_expenses: [
    { field: 'business_use_percentage', description: 'a percentage from 0 through 100 with at most two decimal places', valid: isPercentage },
  ],
  tax_business_vehicles: [
    { field: 'business_miles', description: 'a non-negative safe integer mileage amount', valid: isSafeNonNegativeInteger },
    { field: 'commuting_miles', description: 'a non-negative safe integer mileage amount', valid: isSafeNonNegativeInteger },
    { field: 'personal_miles', description: 'a non-negative safe integer mileage amount', valid: isSafeNonNegativeInteger },
  ],
  tax_business_home_offices: [
    { field: 'office_square_footage', description: 'a positive integer no greater than 10,000', valid: isPositiveIntegerAtMost(10_000) },
  ],
  tax_business_assets: [
    { field: 'business_use_percentage', description: 'a percentage from 0 through 100 with at most two decimal places', valid: isPercentage },
    { field: 'bonus_depreciation_rate_percent', description: 'an integer percentage from 0 through 100', valid: isNonNegativeIntegerAtMost(100) },
    { field: 'recovery_period_years', description: 'a positive value with at most one decimal place', valid: isPositiveOneDecimalNumber },
  ],
};

const dateFields: Readonly<Partial<Record<Phase3PersistedFactTable, readonly string[]>>> = {
  tax_business_assets: ['date_placed_in_service'],
};

const optionalDateFields: Readonly<Partial<Record<Phase3PersistedFactTable, readonly string[]>>> = {
  tax_business_vehicles: ['date_placed_in_service', 'disposition_date'],
  tax_business_assets: ['disposition_date'],
};

const stringRules: Readonly<Partial<Record<Phase3PersistedFactTable, readonly RowRule[]>>> = {
  tax_businesses: [
    {
      field: 'business_name',
      description: 'a non-empty business name no longer than 255 characters',
      valid: (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 255,
    },
    {
      field: 'principal_activity_code',
      description: 'an optional string no longer than 10 characters',
      valid: (value) => value === null || value === undefined || (typeof value === 'string' && value.length <= 10),
    },
  ],
  tax_1099_forms: [{
    field: 'payer_name',
    description: 'a non-empty payer name no longer than 255 characters',
    valid: (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 255,
  }],
  tax_business_expenses: [{
    field: 'description',
    description: 'an optional string description',
    valid: (value) => value === null || value === undefined || typeof value === 'string',
  }],
  tax_business_vehicles: [{
    field: 'vehicle_description',
    description: 'a non-empty vehicle description no longer than 255 characters',
    valid: (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 255,
  }],
  tax_business_assets: [{
    field: 'asset_description',
    description: 'a non-empty asset description no longer than 255 characters',
    valid: (value) => typeof value === 'string' && value.trim().length > 0 && value.length <= 255,
  }],
};

const childBusinessTables = [
  'tax_1099_forms', 'tax_business_receipts', 'tax_business_expenses', 'tax_business_vehicles',
  'tax_business_home_offices', 'tax_business_assets',
] as const satisfies readonly Phase3PersistedFactTable[];

function validateRules(
  table: Phase3PersistedFactTable,
  rows: readonly Phase3FactRow[],
  rules: readonly RowRule[],
): string[] {
  const issues: string[] = [];
  for (const [index, row] of rows.entries()) {
    for (const rule of rules) {
      if (!rule.valid(row[rule.field], row)) {
        issues.push(`${table} row ${index + 1}.${rule.field} must be ${rule.description}.`);
      }
    }
  }
  return issues;
}

/**
 * Validates runtime shapes at the persisted Phase 3 boundary in addition to
 * database constraints. It does not promote any row to verified or produce
 * Schedule C calculator inputs.
 */
export function validatePersistedPhase3RowShapes(rowsByTable: Phase3PersistedFactRows): string[] {
  const issues: string[] = [];
  const tables = new Set<Phase3PersistedFactTable>([
    'tax_businesses', 'tax_1099_forms', 'tax_business_receipts', 'tax_business_expenses',
    'tax_business_vehicles', 'tax_business_home_offices', 'tax_business_assets',
  ]);

  for (const table of tables) {
    const rows = rowsByTable[table] ?? [];
    issues.push(...validateRules(table, rows, enumRules[table] ?? []));
    issues.push(...validateRules(table, rows, stringRules[table] ?? []));

    for (const [index, row] of rows.entries()) {
      if (table === 'tax_business_receipts') {
        if (row.cogs_workpaper_reported !== undefined && typeof row.cogs_workpaper_reported !== 'boolean') {
          issues.push(`${table} row ${index + 1}.cogs_workpaper_reported must be a server-set boolean.`);
        }
        for (const field of [
          'beginning_inventory_cents', 'prior_year_ending_inventory_cents', 'purchases_cents',
          'personal_use_withdrawals_cents', 'cost_of_labor_cents', 'materials_and_supplies_cents',
          'other_costs_cents', 'ending_inventory_cents',
        ]) {
          const value = row[field];
          if (value !== null && value !== undefined && !isSafeNonNegativeInteger(value)) {
            issues.push(`${table} row ${index + 1}.${field} must be null or safe non-negative integer cents.`);
          }
        }
        for (const field of [
          'quantities_costs_or_valuations_changed', 'inventory_accounting_method_changed',
          'labor_includes_taxpayer_services',
        ]) {
          const value = row[field];
          if (value !== null && value !== undefined && typeof value !== 'boolean') {
            issues.push(`${table} row ${index + 1}.${field} must be null or an explicit boolean.`);
          }
        }
        for (const field of [
          'other_inventory_valuation_method_explanation',
          'quantities_costs_or_valuations_change_explanation',
          'prior_year_ending_inventory_not_applicable_reason',
          'beginning_inventory_difference_explanation',
        ]) {
          const value = row[field];
          if (value !== null && value !== undefined && (typeof value !== 'string' || value.length > 500)) {
            issues.push(`${table} row ${index + 1}.${field} must be null or a string of at most 500 characters.`);
          }
        }
      }
      for (const field of booleanFields[table] ?? []) {
        if (!isBoolean(row[field])) {
          issues.push(`${table} row ${index + 1}.${field} must be a boolean.`);
        }
      }
      for (const rule of numericRules[table] ?? []) {
        if (!rule.valid(row[rule.field], row)) {
          issues.push(`${table} row ${index + 1}.${rule.field} must be ${rule.description}.`);
        }
      }
      for (const field of dateFields[table] ?? []) {
        if (!isIsoDate(row[field])) {
          issues.push(`${table} row ${index + 1}.${field} must be a valid ISO calendar date.`);
        }
      }
      for (const field of optionalDateFields[table] ?? []) {
        if (row[field] !== null && row[field] !== undefined && !isIsoDate(row[field])) {
          issues.push(`${table} row ${index + 1}.${field} must be null or a valid ISO calendar date.`);
        }
      }
    }
  }

  for (const table of childBusinessTables) {
    for (const [index, row] of (rowsByTable[table] ?? []).entries()) {
      if (typeof row.business_id !== 'string' || row.business_id.trim().length === 0) {
        issues.push(`${table} row ${index + 1}.business_id must identify an owner-scoped business.`);
      }
    }
  }

  for (const [index, row] of (rowsByTable.tax_business_home_offices ?? []).entries()) {
    const totalHomeSquareFootage = readFiniteNumber(row.total_home_square_footage);
    const officeSquareFootage = readFiniteNumber(row.office_square_footage);
    const hasTotalHomeSquareFootage = row.total_home_square_footage !== null
      && row.total_home_square_footage !== undefined;

    if (hasTotalHomeSquareFootage && !isPositiveIntegerAtMost(10_000)(row.total_home_square_footage)) {
      issues.push(`tax_business_home_offices row ${index + 1}.total_home_square_footage must be a positive integer no greater than 10,000 when supplied.`);
    } else if (hasTotalHomeSquareFootage
      && totalHomeSquareFootage !== null
      && officeSquareFootage !== null
      && totalHomeSquareFootage < officeSquareFootage) {
      issues.push(`tax_business_home_offices row ${index + 1}.total_home_square_footage cannot be less than office_square_footage.`);
    }
  }

  return [...new Set(issues)];
}
