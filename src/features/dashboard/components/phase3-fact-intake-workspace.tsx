'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';

type Phase3Table =
  | 'tax_businesses'
  | 'tax_1099_forms'
  | 'tax_business_receipts'
  | 'tax_business_expenses'
  | 'tax_business_vehicles'
  | 'tax_business_home_offices'
  | 'tax_business_assets';
type AmendableTable = Exclude<Phase3Table, 'tax_1099_forms'>;

type FieldKind = 'text' | 'nullableText' | 'uuid' | 'nullableUuid' | 'date' | 'nullableDate'
  | 'money' | 'nullableMoney' | 'nullableSignedMoney' | 'integer' | 'nullableInteger' | 'number' | 'nullableNumber'
  | 'percentage' | 'integerPercentage' | 'boolean' | 'nullableBoolean' | 'choice' | 'nullableChoice' | 'business';

interface FieldDefinition {
  readonly key: string;
  readonly label: string;
  readonly kind: FieldKind;
  readonly options?: readonly string[];
  readonly help?: string;
}

interface BusinessOption {
  readonly id: string;
  readonly name: string;
  readonly recipient: 'primary' | 'spouse' | null;
}

interface Form1099Option {
  readonly id: string;
  readonly payerName: string;
  readonly formType: '1099_nec' | '1099_k' | '1099_misc';
  readonly reportingStatus: 'original' | 'corrected_replacement' | 'duplicate_disputed';
  readonly correctsFormId: string | null;
}

interface AmendableFactOption {
  readonly id: string;
  readonly fact: Readonly<Record<string, unknown>>;
}

const tableOptions: readonly { readonly value: Phase3Table; readonly label: string }[] = [
  { value: 'tax_businesses', label: 'Business details' },
  { value: 'tax_1099_forms', label: 'Form 1099' },
  { value: 'tax_business_receipts', label: 'Business receipts reconciliation' },
  { value: 'tax_business_expenses', label: 'Business expense' },
  { value: 'tax_business_vehicles', label: 'Business vehicle' },
  { value: 'tax_business_home_offices', label: 'Home office' },
  { value: 'tax_business_assets', label: 'Depreciable business asset' },
];

const fieldDefinitions: Readonly<Record<Phase3Table, readonly FieldDefinition[]>> = {
  tax_businesses: [
    { key: 'businessName', label: 'Business name', kind: 'text' },
    {
      key: 'recipient',
      label: 'Taxpayer or spouse reporting this business',
      kind: 'choice',
      options: ['primary', 'spouse'],
      help: 'This is a taxpayer-reported assignment for this fact record. Joint ventures, community-property allocations, and legal ownership remain subject to separate review.',
    },
    { key: 'entityType', label: 'Entity type', kind: 'choice', options: ['sole_proprietorship', 'single_member_llc', 'partnership_activity', 'statutory_employee'] },
    { key: 'activityType', label: 'Business activity', kind: 'choice', options: ['freelance', 'creator', 'gig_economy', 'contractor', 'consulting', 'retail', 'service', 'other'] },
    { key: 'principalActivityCode', label: 'Principal business code', kind: 'nullableText', help: 'Enter the code from your source or mark it as not provided.' },
    { key: 'accountingMethod', label: 'Accounting method', kind: 'choice', options: ['cash', 'accrual', 'other'] },
    { key: 'isSpecifiedServiceTradeOrBusiness', label: 'Specified service trade or business', kind: 'boolean' },
    { key: 'usesAgriculturalOrHorticulturalCooperative', label: 'Uses an agricultural or horticultural cooperative', kind: 'boolean' },
  ],
  tax_1099_forms: [
    { key: 'businessId', label: 'Business', kind: 'business' },
    { key: 'formType', label: 'Form type', kind: 'choice', options: ['1099_nec', '1099_k', '1099_misc'] },
    { key: 'payerName', label: 'Payer name', kind: 'text' },
    { key: 'payerTin', label: 'Payer TIN', kind: 'nullableText', help: 'Enter the TIN as shown, or mark it as not provided.' },
    { key: 'recipient', label: 'Recipient', kind: 'choice', options: ['primary', 'spouse'] },
    { key: 'reportingStatus', label: 'Reporting status', kind: 'choice', options: ['original', 'corrected_replacement', 'duplicate_disputed'] },
    { key: 'correctsFormId', label: 'Original Form 1099 record ID', kind: 'nullableUuid', help: 'Required for corrected replacements. It must be an original record for this business and form type.' },
    { key: 'necBox1NonemployeeCompensationCents', label: '1099-NEC box 1', kind: 'money' },
    { key: 'necBox4FederalIncomeTaxWithheldCents', label: '1099-NEC box 4 federal withholding', kind: 'money' },
    { key: 'kBox1aGrossAmountCents', label: '1099-K box 1a gross amount', kind: 'money' },
    { key: 'kBox4FederalIncomeTaxWithheldCents', label: '1099-K box 4 federal withholding', kind: 'money' },
    { key: 'miscBox1RentsCents', label: '1099-MISC box 1 rents', kind: 'money' },
    { key: 'miscBox2RoyaltiesCents', label: '1099-MISC box 2 royalties', kind: 'money' },
    { key: 'miscBox3OtherIncomeCents', label: '1099-MISC box 3 other income', kind: 'money' },
    { key: 'miscBox4FederalIncomeTaxWithheldCents', label: '1099-MISC box 4 federal withholding', kind: 'money' },
    { key: 'paymentProcessorFeesCents', label: 'Payment processor fees reported', kind: 'money' },
    { key: 'nomineeAmountCents', label: 'Nominee amount', kind: 'money' },
  ],
  tax_business_receipts: [
    { key: 'businessId', label: 'Business', kind: 'business' },
    { key: 'grossSalesOrReceiptsCents', label: 'Gross sales or receipts', kind: 'money' },
    { key: 'returnsAndAllowancesCents', label: 'Returns and allowances', kind: 'money' },
    { key: 'chargebacksCents', label: 'Chargebacks', kind: 'money' },
    { key: 'unreportedCashReceiptsCents', label: 'Cash receipts not reported on forms', kind: 'money' },
    { key: 'paymentPlatformGrossCents', label: 'Payment platform gross', kind: 'money' },
    { key: 'paymentPlatformFeesDeductedCents', label: 'Payment platform fees deducted', kind: 'money' },
    { key: 'nomineeDistributionsCents', label: 'Nominee distributions', kind: 'money' },
    { key: 'costOfGoodsSoldCents', label: 'Cost of goods sold', kind: 'money' },
    { key: 'otherBusinessIncomeCents', label: 'Other business income', kind: 'money' },
  ],
  tax_business_expenses: [
    { key: 'businessId', label: 'Business', kind: 'business' },
    { key: 'category', label: 'Schedule C expense category', kind: 'choice', options: [
      'advertising', 'car_and_truck', 'commissions_and_fees', 'contract_labor', 'depletion',
      'employee_benefits', 'insurance', 'legal_and_professional', 'office_expense',
      'pension_profit_sharing', 'rent_lease_vehicles_machinery_equipment',
      'rent_lease_other_business_property', 'repairs_and_maintenance', 'supplies',
      'taxes_and_licenses', 'travel', 'deductible_meals', 'utilities',
      'software_subscriptions', 'internet_and_phone', 'bank_and_processing_fees', 'other_expenses',
    ] },
    { key: 'description', label: 'Description', kind: 'nullableText' },
    { key: 'grossAmountCents', label: 'Gross amount', kind: 'money' },
    { key: 'businessUsePercentage', label: 'Business use percentage', kind: 'percentage' },
    { key: 'deductibleAmountCents', label: 'Reported deductible amount', kind: 'money' },
    { key: 'paymentSource', label: 'Payment source', kind: 'choice', options: ['business_account', 'personal_account', 'credit_card', 'cash', 'other'] },
    { key: 'isPersonalDisallowed', label: 'Personal expense excluded from business deduction', kind: 'boolean' },
    { key: 'capitalizationRequired', label: 'Reported as requiring capitalization', kind: 'boolean' },
  ],
  tax_business_vehicles: [
    { key: 'businessId', label: 'Business', kind: 'business' },
    { key: 'vehicleDescription', label: 'Vehicle description', kind: 'text' },
    { key: 'datePlacedInService', label: 'Date placed in service', kind: 'nullableDate' },
    { key: 'calculationMethod', label: 'Reported calculation method', kind: 'choice', options: ['standard_mileage', 'actual_expenses'] },
    { key: 'businessMiles', label: 'Business miles', kind: 'integer' },
    { key: 'commutingMiles', label: 'Commuting miles', kind: 'integer' },
    { key: 'personalMiles', label: 'Personal miles', kind: 'integer' },
    { key: 'actualFuelRepairsInsuranceCents', label: 'Actual fuel, repairs, and insurance', kind: 'money' },
    { key: 'actualDepreciationCents', label: 'Actual depreciation', kind: 'money' },
    { key: 'dispositionDate', label: 'Disposition date', kind: 'nullableDate' },
    { key: 'saleProceedsCents', label: 'Sale proceeds', kind: 'money' },
  ],
  tax_business_home_offices: [
    { key: 'businessId', label: 'Business', kind: 'business' },
    { key: 'calculationMethod', label: 'Reported calculation method', kind: 'choice', options: ['simplified', 'actual_expenses'] },
    { key: 'officeSquareFootage', label: 'Office square footage', kind: 'integer' },
    { key: 'totalHomeSquareFootage', label: 'Total home square footage', kind: 'nullableInteger', help: 'Enter a value or mark it as not provided.' },
    { key: 'isExclusiveUse', label: 'Used exclusively for business', kind: 'boolean' },
    { key: 'isRegularUse', label: 'Used regularly for business', kind: 'boolean' },
    { key: 'isPrincipalPlaceOfBusiness', label: 'Reported principal place of business', kind: 'boolean' },
    { key: 'directExpensesCents', label: 'Direct expenses', kind: 'money' },
    { key: 'indirectUtilitiesInsuranceCents', label: 'Indirect utilities and insurance', kind: 'money' },
    { key: 'indirectRentMortgageCents', label: 'Indirect rent or mortgage expenses', kind: 'money' },
    { key: 'priorYearCarryforwardCents', label: 'Prior year carryforward', kind: 'money' },
  ],
  tax_business_assets: [
    { key: 'businessId', label: 'Business', kind: 'business' },
    { key: 'assetDescription', label: 'Asset description', kind: 'text' },
    { key: 'assetType', label: 'Asset type', kind: 'choice', options: ['computer', 'camera_equipment', 'furniture', 'machinery', 'software', 'vehicle', 'other'] },
    { key: 'datePlacedInService', label: 'Date placed in service', kind: 'date' },
    { key: 'costBasisCents', label: 'Cost basis', kind: 'money' },
    { key: 'businessUsePercentage', label: 'Business use percentage', kind: 'percentage' },
    { key: 'isDeMinimisSafeHarbor', label: 'Reported de minimis safe harbor election', kind: 'boolean' },
    { key: 'section179ElectedCents', label: 'Section 179 amount elected', kind: 'money' },
    { key: 'bonusDepreciationClaimed', label: 'Reported bonus depreciation claimed', kind: 'boolean' },
    { key: 'bonusDepreciationRatePercent', label: 'Bonus depreciation rate percentage', kind: 'integerPercentage' },
    { key: 'recoveryPeriodYears', label: 'Recovery period in years', kind: 'number' },
    { key: 'depreciationMethod', label: 'Reported depreciation method', kind: 'choice', options: ['macrs_200_db', 'straight_line', 'section_179_only', 'de_minimis_safe_harbor'] },
    { key: 'priorDepreciationCents', label: 'Prior depreciation', kind: 'money' },
    { key: 'dispositionDate', label: 'Disposition date', kind: 'nullableDate' },
    { key: 'saleProceedsCents', label: 'Sale proceeds', kind: 'money' },
    { key: 'section1245RecaptureCents', label: 'Reported Section 1245 recapture', kind: 'money' },
  ],
};

type FieldValue = string | null;
type FactValues = Readonly<Record<string, FieldValue>>;

function isNullableKind(kind: FieldKind): boolean {
  return kind === 'nullableText' || kind === 'nullableDate' || kind === 'nullableUuid'
    || kind === 'nullableNumber' || kind === 'nullableInteger' || kind === 'nullableMoney'
    || kind === 'nullableSignedMoney' || kind === 'nullableBoolean' || kind === 'nullableChoice';
}

function fieldsFor(table: Phase3Table, taxYear: number): readonly FieldDefinition[] {
  if (table === 'tax_businesses' && taxYear !== 2024) {
    return [
      ...fieldDefinitions.tax_businesses,
      {
        key: 'phase2Schedule1AScheduleCLine31NetProfitCents',
        label: 'Schedule C line 31 net profit (Schedule 1-A business-tip workpaper)',
        kind: 'nullableSignedMoney',
        help: 'Enter the amount from the filed or prepared Schedule C, including a loss, or mark it not provided. This is a reported input and remains review-only.',
      },
      {
        key: 'phase2Schedule1ADeductibleSelfEmploymentTaxCents',
        label: 'Deductible self-employment tax allocated to this business',
        kind: 'nullableMoney',
        help: 'Enter the separately supported portion attributable to this business, or mark it not provided. This is a source fact only; its tax treatment and allocation are not determined here.',
      },
      {
        key: 'phase2Schedule1ASelfEmployedRetirementPlanDeductionCents',
        label: 'Self-employed retirement-plan deduction allocated to this business',
        kind: 'nullableMoney',
        help: 'Enter the separately supported portion attributable to this business, or mark it not provided. This is a source fact only; its tax treatment and allocation are not determined here.',
      },
      {
        key: 'phase2Schedule1ASeHealthInsuranceDeductionCents',
        label: 'Self-employed health-insurance deduction allocated to this business',
        kind: 'nullableMoney',
        help: 'Enter the separately supported portion attributable to this business, or mark it not provided. This is a source fact only; its tax treatment and allocation are not determined here.',
      },
      {
        key: 'phase2Schedule1AOtherAllocableExcludingNamedCents',
        label: 'Other allocable deductions not included in Schedule C line 31',
        kind: 'nullableMoney',
        help: 'Enter only other separately supported deductions allocated to this business that are not already included in Schedule C line 31. Do not repeat Schedule C expenses or the self-employment tax, retirement-plan, or health-insurance deductions listed above. Mark not provided when the amount is unknown; tax treatment and allocation remain under review.',
      },
    ];
  }
  if (table === 'tax_1099_forms' && taxYear === 2025) {
    return [
      ...fieldDefinitions.tax_1099_forms,
      {
        key: 'phase2Schedule1AQualifiedTipsCents',
        label: '2025 qualified-tip amount included in this Form 1099',
        kind: 'nullableMoney',
        help: '2025 Forms 1099 did not have a separate qualified-tip box. Use separately retained tip records; do not treat the full reported box amount as tips.',
      },
    ];
  }
  if (table === 'tax_1099_forms' && taxYear === 2026) {
    return [
      ...fieldDefinitions.tax_1099_forms,
      { key: 'necBox1bQualifiedTipsCents', label: 'Draft 2026 Form 1099-NEC box 1(b) qualified tips', kind: 'nullableMoney' },
      { key: 'miscBox13aQualifiedTipsCents', label: 'Draft 2026 Form 1099-MISC box 13(a) qualified tips', kind: 'nullableMoney' },
      { key: 'kBox1cQualifiedTipsCents', label: 'Draft 2026 Form 1099-K box 1(c) qualified tips', kind: 'nullableMoney' },
    ];
  }
  if (table !== 'tax_business_receipts' || taxYear !== 2025) return fieldDefinitions[table];
  return [
    ...fieldDefinitions.tax_business_receipts,
    ...PHASE3_COGS_WORKPAPER_FIELDS.map((field): FieldDefinition => ({
      key: field.key,
      label: field.label,
      kind: field.inputKind,
      ...('options' in field ? { options: field.options } : {}),
    })),
  ];
}

function emptyValues(table: Phase3Table, taxYear: number): Record<string, FieldValue> {
  return Object.fromEntries(fieldsFor(table, taxYear).map((field) => [field.key, '']));
}

function displayOption(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function dollarsToCents(value: string): number {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter a dollar amount with no more than two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const cents = Number(`${whole}${fraction.padEnd(2, '0')}`);
  if (!Number.isSafeInteger(cents)) throw new Error('This amount is too large to save safely.');
  return cents;
}

function dollarsToSignedCents(value: string): number {
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter a dollar amount, including a minus sign for a loss, with no more than two decimal places.');
  const negative = value.startsWith('-');
  const unsigned = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = unsigned.split('.');
  const cents = Number(`${whole}${fraction.padEnd(2, '0')}`);
  if (!Number.isSafeInteger(cents)) throw new Error('This amount is too large to save safely.');
  return negative && cents !== 0 ? -cents : cents;
}

function convertValues(table: Phase3Table, values: FactValues, taxYear: number): Record<string, unknown> {
  const fact: Record<string, unknown> = {};
  for (const field of fieldsFor(table, taxYear)) {
    const value = values[field.key];
    if (value === '' || value === undefined) {
      throw new Error(`Enter or mark “not provided” for ${field.label.toLowerCase()}.`);
    }
    if (value === '__null__') {
      if (!isNullableKind(field.kind)) {
        throw new Error(`${field.label} cannot be left blank.`);
      }
      fact[field.key] = null;
      continue;
    }
    if (value === null) throw new Error(`${field.label} cannot be left blank.`);
    if (field.kind === 'money' || field.kind === 'nullableMoney') fact[field.key] = dollarsToCents(value);
    else if (field.kind === 'nullableSignedMoney') fact[field.key] = dollarsToSignedCents(value);
    else if (field.kind === 'integer' || field.kind === 'nullableInteger'
      || field.kind === 'number' || field.kind === 'nullableNumber'
      || field.kind === 'percentage' || field.kind === 'integerPercentage') {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) throw new Error(`Enter a valid number for ${field.label.toLowerCase()}.`);
      if ((field.kind === 'integer' || field.kind === 'nullableInteger' || field.kind === 'integerPercentage')
        && !Number.isSafeInteger(parsed)) {
        throw new Error(`Enter a whole number for ${field.label.toLowerCase()}.`);
      }
      fact[field.key] = parsed;
    } else if (field.kind === 'boolean' || field.kind === 'nullableBoolean') {
      if (value !== 'true' && value !== 'false') throw new Error(`Choose yes or no for ${field.label.toLowerCase()}.`);
      fact[field.key] = value === 'true';
    } else {
      fact[field.key] = value.trim();
    }
  }
  return fact;
}

async function readResponse<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const payload = await response.json() as T & { error?: string | { message?: string } };
  if (!response.ok) {
    const message = typeof payload.error === 'string' ? payload.error : payload.error?.message;
    throw new Error(message ?? 'The Phase 3 fact request failed.');
  }
  return payload;
}

async function readAllBusinesses(taxYear: number): Promise<BusinessOption[]> {
  const businesses: BusinessOption[] = [];
  let afterId: string | null = null;
  do {
    const query = new URLSearchParams({ taxYear: String(taxYear) });
    if (afterId) query.set('afterId', afterId);
    const page = await readResponse<{
      businesses: BusinessOption[];
      nextAfterId: string | null;
      calculationPermitted: false;
    }>(`/api/tax-accuracy/federal-return/phase3-facts?${query}`);
    if (page.calculationPermitted || !Array.isArray(page.businesses)
      || page.businesses.some((business) => typeof business.id !== 'string'
        || typeof business.name !== 'string'
        || (business.recipient !== null && business.recipient !== 'primary' && business.recipient !== 'spouse'))) {
      throw new Error('The business list returned an invalid or unsafe response.');
    }
    businesses.push(...page.businesses);
    if (businesses.length > 50_000) throw new Error('The business list exceeds the safe review limit.');
    afterId = page.nextAfterId;
  } while (afterId !== null);
  return businesses;
}

async function readAll1099Forms(taxYear: number, businessId: string): Promise<Form1099Option[]> {
  const forms: Form1099Option[] = [];
  let afterId: string | null = null;
  do {
    const query = new URLSearchParams({ taxYear: String(taxYear), businessId });
    if (afterId) query.set('afterId', afterId);
    const page = await readResponse<{
      forms: Form1099Option[];
      nextAfterId: string | null;
      calculationPermitted: false;
    }>(`/api/tax-accuracy/federal-return/phase3-facts?${query}`);
    if (page.calculationPermitted || !Array.isArray(page.forms)) {
      throw new Error('The Form 1099 list returned an invalid or unsafe response.');
    }
    forms.push(...page.forms);
    if (forms.length > 50_000) throw new Error('The Form 1099 list exceeds the safe review limit.');
    afterId = page.nextAfterId;
  } while (afterId !== null);
  return forms;
}

async function readAllAmendableFacts(
  taxYear: number,
  businessId: string | undefined,
  table: AmendableTable,
): Promise<AmendableFactOption[]> {
  const records: AmendableFactOption[] = [];
  let afterId: string | null = null;
  do {
    const query = new URLSearchParams({ taxYear: String(taxYear), recordTable: table });
    if (businessId) query.set('businessId', businessId);
    if (afterId) query.set('afterId', afterId);
    const page = await readResponse<{
      records: Readonly<Record<string, unknown>>[];
      nextAfterId: string | null;
      calculationPermitted: false;
    }>(`/api/tax-accuracy/federal-return/phase3-facts?${query}`);
    if (page.calculationPermitted || !Array.isArray(page.records)) {
      throw new Error('The prior fact list returned an invalid or unsafe response.');
    }
    for (const fact of page.records) {
      if (typeof fact.id !== 'string') throw new Error('A prior fact is missing its record identifier.');
      records.push({ id: fact.id, fact });
    }
    if (records.length > 50_000) throw new Error('The prior fact list exceeds the safe review limit.');
    afterId = page.nextAfterId;
  } while (afterId !== null);
  return records;
}

function isAmendableTable(value: Phase3Table): value is AmendableTable {
  return value !== 'tax_1099_forms';
}

function databaseFieldName(field: string): string {
  return field.replace(/^section(?=\d)/, 'section_')
    .replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function dollarsFromCents(value: unknown): string {
  const cents = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(cents) || cents < 0) return '';
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
}

function dollarsFromSignedCents(value: unknown): string {
  const cents = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(cents)) return '';
  const sign = cents < 0 ? '-' : '';
  const absolute = Math.abs(cents);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, '0')}`;
}

function formValuesFromRecord(
  table: AmendableTable,
  record: Readonly<Record<string, unknown>>,
  taxYear: number,
): Record<string, FieldValue> {
  const fields = fieldsFor(table, taxYear);
  const values = emptyValues(table, taxYear);
  for (const field of fields) {
    const raw = record[databaseFieldName(field.key)];
    if (raw === null || raw === undefined) {
      values[field.key] = isNullableKind(field.kind) ? '__null__' : '';
    } else if (field.kind === 'nullableSignedMoney') {
      values[field.key] = dollarsFromSignedCents(raw);
    } else if (field.kind === 'money' || field.kind === 'nullableMoney') {
      values[field.key] = dollarsFromCents(raw);
    } else if (field.kind === 'boolean' || field.kind === 'nullableBoolean') {
      values[field.key] = raw === true ? 'true' : raw === false ? 'false' : '';
    } else {
      values[field.key] = String(raw);
    }
  }
  return values;
}

function amendmentLabel(table: AmendableTable, fact: Readonly<Record<string, unknown>>): string {
  const description = table === 'tax_businesses'
    ? fact.business_name
    : table === 'tax_business_expenses'
    ? [fact.category, fact.description].filter((value): value is string => typeof value === 'string' && value.length > 0).join(' · ')
    : table === 'tax_business_vehicles'
      ? fact.vehicle_description
      : table === 'tax_business_assets'
        ? fact.asset_description
        : table === 'tax_business_home_offices'
          ? `Home office · ${String(fact.calculation_method ?? 'method not recorded')}`
          : 'Receipt reconciliation';
  return `${typeof description === 'string' && description ? description : 'Prior fact'} · ${String(fact.id).slice(0, 8)}`;
}

export function Phase3FactIntakeWorkspace({ taxYear }: { taxYear: number }) {
  const [table, setTable] = useState<Phase3Table>('tax_businesses');
  const [values, setValues] = useState<Record<string, FieldValue>>(() => emptyValues('tax_businesses', taxYear));
  const [businesses, setBusinesses] = useState<readonly BusinessOption[]>([]);
  const [businessesLoadedForYear, setBusinessesLoadedForYear] = useState<number | null>(null);
  const [forms1099, setForms1099] = useState<readonly Form1099Option[]>([]);
  const [formsLoadedForBusiness, setFormsLoadedForBusiness] = useState<string | null>(null);
  const [amendableFacts, setAmendableFacts] = useState<readonly AmendableFactOption[]>([]);
  const [amendableFactsLoadedFor, setAmendableFactsLoadedFor] = useState<string | null>(null);
  const [supersedesSourceRecordId, setSupersedesSourceRecordId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fields = useMemo(() => fieldsFor(table, taxYear), [table, taxYear]);
  const loadingBusinesses = businessesLoadedForYear !== taxYear;
  const visibleBusinesses = businessesLoadedForYear === taxYear ? businesses : [];
  const businessIdValue = values.businessId;
  const formsQueryKey = table === 'tax_1099_forms' && businessIdValue && businessIdValue !== '__null__'
    ? `${taxYear}:${businessIdValue}`
    : null;
  const loadingForms = formsQueryKey !== null && formsLoadedForBusiness !== formsQueryKey;
  const visibleForms = formsLoadedForBusiness === formsQueryKey ? forms1099 : [];
  const amendableQueryKey = isAmendableTable(table)
    ? table === 'tax_businesses'
      ? `${taxYear}:${table}`
      : businessIdValue && businessIdValue !== '__null__'
        ? `${taxYear}:${table}:${businessIdValue}`
        : null
    : null;
  const loadingAmendableFacts = amendableQueryKey !== null && amendableFactsLoadedFor !== amendableQueryKey;
  const visibleAmendableFacts = amendableFactsLoadedFor === amendableQueryKey ? amendableFacts : [];

  useEffect(() => {
    let cancelled = false;
    void readAllBusinesses(taxYear).then((loaded) => {
      if (!cancelled) setBusinesses(loaded);
    }).catch((cause: unknown) => {
      if (!cancelled) {
        setBusinesses([]);
        setError(cause instanceof Error ? cause.message : 'Businesses could not be loaded.');
      }
    }).finally(() => {
      if (!cancelled) setBusinessesLoadedForYear(taxYear);
    });
    return () => { cancelled = true; };
  }, [taxYear]);

  useEffect(() => {
    if (!formsQueryKey || !businessIdValue || businessIdValue === '__null__') return;
    let cancelled = false;
    void readAll1099Forms(taxYear, businessIdValue).then((loaded) => {
      if (!cancelled) setForms1099(loaded);
    }).catch((cause: unknown) => {
      if (!cancelled) {
        setForms1099([]);
        setError(cause instanceof Error ? cause.message : 'Form 1099 records could not be loaded.');
      }
    }).finally(() => {
      if (!cancelled) setFormsLoadedForBusiness(formsQueryKey);
    });
    return () => { cancelled = true; };
  }, [formsQueryKey, taxYear, businessIdValue]);

  useEffect(() => {
    if (!amendableQueryKey || !isAmendableTable(table)
      || (table !== 'tax_businesses' && (!businessIdValue || businessIdValue === '__null__'))) return;
    let cancelled = false;
    const selectedBusinessId = table === 'tax_businesses' ? undefined : businessIdValue ?? undefined;
    void readAllAmendableFacts(taxYear, selectedBusinessId, table).then((loaded) => {
      if (!cancelled) setAmendableFacts(loaded);
    }).catch((cause: unknown) => {
      if (!cancelled) {
        setAmendableFacts([]);
        setError(cause instanceof Error ? cause.message : 'Prior Phase 3 facts could not be loaded.');
      }
    }).finally(() => {
      if (!cancelled) setAmendableFactsLoadedFor(amendableQueryKey);
    });
    return () => { cancelled = true; };
  }, [amendableQueryKey, taxYear, businessIdValue, table]);

  const selectTable = (nextTable: Phase3Table) => {
    setTable(nextTable);
    setValues(emptyValues(nextTable, taxYear));
    setSupersedesSourceRecordId(null);
    setError(null);
    setNotice(null);
  };

  const updateValue = (key: string, value: FieldValue) => {
    if (key === 'businessId') setSupersedesSourceRecordId(null);
    setValues((current) => ({
      ...current,
      [key]: value,
      ...(table === 'tax_1099_forms' && ['businessId', 'formType', 'reportingStatus'].includes(key)
        ? { correctsFormId: key === 'reportingStatus' && value !== 'corrected_replacement' ? '__null__' : '' }
        : {}),
    }));
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const fact = convertValues(table, values, taxYear);
      const result = await readResponse<{
        saved: true;
        fact: {
          id: string;
          table: Phase3Table;
          taxYear: number;
          status: 'reported_needs_review';
          supersedesSourceRecordId: string | null;
        };
        calculationPermitted: false;
        verifiedFactCount: 0;
      }>('/api/tax-accuracy/federal-return/phase3-facts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          table,
          fact,
          ...(supersedesSourceRecordId ? { supersedesSourceRecordId } : {}),
        }),
      });
      if (result.calculationPermitted
        || result.fact.status !== 'reported_needs_review'
        || result.fact.supersedesSourceRecordId !== supersedesSourceRecordId
        || result.verifiedFactCount !== 0) {
        throw new Error('The response did not preserve the review-only fact boundary.');
      }
      if (table === 'tax_businesses') {
        const name = String(fact.businessName);
        setBusinesses((current) => [
          ...current.filter((business) => business.id !== supersedesSourceRecordId),
          {
            id: result.fact.id,
            name,
            recipient: fact.recipient === 'primary' || fact.recipient === 'spouse' ? fact.recipient : null,
          },
        ]);
      }
      if (table === 'tax_1099_forms') setFormsLoadedForBusiness(null);
      if (isAmendableTable(table)) {
        const storedFact = Object.fromEntries(Object.entries(fact).map(([key, value]) => [databaseFieldName(key), value]));
        const nextFact = { id: result.fact.id, ...storedFact };
        setAmendableFacts((current) => [
          ...current.filter((candidate) => candidate.id !== supersedesSourceRecordId),
          { id: result.fact.id, fact: nextFact },
        ]);
        if (amendableQueryKey) setAmendableFactsLoadedFor(amendableQueryKey);
      }
      setNotice(supersedesSourceRecordId
        ? 'Saved as a corrected reported fact. The prior version is retained as superseded; neither version is verified or used in a tax calculation.'
        : 'Saved as reported and needing review. This fact is not verified and does not affect a tax calculation.');
      setSupersedesSourceRecordId(null);
      setValues(emptyValues(table, taxYear));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Phase 3 fact could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Enter reported Schedule C facts</CardTitle>
        <CardDescription>
          Record source figures for tax year {taxYear}. Every required field must be entered explicitly; zero is not assumed.
          Submissions stay in review and are excluded from calculations.
          {taxYear === 2026 && table === 'tax_1099_forms'
            ? ' The qualified-tip boxes and Schedule 1-A inputs are based on draft 2026 IRS forms and are not filing-ready.'
            : taxYear === 2026 && table === 'tax_businesses'
              ? ' Schedule 1-A business-tip workpaper inputs are draft-year source facts only and are not used in a tax calculation.'
              : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {taxYear === 2026 && (table === 'tax_businesses' || table === 'tax_1099_forms') && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            Draft 2026 only: these amounts are retained for source review. They do not establish occupation eligibility, business income limits, or a filing calculation.
          </p>
        )}
        {fields.some((field) => field.kind === 'business') && !loadingBusinesses && visibleBusinesses.length === 0 && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            Add business details before entering a Form 1099, receipt reconciliation, expense, vehicle, home office, or asset.
          </p>
        )}
        <label className="grid max-w-xl gap-2 text-sm font-medium" htmlFor="phase3-fact-table">
          Fact type
          <select
            id="phase3-fact-table"
            className="h-10 rounded-md border bg-background px-3"
            value={table}
            onChange={(event) => selectTable(event.target.value as Phase3Table)}
          >
            {tableOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>

        <form className="grid gap-4 md:grid-cols-2" onSubmit={submit}>
          {isAmendableTable(table) && (table === 'tax_businesses'
            || (businessIdValue && businessIdValue !== '__null__')) && (
            <label className="grid gap-2 text-sm font-medium md:col-span-2">
              <span>Prior fact to correct (optional)</span>
              <select
                className="h-10 rounded-md border bg-background px-3"
                value={supersedesSourceRecordId ?? ''}
                disabled={loadingAmendableFacts}
                onChange={(event) => {
                  const selectedId = event.target.value || null;
                  setSupersedesSourceRecordId(selectedId);
                  if (!selectedId) {
                    setValues({ ...emptyValues(table, taxYear), businessId: businessIdValue });
                    return;
                  }
                  const selected = visibleAmendableFacts.find((candidate) => candidate.id === selectedId);
                  if (selected) setValues(formValuesFromRecord(table, selected.fact, taxYear));
                }}
              >
                <option value="">Enter a new fact</option>
                {visibleAmendableFacts.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {amendmentLabel(table, candidate.fact)}
                  </option>
                ))}
              </select>
              <span className="font-normal text-muted-foreground">
                {loadingAmendableFacts
                  ? 'Loading current facts…'
                  : visibleAmendableFacts.length === 0
                    ? table === 'tax_businesses'
                      ? 'Only a business with no linked Phase 3 or self-employed adjustment facts can be replaced here. Correct linked facts in their own record type.'
                      : 'No current fact of this type is available for this business.'
                    : 'Selecting a prior fact fills its saved values. Saving creates a new review-only version and keeps the prior version in history.'}
              </span>
            </label>
          )}
          {fields.map((field) => {
            const value = values[field.key] ?? '';
            const nullable = isNullableKind(field.kind);
            const isNull = value === '__null__';
            const replacedFormIds = new Set(visibleForms.flatMap((form) => form.correctsFormId ? [form.correctsFormId] : []));
            const correctionForms = visibleForms.filter((form) => form.formType === values.formType
              && form.reportingStatus !== 'duplicate_disputed' && !replacedFormIds.has(form.id));
            return (
              <label key={field.key} className="grid content-start gap-2 text-sm font-medium">
                <span>{field.label}</span>
                {field.kind === 'choice' || field.kind === 'nullableChoice' ? (
                  <select
                    className="h-10 rounded-md border bg-background px-3"
                    required={!nullable}
                    disabled={isNull}
                    value={value}
                    onChange={(event) => updateValue(field.key, event.target.value)}
                  >
                    <option value="">Choose one…</option>
                    {nullable && <option value="__null__">Not provided</option>}
                    {field.options?.map((option) => <option key={option} value={option}>{displayOption(option)}</option>)}
                  </select>
                ) : field.kind === 'boolean' || field.kind === 'nullableBoolean' ? (
                  <select
                    className="h-10 rounded-md border bg-background px-3"
                    required={!nullable}
                    disabled={isNull}
                    value={value}
                    onChange={(event) => updateValue(field.key, event.target.value)}
                  >
                    <option value="">Choose yes or no…</option>
                    {nullable && <option value="__null__">Not provided</option>}
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                ) : field.kind === 'business' ? (
                  <select
                    className="h-10 rounded-md border bg-background px-3"
                    required
                    disabled={supersedesSourceRecordId !== null || loadingBusinesses || visibleBusinesses.length === 0}
                    value={value}
                    onChange={(event) => updateValue(field.key, event.target.value)}
                  >
                    <option value="">{loadingBusinesses ? 'Loading businesses…' : 'Choose a business…'}</option>
                    {visibleBusinesses.map((business) => (
                      <option key={business.id} value={business.id}>
                        {business.name} · {business.recipient ? displayOption(business.recipient) : 'recipient unresolved'}
                      </option>
                    ))}
                  </select>
                ) : field.key === 'correctsFormId' && values.reportingStatus === 'corrected_replacement' ? (
                  <select
                    className="h-10 rounded-md border bg-background px-3"
                    required
                    disabled={loadingForms || correctionForms.length === 0}
                    value={value}
                    onChange={(event) => updateValue(field.key, event.target.value)}
                  >
                    <option value="">{loadingForms ? 'Loading prior forms…' : 'Choose the form being replaced…'}</option>
                    {correctionForms.map((form) => (
                      <option key={form.id} value={form.id}>
                        {form.payerName} · {displayOption(form.formType)} · {displayOption(form.reportingStatus)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="h-10 rounded-md border bg-background px-3"
                    type={field.kind === 'date' || field.kind === 'nullableDate' ? 'date' : 'text'}
                    inputMode={field.kind === 'integer' || field.kind === 'nullableInteger' || field.kind === 'integerPercentage'
                      ? 'numeric'
                      : field.kind === 'money' || field.kind === 'nullableMoney' || field.kind === 'nullableSignedMoney' || field.kind === 'number'
                        || field.kind === 'nullableNumber' || field.kind === 'percentage' ? 'decimal' : undefined}
                    placeholder={field.kind === 'money' || field.kind === 'nullableMoney' || field.kind === 'nullableSignedMoney' ? '0.00' : field.kind === 'percentage' ? '0 to 100' : undefined}
                    required={!nullable}
                    disabled={isNull}
                    value={isNull ? '' : value}
                    onChange={(event) => updateValue(field.key, event.target.value)}
                  />
                )}
                {nullable && (
                  <span className="flex items-center gap-2 font-normal text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={isNull}
                      onChange={(event) => updateValue(field.key, event.target.checked ? '__null__' : '')}
                    />
                    Not provided
                  </span>
                )}
                {(field.kind === 'money' || field.kind === 'nullableMoney' || field.kind === 'nullableSignedMoney' || field.kind === 'percentage' || field.kind === 'integerPercentage' || field.help) && (
                  <span className="font-normal text-muted-foreground">
                    {field.help ?? (field.kind === 'money' || field.kind === 'nullableMoney' || field.kind === 'nullableSignedMoney'
                      ? 'Enter dollars; the saved value is converted to exact integer cents.'
                      : field.kind === 'integerPercentage'
                        ? 'Enter a whole percentage from 0 to 100.'
                        : 'Enter a value from 0 to 100, with up to two decimal places.')}
                  </span>
                )}
              </label>
            );
          })}

          {table === 'tax_1099_forms' && (
            <p className="md:col-span-2 text-sm text-muted-foreground">
              Enter 0.00 for each box that is blank on this form. For a corrected replacement, select the prior non-disputed form for this business and form type.
            </p>
          )}
          {table === 'tax_1099_forms' && values.reportingStatus === 'corrected_replacement'
            && !loadingForms && visibleForms.length > 0
            && !visibleForms.some((form) => form.formType === values.formType
              && form.reportingStatus !== 'duplicate_disputed'
              && !visibleForms.some((replacement) => replacement.correctsFormId === form.id)) && (
              <p className="md:col-span-2 text-sm text-muted-foreground">
                No unreplaced, non-disputed prior form of this type is available for this business.
              </p>
            )}
          {table === 'tax_business_receipts' && (
            <p className="md:col-span-2 text-sm text-muted-foreground">
              Enter each reconciliation amount as shown by your records. These amounts are not reconciled against Forms 1099 automatically.
            </p>
          )}
          {error && <p role="alert" className="md:col-span-2 text-sm text-destructive">{error}</p>}
          {notice && <p role="status" className="md:col-span-2 text-sm text-emerald-700">{notice}</p>}
          <div className="md:col-span-2">
            <Button type="submit" disabled={saving || (fields.some((field) => field.kind === 'business') && (loadingBusinesses || visibleBusinesses.length === 0))}>
              {saving ? 'Saving reported facts…' : 'Save for review'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
