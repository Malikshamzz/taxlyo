import { z } from 'zod';
import {
  filingTaxFactsPatchSchema,
  householdMemberTaxFactsPatchSchema,
  personalTaxFactsPatchSchema,
} from '@/schemas/profile.schemas';

const taxYearSchema = z.number().int().min(2024).max(2100);
const nonEmptyPatch = <T extends z.ZodTypeAny>(schema: T) => schema.refine(
  (value) => Object.keys(value as Record<string, unknown>).length > 0,
  'Provide at least one tax fact to save.',
);

export const phase1TaxFactIntakeRequestSchema = z.union([
  z.object({
    section: z.literal('personal'),
    taxYear: taxYearSchema,
    data: nonEmptyPatch(personalTaxFactsPatchSchema),
  }).strict(),
  z.object({
    section: z.literal('filing'),
    taxYear: taxYearSchema,
    data: nonEmptyPatch(filingTaxFactsPatchSchema),
  }).strict(),
  z.object({
    section: z.literal('household'),
    action: z.literal('save'),
    taxYear: taxYearSchema,
    memberId: z.string().uuid().optional(),
    data: nonEmptyPatch(householdMemberTaxFactsPatchSchema),
  }).strict(),
  z.object({
    section: z.literal('household'),
    action: z.literal('delete'),
    taxYear: taxYearSchema,
    memberId: z.string().uuid(),
  }).strict(),
]);

export type Phase1TaxFactIntakeRequest = z.infer<typeof phase1TaxFactIntakeRequestSchema>;
