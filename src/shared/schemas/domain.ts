import { z } from 'zod';

export const taxYearSchema = z.union([z.literal(2024), z.literal(2025), z.literal(2026)]);

export const filingStatusSchema = z.enum([
  'single',
  'married_jointly',
  'married_separately',
  'head_of_household',
]);

export const businessEntityTypeSchema = z.enum([
  'sole_proprietorship',
  'llc',
  's_corp',
  'c_corp',
  'partnership',
  'other',
]);

export const incomeClassificationSchema = z.enum([
  'w2',
  '1099_misc',
  '1099_nec',
  'dividend',
  'interest',
  'capital_gains',
  'rental',
  'other',
]);

export const deductionClassificationSchema = z.enum([
  'business',
  'medical',
  'education',
  'charity',
  'home_office',
  'travel',
  'equipment',
  'other',
]);

export const stateCodeSchema = z
  .string()
  .trim()
  .length(2, 'State code must be a 2-letter postal abbreviation.')
  .transform((value) => value.toUpperCase());

export const moneyAmountSchema = z.object({
  amountCents: z.number().int().nonnegative(),
  currency: z.literal('USD').default('USD'),
});

export const taxJurisdictionSchema = z.object({
  country: z.literal('US'),
  stateCode: stateCodeSchema.optional(),
  locality: z.string().trim().min(1).max(120).optional(),
});

export const residencyPeriodSchema = z.object({
  jurisdiction: taxJurisdictionSchema,
  residencyType: z.enum(['resident', 'part_year_resident', 'nonresident']),
  startDate: z.string().date(),
  endDate: z.string().date().nullable(),
  allocationPercent: z.number().min(0).max(1),
});

export const incomeRecordSchema = z.object({
  id: z.string().uuid(),
  classification: incomeClassificationSchema,
  grossAmount: moneyAmountSchema,
  jurisdiction: taxJurisdictionSchema,
  description: z.string().trim().min(1).max(256),
});

export const deductionRecordSchema = z.object({
  id: z.string().uuid(),
  classification: deductionClassificationSchema,
  amount: moneyAmountSchema,
  description: z.string().trim().min(1).max(256),
  evidenceUrl: z.string().url().optional(),
});

export const businessEntityProfileSchema = z.object({
  id: z.string().uuid(),
  entityType: businessEntityTypeSchema,
  legalName: z.string().trim().min(1).max(160),
  homeStateCode: stateCodeSchema,
  payrollEnabled: z.boolean(),
});

export type TaxYearInput = z.infer<typeof taxYearSchema>;
export type MoneyAmountInput = z.infer<typeof moneyAmountSchema>;
export type IncomeRecordInput = z.infer<typeof incomeRecordSchema>;
export type DeductionRecordInput = z.infer<typeof deductionRecordSchema>;
