import { z } from 'zod';
import { crpPaymentTimingInputSchema } from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';

const taxYearSchema = z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'CRP payment timing evidence supports tax years 2024–2026.',
});

export const crpPaymentTimingQuerySchema = z.object({ taxYear: taxYearSchema }).strict();

export const saveCrpPaymentTimingSchema = z.object({
  facts: crpPaymentTimingInputSchema,
}).strict();

export const crpPaymentTimingReviewerQueueQuerySchema = z.object({
  taxYear: taxYearSchema,
  afterProfileId: z.uuid().optional(),
}).strict();

export const crpPaymentTimingReviewerSubmissionSchema = z.object({
  statementId: z.uuid(),
  outcome: z.enum([
    'reviewer_matches_source',
    'reviewer_conflicts_with_source',
    'reviewer_unable_to_reconcile',
  ]),
  observedFacts: crpPaymentTimingInputSchema.optional(),
}).strict().superRefine((payload, context) => {
  const requiresObservation = payload.outcome !== 'reviewer_unable_to_reconcile';
  if (requiresObservation !== (payload.observedFacts !== undefined)) {
    context.addIssue({ code: 'custom', path: ['observedFacts'], message: 'Matches and conflicts require a full independent transcription; unable-to-reconcile outcomes must not include one.' });
  }
});
