import { z } from 'zod';

export const federalForm4137EmployerFactsSchema = z.object({
  employerId: z.string().trim().min(1).max(180),
  tipsReceivedByMonthCents: z.array(z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)).length(12),
  tipsReportedFromPriorYearDecemberByDeadlineCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  tipsReportedTimelyByFollowingTaxYearDeadlineCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  tipsReportedByMonthCents: z.array(z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)).length(12),
  qualifiedUnreportedTipsCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  tippedOccupationIsListed: z.boolean(),
  tradeOrBusinessIsNotSpecifiedServiceBusiness: z.boolean(),
  supportingStatementAvailable: z.boolean(),
  medicareOnlyGovernmentTipsCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  adequateRecordsSupportAllocatedTipsBelowBox8: z.boolean(),
  sourceDocumentReference: z.string().trim().min(1).max(240).nullable().optional(),
}).strict();

// Existing saved facts predate the cross-year December field. Keep those rows
// editable, but leave the new field blank so the taxpayer must resolve it
// explicitly before saving or calculating.
const storedFederalForm4137EmployerFactsSchema = federalForm4137EmployerFactsSchema.extend({
  tipsReportedFromPriorYearDecemberByDeadlineCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
}).strict();

export const federalForm4137RecipientFactsSchema = z.object({
  recipient: z.enum(['primary', 'spouse']),
  rrtaCompensationCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  employers: z.array(federalForm4137EmployerFactsSchema).max(100),
  dataSource: z.enum(['user_entered', 'document_extracted', 'estimated', 'imported']),
}).strict().superRefine((record, context) => {
  const employerIds = new Set<string>();
  record.employers.forEach((employer, index) => {
    if (employerIds.has(employer.employerId)) {
      context.addIssue({
        code: 'custom',
        path: ['employers', index, 'employerId'],
        message: 'Each employer may appear only once for a recipient.',
      });
    }
    employerIds.add(employer.employerId);
  });
});

export const storedFederalForm4137RecipientFactsSchema = z.object({
  recipient: z.enum(['primary', 'spouse']),
  rrtaCompensationCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  employers: z.array(storedFederalForm4137EmployerFactsSchema).max(100),
  dataSource: z.enum(['user_entered', 'document_extracted', 'estimated', 'imported']),
}).strict().superRefine((record, context) => {
  const employerIds = new Set<string>();
  record.employers.forEach((employer, index) => {
    if (employerIds.has(employer.employerId)) {
      context.addIssue({
        code: 'custom',
        path: ['employers', index, 'employerId'],
        message: 'Each employer may appear only once for a recipient.',
      });
    }
    employerIds.add(employer.employerId);
  });
});

export const saveFederalForm4137FactsSchema = z.object({
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  records: z.array(federalForm4137RecipientFactsSchema).min(1).max(2),
}).strict().superRefine((payload, context) => {
  const recipients = new Set<string>();
  payload.records.forEach((record, index) => {
    if (recipients.has(record.recipient)) {
      context.addIssue({
        code: 'custom',
        path: ['records', index, 'recipient'],
        message: 'Each recipient may appear only once.',
      });
    }
    recipients.add(record.recipient);
    if (payload.taxYear === 2024 && record.employers.some((employer) => employer.qualifiedUnreportedTipsCents > 0)) {
      context.addIssue({
        code: 'custom',
        path: ['records', index, 'employers'],
        message: 'Tax year 2024 does not have a Schedule 1-A qualified-tip deduction.',
      });
    }
  });
});

export type FederalForm4137EmployerFactsBody = z.infer<typeof federalForm4137EmployerFactsSchema>;
export type FederalForm4137RecipientFactsBody = z.infer<typeof federalForm4137RecipientFactsSchema>;
export type StoredFederalForm4137RecipientFactsBody = z.infer<typeof storedFederalForm4137RecipientFactsSchema>;
export type SaveFederalForm4137FactsBody = z.infer<typeof saveFederalForm4137FactsSchema>;
