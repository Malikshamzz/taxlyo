import { z } from 'zod';
import {
  scheduleSEOptionalMethodHistoryFactsSchema,
  SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
} from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract';

const supportedTaxYear = z.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Schedule SE optional-method history supports target years 2024–2026.',
});

export const scheduleSEOptionalMethodHistoryQuerySchema = z.object({
  taxYear: z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026),
}).strict();

export const saveScheduleSEOptionalMethodHistorySchema = z.object({
  taxYear: supportedTaxYear,
  sourceDocumentId: z.uuid(),
  sourcePageStart: z.number().int().min(1).max(300),
  sourcePageEnd: z.number().int().min(1).max(300),
  facts: scheduleSEOptionalMethodHistoryFactsSchema,
}).strict().superRefine((payload, context) => {
  if (payload.facts.taxYear !== payload.taxYear) {
    context.addIssue({ code: 'custom', path: ['facts','taxYear'], message: 'The history target year must match the selected tax year.' });
  }
  if (payload.facts.historyCoverageStartTaxYear !== SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR) {
    context.addIssue({ code: 'custom', path: ['facts','historyCoverageStartTaxYear'], message: 'The retained annual history evidence must use its documented start year of 1990; it does not establish pre-1990 lifetime use.' });
  }
  if (payload.facts.historyTaxYear >= payload.taxYear) {
    context.addIssue({ code: 'custom', path: ['facts','historyTaxYear'], message: 'The history year must precede the target election year.' });
  }
  if (payload.sourcePageEnd < payload.sourcePageStart) {
    context.addIssue({ code: 'custom', path: ['sourcePageEnd'], message: 'The source page end must be at or after the source page start.' });
  }
});

export const scheduleSEOptionalMethodHistoryReviewerQueueSchema = z.object({
  taxYear: z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026),
  afterSequence: z.coerce.number().int().positive().optional(),
}).strict();

const outcomeSchema = z.enum([
  'reviewer_matches_source',
  'reviewer_conflicts_with_source',
  'reviewer_unable_to_reconcile',
]);

export const scheduleSEOptionalMethodHistoryReviewerSubmissionSchema = z.object({
  statementId: z.uuid(),
  outcome: outcomeSchema,
  observedFacts: scheduleSEOptionalMethodHistoryFactsSchema.optional(),
}).strict().superRefine((payload, context) => {
  const needsObservedFacts = payload.outcome !== 'reviewer_unable_to_reconcile';
  if (needsObservedFacts !== (payload.observedFacts !== undefined)) {
    context.addIssue({ code: 'custom', path: ['observedFacts'], message: 'A match or conflict needs an independent transcription; an unable-to-reconcile outcome must not include one.' });
  }
});
