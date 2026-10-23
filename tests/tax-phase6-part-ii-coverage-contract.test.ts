import { describe, expect, it } from 'vitest';
import {
  blankPtcStatement,
  buildPhase6PtcReportedFacts,
  type StatementDraft,
} from '@/features/dashboard/services/phase6-ptc-intake-adapter';
import {
  PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
  PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
  phase6Form1095AReportedFactsSchema,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import {
  PHASE6_PART_II_REQUIRED_COMPARISONS_PER_STATEMENT,
  PHASE6_REQUIRED_SOURCE_COMPARISONS_PER_STATEMENT,
  phase6PartIIReviewField,
  phase6PartIIReviewFieldParts,
  phase6ReportSourceFieldValue,
  phase6ReportedValueDigest,
  phase6ReportedValuesEqual,
  phase6RequiredSourceComparisonsForStatement,
} from '@/engines/tax/accuracy/phase6-independent-review-contract';

const householdMemberId = '00000000-0000-4000-8000-000000000711';

function coveredDraft(overrides: Partial<StatementDraft['coveredIndividuals'][number]> = {}): StatementDraft {
  const statement = blankPtcStatement('part-ii-statement', 'part-ii-chain');
  return {
    ...statement,
    coveredIndividuals: statement.coveredIndividuals.map((line, index) => index === 0
      ? {
        ...line,
        lineStatus: 'person_reported',
        personReference: `household_member:${householdMemberId}`,
        coverageStartDate: '2025-01-01',
        coverageTerminationDate: '2025-12-31',
        ...overrides,
      }
      : { ...line, lineStatus: 'blank' }),
  };
}

describe('2025 Form 1095-A Part II reported coverage contract', () => {
  it('writes V4 with all five ordered Part II lines and privacy-minimized Part I fields', async () => {
    const report = await buildPhase6PtcReportedFacts([coveredDraft()]);
    const statement = report.statements[0];

    expect(report.schemaVersion).toBe(PHASE6_FORM_1095A_REPORTED_FACTS_VERSION);
    expect(statement?.coveredIndividuals.map((line) => line.lineNumber)).toEqual([16, 17, 18, 19, 20]);
    expect(statement?.coveredIndividuals[0]).toMatchObject({
      lineStatus: 'person_reported',
      personReference: { kind: 'household_member', householdMemberId },
      coverageStartDate: '2025-01-01',
      coverageTerminationDate: '2025-12-31',
    });
    expect(JSON.stringify(report)).not.toMatch(/"(?:firstName|lastName|dateOfBirth|ssn)"\s*:/i);
    expect(phase6RequiredSourceComparisonsForStatement(statement!)).toBe(93);
    expect(PHASE6_REQUIRED_SOURCE_COMPARISONS_PER_STATEMENT).toBe(40);
    expect(PHASE6_PART_II_REQUIRED_COMPARISONS_PER_STATEMENT).toBe(20);
  });

  it('keeps V1 and V2 reports readable with their smaller comparison denominators', async () => {
    const statement = blankPtcStatement('legacy-statement', 'legacy-chain');
    const v3 = await buildPhase6PtcReportedFacts([statement]);
    const asV2 = phase6Form1095AReportedFactsSchema.parse({
      schemaVersion: 'phase6-form-1095-a-reported-v2',
      statements: v3.statements.map((statement) => {
        const { partI, partIIContinuationStatus, continuationSheets, ...v2Statement } = statement;
        void partI; void partIIContinuationStatus; void continuationSheets;
        return {
          ...v2Statement,
          coveredIndividuals: statement.coveredIndividuals.map(({ ssnStatus, dateOfBirthStatus, ...line }) => {
            void ssnStatus; void dateOfBirthStatus;
            return line;
          }),
        };
      }),
    });
    const legacy = phase6Form1095AReportedFactsSchema.parse({
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_LEGACY_VERSION,
      statements: v3.statements.map((statement) => {
        const { coveredIndividuals, partI, partIIContinuationStatus, continuationSheets, ...legacyStatement } = statement;
        void coveredIndividuals; void partI; void partIIContinuationStatus; void continuationSheets;
        return legacyStatement;
      }),
    });

    expect(phase6RequiredSourceComparisonsForStatement(legacy.statements[0]!)).toBe(40);
    expect(phase6RequiredSourceComparisonsForStatement(asV2.statements[0]!)).toBe(60);
    expect('coveredIndividuals' in legacy.statements[0]!).toBe(false);
    expect(asV2.schemaVersion).toBe('phase6-form-1095-a-reported-v2');
  });

  it('rejects a missing person link, duplicate profile link, reversed line order, and reversed dates', async () => {
    await expect(buildPhase6PtcReportedFacts([coveredDraft({ personReference: '' })]))
      .rejects.toThrow('must link to a profile person or be marked unmapped');
    await expect(buildPhase6PtcReportedFacts([{
      ...coveredDraft(),
      coveredIndividuals: coveredDraft().coveredIndividuals.map((line, index) => index === 1
        ? { ...line, lineStatus: 'person_reported', personReference: `household_member:${householdMemberId}` }
        : line),
    }])).rejects.toThrow('appear only once');
    await expect(buildPhase6PtcReportedFacts([coveredDraft({
      coverageStartDate: '2025-12-31',
      coverageTerminationDate: '2025-01-01',
    })])).rejects.toThrow('cannot precede');

    const validReport = await buildPhase6PtcReportedFacts([coveredDraft()]);
    const reversedLines = validReport.statements[0]!.coveredIndividuals.slice().reverse();
    expect(phase6Form1095AReportedFactsSchema.safeParse({
      ...validReport,
      statements: [{ ...validReport.statements[0]!, coveredIndividuals: reversedLines }],
    }).success).toBe(false);
  });

  it('enforces the 1095-A SSN and DOB column dependency and exposes the V4 review fields', async () => {
    const report = await buildPhase6PtcReportedFacts([coveredDraft()]);
    const statement = report.statements[0]!;
    const validWithSsn = {
      ...report,
      statements: [{
        ...statement,
        coveredIndividuals: statement.coveredIndividuals.map((line, index) => index === 0
          ? { ...line, ssnStatus: 'reported' as const, dateOfBirthStatus: 'blank' as const }
          : line),
      }],
    };
    expect(phase6Form1095AReportedFactsSchema.safeParse(validWithSsn).success).toBe(true);
    expect(phase6Form1095AReportedFactsSchema.safeParse({
      ...validWithSsn,
      statements: [{
        ...validWithSsn.statements[0]!,
        coveredIndividuals: validWithSsn.statements[0]!.coveredIndividuals.map((line, index) => index === 0
          ? { ...line, dateOfBirthStatus: 'not_reviewed' as const }
          : line),
      }],
    }).success).toBe(false);
    expect(phase6Form1095AReportedFactsSchema.safeParse({
      ...report,
      statements: [{
        ...statement,
        coveredIndividuals: statement.coveredIndividuals.map((line, index) => index === 0
          ? { ...line, dateOfBirthStatus: 'reported' as const }
          : line),
      }],
    }).success).toBe(false);

    const primarySsnField = phase6PartIIReviewField(16, 'ssn_status');
    const continuationDobField = phase6PartIIReviewField(16, 'date_of_birth_status', 2);
    expect(primarySsnField).toBe('part_ii_ssn_status_16');
    expect(phase6PartIIReviewFieldParts(continuationDobField)).toEqual({
      lineNumber: 16, field: 'date_of_birth_status', sheetNumber: 2,
    });
    expect(phase6ReportSourceFieldValue(statement, primarySsnField, null)).toBe('not_reviewed');
    expect(phase6ReportSourceFieldValue(statement, 'part_i_recipient_date_of_birth_status', null)).toBe('not_reviewed');
  });

  it('rejects PII fields inside Part II and binds each comparison to its exact line and value', async () => {
    const validReport = await buildPhase6PtcReportedFacts([coveredDraft()]);
    const statement = validReport.statements[0]!;
    const withPii = {
      ...validReport,
      statements: [{
        ...statement,
        coveredIndividuals: statement.coveredIndividuals.map((line, index) => index === 0
          ? { ...line, dateOfBirth: '2000-01-01' }
          : line),
      }],
    };
    expect(phase6Form1095AReportedFactsSchema.safeParse(withPii).success).toBe(false);

    const field = phase6PartIIReviewField(16, 'person_reference');
    expect(field).toBe('part_ii_person_reference_16');
    expect(phase6PartIIReviewFieldParts(field)).toEqual({ lineNumber: 16, field: 'person_reference', sheetNumber: null });
    expect(phase6PartIIReviewFieldParts('part_ii_person_reference_21')).toBeNull();
    expect(phase6ReportedValuesEqual(
      { kind: 'household_member', householdMemberId },
      { householdMemberId, kind: 'household_member' },
    )).toBe(true);
    expect(phase6ReportedValueDigest({
      claimId: 'claim', statementRecordKey: 'statement', sourceField: field, month: null,
      value: { kind: 'household_member', householdMemberId },
    })).toBe(phase6ReportedValueDigest({
      claimId: 'claim', statementRecordKey: 'statement', sourceField: field, month: null,
      value: { householdMemberId, kind: 'household_member' },
    }));
  });

  it('keeps continuation pages attached to one statement without another Part III table', async () => {
    const draft = coveredDraft();
    const secondPerson = '00000000-0000-4000-8000-000000000712';
    const report = await buildPhase6PtcReportedFacts([{
      ...draft,
      partI: {
        ...draft.partI,
        marketplaceIdentifier: { status: 'reported', value: 'Marketplace 12' },
        policyNumber: { status: 'reported', value: '  abc-123  ', sha256: null },
        issuerName: { status: 'reported', value: 'Issuer Example' },
        recipient: { nameStatus: 'reported', personReference: 'taxpayer', ssnStatus: 'reported', dateOfBirthStatus: 'blank' },
        policyStartDate: { status: 'reported', value: '2025-01-01' },
        policyTerminationDate: { status: 'reported', value: '2025-12-31' },
        recipientAddress: {
          streetStatus: 'reported', cityStatus: 'reported', stateOrProvinceStatus: 'reported', countryAndPostalCodeStatus: 'reported',
        },
      },
      partIIContinuationStatus: 'present',
      continuationSheets: [{
        sheetNumber: 2,
        coveredIndividuals: Array.from({ length: 5 }, (_, index) => ({
          lineNumber: 16 + index,
          lineStatus: index === 0 ? 'person_reported' as const : 'blank' as const,
          personReference: index === 0 ? `household_member:${secondPerson}` : '',
          ssnStatus: 'not_reviewed' as const,
          dateOfBirthStatus: 'not_reviewed' as const,
          coverageStartDate: index === 0 ? '2025-01-01' : '',
          coverageTerminationDate: index === 0 ? '2025-12-31' : '',
        })),
      }],
    }]);
    const statement = report.statements[0]!;

    expect(report.schemaVersion).toBe('phase6-form-1095-a-reported-v4');
    expect(statement.continuationSheets).toHaveLength(1);
    expect(statement.continuationSheets[0]?.coveredIndividuals[0]?.lineNumber).toBe(16);
    expect(statement.monthlyAmounts).toHaveLength(12);
    expect(statement).not.toHaveProperty('continuationSheets.0.monthlyAmounts');
    expect(statement.partI.policyNumber).toMatchObject({ status: 'reported', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) });
    expect(JSON.stringify(report)).not.toContain('abc-123');
    expect(phase6RequiredSourceComparisonsForStatement(statement)).toBe(123);
  });

  it('rejects duplicate people across continuation pages, gaps, and date order errors', async () => {
    const draft = coveredDraft();
    const baseContinuation = {
      sheetNumber: 2,
      coveredIndividuals: emptyLinesForTest(`household_member:${householdMemberId}`),
    };
    await expect(buildPhase6PtcReportedFacts([{
      ...draft,
      partIIContinuationStatus: 'present',
      continuationSheets: [baseContinuation],
    }])).rejects.toThrow('appear only once');
    await expect(buildPhase6PtcReportedFacts([{
      ...draft,
      partIIContinuationStatus: 'present',
      continuationSheets: [{ ...baseContinuation, sheetNumber: 3 }],
    }])).rejects.toThrow('numbered consecutively');
    await expect(buildPhase6PtcReportedFacts([{
      ...draft,
      partI: {
        ...draft.partI,
        policyStartDate: { status: 'reported', value: '2025-12-31' },
        policyTerminationDate: { status: 'reported', value: '2025-01-01' },
      },
    }])).rejects.toThrow('Policy termination cannot precede');
  });
});

function emptyLinesForTest(firstPerson: string) {
  return Array.from({ length: 5 }, (_, index) => ({
    lineNumber: 16 + index,
    lineStatus: index === 0 ? 'person_reported' as const : 'blank' as const,
    personReference: index === 0 ? firstPerson : '',
    ssnStatus: 'not_reviewed' as const,
    dateOfBirthStatus: 'not_reviewed' as const,
    coverageStartDate: index === 0 ? '2025-01-01' : '',
    coverageTerminationDate: index === 0 ? '2025-12-31' : '',
  }));
}
