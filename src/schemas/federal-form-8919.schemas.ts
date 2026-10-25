import { z } from 'zod';

const centsSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const federalIdentificationNumberSchema = z.string().trim().max(11).regex(
  /^(?:\d{2}-\d{7}|\d{3}-\d{2}-\d{4}|\d{9})$/,
  'Enter a 9-digit firm EIN or SSN, with or without the standard hyphens.',
);

function isRealIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const federalForm8919EmployerFactsSchema = z.object({
  formPage: z.number().int().min(1).max(50),
  lineNumber: z.number().int().min(1).max(5),
  firmName: z.string().trim().min(1).max(180),
  federalIdentificationNumber: federalIdentificationNumberSchema,
  reasonCode: z.enum(['A', 'C', 'G', 'H']),
  irsCorrespondenceDate: z.string().refine(isRealIsoDate, 'Enter a real IRS determination or correspondence date.')
    .nullable().optional(),
  received1099MiscOrNec: z.boolean(),
  formSs8FiledByReturnDate: z.boolean().nullable().optional(),
  wagesWithoutFicaWithholdingCents: centsSchema,
  sourceDocumentReference: z.string().trim().min(1).max(240).nullable().optional(),
}).strict().superRefine((employer, context) => {
  const hasDate = typeof employer.irsCorrespondenceDate === 'string';
  if ((employer.reasonCode === 'A' || employer.reasonCode === 'C') && !hasDate) {
    context.addIssue({
      code: 'custom',
      path: ['irsCorrespondenceDate'],
      message: 'Reason code A or C requires the IRS determination or correspondence date.',
    });
  }
  if (employer.reasonCode !== 'A' && employer.reasonCode !== 'C' && hasDate) {
    context.addIssue({
      code: 'custom',
      path: ['irsCorrespondenceDate'],
      message: 'Enter a correspondence date only for reason code A or C.',
    });
  }
  if (employer.reasonCode === 'G' && employer.formSs8FiledByReturnDate !== true) {
    context.addIssue({
      code: 'custom',
      path: ['formSs8FiledByReturnDate'],
      message: 'Reason code G requires an explicit confirmation that Form SS-8 was filed by the return filing date.',
    });
  }
  if (employer.reasonCode !== 'G' && employer.formSs8FiledByReturnDate === true) {
    context.addIssue({
      code: 'custom',
      path: ['formSs8FiledByReturnDate'],
      message: 'The Form SS-8 filing-date confirmation applies only to reason code G.',
    });
  }
  if (employer.reasonCode === 'H' && !employer.received1099MiscOrNec) {
    context.addIssue({
      code: 'custom',
      path: ['received1099MiscOrNec'],
      message: 'Reason code H requires a Form 1099-MISC or 1099-NEC from the same firm.',
    });
  }
  if (employer.wagesWithoutFicaWithholdingCents === 0) {
    context.addIssue({
      code: 'custom',
      path: ['wagesWithoutFicaWithholdingCents'],
      message: 'Enter a positive wage amount for each Form 8919 firm line.',
    });
  }
});

export const federalForm8919RecipientFactsSchema = z.object({
  recipient: z.enum(['primary', 'spouse']),
  filingStatus: z.enum(['filed', 'not_filed']),
  dataSource: z.enum(['user_entered', 'document_extracted', 'estimated', 'imported']),
  employers: z.array(federalForm8919EmployerFactsSchema).max(250),
}).strict().superRefine((record, context) => {
  if (record.filingStatus === 'filed' && record.employers.length === 0) {
    context.addIssue({
      code: 'custom',
      path: ['employers'],
      message: 'A filed Form 8919 requires at least one firm line.',
    });
  }
  if (record.filingStatus === 'not_filed' && record.employers.length > 0) {
    context.addIssue({
      code: 'custom',
      path: ['employers'],
      message: 'Remove Form 8919 firm lines when this recipient did not file Form 8919.',
    });
  }
  const lines = new Set<string>();
  const employerCountByPage = new Map<number, number>();
  record.employers.forEach((employer, index) => {
    const key = `${employer.formPage}:${employer.lineNumber}`;
    if (lines.has(key)) {
      context.addIssue({
        code: 'custom',
        path: ['employers', index, 'lineNumber'],
        message: 'Each Form 8919 page line may be used once.',
      });
    }
    lines.add(key);
    employerCountByPage.set(employer.formPage, (employerCountByPage.get(employer.formPage) ?? 0) + 1);
  });
  const pageNumbers = [...employerCountByPage.keys()].sort((left, right) => left - right);
  pageNumbers.forEach((page, index) => {
    if (page !== index + 1) {
      context.addIssue({
        code: 'custom',
        path: ['employers'],
        message: 'Additional Form 8919 pages must be numbered consecutively starting at page 1.',
      });
    }
    if (page < pageNumbers[pageNumbers.length - 1] && employerCountByPage.get(page) !== 5) {
      context.addIssue({
        code: 'custom',
        path: ['employers'],
        message: 'Complete all five firm lines on a Form 8919 page before adding another page.',
      });
    }
  });
});

export const saveFederalForm8919FactsSchema = z.object({
  taxYear: z.union([z.literal(2024), z.literal(2025), z.literal(2026)]),
  records: z.array(federalForm8919RecipientFactsSchema).min(1).max(2),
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
  });
  if (!recipients.has('primary')) {
    context.addIssue({
      code: 'custom',
      path: ['records'],
      message: 'Form 8919 facts must include explicit primary taxpayer filed/not-filed status.',
    });
  }
});

export type FederalForm8919EmployerFacts = z.infer<typeof federalForm8919EmployerFactsSchema>;
export type FederalForm8919RecipientFacts = z.infer<typeof federalForm8919RecipientFactsSchema>;
export type SaveFederalForm8919Facts = z.infer<typeof saveFederalForm8919FactsSchema>;
