import { z } from 'zod';

const wholeDollarCentsSchema = z.number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER)
  .refine((value) => value % 100 === 0, 'Use a whole-dollar amount from the source form.');

export const schedule1AMagiAddbacksSchema = z.object({
  puertoRicoExcludedIncomeCents: wholeDollarCentsSchema.nullable(),
  form2555Line45Cents: wholeDollarCentsSchema.nullable(),
  form2555Line50Cents: wholeDollarCentsSchema.nullable(),
  form4563Line15Cents: wholeDollarCentsSchema.nullable(),
}).strict();

export const schedule1AMagiTaxYearQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((value) => value === 2025 || value === 2026, {
    message: 'Schedule 1-A Part I MAGI intake is supported for tax years 2025 and 2026 only; 2026 remains draft-only.',
  }),
}).strict();

export const saveSchedule1AMagiFactsSchema = z.object({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  facts: schedule1AMagiAddbacksSchema,
}).strict();

export type Schedule1AMagiAddbacksBody = z.infer<typeof schedule1AMagiAddbacksSchema>;
