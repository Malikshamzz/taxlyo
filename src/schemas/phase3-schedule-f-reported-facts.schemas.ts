import { z } from 'zod';
import { scheduleFReportedFactsSchema } from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';

const taxYearSchema = z.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Schedule F reported facts support tax years 2024–2026.',
});

export const scheduleFReportedFactsQuerySchema = z.object({ taxYear: z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026) }).strict();

export const saveScheduleFReportedFactsSchema = z.object({
  taxYear: taxYearSchema,
  sourceDocumentId: z.uuid(),
  sourcePageStart: z.number().int().min(1).max(300),
  sourcePageEnd: z.number().int().min(1).max(300),
  facts: scheduleFReportedFactsSchema,
}).strict().superRefine((payload, context) => {
  if (payload.facts.taxYear !== payload.taxYear) {
    context.addIssue({ code: 'custom', path: ['facts', 'taxYear'], message: 'Schedule F fact year must match the selected tax year.' });
  }
  if (payload.sourcePageEnd < payload.sourcePageStart) {
    context.addIssue({ code: 'custom', path: ['sourcePageEnd'], message: 'Source page end must be at or after source page start.' });
  }
});

const reviewOutcomeSchema = z.enum([
  'reviewer_matches_source',
  'reviewer_conflicts_with_source',
  'reviewer_unable_to_reconcile',
]);

export const scheduleFReviewerQueueQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026),
  afterProfileId: z.uuid().optional(),
}).strict();

export const scheduleFReviewerSubmissionSchema = z.object({
  statementId: z.uuid(),
  outcome: reviewOutcomeSchema,
  observedFacts: scheduleFReportedFactsSchema.optional(),
}).strict().superRefine((payload, context) => {
  const requiresObservation = payload.outcome !== 'reviewer_unable_to_reconcile';
  if (requiresObservation !== (payload.observedFacts !== undefined)) {
    context.addIssue({ code: 'custom', path: ['observedFacts'], message: 'Matches and conflicts require an independent transcription; unable-to-reconcile outcomes must not include one.' });
  }
});
