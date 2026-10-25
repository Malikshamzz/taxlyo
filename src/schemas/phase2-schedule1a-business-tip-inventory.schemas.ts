import { z } from 'zod';

export const businessTipInventoryTaxYearSchema = z.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Business-tip inventory supports tax years 2024–2026.',
});

const activitySchema = z.object({
  activityId: z.uuid(),
  kind: z.enum(['schedule_c', 'schedule_e_rental', 'schedule_e_royalty', 'schedule_e_other', 'schedule_f', 'other_business_activity']),
  businessRecordId: z.uuid().nullable(),
  businessRecordUpdatedAt: z.string().datetime({ offset: true }).nullable(),
  activityName: z.string().trim().min(1).max(255),
  recipient: z.enum(['primary', 'spouse', 'unresolved']),
  reportedTipIncomeCents: z.number().int().safe().min(0).nullable(),
}).strict().superRefine((activity, context) => {
  if ((activity.kind === 'schedule_c') !== (activity.businessRecordId !== null)
    || (activity.kind === 'schedule_c') !== (activity.businessRecordUpdatedAt !== null)) {
    context.addIssue({
      code: 'custom',
      path: ['businessRecordId'],
      message: 'Schedule C rows must identify a persisted Schedule C business and its current timestamp; other activities must not use that row id or timestamp.',
    });
  }
});

const sourceDispositionSchema = z.object({
  sourceTable: z.enum(['business_profiles', 'rental_properties', 'tax_1099_forms']),
  sourceRecordId: z.uuid(),
  sourceUpdatedAt: z.string().datetime({ offset: true }),
  disposition: z.enum(['represented', 'not_applicable']),
  activityId: z.uuid().nullable(),
  reason: z.string().trim().min(1).max(500).nullable(),
}).strict().superRefine((record, context) => {
  if (record.disposition === 'represented' && (!record.activityId || record.reason !== null)) {
    context.addIssue({ code: 'custom', path: ['activityId'], message: 'Represented profile records must link to an activity and cannot have an exclusion reason.' });
  }
  if (record.disposition === 'not_applicable' && (record.activityId !== null || !record.reason)) {
    context.addIssue({ code: 'custom', path: ['reason'], message: 'Not-applicable profile records require an explanation and cannot link to an activity.' });
  }
});

export const businessTipInventoryTaxYearQuerySchema = z.object({ taxYear: businessTipInventoryTaxYearSchema }).strict();

export const saveBusinessTipInventorySchema = z.object({
  taxYear: z.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026),
  schemaVersion: z.literal('business-tip-inventory-v3'),
  sourceDocumentId: z.uuid(),
  attestsCompleteInventory: z.literal(true),
  activities: z.array(activitySchema).max(100),
  sourceRecordCrosswalk: z.array(sourceDispositionSchema).max(500),
}).strict().superRefine((payload, context) => {
  if (payload.taxYear === 2024 && payload.activities.some((activity) => activity.reportedTipIncomeCents !== null)) {
    context.addIssue({
      code: 'custom',
      path: ['activities'],
      message: '2024 activity inventories must leave reported tip amounts null because the section 224 deduction does not apply to that tax year.',
    });
  }
  const activityIds = new Set(payload.activities.map((activity) => activity.activityId));
  if (activityIds.size !== payload.activities.length) {
    context.addIssue({ code: 'custom', path: ['activities'], message: 'Every listed activity must have a unique stable identity.' });
  }
  const sourceIds = new Set(payload.sourceRecordCrosswalk.map((record) => `${record.sourceTable}:${record.sourceRecordId}`));
  if (sourceIds.size !== payload.sourceRecordCrosswalk.length) {
    context.addIssue({ code: 'custom', path: ['sourceRecordCrosswalk'], message: 'Every saved source record can be reconciled only once.' });
  }
  for (const [index, record] of payload.sourceRecordCrosswalk.entries()) {
    if (record.disposition === 'represented' && record.activityId && !activityIds.has(record.activityId)) {
      context.addIssue({ code: 'custom', path: ['sourceRecordCrosswalk', index, 'activityId'], message: 'The linked activity must be present in this inventory.' });
    }
  }
});
