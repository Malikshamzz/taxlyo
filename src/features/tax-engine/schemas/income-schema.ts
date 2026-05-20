import { z } from 'zod';

export const incomeTypeSchema = z.enum([
  'w2',
  '1099_misc',
  '1099_nec',
  'dividend',
  'interest',
  'capital_gains',
  'rental',
  'other'
]);

export const incomeSourceSchema = z.object({
  id: z.string().uuid({ message: 'Income source ID must be a valid UUID.' }),
  type: incomeTypeSchema,
  amount: z
    .number()
    .nonnegative({ message: 'Income amount must be greater than or equal to 0.' })
    .multipleOf(0.01, { message: 'Income amount cannot have more than two decimal places.' }),
  description: z
    .string()
    .min(3, { message: 'Description must be at least 3 characters long.' })
    .max(256, { message: 'Description cannot exceed 256 characters.' })
    .trim(),
  metadata: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
    .optional(),
  createdAt: z.union([z.date(), z.string().datetime()]).optional()
});

export type IncomeSourceInput = z.infer<typeof incomeSourceSchema>;
