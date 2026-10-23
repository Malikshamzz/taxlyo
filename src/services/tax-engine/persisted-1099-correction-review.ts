import {
  resolve1099Forms,
  type InformationReturnRecipient,
  type InformationReturnReportingStatus,
} from '@/engines/tax/accuracy/1099-correction-integrity';

type Persisted1099CorrectionRow = Readonly<Record<string, unknown>>;

const FORM_LABELS = {
  '1099_nec': 'Form 1099-NEC',
  '1099_k': 'Form 1099-K',
  '1099_misc': 'Form 1099-MISC',
} as const;

/**
 * Checks persisted correction links before the return-readiness assessment.
 * It never returns financial values to the caller or approves a tax fact.
 */
export function validatePersisted1099CorrectionGraph(
  rows: readonly Persisted1099CorrectionRow[],
): string[] {
  const errors: string[] = [];
  const grouped = new Map<string, Map<string, Persisted1099CorrectionRow[]>>();

  for (const [index, row] of rows.entries()) {
    const businessId = row.business_id;
    const formType = row.form_type;
    if (typeof businessId !== 'string' || businessId.length === 0) {
      errors.push(`Persisted Form 1099 row ${index + 1} does not identify its Schedule C business.`);
      continue;
    }
    if (typeof formType !== 'string' || !Object.prototype.hasOwnProperty.call(FORM_LABELS, formType)) {
      errors.push(`Persisted Form 1099 row ${index + 1} has an unsupported form type.`);
      continue;
    }

    const byType = grouped.get(businessId) ?? new Map<string, Persisted1099CorrectionRow[]>();
    const forms = byType.get(formType) ?? [];
    forms.push(row);
    byType.set(formType, forms);
    grouped.set(businessId, byType);
  }

  for (const byType of grouped.values()) {
    for (const [formType, rowsForType] of byType) {
      const label = FORM_LABELS[formType as keyof typeof FORM_LABELS];
      const blockers: string[] = [];
      const warnings: string[] = [];
      const forms = rowsForType.map((row) => ({
        id: typeof row.id === 'string' ? row.id : '',
        recipient: row.recipient as InformationReturnRecipient,
        reportingStatus: row.reporting_status as InformationReturnReportingStatus,
        correctsFormId: row.corrects_form_id === null || row.corrects_form_id === undefined
          ? undefined
          : typeof row.corrects_form_id === 'string'
            ? row.corrects_form_id
            : '',
      }));

      resolve1099Forms(forms, label, blockers, warnings);
      errors.push(...blockers);
    }
  }

  return errors;
}

/**
 * Ensures each active Form 1099 recipient agrees with the related business's
 * taxpayer-reported recipient claim. A mismatch needs reconciliation before
 * review; this comparison does not determine ownership or nominee treatment.
 */
export function validatePersisted1099BusinessRecipientConsistency(
  businessRows: readonly Persisted1099CorrectionRow[],
  formRows: readonly Persisted1099CorrectionRow[],
): string[] {
  const formLabels = {
    '1099_nec': 'Form 1099-NEC',
    '1099_k': 'Form 1099-K',
    '1099_misc': 'Form 1099-MISC',
  } as const;
  const businessRecipientById = new Map<string, InformationReturnRecipient>();
  for (const business of businessRows) {
    if (typeof business.id === 'string'
      && (business.recipient === 'primary' || business.recipient === 'spouse')) {
      businessRecipientById.set(business.id, business.recipient);
    }
  }

  const mismatchedBusinessIds = new Set<string>();
  const formsByBusinessAndType = new Map<string, Map<keyof typeof formLabels, Persisted1099CorrectionRow[]>>();
  for (const form of formRows) {
    const businessId = form.business_id;
    const formType = form.form_type;
    if (typeof businessId !== 'string'
      || typeof formType !== 'string'
      || !Object.prototype.hasOwnProperty.call(formLabels, formType)) continue;
    const byType = formsByBusinessAndType.get(businessId) ?? new Map<keyof typeof formLabels, Persisted1099CorrectionRow[]>();
    const forms = byType.get(formType as keyof typeof formLabels) ?? [];
    forms.push(form);
    byType.set(formType as keyof typeof formLabels, forms);
    formsByBusinessAndType.set(businessId, byType);
  }

  for (const [businessId, byType] of formsByBusinessAndType) {
    const businessRecipient = businessRecipientById.get(businessId);
    if (!businessRecipient) continue;
    for (const [formType, rowsForType] of byType) {
      const correctionBlockers: string[] = [];
      const currentForms = resolve1099Forms(rowsForType.map((row) => ({
        id: typeof row.id === 'string' ? row.id : '',
        recipient: row.recipient as InformationReturnRecipient,
        reportingStatus: row.reporting_status as InformationReturnReportingStatus,
        correctsFormId: typeof row.corrects_form_id === 'string' ? row.corrects_form_id : undefined,
      })), formLabels[formType], correctionBlockers, []);
      // The correction validator reports malformed or ambiguous chains through
      // its own blocker path. Do not compare an unresolved set as if it were active.
      if (correctionBlockers.length > 0) continue;
      if (currentForms.some((form) => form.recipient !== businessRecipient)) {
        mismatchedBusinessIds.add(businessId);
      }
    }
  }

  return mismatchedBusinessIds.size > 0
    ? ['One or more active Form 1099 records report a different recipient than the related business claim; reconcile the recipient and any nominee, qualified-joint-venture, or community-property allocation.']
    : [];
}
