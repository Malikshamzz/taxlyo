import { z } from 'zod';

export const deductionCategorySchema = z.enum([
  'business',
  'medical',
  'education',
  'charity',
  'home_office',
  'travel',
  'equipment',
  'other'
]);

export const deductionSchema = z.object({
  id: z.string().uuid({ message: 'Deduction ID must be a valid UUID.' }),
  category: deductionCategorySchema,
  amount: z
    .number()
    .nonnegative({ message: 'Deduction amount must be greater than or equal to 0.' })
    .multipleOf(0.01, { message: 'Deduction amount cannot have more than two decimal places.' }),
  description: z
    .string()
    .min(3, { message: 'Description must be at least 3 characters long.' })
    .max(256, { message: 'Description cannot exceed 256 characters.' })
    .trim(),
  evidenceUrl: z
    .string()
    .url({ message: 'Evidence URL must be a valid URL format.' })
    .nullable()
    .optional(),
  isAiGenerated: z.boolean().default(false),
  aiConfidence: z
    .number()
    .min(0)
    .max(1, { message: 'AI confidence must be a decimal between 0.0 and 1.0.' })
    .nullable()
    .optional(),
  createdAt: z.union([z.date(), z.string().datetime()]).optional()
});

export type DeductionInput = z.infer<typeof deductionSchema>;
