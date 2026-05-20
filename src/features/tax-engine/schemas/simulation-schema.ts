import { z } from 'zod';
import { incomeSourceSchema } from './income-schema';
import { deductionSchema } from './deduction-schema';

export const taxYearSchema = z
  .number()
  .min(2024, { message: 'Tax year must be 2024 or later.' })
  .max(2035, { message: 'Tax year cannot exceed 2035.' });

export const filingStatusSchema = z.enum([
  'single',
  'married_jointly',
  'married_separately',
  'head_of_household'
]);

export const businessTypeSchema = z.enum([
  'sole_proprietorship',
  'llc',
  's_corp',
  'c_corp',
  'partnership',
  'other'
]);

export const stateCodeSchema = z
  .string()
  .length(2, { message: 'State code must be a 2-letter ISO abbreviation.' })
  .toUpperCase();

export const simulationSchema = z.object({
  id: z.string().uuid({ message: 'Simulation ID must be a valid UUID.' }),
  name: z
    .string()
    .min(3, { message: 'Simulation name must be at least 3 characters long.' })
    .max(100, { message: 'Simulation name cannot exceed 100 characters.' })
    .trim(),
  taxYear: taxYearSchema,
  filingStatus: filingStatusSchema,
  businessType: businessTypeSchema,
  state: stateCodeSchema,
  incomeSources: z.array(incomeSourceSchema),
  deductions: z.array(deductionSchema),
  isPrimary: z.boolean().default(false),
  growthRate: z
    .number()
    .min(-1)
    .max(10, { message: 'Growth rate must be between -100% and +1000%.' })
    .optional()
});

export type SimulationInput = z.infer<typeof simulationSchema>;
