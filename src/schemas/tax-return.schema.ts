import { z } from 'zod';

export const taxReturnSchema = z.object({
  tax_year: z.number().int().min(2020).max(2030),
  filing_status: z.enum([
    'single',
    'married-jointly',
    'married-separately',
    'head-of-household',
    'qualifying-surviving-spouse',
  ]),
  total_income: z.number().nonnegative().default(0),
  total_deductions: z.number().nonnegative().default(0),
});

export const taxReturnUpdateSchema = taxReturnSchema.partial();

export type TaxReturnInput = z.infer<typeof taxReturnSchema>;
export type TaxReturnUpdateInput = z.infer<typeof taxReturnUpdateSchema>;
