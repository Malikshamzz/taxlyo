import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { phase6Form1095AReportedFactsSchema } from './phase6-form-1095a-reported-facts';

type Phase6PartIIField = 'line_status' | 'person_reference' | 'ssn_status' | 'date_of_birth_status' | 'coverage_start_date' | 'coverage_termination_date';
type Phase6PartIField =
  | 'part_i_marketplace_identifier_status' | 'part_i_marketplace_identifier_value'
  | 'part_i_policy_number_status' | 'part_i_policy_number_sha256'
  | 'part_i_issuer_name_status' | 'part_i_issuer_name_value'
  | 'part_i_recipient_status' | 'part_i_recipient_person_reference' | 'part_i_recipient_identity_column'
  | 'part_i_spouse_status' | 'part_i_spouse_person_reference' | 'part_i_spouse_identity_column'
  | 'part_i_recipient_name_status' | 'part_i_recipient_ssn_status' | 'part_i_recipient_date_of_birth_status'
  | 'part_i_spouse_name_status' | 'part_i_spouse_ssn_status' | 'part_i_spouse_date_of_birth_status'
  | 'part_i_street_address_status' | 'part_i_city_status' | 'part_i_state_or_province_status'
  | 'part_i_country_and_postal_code_status'
  | 'part_i_policy_start_date_status' | 'part_i_policy_start_date_value'
  | 'part_i_policy_termination_date_status' | 'part_i_policy_termination_date_value'
  | 'part_i_recipient_address_status'
  | 'part_ii_continuation_status';

export type Phase6ReportedReviewValue = string | number | null
  | { readonly kind: 'taxpayer' }
  | { readonly kind: 'household_member'; readonly householdMemberId: string }
  | { readonly kind: 'unmapped' };

const baseSourceFields = [
  'form_status',
  'monthly_column_a', 'monthly_column_b', 'monthly_column_c',
  'annual_column_a', 'annual_column_b', 'annual_column_c',
] as const;

const partIFields: readonly Phase6PartIField[] = [
  'part_i_marketplace_identifier_status', 'part_i_marketplace_identifier_value',
  'part_i_policy_number_status', 'part_i_policy_number_sha256',
  'part_i_issuer_name_status', 'part_i_issuer_name_value',
  'part_i_recipient_status', 'part_i_recipient_person_reference', 'part_i_recipient_identity_column',
  'part_i_spouse_status', 'part_i_spouse_person_reference', 'part_i_spouse_identity_column',
  'part_i_policy_start_date_status', 'part_i_policy_start_date_value',
  'part_i_policy_termination_date_status', 'part_i_policy_termination_date_value',
  'part_i_recipient_address_status',
  'part_ii_continuation_status',
];
const partIV4Fields: readonly Phase6PartIField[] = [
  'part_i_marketplace_identifier_status', 'part_i_marketplace_identifier_value',
  'part_i_policy_number_status', 'part_i_policy_number_sha256',
  'part_i_issuer_name_status', 'part_i_issuer_name_value',
  'part_i_recipient_name_status', 'part_i_recipient_person_reference',
  'part_i_recipient_ssn_status', 'part_i_recipient_date_of_birth_status',
  'part_i_spouse_name_status', 'part_i_spouse_person_reference',
  'part_i_spouse_ssn_status', 'part_i_spouse_date_of_birth_status',
  'part_i_policy_start_date_status', 'part_i_policy_start_date_value',
  'part_i_policy_termination_date_status', 'part_i_policy_termination_date_value',
  'part_i_street_address_status', 'part_i_city_status', 'part_i_state_or_province_status',
  'part_i_country_and_postal_code_status', 'part_ii_continuation_status',
];

const partIIPartFields: readonly Phase6PartIIField[] = [
  'line_status', 'person_reference', 'coverage_start_date', 'coverage_termination_date',
];
const partIIPartFieldsV4: readonly Phase6PartIIField[] = [
  'line_status', 'person_reference', 'ssn_status', 'date_of_birth_status', 'coverage_start_date', 'coverage_termination_date',
];
const partIILines = [16, 17, 18, 19, 20] as const;
type Phase6ContinuationPageNumber = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25;

const primaryPartIIFields = partIILines.flatMap((line) => partIIPartFields.map((field) => `part_ii_${field}_${line}` as const));
const primaryPartIIV4Fields = partIILines.flatMap((line) => partIIPartFieldsV4.map((field) => `part_ii_${field}_${line}` as const));

/** Static field names plus dynamic continuation-page fields validated by isPhase6IndependentReviewSourceField. */
export const PHASE6_INDEPENDENT_REVIEW_SOURCE_FIELDS = [
  ...baseSourceFields,
  ...primaryPartIIFields,
  ...primaryPartIIV4Fields,
  ...partIFields,
  ...partIV4Fields,
] as const;

export type Phase6IndependentReviewSourceField = (typeof PHASE6_INDEPENDENT_REVIEW_SOURCE_FIELDS)[number]
  | `part_ii_continuation_sheet_${Phase6ContinuationPageNumber}_${Phase6PartIIField}_${16 | 17 | 18 | 19 | 20}`;

const staticFieldSet = new Set<string>(PHASE6_INDEPENDENT_REVIEW_SOURCE_FIELDS);

export function isPhase6IndependentReviewSourceField(value: string): value is Phase6IndependentReviewSourceField {
  if (staticFieldSet.has(value)) return true;
  const match = /^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$/.exec(value);
  return match !== null;
}

/** Core Part III comparisons: form status, 36 monthly values, and three annual totals. */
export const PHASE6_REQUIRED_SOURCE_COMPARISONS_PER_STATEMENT = 40;
export const PHASE6_PART_II_REQUIRED_COMPARISONS_PER_STATEMENT = 20;
export const PHASE6_PART_I_REQUIRED_COMPARISONS_PER_STATEMENT = partIFields.length;

export function phase6RequiredSourceComparisonsForStatement(statement: object): number {
  const hasPartII = 'coveredIndividuals' in statement;
  const partI = 'partI' in statement;
  const partIValue = partI ? (statement as { readonly partI: object }).partI : undefined;
  const v4 = partIValue !== undefined && 'recipientAddress' in partIValue;
  const continuationCount = partI && 'continuationSheets' in statement && Array.isArray(statement.continuationSheets)
    ? statement.continuationSheets.length
    : 0;
  return PHASE6_REQUIRED_SOURCE_COMPARISONS_PER_STATEMENT
    + (hasPartII ? (v4 ? primaryPartIIV4Fields.length : PHASE6_PART_II_REQUIRED_COMPARISONS_PER_STATEMENT) : 0)
    + (partI
      ? (v4 ? partIV4Fields.length : PHASE6_PART_I_REQUIRED_COMPARISONS_PER_STATEMENT)
        + continuationCount * (v4 ? primaryPartIIV4Fields.length : PHASE6_PART_II_REQUIRED_COMPARISONS_PER_STATEMENT)
      : 0);
}

export function phase6PartIIReviewField(
  lineNumber: number,
  field: Phase6PartIIField,
  sheetNumber?: number,
): Phase6IndependentReviewSourceField {
  if (!Number.isInteger(lineNumber) || lineNumber < 16 || lineNumber > 20) {
    throw new Error('Form 1095-A Part II line must be between 16 and 20.');
  }
  if (sheetNumber === undefined) return `part_ii_${field}_${lineNumber}` as Phase6IndependentReviewSourceField;
  if (!Number.isInteger(sheetNumber) || sheetNumber < 2 || sheetNumber > 25) {
    throw new Error('Form 1095-A Part II continuation sheet must be between 2 and 25.');
  }
  return `part_ii_continuation_sheet_${sheetNumber}_${field}_${lineNumber}` as Phase6IndependentReviewSourceField;
}

export function phase6PartIIReviewFieldParts(sourceField: string): {
  readonly lineNumber: number;
  readonly field: Phase6PartIIField;
  readonly sheetNumber: number | null;
} | null {
  const continuation = /^part_ii_continuation_sheet_(2[0-5]|[2-9])_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$/.exec(sourceField);
  if (continuation) {
    return {
      field: continuation[2] as Phase6PartIIField,
      lineNumber: Number(continuation[3]),
      sheetNumber: Number(continuation[1]),
    };
  }
  const primary = /^part_ii_(line_status|person_reference|ssn_status|date_of_birth_status|coverage_start_date|coverage_termination_date)_(1[6-9]|20)$/.exec(sourceField);
  return primary ? {
    field: primary[1] as Phase6PartIIField,
    lineNumber: Number(primary[2]),
    sheetNumber: null,
  } : null;
}

export interface Phase6IndependentSourceReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly currentStructuredClaimCount: number | null;
  /** Number of allowlisted field comparisons required by current structured reports. */
  readonly requiredComparisonCount: number | null;
  readonly currentComparisonCount: number | null;
  /** Required fields without a valid latest independent comparison. */
  readonly pendingComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

export interface Phase6ReportedValueIdentity {
  readonly claimId: string;
  readonly statementRecordKey: string;
  readonly sourceField: Phase6IndependentReviewSourceField;
  readonly month: number | null;
  readonly value: Phase6ReportedReviewValue;
}

type ReportedStatement = z.infer<typeof phase6Form1095AReportedFactsSchema>['statements'][number];

/** Extracts the exact persisted field used by both the admin write route and the owner readiness view. */
export function phase6ReportSourceFieldValue(
  statement: ReportedStatement,
  field: Phase6IndependentReviewSourceField,
  month: number | null,
): Phase6ReportedReviewValue | undefined {
  const partII = phase6PartIIReviewFieldParts(field);
  if (partII) {
    if (!('coveredIndividuals' in statement)) return undefined;
    const page = partII.sheetNumber === null
      ? statement.coveredIndividuals
      : 'continuationSheets' in statement
        ? statement.continuationSheets.find((sheet) => sheet.sheetNumber === partII.sheetNumber)?.coveredIndividuals
        : undefined;
    const individual = page?.find((item) => item.lineNumber === partII.lineNumber);
    if (!individual) return undefined;
    switch (partII.field) {
      case 'line_status': return individual.lineStatus;
      case 'person_reference': return individual.personReference;
      case 'ssn_status': return 'ssnStatus' in individual ? individual.ssnStatus as Phase6ReportedReviewValue : undefined;
      case 'date_of_birth_status': return 'dateOfBirthStatus' in individual ? individual.dateOfBirthStatus as Phase6ReportedReviewValue : undefined;
      case 'coverage_start_date': return individual.coverageStartDate;
      case 'coverage_termination_date': return individual.coverageTerminationDate;
    }
  }

  if (field === 'part_ii_continuation_status') {
    return 'partIIContinuationStatus' in statement ? statement.partIIContinuationStatus : undefined;
  }

  if (field.startsWith('part_i_')) {
    if (!('partI' in statement)) return undefined;
    const partI = statement.partI;
    switch (field) {
      case 'part_i_marketplace_identifier_status': return partI.marketplaceIdentifier.status;
      case 'part_i_marketplace_identifier_value': return partI.marketplaceIdentifier.value;
      case 'part_i_policy_number_status': return partI.policyNumber.status;
      case 'part_i_policy_number_sha256': return partI.policyNumber.sha256;
      case 'part_i_issuer_name_status': return partI.issuerName.status;
      case 'part_i_issuer_name_value': return partI.issuerName.value;
      case 'part_i_recipient_status': return 'recipientAddress' in partI ? undefined : partI.recipient.status;
      case 'part_i_recipient_person_reference': return partI.recipient.personReference;
      case 'part_i_recipient_identity_column': return 'recipientAddress' in partI ? undefined : partI.recipient.identityColumn;
      case 'part_i_spouse_status': return 'recipientAddress' in partI ? undefined : partI.spouse.status;
      case 'part_i_spouse_person_reference': return partI.spouse.personReference;
      case 'part_i_spouse_identity_column': return 'recipientAddress' in partI ? undefined : partI.spouse.identityColumn;
      case 'part_i_recipient_name_status': return 'recipientAddress' in partI ? partI.recipient.nameStatus : undefined;
      case 'part_i_recipient_ssn_status': return 'recipientAddress' in partI ? partI.recipient.ssnStatus : undefined;
      case 'part_i_recipient_date_of_birth_status': return 'recipientAddress' in partI ? partI.recipient.dateOfBirthStatus : undefined;
      case 'part_i_spouse_name_status': return 'recipientAddress' in partI ? partI.spouse.nameStatus : undefined;
      case 'part_i_spouse_ssn_status': return 'recipientAddress' in partI ? partI.spouse.ssnStatus : undefined;
      case 'part_i_spouse_date_of_birth_status': return 'recipientAddress' in partI ? partI.spouse.dateOfBirthStatus : undefined;
      case 'part_i_street_address_status': return 'recipientAddress' in partI ? partI.recipientAddress.streetStatus : undefined;
      case 'part_i_city_status': return 'recipientAddress' in partI ? partI.recipientAddress.cityStatus : undefined;
      case 'part_i_state_or_province_status': return 'recipientAddress' in partI ? partI.recipientAddress.stateOrProvinceStatus : undefined;
      case 'part_i_country_and_postal_code_status': return 'recipientAddress' in partI ? partI.recipientAddress.countryAndPostalCodeStatus : undefined;
      case 'part_i_policy_start_date_status': return partI.policyStartDate.status;
      case 'part_i_policy_start_date_value': return partI.policyStartDate.value;
      case 'part_i_policy_termination_date_status': return partI.policyTerminationDate.status;
      case 'part_i_policy_termination_date_value': return partI.policyTerminationDate.value;
      case 'part_i_recipient_address_status': return 'recipientAddress' in partI ? undefined : partI.recipientAddressStatus;
    }
  }

  switch (field) {
    case 'form_status': return statement.formStatus;
    case 'monthly_column_a': return statement.monthlyAmounts.find((item) => item.month === month)?.columnAEnrollmentPremiumDollars;
    case 'monthly_column_b': return statement.monthlyAmounts.find((item) => item.month === month)?.columnBSLCSPPremiumDollars;
    case 'monthly_column_c': return statement.monthlyAmounts.find((item) => item.month === month)?.columnCAdvancePremiumTaxCreditDollars;
    case 'annual_column_a': return statement.annualTotals.columnAEnrollmentPremiumDollars;
    case 'annual_column_b': return statement.annualTotals.columnBSLCSPPremiumDollars;
    case 'annual_column_c': return statement.annualTotals.columnCAdvancePremiumTaxCreditDollars;
    default: return undefined;
  }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonicalize(entry)]));
  }
  return value;
}

export function phase6ReportedValuesEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(canonicalize(left)) === JSON.stringify(canonicalize(right));
}

/** Binds a reported value to one claim field; it is not a source hash or proof. */
export function phase6ReportedValueDigest(identity: Phase6ReportedValueIdentity): string {
  const digestIdentity = identity.value !== null && typeof identity.value === 'object'
    ? { ...identity, value: canonicalize(identity.value) as Phase6ReportedReviewValue }
    : identity;
  return createHash('sha256')
    .update(JSON.stringify(digestIdentity))
    .digest('hex');
}
