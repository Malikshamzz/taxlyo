import { z } from 'zod';
import {
  businessEntityProfileSchema,
  deductionRecordSchema,
  filingStatusSchema,
  incomeRecordSchema,
  residencyPeriodSchema,
  stateCodeSchema,
  taxYearSchema,
} from '@/shared/schemas/domain';

export const retirementAccountProfileSchema = z.object({
  accountType: z.enum([
    'traditional_ira',
    'roth_ira',
    'sep_ira',
    'solo_401k',
    'employer_401k',
    'other',
  ]),
  annualContributionCents: z.number().int().nonnegative(),
});

export const dependentProfileSchema = z.object({
  id: z.string().uuid(),
  relationship: z.string().trim().min(1).max(80),
  birthYear: z.number().int().min(1900).max(2100),
});

export const taxProfileEntitySchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  taxYear: taxYearSchema,
  filingStatus: filingStatusSchema,
  primaryStateCode: stateCodeSchema,
  residencies: z.array(residencyPeriodSchema),
  incomeRecords: z.array(incomeRecordSchema),
  deductionRecords: z.array(deductionRecordSchema),
  businesses: z.array(businessEntityProfileSchema),
  retirementAccounts: z.array(retirementAccountProfileSchema),
  dependents: z.array(dependentProfileSchema),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type TaxProfileEntityInput = z.infer<typeof taxProfileEntitySchema>;
