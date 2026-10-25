import { z } from 'zod';
import { farmPartnershipK1InventoryInputSchema } from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';

const taxYearSchema = z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Farm partnership Schedule K-1 inventory supports tax years 2024–2026.',
});

export const farmPartnershipK1InventoryQuerySchema = z.object({ taxYear: taxYearSchema }).strict();

export const saveFarmPartnershipK1InventorySchema = z.object({
  facts: farmPartnershipK1InventoryInputSchema,
}).strict();

export const farmPartnershipK1ReviewerQueueQuerySchema = z.object({
  taxYear: taxYearSchema,
  afterProfileId: z.uuid().optional(),
}).strict();

export const farmPartnershipK1ReviewerSubmissionSchema = z.object({
  statementId: z.uuid(),
  outcome: z.enum([
    'reviewer_matches_source',
    'reviewer_conflicts_with_source',
    'reviewer_unable_to_reconcile',
  ]),
  observedFacts: farmPartnershipK1InventoryInputSchema.optional(),
}).strict().superRefine((payload, context) => {
  const requiresObservation = payload.outcome !== 'reviewer_unable_to_reconcile';
  if (requiresObservation !== (payload.observedFacts !== undefined)) {
    context.addIssue({ code: 'custom', path: ['observedFacts'], message: 'Matches and conflicts require an independent full-inventory transcription; unable-to-reconcile outcomes must not include one.' });
  }
});

