import { z } from 'zod';

/**
 * Bounded, taxpayer-reported Form 1095-A data. V1 retains the original Part
 * III-only contract; V2 adds the primary Part II page; V3 adds Part I and
 * continuation pages; V4 records the line-level Part I and Part II identity
 * statuses. No version retains full SSNs, dates of birth, or address text, and
 * none verifies a form, coverage family, SLCSP amount, or PTC eligibility.
 */
export const PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION = 'phase6-form-1095-a-reported-v1' as const;
export const PHASE6_FORM_1095A_REPORTED_FACTS_V2_VERSION = 'phase6-form-1095-a-reported-v2' as const;
export const PHASE6_FORM_1095A_REPORTED_FACTS_V3_VERSION = 'phase6-form-1095-a-reported-v3' as const;
export const PHASE6_FORM_1095A_REPORTED_FACTS_VERSION = 'phase6-form-1095-a-reported-v4' as const;

const reportedWholeDollarSchema = z.number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER)
  .nullable();

const reportedForm1095AMonthSchema = z.object({
  month: z.number().int().min(1).max(12),
  columnAEnrollmentPremiumDollars: reportedWholeDollarSchema,
  columnBSLCSPPremiumDollars: reportedWholeDollarSchema,
  columnCAdvancePremiumTaxCreditDollars: reportedWholeDollarSchema,
}).strict();

const reportedForm1095AStatementCoreSchema = z.object({
  /** Opaque client-generated row key; never a Marketplace policy number. */
  statementRecordKey: z.uuid(),
  /** Groups original/corrected/void copies of this one source statement. */
  correctionChainKey: z.uuid(),
  formStatus: z.enum(['original', 'corrected', 'void']),
  supersedesStatementRecordKey: z.uuid().nullable(),
  monthlyAmounts: z.array(reportedForm1095AMonthSchema).length(12),
  annualTotals: z.object({
    columnAEnrollmentPremiumDollars: reportedWholeDollarSchema,
    columnBSLCSPPremiumDollars: reportedWholeDollarSchema,
    columnCAdvancePremiumTaxCreditDollars: reportedWholeDollarSchema,
  }).strict(),
}).strict();

export const phase6CoveredPersonReferenceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('taxpayer') }).strict(),
  z.object({ kind: z.literal('household_member'), householdMemberId: z.uuid() }).strict(),
  z.object({ kind: z.literal('unmapped') }).strict(),
]);
export type Phase6CoveredPersonReference = z.infer<typeof phase6CoveredPersonReferenceSchema>;

const reportedForm1095AStatementPartIIExtensionSchema = z.object({
  /** Exact 1095-A rows 16 through 20; null identity means the line is blank. */
  coveredIndividuals: z.array(z.object({
    lineNumber: z.number().int().min(16).max(20),
    lineStatus: z.enum(['not_reviewed', 'blank', 'person_reported']),
    /** Links to a current Phase 1 record; this does not establish tax-family membership. */
    personReference: phase6CoveredPersonReferenceSchema.nullable(),
    coverageStartDate: z.iso.date().nullable(),
    coverageTerminationDate: z.iso.date().nullable(),
  }).strict()).length(5),
}).strict();

const reportedForm1095AStatementV1Schema = reportedForm1095AStatementCoreSchema.superRefine((statement, context) => {
  if (statement.formStatus === 'original' && statement.supersedesStatementRecordKey !== null) {
    context.addIssue({
      code: 'custom',
      path: ['supersedesStatementRecordKey'],
      message: 'An original statement cannot supersede another statement.',
    });
  }
  if (statement.formStatus !== 'original' && statement.supersedesStatementRecordKey === null) {
    context.addIssue({
      code: 'custom',
      path: ['supersedesStatementRecordKey'],
      message: 'A corrected or void statement must identify the earlier statement it replaces.',
    });
  }

  statement.monthlyAmounts.forEach((month, index) => {
    if (month.month !== index + 1) {
      context.addIssue({
        code: 'custom',
        path: ['monthlyAmounts', index, 'month'],
        message: 'The twelve Part III rows must be ordered January through December with no gaps or duplicates.',
      });
    }
  });

  const columns = [
    'columnAEnrollmentPremiumDollars',
    'columnBSLCSPPremiumDollars',
    'columnCAdvancePremiumTaxCreditDollars',
  ] as const;
  for (const column of columns) {
    const values = statement.monthlyAmounts.map((month) => month[column]);
    const annualTotal = statement.annualTotals[column];
    if (values.every((value) => value !== null) && annualTotal !== null) {
      const total = values.reduce((sum, value) => sum + BigInt(value ?? 0), 0n);
      if (total > BigInt(Number.MAX_SAFE_INTEGER) || total !== BigInt(annualTotal)) {
        context.addIssue({
          code: 'custom',
          path: ['annualTotals', column],
          message: 'The reported annual total does not equal the twelve reported monthly amounts.',
        });
      }
    }
  }
});

const reportedForm1095AStatementV2Schema = reportedForm1095AStatementCoreSchema
  .extend(reportedForm1095AStatementPartIIExtensionSchema.shape)
  .strict()
  .superRefine((statement, context) => {
    if (statement.formStatus === 'original' && statement.supersedesStatementRecordKey !== null) {
      context.addIssue({
        code: 'custom',
        path: ['supersedesStatementRecordKey'],
        message: 'An original statement cannot supersede another statement.',
      });
    }
    if (statement.formStatus !== 'original' && statement.supersedesStatementRecordKey === null) {
      context.addIssue({
        code: 'custom',
        path: ['supersedesStatementRecordKey'],
        message: 'A corrected or void statement must identify the earlier statement it replaces.',
      });
    }
    statement.monthlyAmounts.forEach((month, index) => {
      if (month.month !== index + 1) {
        context.addIssue({
          code: 'custom',
          path: ['monthlyAmounts', index, 'month'],
          message: 'The twelve Part III rows must be ordered January through December with no gaps or duplicates.',
        });
      }
    });
    const columns = [
      'columnAEnrollmentPremiumDollars',
      'columnBSLCSPPremiumDollars',
      'columnCAdvancePremiumTaxCreditDollars',
    ] as const;
    for (const column of columns) {
      const values = statement.monthlyAmounts.map((month) => month[column]);
      const annualTotal = statement.annualTotals[column];
      if (values.every((value) => value !== null) && annualTotal !== null) {
        const total = values.reduce((sum, value) => sum + BigInt(value ?? 0), 0n);
        if (total > BigInt(Number.MAX_SAFE_INTEGER) || total !== BigInt(annualTotal)) {
          context.addIssue({
            code: 'custom',
            path: ['annualTotals', column],
            message: 'The reported annual total does not equal the twelve reported monthly amounts.',
          });
        }
      }
    }
    statement.coveredIndividuals.forEach((individual, index) => {
      if (individual.lineNumber !== 16 + index) {
        context.addIssue({
          code: 'custom',
          path: ['coveredIndividuals', index, 'lineNumber'],
          message: 'Part II must preserve the five source rows in line order, 16 through 20.',
        });
      }
      const hasIdentity = individual.personReference !== null;
      const hasCoverageDates = individual.coverageStartDate !== null || individual.coverageTerminationDate !== null;
      if (individual.lineStatus === 'person_reported' && !hasIdentity) {
        context.addIssue({
          code: 'custom',
          path: ['coveredIndividuals', index, 'personReference'],
          message: 'A reported covered-person line must link to a profile person or be marked unmapped.',
        });
      }
      if (individual.lineStatus !== 'person_reported' && (hasIdentity || hasCoverageDates)) {
        context.addIssue({
          code: 'custom',
          path: ['coveredIndividuals', index],
          message: 'Blank or not-reviewed lines cannot contain a person link or coverage dates.',
        });
      }
      if (individual.coverageStartDate && individual.coverageTerminationDate
        && individual.coverageStartDate > individual.coverageTerminationDate) {
        context.addIssue({
          code: 'custom',
          path: ['coveredIndividuals', index, 'coverageTerminationDate'],
          message: 'Coverage termination cannot precede the reported coverage start date.',
        });
      }
    });

    const personKeys = statement.coveredIndividuals.flatMap((individual) => {
      if (individual.lineStatus !== 'person_reported' || !individual.personReference
        || individual.personReference.kind === 'unmapped') return [];
      return [individual.personReference.kind === 'taxpayer'
        ? 'taxpayer'
        : `household_member:${individual.personReference.householdMemberId}`];
    });
    if (new Set(personKeys).size !== personKeys.length) {
      context.addIssue({
        code: 'custom',
        path: ['coveredIndividuals'],
        message: 'A profile person can only appear once on a single Form 1095-A Part II.',
      });
    }
  });

const reportedTextFieldSchema = (maxLength: number) => z.object({
  status: z.enum(['not_reviewed', 'blank', 'reported']),
  value: z.string().trim().min(1).max(maxLength).nullable(),
}).strict().superRefine((field, context) => {
  if ((field.status === 'reported') !== (field.value !== null)) {
    context.addIssue({ code: 'custom', path: ['value'], message: 'Reported text must be present only when the source field is marked reported.' });
  }
});

const reportedPolicyNumberFieldSchema = z.object({
  status: z.enum(['not_reviewed', 'blank', 'reported']),
  sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
}).strict().superRefine((field, context) => {
  if ((field.status === 'reported') !== (field.sha256 !== null)) {
    context.addIssue({ code: 'custom', path: ['sha256'], message: 'A policy-number fingerprint is required only when the identifier is reported.' });
  }
});

const reportedDateFieldSchema = z.object({
  status: z.enum(['not_reviewed', 'blank', 'reported']),
  value: z.iso.date().nullable(),
}).strict().superRefine((field, context) => {
  if ((field.status === 'reported') !== (field.value !== null)) {
    context.addIssue({ code: 'custom', path: ['value'], message: 'A reported date is required only when the source date is marked reported.' });
  }
});

const reportedIdentityFieldSchema = z.object({
  status: z.enum(['not_reviewed', 'blank', 'reported']),
  personReference: phase6CoveredPersonReferenceSchema.nullable(),
  identityColumn: z.enum(['not_reviewed', 'ssn', 'date_of_birth', 'blank']),
}).strict().superRefine((field, context) => {
  if (field.status === 'not_reviewed'
    && (field.personReference !== null || field.identityColumn !== 'not_reviewed')) {
    context.addIssue({ code: 'custom', path: ['status'], message: 'Unreviewed recipient fields cannot contain a profile link or identity-column result.' });
  }
  if (field.status === 'blank'
    && (field.personReference !== null || field.identityColumn !== 'blank')) {
    context.addIssue({ code: 'custom', path: ['status'], message: 'Blank recipient fields cannot contain a profile link or an identity-column value.' });
  }
  if (field.status === 'reported'
    && (field.personReference === null || !['ssn', 'date_of_birth', 'blank'].includes(field.identityColumn))) {
    context.addIssue({ code: 'custom', path: ['personReference'], message: 'A reported recipient must link to a profile person or be marked unmapped.' });
  }
});

const reportedSpouseFieldSchema = z.object({
  status: z.enum(['not_reviewed', 'not_applicable', 'blank', 'reported']),
  personReference: phase6CoveredPersonReferenceSchema.nullable(),
  identityColumn: z.enum(['not_reviewed', 'ssn', 'date_of_birth', 'blank']),
}).strict().superRefine((field, context) => {
  if (field.status === 'not_reviewed'
    && (field.personReference !== null || field.identityColumn !== 'not_reviewed')) {
    context.addIssue({ code: 'custom', path: ['status'], message: 'Unreviewed spouse fields cannot contain a profile link or identity-column result.' });
  }
  if ((field.status === 'not_applicable' || field.status === 'blank')
    && (field.personReference !== null || field.identityColumn !== 'blank')) {
    context.addIssue({ code: 'custom', path: ['status'], message: 'Absent spouse fields cannot contain a profile link or an identity-column value.' });
  }
  if (field.status === 'reported'
    && (field.personReference === null || !['ssn', 'date_of_birth', 'blank'].includes(field.identityColumn))) {
    context.addIssue({ code: 'custom', path: ['personReference'], message: 'A reported spouse must link to a profile person or be marked unmapped.' });
  }
});

const reportedForm1095APartISchema = z.object({
  marketplaceIdentifier: reportedTextFieldSchema(100),
  policyNumber: reportedPolicyNumberFieldSchema,
  issuerName: reportedTextFieldSchema(160),
  recipient: reportedIdentityFieldSchema,
  spouse: reportedSpouseFieldSchema,
  policyStartDate: reportedDateFieldSchema,
  policyTerminationDate: reportedDateFieldSchema,
  recipientAddressStatus: z.enum(['not_reviewed', 'blank', 'reported']),
}).strict();

const v3CoveredIndividualsSchema = reportedForm1095AStatementPartIIExtensionSchema.shape.coveredIndividuals;
const reportedPartIIContinuationSheetSchema = z.object({
  sheetNumber: z.number().int().min(2).max(25),
  coveredIndividuals: v3CoveredIndividualsSchema,
}).strict();

function addPartIICoveredIndividualIssues(
  individuals: readonly z.infer<typeof v3CoveredIndividualsSchema>[number][],
  path: (string | number)[],
  context: z.RefinementCtx,
) {
  individuals.forEach((individual, index) => {
    const linePath = [...path, index];
    if (individual.lineNumber !== 16 + index % 5) {
      context.addIssue({
        code: 'custom',
        path: [...linePath, 'lineNumber'],
        message: 'Part II must preserve source lines 16 through 20 in order on each page.',
      });
    }
    const hasIdentity = individual.personReference !== null;
    const hasCoverageDates = individual.coverageStartDate !== null || individual.coverageTerminationDate !== null;
    if (individual.lineStatus === 'person_reported' && !hasIdentity) {
      context.addIssue({
        code: 'custom',
        path: [...linePath, 'personReference'],
        message: 'A reported covered-person line must link to a profile person or be marked unmapped.',
      });
    }
    if (individual.lineStatus !== 'person_reported' && (hasIdentity || hasCoverageDates)) {
      context.addIssue({
        code: 'custom',
        path: linePath,
        message: 'Blank or not-reviewed lines cannot contain a person link or coverage dates.',
      });
    }
    if (individual.coverageStartDate && individual.coverageTerminationDate
      && individual.coverageStartDate > individual.coverageTerminationDate) {
      context.addIssue({
        code: 'custom',
        path: [...linePath, 'coverageTerminationDate'],
        message: 'Coverage termination cannot precede the reported coverage start date.',
      });
    }
  });
}

const reportedForm1095AStatementV3Schema = reportedForm1095AStatementCoreSchema
  .extend({
    partI: reportedForm1095APartISchema,
    coveredIndividuals: v3CoveredIndividualsSchema,
    partIIContinuationStatus: z.enum(['not_reviewed', 'none', 'present']),
    continuationSheets: z.array(reportedPartIIContinuationSheetSchema).max(24),
  })
  .strict()
  .superRefine((statement, context) => {
    if (statement.partI.policyStartDate.value && statement.partI.policyTerminationDate.value
      && statement.partI.policyStartDate.value > statement.partI.policyTerminationDate.value) {
      context.addIssue({
        code: 'custom',
        path: ['partI', 'policyTerminationDate', 'value'],
        message: 'Policy termination cannot precede the policy start date.',
      });
    }
    if (statement.formStatus === 'original' && statement.supersedesStatementRecordKey !== null) {
      context.addIssue({ code: 'custom', path: ['supersedesStatementRecordKey'], message: 'An original statement cannot supersede another statement.' });
    }
    if (statement.formStatus !== 'original' && statement.supersedesStatementRecordKey === null) {
      context.addIssue({ code: 'custom', path: ['supersedesStatementRecordKey'], message: 'A corrected or void statement must identify the earlier statement it replaces.' });
    }
    statement.monthlyAmounts.forEach((month, index) => {
      if (month.month !== index + 1) {
        context.addIssue({ code: 'custom', path: ['monthlyAmounts', index, 'month'], message: 'The twelve Part III rows must be ordered January through December with no gaps or duplicates.' });
      }
    });
    const columns = [
      'columnAEnrollmentPremiumDollars',
      'columnBSLCSPPremiumDollars',
      'columnCAdvancePremiumTaxCreditDollars',
    ] as const;
    for (const column of columns) {
      const values = statement.monthlyAmounts.map((month) => month[column]);
      const annualTotal = statement.annualTotals[column];
      if (values.every((value) => value !== null) && annualTotal !== null) {
        const total = values.reduce((sum, value) => sum + BigInt(value ?? 0), 0n);
        if (total > BigInt(Number.MAX_SAFE_INTEGER) || total !== BigInt(annualTotal)) {
          context.addIssue({ code: 'custom', path: ['annualTotals', column], message: 'The reported annual total does not equal the twelve reported monthly amounts.' });
        }
      }
    }
    addPartIICoveredIndividualIssues(statement.coveredIndividuals, ['coveredIndividuals'], context);
    if (statement.partIIContinuationStatus === 'present' && statement.continuationSheets.length === 0) {
      context.addIssue({ code: 'custom', path: ['continuationSheets'], message: 'A reported Part II continuation requires at least one additional Part II page.' });
    }
    if (statement.partIIContinuationStatus !== 'present' && statement.continuationSheets.length > 0) {
      context.addIssue({ code: 'custom', path: ['continuationSheets'], message: 'Continuation pages require Part II continuation status to be reported as present.' });
    }
    statement.continuationSheets.forEach((sheet, index) => {
      if (sheet.sheetNumber !== index + 2) {
        context.addIssue({ code: 'custom', path: ['continuationSheets', index, 'sheetNumber'], message: 'Part II continuation pages must be numbered consecutively starting at sheet 2.' });
      }
      if (!sheet.coveredIndividuals.some((individual) => individual.lineStatus === 'person_reported')) {
        context.addIssue({ code: 'custom', path: ['continuationSheets', index], message: 'Each additional Part II page must report at least one covered person.' });
      }
      addPartIICoveredIndividualIssues(sheet.coveredIndividuals, ['continuationSheets', index, 'coveredIndividuals'], context);
    });
    const allIndividuals = [
      ...statement.coveredIndividuals,
      ...statement.continuationSheets.flatMap((sheet) => sheet.coveredIndividuals),
    ];
    const personKeys = allIndividuals.flatMap((individual) => {
      if (individual.lineStatus !== 'person_reported' || !individual.personReference
        || individual.personReference.kind === 'unmapped') return [];
      return [individual.personReference.kind === 'taxpayer'
        ? 'taxpayer'
        : `household_member:${individual.personReference.householdMemberId}`];
    });
    if (new Set(personKeys).size !== personKeys.length) {
      context.addIssue({ code: 'custom', path: ['coveredIndividuals'], message: 'A profile person can only appear once across the primary and continuation Part II pages for one statement.' });
    }
  });

const partIIdentityStatusSchema = z.enum(['not_reviewed', 'blank', 'reported']);
const partISpouseStatusSchema = z.enum(['not_reviewed', 'not_applicable', 'blank', 'reported']);

const reportedForm1095AIdentityV4Schema = z.object({
  nameStatus: partIIdentityStatusSchema,
  /** Same-profile identity link; names, TINs, and birth dates are never copied into the claim. */
  personReference: phase6CoveredPersonReferenceSchema.nullable(),
  ssnStatus: partIIdentityStatusSchema,
  dateOfBirthStatus: partIIdentityStatusSchema,
}).strict().superRefine((identity, context) => {
  const hasReportedIdentityColumn = identity.nameStatus === 'reported'
    || identity.ssnStatus === 'reported'
    || identity.dateOfBirthStatus === 'reported';
  if (hasReportedIdentityColumn !== (identity.personReference !== null)) {
    context.addIssue({
      code: 'custom',
      path: ['personReference'],
      message: 'A reported recipient or spouse identity column must link to a profile person or be marked unmapped.',
    });
  }
  if (identity.dateOfBirthStatus === 'reported' && identity.ssnStatus !== 'blank') {
    context.addIssue({
      code: 'custom',
      path: ['dateOfBirthStatus'],
      message: 'Form 1095-A reports date of birth only when the SSN field is blank.',
    });
  }
  if (identity.ssnStatus === 'reported' && identity.dateOfBirthStatus !== 'blank') {
    context.addIssue({
      code: 'custom',
      path: ['dateOfBirthStatus'],
      message: 'Form 1095-A leaves the date of birth line blank when an SSN is reported.',
    });
  }
});

const reportedForm1095ASpouseIdentityV4Schema = z.object({
  nameStatus: partISpouseStatusSchema,
  personReference: phase6CoveredPersonReferenceSchema.nullable(),
  ssnStatus: partISpouseStatusSchema,
  dateOfBirthStatus: partISpouseStatusSchema,
}).strict().superRefine((identity, context) => {
  const notApplicable = identity.nameStatus === 'not_applicable';
  if (notApplicable) {
    if (identity.personReference !== null || identity.ssnStatus !== 'not_applicable' || identity.dateOfBirthStatus !== 'not_applicable') {
      context.addIssue({ code: 'custom', path: ['nameStatus'], message: 'A not-applicable spouse must not retain identity columns or a profile link.' });
    }
    return;
  }
  const hasReportedIdentityColumn = identity.nameStatus === 'reported'
    || identity.ssnStatus === 'reported'
    || identity.dateOfBirthStatus === 'reported';
  if (hasReportedIdentityColumn !== (identity.personReference !== null)) {
    context.addIssue({ code: 'custom', path: ['personReference'], message: 'A reported spouse identity column must link to a profile person or be marked unmapped.' });
  }
  if (identity.dateOfBirthStatus === 'reported' && identity.ssnStatus !== 'blank') {
    context.addIssue({ code: 'custom', path: ['dateOfBirthStatus'], message: 'Form 1095-A reports spouse date of birth only when the spouse SSN field is blank.' });
  }
  if (identity.ssnStatus === 'reported' && identity.dateOfBirthStatus !== 'blank') {
    context.addIssue({ code: 'custom', path: ['dateOfBirthStatus'], message: 'Form 1095-A leaves the spouse date of birth line blank when a spouse SSN is reported.' });
  }
});

const reportedForm1095APartIV4Schema = z.object({
  marketplaceIdentifier: reportedTextFieldSchema(100),
  policyNumber: reportedPolicyNumberFieldSchema,
  issuerName: reportedTextFieldSchema(160),
  recipient: reportedForm1095AIdentityV4Schema,
  spouse: reportedForm1095ASpouseIdentityV4Schema,
  policyStartDate: reportedDateFieldSchema,
  policyTerminationDate: reportedDateFieldSchema,
  recipientAddress: z.object({
    streetStatus: partIIdentityStatusSchema,
    cityStatus: partIIdentityStatusSchema,
    stateOrProvinceStatus: partIIdentityStatusSchema,
    countryAndPostalCodeStatus: partIIdentityStatusSchema,
  }).strict(),
}).strict();

const v4CoveredIndividualsSchema = z.array(z.object({
  lineNumber: z.number().int().min(16).max(20),
  /** Status of Part II column A (covered individual name). */
  lineStatus: z.enum(['not_reviewed', 'blank', 'person_reported']),
  personReference: phase6CoveredPersonReferenceSchema.nullable(),
  /** Status-only markers; full SSNs and dates of birth are not retained. */
  ssnStatus: partIIdentityStatusSchema,
  dateOfBirthStatus: partIIdentityStatusSchema,
  coverageStartDate: z.iso.date().nullable(),
  coverageTerminationDate: z.iso.date().nullable(),
}).strict()).length(5);

const reportedPartIIContinuationSheetV4Schema = z.object({
  sheetNumber: z.number().int().min(2).max(25),
  coveredIndividuals: v4CoveredIndividualsSchema,
}).strict();

function addV4CoveredIndividualIssues(
  individuals: readonly z.infer<typeof v4CoveredIndividualsSchema>[number][],
  path: (string | number)[],
  context: z.RefinementCtx,
) {
  individuals.forEach((individual, index) => {
    const linePath = [...path, index];
    if (individual.lineNumber !== 16 + index % 5) {
      context.addIssue({ code: 'custom', path: [...linePath, 'lineNumber'], message: 'Part II must preserve source lines 16 through 20 in order on each page.' });
    }
    const identityReported = individual.lineStatus === 'person_reported'
      || individual.ssnStatus === 'reported'
      || individual.dateOfBirthStatus === 'reported';
    if (identityReported !== (individual.personReference !== null)) {
      context.addIssue({ code: 'custom', path: [...linePath, 'personReference'], message: 'A reported Part II identity column must link to a profile person or be marked unmapped.' });
    }
    if (individual.dateOfBirthStatus === 'reported' && individual.ssnStatus !== 'blank') {
      context.addIssue({ code: 'custom', path: [...linePath, 'dateOfBirthStatus'], message: 'Column C date of birth is reported only when column B SSN is blank.' });
    }
    if (individual.ssnStatus === 'reported' && individual.dateOfBirthStatus !== 'blank') {
      context.addIssue({ code: 'custom', path: [...linePath, 'dateOfBirthStatus'], message: 'Column C date of birth is blank when column B SSN is reported.' });
    }
    if (individual.coverageStartDate && individual.coverageTerminationDate
      && individual.coverageStartDate > individual.coverageTerminationDate) {
      context.addIssue({ code: 'custom', path: [...linePath, 'coverageTerminationDate'], message: 'Coverage termination cannot precede the reported coverage start date.' });
    }
  });
}

function hasReportedPartIIV4Fact(individual: z.infer<typeof v4CoveredIndividualsSchema>[number]): boolean {
  return individual.lineStatus === 'person_reported'
    || individual.ssnStatus === 'reported'
    || individual.dateOfBirthStatus === 'reported'
    || individual.coverageStartDate !== null
    || individual.coverageTerminationDate !== null;
}

const reportedForm1095AStatementV4Schema = reportedForm1095AStatementCoreSchema
  .extend({
    partI: reportedForm1095APartIV4Schema,
    coveredIndividuals: v4CoveredIndividualsSchema,
    partIIContinuationStatus: z.enum(['not_reviewed', 'none', 'present']),
    continuationSheets: z.array(reportedPartIIContinuationSheetV4Schema).max(24),
  })
  .strict()
  .superRefine((statement, context) => {
    if (statement.partI.policyStartDate.value && statement.partI.policyTerminationDate.value
      && statement.partI.policyStartDate.value > statement.partI.policyTerminationDate.value) {
      context.addIssue({ code: 'custom', path: ['partI', 'policyTerminationDate', 'value'], message: 'Policy termination cannot precede the policy start date.' });
    }
    if (statement.formStatus === 'original' && statement.supersedesStatementRecordKey !== null) {
      context.addIssue({ code: 'custom', path: ['supersedesStatementRecordKey'], message: 'An original statement cannot supersede another statement.' });
    }
    if (statement.formStatus !== 'original' && statement.supersedesStatementRecordKey === null) {
      context.addIssue({ code: 'custom', path: ['supersedesStatementRecordKey'], message: 'A corrected or void statement must identify the earlier statement it replaces.' });
    }
    statement.monthlyAmounts.forEach((month, index) => {
      if (month.month !== index + 1) {
        context.addIssue({ code: 'custom', path: ['monthlyAmounts', index, 'month'], message: 'The twelve Part III rows must be ordered January through December with no gaps or duplicates.' });
      }
    });
    const columns = ['columnAEnrollmentPremiumDollars', 'columnBSLCSPPremiumDollars', 'columnCAdvancePremiumTaxCreditDollars'] as const;
    for (const column of columns) {
      const values = statement.monthlyAmounts.map((month) => month[column]);
      const annualTotal = statement.annualTotals[column];
      if (values.every((value) => value !== null) && annualTotal !== null) {
        const total = values.reduce((sum, value) => sum + BigInt(value ?? 0), 0n);
        if (total > BigInt(Number.MAX_SAFE_INTEGER) || total !== BigInt(annualTotal)) {
          context.addIssue({ code: 'custom', path: ['annualTotals', column], message: 'The reported annual total does not equal the twelve reported monthly amounts.' });
        }
      }
    }
    addV4CoveredIndividualIssues(statement.coveredIndividuals, ['coveredIndividuals'], context);
    if (statement.partIIContinuationStatus === 'present' && statement.continuationSheets.length === 0) {
      context.addIssue({ code: 'custom', path: ['continuationSheets'], message: 'A reported Part II continuation requires at least one additional Part II page.' });
    }
    if (statement.partIIContinuationStatus !== 'present' && statement.continuationSheets.length > 0) {
      context.addIssue({ code: 'custom', path: ['continuationSheets'], message: 'Continuation pages require Part II continuation status to be reported as present.' });
    }
    statement.continuationSheets.forEach((sheet, index) => {
      if (sheet.sheetNumber !== index + 2) {
        context.addIssue({ code: 'custom', path: ['continuationSheets', index, 'sheetNumber'], message: 'Part II continuation pages must be numbered consecutively starting at sheet 2.' });
      }
      if (!sheet.coveredIndividuals.some(hasReportedPartIIV4Fact)) {
        context.addIssue({ code: 'custom', path: ['continuationSheets', index], message: 'Each additional Part II page must contain at least one reported source field.' });
      }
      addV4CoveredIndividualIssues(sheet.coveredIndividuals, ['continuationSheets', index, 'coveredIndividuals'], context);
    });
    const allIndividuals = [...statement.coveredIndividuals, ...statement.continuationSheets.flatMap((sheet) => sheet.coveredIndividuals)];
    const personKeys = allIndividuals.flatMap((individual) => {
      if (!hasReportedPartIIV4Fact(individual) || !individual.personReference || individual.personReference.kind === 'unmapped') return [];
      return [individual.personReference.kind === 'taxpayer' ? 'taxpayer' : `household_member:${individual.personReference.householdMemberId}`];
    });
    if (new Set(personKeys).size !== personKeys.length) {
      context.addIssue({ code: 'custom', path: ['coveredIndividuals'], message: 'A profile person can appear only once across the primary and continuation Part II pages for one statement.' });
    }
  });

const reportedForm1095AStatementSchema = z.union([
  reportedForm1095AStatementV1Schema,
  reportedForm1095AStatementV2Schema,
  reportedForm1095AStatementV3Schema,
  reportedForm1095AStatementV4Schema,
]);

export type Phase6Form1095AReportedStatementV4 = z.infer<typeof reportedForm1095AStatementV4Schema>;

/**
 * Part III monthly line values and line 33 totals as reported on a 2025 form.
 * Null means the source line was blank or was not reported; it is never zero.
 */
export const phase6Form1095AReportedFactsSchema = z.object({
  schemaVersion: z.enum([
    PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
    PHASE6_FORM_1095A_REPORTED_FACTS_V2_VERSION,
    PHASE6_FORM_1095A_REPORTED_FACTS_V3_VERSION,
    PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
  ]),
  statements: z.array(reportedForm1095AStatementSchema).min(1).max(25),
}).strict().superRefine((reportedFacts, context) => {
  for (const [index, statement] of reportedFacts.statements.entries()) {
    const isV2 = 'coveredIndividuals' in statement;
    const isV3 = 'partI' in statement;
    const isV4 = isV3 && 'recipientAddress' in statement.partI;
    const versionMatchesShape = reportedFacts.schemaVersion === PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION
      ? !isV2
      : reportedFacts.schemaVersion === PHASE6_FORM_1095A_REPORTED_FACTS_V2_VERSION
        ? isV2 && !isV3
        : reportedFacts.schemaVersion === PHASE6_FORM_1095A_REPORTED_FACTS_V3_VERSION
          ? isV3 && !isV4
          : isV4;
    if (!versionMatchesShape) {
      context.addIssue({
        code: 'custom',
        path: ['statements', index],
        message: 'The report schema version and Part II statement shape must agree.',
      });
    }
  }

  const byKey = new Map<string, (typeof reportedFacts.statements)[number]>();
  const duplicateKeys = new Set<string>();
  for (const statement of reportedFacts.statements) {
    if (byKey.has(statement.statementRecordKey)) duplicateKeys.add(statement.statementRecordKey);
    else byKey.set(statement.statementRecordKey, statement);
  }
  duplicateKeys.forEach((key) => {
    context.addIssue({
      code: 'custom',
      path: ['statements'],
      message: `Statement record key ${key} is duplicated.`,
    });
  });

  const statementsByChain = new Map<string, (typeof reportedFacts.statements)[number][]>();
  const successorCounts = new Map<string, number>();
  for (const statement of reportedFacts.statements) {
    statementsByChain.set(statement.correctionChainKey, [
      ...(statementsByChain.get(statement.correctionChainKey) ?? []),
      statement,
    ]);
    const predecessorKey = statement.supersedesStatementRecordKey;
    if (predecessorKey === null) continue;
    const predecessor = byKey.get(predecessorKey);
    if (!predecessor) {
      context.addIssue({
        code: 'custom',
        path: ['statements'],
        message: 'Every corrected or void statement must include the earlier statement in this report revision.',
      });
      continue;
    }
    if (predecessor.correctionChainKey !== statement.correctionChainKey) {
      context.addIssue({
        code: 'custom',
        path: ['statements'],
        message: 'A statement can only supersede a record in its own correction chain.',
      });
    }
    if (predecessor.formStatus === 'void') {
      context.addIssue({
        code: 'custom',
        path: ['statements'],
        message: 'A void statement cannot be superseded as the active source statement.',
      });
    }
    successorCounts.set(predecessorKey, (successorCounts.get(predecessorKey) ?? 0) + 1);
  }

  for (const [statementKey, successorCount] of successorCounts) {
    if (successorCount > 1) {
      context.addIssue({
        code: 'custom',
        path: ['statements'],
        message: `Statement record ${statementKey} has more than one correction successor.`,
      });
    }
  }

  for (const [chainKey, chain] of statementsByChain) {
    const roots = chain.filter((statement) => statement.formStatus === 'original');
    if (roots.length !== 1) {
      context.addIssue({
        code: 'custom',
        path: ['statements'],
        message: `Correction chain ${chainKey} must contain exactly one original statement.`,
      });
      continue;
    }

    for (const statement of chain) {
      const visited = new Set<string>();
      let cursor: (typeof chain)[number] | undefined = statement;
      while (cursor && cursor.formStatus !== 'original') {
        if (visited.has(cursor.statementRecordKey)) break;
        visited.add(cursor.statementRecordKey);
        const predecessorKey: string | null = cursor.supersedesStatementRecordKey;
        cursor = predecessorKey ? byKey.get(predecessorKey) : undefined;
      }
      if (!cursor || cursor.correctionChainKey !== chainKey || cursor.formStatus !== 'original') {
        context.addIssue({
          code: 'custom',
          path: ['statements'],
          message: `Correction chain ${chainKey} contains a disconnected or cyclic statement history.`,
        });
        break;
      }
    }
  }
});

/** Normalize only surrounding whitespace/case before SHA-256; the raw policy identifier is never returned or persisted. */
export async function phase6PolicyIdentifierSha256(value: string): Promise<string> {
  const normalized = value.trim().toUpperCase();
  if (!normalized || normalized.length > 15) {
    throw new Error('The Marketplace-assigned policy number must contain 1 to 15 characters as shown on Form 1095-A.');
  }
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export interface Phase6Form1095AReportInspection {
  readonly present: boolean;
  readonly valid: boolean;
  readonly reason: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Detects and checks the optional structured report both at intake and when
 * reconstructing persisted canonical facts. It never upgrades review status.
 */
export function inspectPhase6Form1095AReport(
  reportedFacts: unknown,
  taxYear: number,
): Phase6Form1095AReportInspection {
  if (!isRecord(reportedFacts) || !Object.prototype.hasOwnProperty.call(reportedFacts, 'form1095AReportedFacts')) {
    return { present: false, valid: true, reason: null };
  }
  if (taxYear !== 2025) {
    return {
      present: true,
      valid: false,
      reason: 'Structured Form 1095-A report intake is source-locked only for tax year 2025.',
    };
  }
  const parsed = phase6Form1095AReportedFactsSchema.safeParse(reportedFacts.form1095AReportedFacts);
  return parsed.success
    ? { present: true, valid: true, reason: null }
    : { present: true, valid: false, reason: 'Structured Form 1095-A report facts do not match the bounded 2025 line and correction-history contract.' };
}
