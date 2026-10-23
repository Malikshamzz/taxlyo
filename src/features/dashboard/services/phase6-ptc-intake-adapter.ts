import {
  PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
  phase6PolicyIdentifierSha256,
  phase6Form1095AReportedFactsSchema,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import { z } from 'zod';

export type FormStatus = 'original' | 'corrected' | 'void';
export type ReportedAmountField =
  | 'columnAEnrollmentPremiumDollars'
  | 'columnBSLCSPPremiumDollars'
  | 'columnCAdvancePremiumTaxCreditDollars';

export interface DraftMonth {
  readonly month: number;
  readonly columnAEnrollmentPremiumDollars: string;
  readonly columnBSLCSPPremiumDollars: string;
  readonly columnCAdvancePremiumTaxCreditDollars: string;
}

export type CoverageLineStatus = 'not_reviewed' | 'blank' | 'person_reported';

export interface CoveredIndividualDraft {
  readonly lineNumber: number;
  readonly lineStatus: CoverageLineStatus;
  /** Local UI token; the serialized report contains only a taxpayer/member reference. */
  readonly personReference: string;
  readonly ssnStatus: 'not_reviewed' | 'blank' | 'reported';
  readonly dateOfBirthStatus: 'not_reviewed' | 'blank' | 'reported';
  readonly coverageStartDate: string;
  readonly coverageTerminationDate: string;
}

export interface PartITextDraft {
  readonly status: 'not_reviewed' | 'blank' | 'reported';
  readonly value: string;
}

export interface PartIDateDraft {
  readonly status: 'not_reviewed' | 'blank' | 'reported';
  readonly value: string;
}

export interface PartIIdentityDraft {
  readonly nameStatus: 'not_reviewed' | 'blank' | 'reported';
  /** Local UI token; persisted report carries only a same-profile reference. */
  readonly personReference: string;
  readonly ssnStatus: 'not_reviewed' | 'blank' | 'reported';
  readonly dateOfBirthStatus: 'not_reviewed' | 'blank' | 'reported';
}

export interface PartISpouseDraft {
  readonly nameStatus: 'not_reviewed' | 'not_applicable' | 'blank' | 'reported';
  readonly personReference: string;
  readonly ssnStatus: 'not_reviewed' | 'not_applicable' | 'blank' | 'reported';
  readonly dateOfBirthStatus: 'not_reviewed' | 'not_applicable' | 'blank' | 'reported';
}

export interface PartIDraft {
  readonly marketplaceIdentifier: PartITextDraft;
  readonly policyNumber: {
    readonly status: 'not_reviewed' | 'blank' | 'reported';
    /** Transient entry only; V4 stores the SHA-256 fingerprint, not this value. */
    readonly value: string;
    readonly sha256: string | null;
  };
  readonly issuerName: PartITextDraft;
  readonly recipient: PartIIdentityDraft;
  readonly spouse: PartISpouseDraft;
  readonly policyStartDate: PartIDateDraft;
  readonly policyTerminationDate: PartIDateDraft;
  readonly recipientAddress: {
    readonly streetStatus: 'not_reviewed' | 'blank' | 'reported';
    readonly cityStatus: 'not_reviewed' | 'blank' | 'reported';
    readonly stateOrProvinceStatus: 'not_reviewed' | 'blank' | 'reported';
    readonly countryAndPostalCodeStatus: 'not_reviewed' | 'blank' | 'reported';
  };
}

export interface CoveredIndividualPageDraft {
  readonly sheetNumber: number;
  readonly coveredIndividuals: readonly CoveredIndividualDraft[];
}

export interface PtcIdentityOption {
  readonly value: string;
  readonly label: string;
}

export interface StatementDraft {
  readonly draftId: string;
  readonly chainId: string;
  readonly formStatus: FormStatus;
  readonly supersedesDraftId: string | null;
  readonly partI: PartIDraft;
  readonly coveredIndividuals: readonly CoveredIndividualDraft[];
  readonly partIIContinuationStatus: 'not_reviewed' | 'none' | 'present';
  readonly continuationSheets: readonly CoveredIndividualPageDraft[];
  readonly monthlyAmounts: readonly DraftMonth[];
  readonly annualTotals: Readonly<Record<ReportedAmountField, string>>;
}

export type ReportedStatement = z.infer<typeof phase6Form1095AReportedFactsSchema>['statements'][number];
export type CurrentReportedStatement = Extract<ReportedStatement, { readonly coveredIndividuals: readonly unknown[] }>;
export type CurrentV3ReportedStatement = Extract<ReportedStatement, { readonly partI: { readonly recipientAddressStatus: unknown } }>;
export type CurrentV4ReportedStatement = Extract<ReportedStatement, { readonly partI: { readonly recipientAddress: unknown } }>;
type CoveredIndividualFact = CurrentReportedStatement['coveredIndividuals'][number];
type ReportedColumnStatus = 'not_reviewed' | 'blank' | 'reported';

function columnStatus(individual: object, field: 'ssnStatus' | 'dateOfBirthStatus'): ReportedColumnStatus {
  const value = (individual as Record<string, unknown>)[field];
  return value === 'blank' || value === 'reported' || value === 'not_reviewed' ? value : 'not_reviewed';
}

export interface CurrentPhase6Form1095AReport {
  readonly schemaVersion: typeof PHASE6_FORM_1095A_REPORTED_FACTS_VERSION;
  readonly statements: readonly CurrentV4ReportedStatement[];
}

export function blankPtcStatement(draftId = 'initial-statement', chainId = 'initial-chain'): StatementDraft {
  return {
    draftId,
    chainId,
    formStatus: 'original',
    supersedesDraftId: null,
    partI: {
      marketplaceIdentifier: { status: 'not_reviewed', value: '' },
      policyNumber: { status: 'not_reviewed', value: '', sha256: null },
      issuerName: { status: 'not_reviewed', value: '' },
      recipient: { nameStatus: 'not_reviewed', personReference: '', ssnStatus: 'not_reviewed', dateOfBirthStatus: 'not_reviewed' },
      spouse: { nameStatus: 'not_reviewed', personReference: '', ssnStatus: 'not_reviewed', dateOfBirthStatus: 'not_reviewed' },
      policyStartDate: { status: 'not_reviewed', value: '' },
      policyTerminationDate: { status: 'not_reviewed', value: '' },
      recipientAddress: {
        streetStatus: 'not_reviewed',
        cityStatus: 'not_reviewed',
        stateOrProvinceStatus: 'not_reviewed',
        countryAndPostalCodeStatus: 'not_reviewed',
      },
    },
    coveredIndividuals: Array.from({ length: 5 }, (_, index) => ({
      lineNumber: 16 + index,
      lineStatus: 'not_reviewed' as const,
      personReference: '',
      ssnStatus: 'not_reviewed' as const,
      dateOfBirthStatus: 'not_reviewed' as const,
      coverageStartDate: '',
      coverageTerminationDate: '',
    })),
    partIIContinuationStatus: 'not_reviewed',
    continuationSheets: [],
    monthlyAmounts: Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      columnAEnrollmentPremiumDollars: '',
      columnBSLCSPPremiumDollars: '',
      columnCAdvancePremiumTaxCreditDollars: '',
    })),
    annualTotals: {
      columnAEnrollmentPremiumDollars: '',
      columnBSLCSPPremiumDollars: '',
      columnCAdvancePremiumTaxCreditDollars: '',
    },
  };
}

export function ptcDraftsFromStatements(statements: readonly ReportedStatement[]): StatementDraft[] {
  return statements.map((statement) => {
    const blank = blankPtcStatement(statement.statementRecordKey, statement.correctionChainKey);
    if (!('partI' in statement)) {
      const legacyIndividuals = 'coveredIndividuals' in statement
        ? statement.coveredIndividuals.map((individual) => ({
          lineNumber: individual.lineNumber,
          lineStatus: individual.lineStatus,
          personReference: individual.personReference === null
            ? ''
            : individual.personReference.kind === 'taxpayer'
              ? 'taxpayer'
              : individual.personReference.kind === 'unmapped'
                ? 'unmapped'
                : `household_member:${individual.personReference.householdMemberId}`,
          ssnStatus: columnStatus(individual, 'ssnStatus'),
          dateOfBirthStatus: columnStatus(individual, 'dateOfBirthStatus'),
          coverageStartDate: individual.coverageStartDate ?? '',
          coverageTerminationDate: individual.coverageTerminationDate ?? '',
        }))
        : blank.coveredIndividuals;
      return {
        ...blank,
        draftId: statement.statementRecordKey,
        chainId: statement.correctionChainKey,
        formStatus: statement.formStatus,
        supersedesDraftId: statement.supersedesStatementRecordKey,
        coveredIndividuals: legacyIndividuals,
        monthlyAmounts: statement.monthlyAmounts.map((month) => ({
          month: month.month,
          columnAEnrollmentPremiumDollars: month.columnAEnrollmentPremiumDollars === null ? '' : String(month.columnAEnrollmentPremiumDollars),
          columnBSLCSPPremiumDollars: month.columnBSLCSPPremiumDollars === null ? '' : String(month.columnBSLCSPPremiumDollars),
          columnCAdvancePremiumTaxCreditDollars: month.columnCAdvancePremiumTaxCreditDollars === null ? '' : String(month.columnCAdvancePremiumTaxCreditDollars),
        })),
        annualTotals: {
          columnAEnrollmentPremiumDollars: statement.annualTotals.columnAEnrollmentPremiumDollars === null ? '' : String(statement.annualTotals.columnAEnrollmentPremiumDollars),
          columnBSLCSPPremiumDollars: statement.annualTotals.columnBSLCSPPremiumDollars === null ? '' : String(statement.annualTotals.columnBSLCSPPremiumDollars),
          columnCAdvancePremiumTaxCreditDollars: statement.annualTotals.columnCAdvancePremiumTaxCreditDollars === null ? '' : String(statement.annualTotals.columnCAdvancePremiumTaxCreditDollars),
        },
      };
    }
    const tokenFor = (reference: { readonly kind: string; readonly householdMemberId?: string } | null) => reference === null
      ? ''
      : reference.kind === 'taxpayer'
        ? 'taxpayer'
        : reference.kind === 'unmapped'
          ? 'unmapped'
          : `household_member:${reference.householdMemberId}`;
    const convertPartIText = (field: { readonly status: 'not_reviewed' | 'blank' | 'reported'; readonly value: string | null }): PartITextDraft => ({
      status: field.status,
      value: field.value ?? '',
    });
    const convertPartIDate = (field: { readonly status: 'not_reviewed' | 'blank' | 'reported'; readonly value: string | null }): PartIDateDraft => ({
      status: field.status,
      value: field.value ?? '',
    });
    const legacyIdentityStatuses = (identityColumn: 'not_reviewed' | 'ssn' | 'date_of_birth' | 'blank') => ({
      ssnStatus: identityColumn === 'ssn' ? 'reported' as const : identityColumn === 'not_reviewed' ? 'not_reviewed' as const : 'blank' as const,
      dateOfBirthStatus: identityColumn === 'date_of_birth' ? 'reported' as const : identityColumn === 'not_reviewed' ? 'not_reviewed' as const : 'blank' as const,
    });
    const v3PartI = 'recipientAddress' in statement.partI ? null : statement.partI;
    const recipient = 'recipientAddress' in statement.partI
      ? {
        nameStatus: statement.partI.recipient.nameStatus,
        personReference: tokenFor(statement.partI.recipient.personReference),
        ssnStatus: statement.partI.recipient.ssnStatus,
        dateOfBirthStatus: statement.partI.recipient.dateOfBirthStatus,
      }
      : {
        nameStatus: v3PartI!.recipient.status,
        personReference: tokenFor(v3PartI!.recipient.personReference),
        ...legacyIdentityStatuses(v3PartI!.recipient.identityColumn),
      };
    const spouse = 'recipientAddress' in statement.partI
      ? {
        nameStatus: statement.partI.spouse.nameStatus,
        personReference: tokenFor(statement.partI.spouse.personReference),
        ssnStatus: statement.partI.spouse.ssnStatus,
        dateOfBirthStatus: statement.partI.spouse.dateOfBirthStatus,
      }
      : {
        nameStatus: statement.partI.spouse.status,
        personReference: tokenFor(statement.partI.spouse.personReference),
        ...(statement.partI.spouse.status === 'not_applicable'
          ? { ssnStatus: 'not_applicable' as const, dateOfBirthStatus: 'not_applicable' as const }
          : legacyIdentityStatuses(statement.partI.spouse.identityColumn)),
      };
    const recipientAddress = 'recipientAddress' in statement.partI
      ? statement.partI.recipientAddress
      : {
        // V3 only recorded one aggregate address marker; do not infer the four
        // distinct address-line states when migrating an old claim for editing.
        streetStatus: 'not_reviewed' as const,
        cityStatus: 'not_reviewed' as const,
        stateOrProvinceStatus: 'not_reviewed' as const,
        countryAndPostalCodeStatus: 'not_reviewed' as const,
      };
    const partI = {
      marketplaceIdentifier: convertPartIText(statement.partI.marketplaceIdentifier),
      policyNumber: { status: statement.partI.policyNumber.status, value: '', sha256: statement.partI.policyNumber.sha256 },
      issuerName: convertPartIText(statement.partI.issuerName),
      recipient,
      spouse,
      policyStartDate: convertPartIDate(statement.partI.policyStartDate),
      policyTerminationDate: convertPartIDate(statement.partI.policyTerminationDate),
      recipientAddress,
    };
    const convertPage = (coveredIndividuals: readonly CoveredIndividualFact[]) => coveredIndividuals.map((individual) => ({
      lineNumber: individual.lineNumber,
      lineStatus: individual.lineStatus,
      personReference: tokenFor(individual.personReference),
      ssnStatus: columnStatus(individual, 'ssnStatus'),
      dateOfBirthStatus: columnStatus(individual, 'dateOfBirthStatus'),
      coverageStartDate: individual.coverageStartDate ?? '',
      coverageTerminationDate: individual.coverageTerminationDate ?? '',
    }));

    return {
    draftId: statement.statementRecordKey,
    chainId: statement.correctionChainKey,
    formStatus: statement.formStatus,
    supersedesDraftId: statement.supersedesStatementRecordKey,
    partI,
    coveredIndividuals: convertPage(statement.coveredIndividuals),
    partIIContinuationStatus: statement.partIIContinuationStatus,
    continuationSheets: statement.continuationSheets.map((sheet) => ({
      sheetNumber: sheet.sheetNumber,
      coveredIndividuals: convertPage(sheet.coveredIndividuals),
    })),
    monthlyAmounts: statement.monthlyAmounts.map((month) => ({
      month: month.month,
      columnAEnrollmentPremiumDollars: month.columnAEnrollmentPremiumDollars === null ? '' : String(month.columnAEnrollmentPremiumDollars),
      columnBSLCSPPremiumDollars: month.columnBSLCSPPremiumDollars === null ? '' : String(month.columnBSLCSPPremiumDollars),
      columnCAdvancePremiumTaxCreditDollars: month.columnCAdvancePremiumTaxCreditDollars === null ? '' : String(month.columnCAdvancePremiumTaxCreditDollars),
    })),
    annualTotals: {
      columnAEnrollmentPremiumDollars: statement.annualTotals.columnAEnrollmentPremiumDollars === null ? '' : String(statement.annualTotals.columnAEnrollmentPremiumDollars),
      columnBSLCSPPremiumDollars: statement.annualTotals.columnBSLCSPPremiumDollars === null ? '' : String(statement.annualTotals.columnBSLCSPPremiumDollars),
      columnCAdvancePremiumTaxCreditDollars: statement.annualTotals.columnCAdvancePremiumTaxCreditDollars === null ? '' : String(statement.annualTotals.columnCAdvancePremiumTaxCreditDollars),
    },
    };
  });
}

function parseWholeDollars(value: string, label: string): number | null {
  const normalized = value.trim();
  if (!normalized) return null;
  const amount = Number(normalized);
  if (!/^\d+$/.test(normalized) || !Number.isSafeInteger(amount) || amount < 0) {
    throw new Error(`${label} must be a nonnegative whole-dollar amount. Enter 0 when the form shows zero; leave it blank only when the source line is blank.`);
  }
  return amount;
}

function parsePersonReference(value: string): {
  readonly kind: 'taxpayer' | 'household_member' | 'unmapped';
  readonly householdMemberId?: string;
} | null {
  if (!value) return null;
  if (value === 'taxpayer') return { kind: 'taxpayer' };
  if (value === 'unmapped') return { kind: 'unmapped' };
  const match = /^household_member:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(value);
  return match ? { kind: 'household_member', householdMemberId: match[1] } : null;
}

function parseCoverageDate(value: string, label: string): string | null {
  const normalized = value.trim();
  if (!normalized) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)
    || Number.isNaN(Date.parse(`${normalized}T00:00:00.000Z`))
    || new Date(`${normalized}T00:00:00.000Z`).toISOString().slice(0, 10) !== normalized) {
    throw new Error(`${label} must be a valid calendar date or left blank if the source line is blank.`);
  }
  return normalized;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function reportedStatementsFromDrafts(drafts: readonly StatementDraft[]) {
  const statementKeys = new Map(drafts.map((draft) => [
    draft.draftId,
    isUuid(draft.draftId) ? draft.draftId : crypto.randomUUID(),
  ]));
  const chainKeys = new Map<string, string>();
  for (const draft of drafts) {
    if (!chainKeys.has(draft.chainId)) {
      chainKeys.set(draft.chainId, isUuid(draft.chainId) ? draft.chainId : crypto.randomUUID());
    }
  }

  return Promise.all(drafts.map(async (draft) => {
    const policyNumberStatus = draft.partI.policyNumber.status;
    const policyNumberSha256 = policyNumberStatus !== 'reported'
      ? null
      : draft.partI.policyNumber.value.trim()
        ? await phase6PolicyIdentifierSha256(draft.partI.policyNumber.value)
        : draft.partI.policyNumber.sha256;
    const parsePartIReference = (value: string) => parsePersonReference(value);
    const partI = {
      marketplaceIdentifier: {
        status: draft.partI.marketplaceIdentifier.status,
        value: draft.partI.marketplaceIdentifier.status === 'reported' ? draft.partI.marketplaceIdentifier.value.trim() || null : null,
      },
      policyNumber: { status: policyNumberStatus, sha256: policyNumberSha256 },
      issuerName: {
        status: draft.partI.issuerName.status,
        value: draft.partI.issuerName.status === 'reported' ? draft.partI.issuerName.value.trim() || null : null,
      },
      recipient: {
        nameStatus: draft.partI.recipient.nameStatus,
        personReference: draft.partI.recipient.nameStatus === 'reported'
          || draft.partI.recipient.ssnStatus === 'reported'
          || draft.partI.recipient.dateOfBirthStatus === 'reported'
          ? parsePartIReference(draft.partI.recipient.personReference) : null,
        ssnStatus: draft.partI.recipient.ssnStatus,
        dateOfBirthStatus: draft.partI.recipient.dateOfBirthStatus,
      },
      spouse: {
        nameStatus: draft.partI.spouse.nameStatus,
        personReference: draft.partI.spouse.nameStatus === 'reported'
          || draft.partI.spouse.ssnStatus === 'reported'
          || draft.partI.spouse.dateOfBirthStatus === 'reported'
          ? parsePartIReference(draft.partI.spouse.personReference) : null,
        ssnStatus: draft.partI.spouse.ssnStatus,
        dateOfBirthStatus: draft.partI.spouse.dateOfBirthStatus,
      },
      policyStartDate: {
        status: draft.partI.policyStartDate.status,
        value: draft.partI.policyStartDate.status === 'reported'
          ? parseCoverageDate(draft.partI.policyStartDate.value, 'Part I policy start date')
          : null,
      },
      policyTerminationDate: {
        status: draft.partI.policyTerminationDate.status,
        value: draft.partI.policyTerminationDate.status === 'reported'
          ? parseCoverageDate(draft.partI.policyTerminationDate.value, 'Part I policy termination date')
          : null,
      },
      recipientAddress: draft.partI.recipientAddress,
    };
    const toReportedIndividuals = (individuals: readonly CoveredIndividualDraft[]) => individuals.map((individual) => ({
      lineNumber: individual.lineNumber,
      lineStatus: individual.lineStatus,
      personReference: individual.lineStatus === 'person_reported'
        || individual.ssnStatus === 'reported'
        || individual.dateOfBirthStatus === 'reported'
        ? parsePersonReference(individual.personReference)
        : null,
      ssnStatus: individual.ssnStatus,
      dateOfBirthStatus: individual.dateOfBirthStatus,
      coverageStartDate: individual.coverageStartDate
        ? parseCoverageDate(individual.coverageStartDate, `Part II line ${individual.lineNumber} coverage start date`)
        : null,
      coverageTerminationDate: individual.coverageTerminationDate
        ? parseCoverageDate(individual.coverageTerminationDate, `Part II line ${individual.lineNumber} coverage termination date`)
        : null,
    }));
    return {
    statementRecordKey: statementKeys.get(draft.draftId)!,
    correctionChainKey: chainKeys.get(draft.chainId)!,
    formStatus: draft.formStatus,
    supersedesStatementRecordKey: draft.supersedesDraftId === null
      ? null
      : statementKeys.get(draft.supersedesDraftId) ?? null,
    partI,
    coveredIndividuals: toReportedIndividuals(draft.coveredIndividuals),
    partIIContinuationStatus: draft.partIIContinuationStatus,
    continuationSheets: draft.continuationSheets.map((sheet) => ({
      sheetNumber: sheet.sheetNumber,
      coveredIndividuals: toReportedIndividuals(sheet.coveredIndividuals),
    })),
    monthlyAmounts: draft.monthlyAmounts.map((month) => ({
      month: month.month,
      columnAEnrollmentPremiumDollars: parseWholeDollars(month.columnAEnrollmentPremiumDollars, `Month ${month.month} column A`),
      columnBSLCSPPremiumDollars: parseWholeDollars(month.columnBSLCSPPremiumDollars, `Month ${month.month} column B`),
      columnCAdvancePremiumTaxCreditDollars: parseWholeDollars(month.columnCAdvancePremiumTaxCreditDollars, `Month ${month.month} column C`),
    })),
    annualTotals: {
      columnAEnrollmentPremiumDollars: parseWholeDollars(draft.annualTotals.columnAEnrollmentPremiumDollars, 'Annual column A'),
      columnBSLCSPPremiumDollars: parseWholeDollars(draft.annualTotals.columnBSLCSPPremiumDollars, 'Annual column B'),
      columnCAdvancePremiumTaxCreditDollars: parseWholeDollars(draft.annualTotals.columnCAdvancePremiumTaxCreditDollars, 'Annual column C'),
    },
    };
  }));
}

export async function buildPhase6PtcReportedFacts(drafts: readonly StatementDraft[]): Promise<CurrentPhase6Form1095AReport> {
  const result = phase6Form1095AReportedFactsSchema.safeParse({
    schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
    statements: await reportedStatementsFromDrafts(drafts),
  });
  if (!result.success) throw new Error(result.error.issues[0]?.message ?? 'The reported Form 1095-A facts are invalid.');
  return result.data as CurrentPhase6Form1095AReport;
}
