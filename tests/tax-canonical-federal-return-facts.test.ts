import { describe, expect, it } from 'vitest';
import {
  buildCanonicalFederalReturnFacts,
  CANONICAL_FEDERAL_RETURN_FACTS_VERSION,
  type CanonicalFederalReturnFactsInput,
} from '@/engines/tax/accuracy/canonical-federal-return-facts';
import { PHASE6_FORM_1095A_REPORTED_FACTS_VERSION } from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import type { FederalFamilyFacts } from '@/engines/tax/accuracy/family-status';
import { assessFederalReturnReadiness } from '@/engines/tax/accuracy/federal-return-readiness';
import type { Phase345PersistedFactReview } from '@/services/tax-engine/persisted-phase345-review-service';

const familyFacts: FederalFamilyFacts = {
  taxYear: 2025,
  jurisdiction: { country: 'US' },
  taxpayer: {
    dateOfBirth: null,
    isBlind: null,
    citizenship: null,
    canBeClaimedAsDependent: null,
    hasValidTaxpayerIdentification: null,
    hasValidSocialSecurityNumber: null,
  },
  spouse: null,
  marital: {
    maritalStatusAtYearEnd: 'unknown',
    spouseDeathDate: null,
    remarriageDate: null,
    filesJointReturn: null,
    livedApartFromSpouseLastSixMonths: null,
    spouseWasNonresidentAlien: null,
    electedToTreatNonresidentSpouseAsResident: null,
    spouseItemizesDeductions: null,
    eligibleToFileJointInYearOfSpouseDeath: null,
  },
  household: { taxpayerPaidHomeCostsCents: null, totalHomeCostsCents: null },
  dependents: [],
};

function input(overrides: Partial<CanonicalFederalReturnFactsInput> = {}): CanonicalFederalReturnFactsInput {
  return {
    taxProfileId: 'profile-1',
    taxYear: 2025,
    familyFacts,
    familyResolution: { status: 'needs_review', filingStatus: 'single', blockers: ['Filing status needs review.'] },
    w2Records: [],
    w2IncomeSources: [],
    form4137Records: [],
    form8919Records: [],
    phase345: { loadStatus: 'loaded', recordsByTable: {} },
    phase6Claims: [],
    sourceArtifacts: { loadStatus: 'loaded', records: [] },
    ...overrides,
  };
}

const review: Phase345PersistedFactReview = {
  contractVersion: 'persisted-federal-phase345-review-v1',
  taxYear: 2025,
  loadStatus: 'loaded',
  calculationStatus: 'needs_review',
  calculationPermitted: false,
  recordCounts: {
    phase3: { businesses: 0, forms1099: 0, receiptReconciliations: 0, expenses: 0, vehicles: 0, homeOffices: 0, capitalAssets: 0 },
    phase4: { iraContributions: 0, hsaContributions: 0, studentLoanInterest: 0, selfEmployedInsurance: 0, selfEmployedRetirement: 0, educatorExpenses: 0, otherAdjustments: 0 },
    phase5: { medicalExpenses: 0, saltFacts: 0, mortgageInterest: 0, charitableContributions: 0, casualtyLosses: 0, investmentInterest: 0, otherItemizedDeductions: 0, returnFacts: 0 },
  },
  dataQualityBlockers: [],
  releaseBlockers: [],
};

describe('canonical year-scoped federal return facts', () => {
  it('keeps absent collections unresolved and never enables calculation', () => {
    const result = buildCanonicalFederalReturnFacts(input());

    expect(CANONICAL_FEDERAL_RETURN_FACTS_VERSION).toBe('canonical-federal-return-facts-v4');
    expect(result).toMatchObject({
      contractVersion: CANONICAL_FEDERAL_RETURN_FACTS_VERSION,
      taxProfileId: 'profile-1',
      taxYear: 2025,
      status: 'reported_needs_review',
      calculationPermitted: false,
      calculationInputValuesUsed: false,
      diagnostics: { linkedSourceArtifactCount: 0, verifiedFactCount: 0 },
    });
    expect(result.blockers).toContain(
      'Phase 2 has no rows in 6 loaded source collection(s); absence does not establish zero activity or that a fact is not applicable.',
    );
    expect(result.collections.every((collection) => collection.emptyMeaning === 'unresolved_no_activity_or_missing_record')).toBe(true);
  });

  it.each([2024, 2025, 2026])('keeps annual Phase 3 Schedule F, Schedule SE, Schedule 1, and history statements in the %s fact ledger', (taxYear) => {
    const sourceDocumentSha256 = 'e'.repeat(64);
    const statement = (id: string, facts: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
      id,
      tax_profile_id: 'profile-1',
      tax_year: taxYear,
      source_document_id: `${id}-document`,
      source_document_sha256: sourceDocumentSha256,
      source_page_start: 2,
      source_page_end: 3,
      reported_facts: facts,
      ...extra,
    });
    const phase3ReportedStatements = {
      tax_phase3_schedule_f_reported_facts: [statement('schedule-f-1', {
        taxYear,
        recipient: 'primary',
        reportedLineAmounts: { line9: { status: 'reported', amountCents: 125_000 } },
      }, { farm_activity_id: 'farm-1' })],
      tax_phase3_schedule_se_reported_facts: [statement('schedule-se-1', {
        taxYear,
        recipient: 'primary',
        reportedLineAmounts: { line4: { status: 'reported', amountCents: 45_000 } },
      }, { recipient: 'primary' })],
      tax_phase3_schedule1_part_i_reported_facts: [statement('schedule1-1', {
        taxYear,
        recipient: 'primary',
        reportedLineAmounts: { line8a: { status: 'reported', amountCents: 25_000 } },
      }, { recipient: 'primary' })],
      tax_phase3_schedule_se_optional_method_history: [statement('schedule-se-history-1', {
        taxYear,
        historyTaxYear: taxYear - 1,
        recipient: 'primary',
      }, { history_tax_year: taxYear - 1, recipient: 'primary' })],
    };
    const result = buildCanonicalFederalReturnFacts(input({
      taxYear,
      familyFacts: { ...familyFacts, taxYear },
      phase3ReportedStatements,
    }));
    const records = result.records.filter((record) => Object.hasOwn(phase3ReportedStatements, record.sourceTable));

    expect(records).toHaveLength(4);
    expect(records.every((record) => record.phase === 3
      && record.taxYear === taxYear
      && record.taxYearBasis === 'source_row'
      && record.reviewStatus === 'reported_needs_review')).toBe(true);
    expect(records.find((record) => record.sourceRecordId === 'schedule-f-1')?.recipient).toBe('primary');
    expect(records.find((record) => record.sourceRecordId === 'schedule-se-history-1')?.fields.history_tax_year)
      .toEqual({ state: 'reported_needs_review', value: taxYear - 1 });
    expect(records[0]?.sourceArtifact).toMatchObject({
      status: 'reference_only',
      references: expect.arrayContaining([
        { field: 'source_document_id', value: expect.any(String) },
        { field: 'source_document_sha256', value: sourceDocumentSha256 },
        { field: 'source_page_start', value: '2' },
        { field: 'source_page_end', value: '3' },
      ]),
      verifiedAt: null,
      verifiedBy: null,
    });
    expect(result.diagnostics.verifiedFactCount).toBe(0);
    expect(result.calculationPermitted).toBe(false);
  });

  it.each([
    { taxYear: 2024, sourceKind: 'schedule_f', sourceTable: 'tax_phase3_schedule_f_reported_facts' },
    { taxYear: 2025, sourceKind: 'schedule_f', sourceTable: 'tax_phase3_schedule_f_reported_facts' },
    { taxYear: 2026, sourceKind: 'schedule_f', sourceTable: 'tax_phase3_schedule_f_reported_facts' },
    { taxYear: 2024, sourceKind: 'schedule_se', sourceTable: 'tax_phase3_schedule_se_reported_facts' },
    { taxYear: 2025, sourceKind: 'schedule_se', sourceTable: 'tax_phase3_schedule_se_reported_facts' },
    { taxYear: 2026, sourceKind: 'schedule_se', sourceTable: 'tax_phase3_schedule_se_reported_facts' },
    { taxYear: 2024, sourceKind: 'schedule1_part_i', sourceTable: 'tax_phase3_schedule1_part_i_reported_facts' },
    { taxYear: 2025, sourceKind: 'schedule1_part_i', sourceTable: 'tax_phase3_schedule1_part_i_reported_facts' },
    { taxYear: 2026, sourceKind: 'schedule1_part_i', sourceTable: 'tax_phase3_schedule1_part_i_reported_facts' },
    { taxYear: 2024, sourceKind: 'schedule_se_optional_method_history', sourceTable: 'tax_phase3_schedule_se_optional_method_history' },
    { taxYear: 2025, sourceKind: 'schedule_se_optional_method_history', sourceTable: 'tax_phase3_schedule_se_optional_method_history' },
    { taxYear: 2026, sourceKind: 'schedule_se_optional_method_history', sourceTable: 'tax_phase3_schedule_se_optional_method_history' },
  ])('attaches only the exact $sourceKind statement source for tax year $taxYear', ({ taxYear, sourceKind, sourceTable }) => {
    const sha256 = 'b'.repeat(64);
    const recordId = `statement-${sourceKind}-${taxYear}`;
    const documentId = `document-${sourceKind}-${taxYear}`;
    const statement: Record<string, unknown> = {
      id: recordId,
      tax_profile_id: 'profile-1',
      tax_year: taxYear,
      source_document_id: documentId,
      source_document_sha256: sha256,
      source_page_start: 1,
      source_page_end: 2,
      reported_facts: { taxYear, schemaVersion: 'reported-facts-test' },
    };
    if (sourceTable === 'tax_phase3_schedule_f_reported_facts') {
      statement.farm_activity_id = `farm-${taxYear}`;
    } else if (sourceTable === 'tax_phase3_schedule_se_optional_method_history') {
      statement.history_tax_year = taxYear - 1;
      statement.recipient = 'primary';
    } else {
      statement.recipient = 'primary';
    }

    const result = buildCanonicalFederalReturnFacts(input({
      taxYear,
      familyFacts: { ...familyFacts, taxYear },
      ownerUserId: 'user-1',
      phase3ReportedStatements: { [sourceTable]: [statement] },
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: `artifact-${sourceKind}-${taxYear}`,
          tax_profile_id: 'profile-1',
          tax_year: taxYear,
          document_id: documentId,
          source_record_table: sourceTable,
          source_record_id: recordId,
          source_kind: sourceKind,
          page_locator: 'page 1',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));

    expect(result.sourceArtifacts).toEqual([expect.objectContaining({
      sourceTable,
      sourceRecordId: recordId,
      documentId,
      sourceKind,
      reviewStatus: 'uploaded_needs_review',
    })]);
    expect(result.records.find((record) => record.sourceTable === sourceTable)?.sourceArtifact).toMatchObject({
      status: 'linked_needs_review',
      documentId,
      sha256,
    });
    expect(result.diagnostics.verifiedFactCount).toBe(0);
    expect(result.calculationPermitted).toBe(false);
  });

  it('rejects Phase 3 source links whose category does not match their statement table', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      phase3ReportedStatements: {
        tax_phase3_schedule_f_reported_facts: [{
          id: 'schedule-f-1',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          farm_activity_id: 'farm-1',
          reported_facts: { taxYear: 2025 },
        }],
      },
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-wrong-phase3-kind',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          document_id: 'document-1',
          source_record_table: 'tax_phase3_schedule_f_reported_facts',
          source_record_id: 'schedule-f-1',
          source_kind: 'schedule_se',
          sha256_at_link: 'c'.repeat(64),
          document_checksum_sha256: 'c'.repeat(64),
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));

    expect(result.sourceArtifacts).toHaveLength(0);
    expect(result.blockers).toContain(
      'A return source-artifact link has an invalid owner, year, kind, review status, or document hash match.',
    );
    expect(result.calculationPermitted).toBe(false);
  });

  it('includes 2025 Schedule 1-A MAGI addbacks as return-level reported facts and preserves explicit zeros', () => {
    const sha256 = 'e'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      schedule1AMagiFacts: [{
        id: 'magi-1',
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        puerto_rico_excluded_income_cents: 8_100_000,
        form2555_line45_cents: 0,
        form2555_line50_cents: 0,
        form4563_line15_cents: 0,
      }],
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-magi-1',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          document_id: 'private-document-1',
          source_record_table: 'tax_phase2_schedule1a_magi_facts',
          source_record_id: 'magi-1',
          source_kind: 'schedule1a_magi',
          page_locator: 'Form 2555, line 45',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));
    const fact = result.records.find((record) => record.sourceTable === 'tax_phase2_schedule1a_magi_facts');

    expect(fact).toMatchObject({
      phase: 2,
      sourceRecordId: 'magi-1',
      taxProfileId: 'profile-1',
      taxYear: 2025,
      taxYearBasis: 'source_row',
      recipient: 'return_level',
      reviewStatus: 'reported_needs_review',
      fields: {
        puerto_rico_excluded_income_cents: { state: 'reported_needs_review', value: 8_100_000 },
        form2555_line45_cents: { state: 'reported_needs_review', value: 0 },
        form2555_line50_cents: { state: 'reported_needs_review', value: 0 },
        form4563_line15_cents: { state: 'reported_needs_review', value: 0 },
      },
      sourceArtifact: {
        status: 'linked_needs_review',
        documentId: 'private-document-1',
        sha256,
        pageLocator: 'Form 2555, line 45',
      },
    });
    expect(result.calculationPermitted).toBe(false);
    expect(result.diagnostics.unconfirmedZeroCount).toBe(0);
  });

  it('keeps 2026 draft MAGI facts and their exact-year source link in readiness without enabling calculation', () => {
    const sha256 = 'f'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      taxYear: 2026,
      familyFacts: { ...familyFacts, taxYear: 2026 },
      ownerUserId: 'user-1',
      schedule1AMagiFacts: [{
        id: 'magi-2026-1',
        tax_profile_id: 'profile-1',
        tax_year: 2026,
        puerto_rico_excluded_income_cents: 0,
        form2555_line45_cents: null,
        form2555_line50_cents: null,
        form4563_line15_cents: null,
      }],
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-magi-2026-1',
          tax_profile_id: 'profile-1',
          tax_year: 2026,
          document_id: 'private-document-2026-1',
          source_record_table: 'tax_phase2_schedule1a_2026_magi_facts',
          source_record_id: 'magi-2026-1',
          source_kind: 'schedule1a_magi',
          page_locator: 'Draft Schedule 1-A, Part I, line 2a',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));
    const fact = result.records.find((record) => record.sourceTable === 'tax_phase2_schedule1a_2026_magi_facts');

    expect(fact).toMatchObject({
      phase: 2,
      sourceRecordId: 'magi-2026-1',
      taxProfileId: 'profile-1',
      taxYear: 2026,
      recipient: 'return_level',
      reviewStatus: 'reported_needs_review',
      fields: {
        puerto_rico_excluded_income_cents: { state: 'zero_unconfirmed', value: 0 },
        form2555_line45_cents: { state: 'unknown' },
      },
      sourceArtifact: {
        status: 'linked_needs_review',
        documentId: 'private-document-2026-1',
        sha256,
      },
    });
    expect(result.sourceArtifacts).toEqual([expect.objectContaining({
      sourceTable: 'tax_phase2_schedule1a_2026_magi_facts',
      sourceRecordId: 'magi-2026-1',
      reviewStatus: 'uploaded_needs_review',
    })]);
    expect(result.calculationPermitted).toBe(false);
    expect(result.calculationInputValuesUsed).toBe(false);
  });

  it('preserves W-2 recipient, correction, year, and source reference while default zeros remain unconfirmed', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      persistedProfileFacts: {
        incomeSources: [
          { id: 'income-1', incomeType: 'w2', amountCents: 0, federalTaxWithheldCents: 12500, stateTaxWithheldCents: 0, currency: 'USD', taxYearEarned: 2025, dataSource: 'document_extracted', businessProfileId: null },
          { id: 'income-2', incomeType: 'w2', amountCents: 0, federalTaxWithheldCents: 0, stateTaxWithheldCents: 0, currency: 'USD', taxYearEarned: 2024, dataSource: 'user_entered', businessProfileId: null },
        ],
      },
      w2Records: [{
        id: 'w2-replacement',
        tax_profile_id: 'profile-1',
        income_source_id: 'income-1',
        employer_id: 'employer-1',
        employment_relationship_id: 'job-1',
        recipient: 'spouse',
        reporting_status: 'corrected_replacement',
        corrects_w2_id: 'w2-original',
        box1_federal_taxable_wages_cents: 0,
        box2_federal_income_tax_withheld_cents: '12500',
        box3_social_security_wages_cents: 0,
        box4_social_security_tax_withheld_cents: 0,
        box5_medicare_wages_cents: 0,
        box6_medicare_tax_withheld_cents: 0,
        box7_social_security_tips_cents: 0,
        compensation_lines: [],
        supplemental_withholding_method: null,
        data_source: 'document_extracted',
        source_document_reference: 'upload-17',
      }, {
        id: 'w2-original',
        tax_profile_id: 'profile-1',
        income_source_id: 'income-2',
        employer_id: 'employer-1',
        employment_relationship_id: 'job-1',
        recipient: 'spouse',
        reporting_status: 'original',
        corrects_w2_id: null,
        box1_federal_taxable_wages_cents: 0,
        box2_federal_income_tax_withheld_cents: 0,
        box3_social_security_wages_cents: 0,
        box4_social_security_tax_withheld_cents: 0,
        box5_medicare_wages_cents: 0,
        box6_medicare_tax_withheld_cents: 0,
        box7_social_security_tips_cents: 0,
        compensation_lines: [],
        supplemental_withholding_method: null,
        data_source: 'user_entered',
        source_document_reference: null,
      }],
      w2IncomeSources: [
        { id: 'income-1', tax_profile_id: 'profile-1', tax_year_earned: 2025, amount_cents: 0, federal_tax_withheld_cents: 12500, data_source: 'document_extracted' },
        { id: 'income-2', tax_profile_id: 'profile-1', tax_year_earned: 2024, amount_cents: 0, federal_tax_withheld_cents: 0, data_source: 'user_entered' },
      ],
    }));
    const corrected = result.records.find((record) => record.sourceRecordId === 'w2-replacement');

    expect(corrected).toMatchObject({
      phase: 2,
      recipient: 'spouse',
      taxYear: 2025,
      taxYearBasis: 'income_source',
      reviewStatus: 'reported_needs_review',
      sourceDataKind: 'document_extracted',
      sourceArtifact: { status: 'reference_only', documentId: null, sha256: null, verifiedAt: null, verifiedBy: null },
      correction: { correctsRecordId: 'w2-original' },
      fields: {
        box1_federal_taxable_wages_cents: { state: 'zero_unconfirmed', value: 0, unit: 'cents' },
        box2_federal_income_tax_withheld_cents: { state: 'reported_needs_review', value: 12500 },
      },
    });
    expect(result.blockers).toContain('A Form W-2 income-source row does not match requested tax year 2025.');
    expect(result.diagnostics.verifiedFactCount).toBe(0);
    expect(result.diagnostics.unconfirmedZeroCount).toBeGreaterThan(0);
  });

  it('preserves all profile income classifications and blocks unsupported or unmatched sources', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      persistedProfileFacts: {
        incomeSources: [
          {
            id: 'profile-w2-source',
            incomeType: 'w2',
            amountCents: 0,
            federalTaxWithheldCents: null,
            stateTaxWithheldCents: 0,
            currency: 'USD',
            taxYearEarned: 2025,
            dataSource: 'user_entered',
            businessProfileId: null,
          },
          {
            id: 'profile-interest-source',
            incomeType: 'interest',
            amountCents: 42500,
            federalTaxWithheldCents: 0,
            stateTaxWithheldCents: 0,
            currency: 'USD',
            taxYearEarned: 2025,
            dataSource: 'imported',
            businessProfileId: null,
          },
        ],
      },
    }));
    const incomeRecords = result.records.filter((record) => record.sourceTable === 'income_sources');

    expect(incomeRecords).toHaveLength(2);
    expect(incomeRecords.map((record) => record.fields.incomeType)).toEqual([
      { state: 'reported_needs_review', value: 'w2' },
      { state: 'reported_needs_review', value: 'interest' },
    ]);
    expect(incomeRecords[0].fields.amountCents).toEqual({ state: 'zero_unconfirmed', value: 0, unit: 'cents' });
    expect(incomeRecords[1].fields.amountCents).toEqual({ state: 'reported_needs_review', value: 42500 });
    expect(result.blockers).toContain('A profile W-2 income source has no linked detailed Form W-2 record.');
    expect(result.blockers).toContain(
      'Profile income classification(s) interest lack a reconciled source-form adapter in the six-phase return assembly.',
    );
  });

  it('preserves defined profile facts when an optional sibling is undefined', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      persistedProfileFacts: {
        incomeSources: [{
          id: 'income-interest-1',
          incomeType: 'interest',
          amountCents: 12500,
          federalTaxWithheldCents: 0,
          stateTaxWithheldCents: 0,
          currency: undefined,
          taxYearEarned: 2025,
          dataSource: 'user_entered',
          businessProfileId: null,
        }],
      },
    }));
    const income = result.records.find((record) => record.sourceRecordId === 'income-interest-1');

    expect(income?.fields.amountCents).toEqual({ state: 'reported_needs_review', value: 12500 });
    expect(income?.fields.currency).toEqual({
      state: 'unknown',
      reason: 'The persisted source field is null or absent.',
    });
    expect(result.diagnostics.unknownFieldCount).toBeGreaterThan(0);
    expect(result.blockers).toContain(
      'Profile income classification(s) interest lack a reconciled source-form adapter in the six-phase return assembly.',
    );
    expect(result.blockers.some((blocker) => blocker.includes('persisted fact field(s) are missing, malformed'))).toBe(true);
  });

  it('rejects exponent-form strings for persisted cents instead of coercing them into an amount', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      persistedProfileFacts: {
        incomeSources: [{
          id: 'income-w2-1',
          incomeType: 'w2',
          amountCents: 100000,
          federalTaxWithheldCents: 0,
          stateTaxWithheldCents: 0,
          currency: 'USD',
          taxYearEarned: 2025,
          dataSource: 'user_entered',
          businessProfileId: null,
        }],
      },
      w2Records: [{
        id: 'w2-1', tax_profile_id: 'profile-1', income_source_id: 'income-w2-1',
        employer_id: 'employer-1', employment_relationship_id: 'job-1', recipient: 'primary',
        reporting_status: 'original', corrects_w2_id: null,
        box1_federal_taxable_wages_cents: '1e5', box2_federal_income_tax_withheld_cents: '0',
        box3_social_security_wages_cents: '100000', box4_social_security_tax_withheld_cents: '6200',
        box5_medicare_wages_cents: '100000', box6_medicare_tax_withheld_cents: '1450',
        box7_social_security_tips_cents: '0', data_source: 'user_entered', source_document_reference: null,
      }],
      w2IncomeSources: [{
        id: 'income-w2-1', tax_profile_id: 'profile-1', tax_year_earned: 2025,
        amount_cents: '100000', federal_tax_withheld_cents: '0', currency: 'USD', data_source: 'user_entered',
      }],
    }));
    const w2 = result.records.find((record) => record.sourceRecordId === 'w2-1');

    expect(w2?.fields.box1_federal_taxable_wages_cents).toMatchObject({ state: 'unknown' });
    expect(result.blockers).toContain(
      'A Form W-2 box 1 amount does not reconcile to its linked profile income-source amount.',
    );
  });

  it('assembles persisted Form 4137 and Form 8919 source facts into the canonical Phase 2 ledger', () => {
    const sha256 = 'd'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      form4137Records: [{
        id: '41370000-0000-4000-8000-000000000001',
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        recipient: 'primary',
        rrta_compensation_cents: 120000,
        employers: [{
          employerId: 'employer-1',
          tipsReceivedByMonthCents: Array(12).fill(0),
          tipsReportedByMonthCents: Array(12).fill(0),
        }],
        data_source: 'user_entered',
      }],
      form8919Records: [{
        id: 'form8919-1',
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        recipient: 'spouse',
        filing_status: 'filed',
        employers: [{
          formPage: 1,
          lineNumber: 1,
          firmName: 'Example Employer',
          wagesWithoutFicaWithholdingCents: 300000,
        }],
        data_source: 'document_extracted',
      }],
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-8919',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          document_id: 'document-8919',
          source_record_table: 'tax_form_8919_recipient_facts',
          source_record_id: 'form8919-1',
          source_kind: 'form_8919',
          page_locator: 'Form 8919, Part I',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }, {
          id: 'artifact-4137',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          document_id: 'document-4137',
          source_record_table: 'tax_form_4137_recipient_facts',
          source_record_id: '41370000-0000-4000-8000-000000000001',
          source_kind: 'form_4137_qualified_tip',
          page_locator: 'Form 4137, Part I',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));
    const form4137 = result.records.find((record) => record.sourceTable === 'tax_form_4137_recipient_facts');
    const form8919 = result.records.find((record) => record.sourceRecordId === 'form8919-1');

    expect(form4137).toMatchObject({
      phase: 2,
      sourceRecordId: '41370000-0000-4000-8000-000000000001',
      taxYear: 2025,
      taxYearBasis: 'source_row',
      recipient: 'primary',
      fields: {
        rrta_compensation_cents: { state: 'reported_needs_review', value: 120000 },
      },
      sourceArtifact: { status: 'linked_needs_review', documentId: 'document-4137', sha256 },
    });
    expect(form8919).toMatchObject({
      phase: 2,
      taxYear: 2025,
      taxYearBasis: 'source_row',
      recipient: 'spouse',
      fields: {
        filing_status: { state: 'reported_needs_review', value: 'filed' },
        'employers[0].wagesWithoutFicaWithholdingCents': { state: 'reported_needs_review', value: 300000 },
      },
      sourceArtifact: { status: 'linked_needs_review', documentId: 'document-8919', sha256 },
    });
    expect(result.collections).toEqual(expect.arrayContaining([
      expect.objectContaining({ phase: 2, sourceTable: 'tax_form_4137_recipient_facts', recordCount: 1 }),
      expect.objectContaining({ phase: 2, sourceTable: 'tax_form_8919_recipient_facts', recordCount: 1 }),
    ]));
    expect(result.calculationPermitted).toBe(false);
    expect(result.blockers).toContain('Canonical return facts are an internal review contract; no persisted value is authorized for tax calculation.');
  });

  it('keeps provisional 2026 Form 4137 facts in the review ledger without permitting calculation', () => {
    const sha256 = 'f'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      taxYear: 2026,
      familyFacts: { ...familyFacts, taxYear: 2026 },
      form4137Records: [{
        id: '41370000-0000-4000-8000-000000000026',
        tax_profile_id: 'profile-1',
        tax_year: 2026,
        recipient: 'primary',
        rrta_compensation_cents: 0,
        employers: [{ employerId: 'employer-2026', tipsReceivedByMonthCents: Array(12).fill(0), tipsReportedByMonthCents: Array(12).fill(0) }],
        data_source: 'user_entered',
      }],
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-4137-2026',
          tax_profile_id: 'profile-1',
          tax_year: 2026,
          document_id: 'document-4137-2026',
          source_record_table: 'tax_form_4137_recipient_facts',
          source_record_id: '41370000-0000-4000-8000-000000000026',
          source_kind: 'form_4137_qualified_tip',
          page_locator: 'Form 4137, Part I',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));
    const form4137 = result.records.find((record) => record.sourceTable === 'tax_form_4137_recipient_facts');

    expect(form4137).toMatchObject({
      phase: 2,
      taxYear: 2026,
      sourceRecordId: '41370000-0000-4000-8000-000000000026',
      taxYearBasis: 'source_row',
      fields: { rrta_compensation_cents: { state: 'zero_unconfirmed', value: 0 } },
      sourceArtifact: { status: 'linked_needs_review', documentId: 'document-4137-2026', sha256 },
    });
    expect(result.blockers).not.toContain('Persisted Form 4137 facts are unsupported for tax year 2026.');
    expect(result.calculationPermitted).toBe(false);
  });

  it('links 2024 Form 4137 employer-identity evidence to the persisted recipient row', () => {
    const sha256 = 'a'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      taxYear: 2024,
      familyFacts: { ...familyFacts, taxYear: 2024 },
      form4137Records: [{
        id: '41370000-0000-4000-8000-000000000024',
        tax_profile_id: 'profile-1',
        tax_year: 2024,
        recipient: 'primary',
        rrta_compensation_cents: 0,
        employers: [],
        data_source: 'user_entered',
      }],
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-4137-2024',
          tax_profile_id: 'profile-1',
          tax_year: 2024,
          document_id: 'document-4137-2024',
          source_record_table: 'tax_form_4137_recipient_facts',
          source_record_id: '41370000-0000-4000-8000-000000000024',
          source_kind: 'form_4137_employer_identity',
          page_locator: 'Form 4137, Part I',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));
    const form4137 = result.records.find((record) => record.sourceTable === 'tax_form_4137_recipient_facts');

    expect(form4137).toMatchObject({
      sourceRecordId: '41370000-0000-4000-8000-000000000024',
      taxYear: 2024,
      sourceArtifact: { status: 'linked_needs_review', documentId: 'document-4137-2024', sha256 },
    });
    expect(result.calculationPermitted).toBe(false);
  });

  it('accepts all current W-2 and Schedule 1-A business-tip source kinds in canonical evidence', () => {
    const sha256 = 'b'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      w2Records: [{
        id: '41370000-0000-4000-8000-000000000027',
        tax_profile_id: 'profile-1',
        recipient: 'primary',
        data_source: 'document_extracted',
      }],
      phase345: {
        loadStatus: 'loaded',
        recordsByTable: {
          tax_businesses: [{
            id: '41370000-0000-4000-8000-000000000028',
            tax_profile_id: 'profile-1',
            tax_year: 2025,
            data_source: 'document_extracted',
          }],
        },
      },
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-w2-tip',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          document_id: 'document-w2-tip',
          source_record_table: 'tax_w2_records',
          source_record_id: '41370000-0000-4000-8000-000000000027',
          source_kind: 'w2_qualified_tip',
          page_locator: 'Form W-2, box 12, code TP',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }, {
          id: 'artifact-business-tip',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          document_id: 'document-business-tip',
          source_record_table: 'tax_businesses',
          source_record_id: '41370000-0000-4000-8000-000000000028',
          source_kind: 'schedule1a_business_tips',
          page_locator: 'Schedule C, line 31',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));
    const w2 = result.records.find((record) => record.sourceTable === 'tax_w2_records');
    const business = result.records.find((record) => record.sourceTable === 'tax_businesses');

    expect(w2?.sourceArtifact).toMatchObject({ status: 'linked_needs_review', documentId: 'document-w2-tip' });
    expect(business?.sourceArtifact).toMatchObject({ status: 'linked_needs_review', documentId: 'document-business-tip' });
    expect(result.blockers).not.toContain('A return source-artifact link has an invalid owner, year, kind, review status, or document hash match.');
    expect(result.calculationPermitted).toBe(false);
  });

  it.each([
    { taxYear: 2024, sourceTable: 'tax_w2_records', sourceKind: 'w2_qualified_tip' },
    { taxYear: 2024, sourceTable: 'tax_form_4137_recipient_facts', sourceKind: 'form_4137_qualified_tip' },
    { taxYear: 2024, sourceTable: 'tax_businesses', sourceKind: 'schedule1a_business_tips' },
    { taxYear: 2024, sourceTable: 'tax_phase2_schedule1a_magi_facts', sourceKind: 'schedule1a_magi' },
    { taxYear: 2026, sourceTable: 'tax_phase2_schedule1a_magi_facts', sourceKind: 'schedule1a_magi' },
  ])('rejects a $sourceKind source link for $taxYear on $sourceTable', ({ taxYear, sourceTable, sourceKind }) => {
    const sha256 = 'c'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      taxYear,
      familyFacts: { ...familyFacts, taxYear },
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-out-of-scope',
          tax_profile_id: 'profile-1',
          tax_year: taxYear,
          document_id: 'document-out-of-scope',
          source_record_table: sourceTable,
          source_record_id: '41370000-0000-4000-8000-000000000029',
          source_kind: sourceKind,
          page_locator: 'Source page 1',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));

    expect(result.diagnostics.linkedSourceArtifactCount).toBe(0);
    expect(result.blockers).toContain(
      'A return source-artifact link has an invalid owner, year, kind, review status, or document hash match.',
    );
    expect(result.calculationPermitted).toBe(false);
  });

  it('blocks a persisted Form 4137 row without a stable ID instead of inventing its identity', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      form4137Records: [{
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        recipient: 'primary',
        rrta_compensation_cents: 0,
        employers: [],
        data_source: 'user_entered',
      }],
    }));

    expect(result.records.filter((record) => record.sourceTable === 'tax_form_4137_recipient_facts')).toHaveLength(0);
    expect(result.blockers).toContain('A persisted Form 4137 recipient row has no stable record identifier.');
    expect(result.calculationPermitted).toBe(false);
  });

  it('retains persisted Phase 1 and profile-fact row IDs without serializing identity names', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      persistedProfileFacts: {
        personal: { id: 'personal-1', ageAtTaxYearEnd: 41, isBlind: false, hasValidSocialSecurityNumber: true },
        filing: { id: 'filing-1', filingStatus: 'single', maritalStatusAtYearEnd: 'unmarried' },
        household: [{ id: 'member-1', relationship: 'child', ageAtTaxYearEnd: 8, monthsLivedInHome: 12 }],
        businesses: [{ id: 'profile-business-1', entityType: 'sole_proprietorship', industry: 'consulting' }],
        assets: [{ id: 'asset-1', assetType: 'equipment', acquisitionCostCents: 350000 }],
        investments: [{ id: 'investment-1', accountType: 'ira', distributionAmountCents: 0 }],
        rentals: [{ id: 'rental-1', propertyType: 'residential', grossRentalIncomeCents: 1200000 }],
        deductions: { id: 'deductions-1', stateLocalTaxesCents: 800000 },
        specialSituations: { id: 'special-1', hadEducationExpenses: true },
      },
    }));

    expect(result.records.map((record) => [record.sourceTable, record.sourceRecordId])).toEqual(expect.arrayContaining([
      ['personal_profiles', 'personal-1'],
      ['filing_profiles', 'filing-1'],
      ['household_members', 'member-1'],
      ['business_profiles', 'profile-business-1'],
      ['asset_records', 'asset-1'],
      ['investment_accounts', 'investment-1'],
      ['rental_properties', 'rental-1'],
      ['deduction_preferences', 'deductions-1'],
      ['special_tax_situations', 'special-1'],
    ]));
    expect(JSON.stringify(result)).not.toContain('firstName');
    expect(JSON.stringify(result)).not.toContain('lastName');
  });

  it('blocks a linked W-2 when box 1 or box 2 does not reconcile to its income-source summary', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      persistedProfileFacts: {
        incomeSources: [{ id: 'income-1', incomeType: 'w2', amountCents: 200000, federalTaxWithheldCents: 9000, stateTaxWithheldCents: 0, currency: 'USD', taxYearEarned: 2025, dataSource: 'user_entered', businessProfileId: null }],
      },
      w2Records: [{
        id: 'w2-1', tax_profile_id: 'profile-1', income_source_id: 'income-1', employer_id: 'employer-1',
        employment_relationship_id: 'job-1', recipient: 'primary', reporting_status: 'original', corrects_w2_id: null,
        box1_federal_taxable_wages_cents: 100000, box2_federal_income_tax_withheld_cents: 8000,
        box3_social_security_wages_cents: 100000, box4_social_security_tax_withheld_cents: 6200,
        box5_medicare_wages_cents: 100000, box6_medicare_tax_withheld_cents: 1450,
        box7_social_security_tips_cents: 0, data_source: 'user_entered', source_document_reference: null,
      }],
      w2IncomeSources: [{
        id: 'income-1', tax_profile_id: 'profile-1', tax_year_earned: 2025,
        amount_cents: 200000, federal_tax_withheld_cents: 9000, currency: 'USD', data_source: 'user_entered',
      }],
    }));

    expect(result.blockers).toContain('A Form W-2 box 1 amount does not reconcile to its linked profile income-source amount.');
    expect(result.blockers).toContain('A Form W-2 box 2 withholding amount does not reconcile to its linked profile income-source withholding.');
  });

  it('binds Schedule C child records to a selected business tax year and preserves 1099 correction links', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      phase345: {
        loadStatus: 'loaded',
        recordsByTable: {
          tax_businesses: [{ id: 'business-1', tax_profile_id: 'profile-1', tax_year: 2025, recipient: 'primary', entity_type: 'sole_proprietorship' }],
          tax_1099_forms: [{
            id: '1099-corrected',
            tax_profile_id: 'profile-1',
            business_id: 'business-1',
            recipient: 'primary',
            reporting_status: 'corrected_replacement',
            corrects_form_id: '1099-original',
            form_type: '1099_nec',
            nec_box1_nonemployee_compensation_cents: 100000,
            payer_name: 'Example payer',
          }],
        },
      },
    }));
    const form = result.records.find((record) => record.sourceRecordId === '1099-corrected');

    expect(form).toMatchObject({
      phase: 3,
      taxYear: 2025,
      taxYearBasis: 'business_parent',
      businessId: 'business-1',
      recipient: 'primary',
      correction: { correctsRecordId: '1099-original' },
    });
  });

  it('inherits a business recipient claim to Schedule C child facts while retaining Form 1099 recipient claims', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      phase345: {
        loadStatus: 'loaded',
        recordsByTable: {
          tax_businesses: [{
            id: 'business-1', tax_profile_id: 'profile-1', tax_year: 2025,
            recipient: 'spouse', entity_type: 'sole_proprietorship',
          }],
          tax_1099_forms: [{
            id: '1099-1', tax_profile_id: 'profile-1', business_id: 'business-1',
            recipient: 'primary', reporting_status: 'original', corrects_form_id: null,
            form_type: '1099_nec', payer_name: 'Example payer',
          }],
          tax_business_expenses: [{
            id: 'expense-1', tax_profile_id: 'profile-1', business_id: 'business-1',
            gross_amount_cents: 1000,
          }],
        },
      },
    }));
    const form = result.records.find((record) => record.sourceRecordId === '1099-1');
    const expense = result.records.find((record) => record.sourceRecordId === 'expense-1');

    expect(form?.recipient).toBe('primary');
    expect(expense?.recipient).toBe('spouse');
    expect(result.calculationPermitted).toBe(false);
  });

  it('preserves reported Phase 6 revisions but leaves their status review-only', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      phase6Claims: [{
        id: 'claim-2',
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        claim_key: 'claim-key',
        supersedes_id: 'claim-1',
        credit_family: 'education',
        reported_facts: { studentId: 'student-1', amountCents: 250000 },
        source_document_reference: 'statement-ref',
        fact_status: 'reported_needs_review',
      }, {
        id: 'claim-1',
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        claim_key: 'claim-key',
        supersedes_id: null,
        credit_family: 'education',
        reported_facts: { studentId: 'student-1' },
        source_document_reference: null,
        fact_status: 'reported_needs_review',
      }],
    }));
    const revision = result.records.find((record) => record.sourceRecordId === 'claim-2');

    expect(revision).toMatchObject({
      phase: 6,
      recipient: 'return_level',
      taxYear: 2025,
      reviewStatus: 'reported_needs_review',
      correction: { supersedesRecordId: 'claim-1', claimKey: 'claim-key' },
      sourceArtifact: { status: 'reference_only', sha256: null },
    });
    expect(result.blockers).toContain('Canonical return facts are an internal review contract; no persisted value is authorized for tax calculation.');
  });

  it('retains structured Form 1095-A line reports as unverified facts and never feeds Form 8962', () => {
    const monthlyAmounts = Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      columnAEnrollmentPremiumDollars: 100,
      columnBSLCSPPremiumDollars: 120,
      columnCAdvancePremiumTaxCreditDollars: 80,
    }));
    const result = buildCanonicalFederalReturnFacts(input({
      phase6Claims: [{
        id: 'ptc-claim-1',
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        claim_key: 'ptc-claim-key',
        supersedes_id: null,
        credit_family: 'premium_tax_credit',
        reported_facts: {
          form1095AReportedFacts: {
            schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
            statements: [{
              statementRecordKey: '00000000-0000-4000-8000-000000000001',
              correctionChainKey: '00000000-0000-4000-8000-000000000003',
              formStatus: 'original',
              supersedesStatementRecordKey: null,
              coveredIndividuals: Array.from({ length: 5 }, (_, index) => ({
                lineNumber: 16 + index,
                lineStatus: 'blank',
                personReference: null,
                ssnStatus: 'blank',
                dateOfBirthStatus: 'blank',
                coverageStartDate: null,
                coverageTerminationDate: null,
              })),
              partI: {
                marketplaceIdentifier: { status: 'not_reviewed', value: null },
                policyNumber: { status: 'not_reviewed', sha256: null },
                issuerName: { status: 'not_reviewed', value: null },
                recipient: {
                  nameStatus: 'not_reviewed', personReference: null,
                  ssnStatus: 'not_reviewed', dateOfBirthStatus: 'not_reviewed',
                },
                spouse: {
                  nameStatus: 'not_reviewed', personReference: null,
                  ssnStatus: 'not_reviewed', dateOfBirthStatus: 'not_reviewed',
                },
                policyStartDate: { status: 'not_reviewed', value: null },
                policyTerminationDate: { status: 'not_reviewed', value: null },
                recipientAddress: {
                  streetStatus: 'not_reviewed',
                  cityStatus: 'not_reviewed',
                  stateOrProvinceStatus: 'not_reviewed',
                  countryAndPostalCodeStatus: 'not_reviewed',
                },
              },
              partIIContinuationStatus: 'none',
              continuationSheets: [],
              monthlyAmounts,
              annualTotals: {
                columnAEnrollmentPremiumDollars: 1200,
                columnBSLCSPPremiumDollars: 1440,
                columnCAdvancePremiumTaxCreditDollars: 960,
              },
            }],
          },
        },
        source_document_reference: 'marketplace-doc',
        fact_status: 'reported_needs_review',
      }],
    }));
    const claim = result.records.find((record) => record.sourceRecordId === 'ptc-claim-1');
    const firstMonthlyPremium = claim?.fields[
      'reported_facts.form1095AReportedFacts.statements[0].monthlyAmounts[0].columnAEnrollmentPremiumDollars'
    ];

    expect(firstMonthlyPremium).toEqual({ state: 'reported_needs_review', value: 100 });
    expect(claim?.reviewStatus).toBe('reported_needs_review');
    expect(result.blockers).toContain(
      'Structured Form 1095-A line reports remain taxpayer-reported and unreviewed; they are not Form 8962 calculation inputs.',
    );
    expect(result.blockers).toContain('Canonical return facts are an internal review contract; no persisted value is authorized for tax calculation.');
  });

  it('blocks malformed persisted Form 1095-A data and reports attached to the wrong credit family', () => {
    const months = Array.from({ length: 12 }, (_, index) => ({
      month: index + 1,
      columnAEnrollmentPremiumDollars: 0,
      columnBSLCSPPremiumDollars: 0,
      columnCAdvancePremiumTaxCreditDollars: 0,
    }));
    const formFacts = {
      schemaVersion: PHASE6_FORM_1095A_REPORTED_FACTS_VERSION,
      statements: [{
        statementRecordKey: '00000000-0000-4000-8000-000000000001',
        correctionChainKey: '00000000-0000-4000-8000-000000000003',
        formStatus: 'original',
        supersedesStatementRecordKey: null,
        monthlyAmounts: months.slice().reverse(),
        annualTotals: {
          columnAEnrollmentPremiumDollars: 0,
          columnBSLCSPPremiumDollars: 0,
          columnCAdvancePremiumTaxCreditDollars: 0,
        },
      }],
    };
    const malformed = buildCanonicalFederalReturnFacts(input({
      phase6Claims: [{
        id: 'ptc-malformed', tax_profile_id: 'profile-1', tax_year: 2025,
        claim_key: 'ptc-malformed-key', supersedes_id: null,
        credit_family: 'premium_tax_credit', reported_facts: { form1095AReportedFacts: formFacts },
        fact_status: 'reported_needs_review',
      }],
    }));
    const wrongFamily = buildCanonicalFederalReturnFacts(input({
      phase6Claims: [{
        id: 'non-ptc-with-1095a', tax_profile_id: 'profile-1', tax_year: 2025,
        claim_key: 'non-ptc-key', supersedes_id: null,
        credit_family: 'education', reported_facts: { form1095AReportedFacts: { ...formFacts, statements: [] } },
        fact_status: 'reported_needs_review',
      }],
    }));

    expect(malformed.blockers).toContain(
      'Structured Form 1095-A report facts do not match the bounded 2025 line and correction-history contract.',
    );
    expect(wrongFamily.blockers).toContain(
      'Structured Form 1095-A report data is attached to a non-PTC claim and cannot be used as a source-form record.',
    );
  });

  it('attaches only owner-year artifact links whose digest and exact fact row match, keeping them unreviewed', () => {
    const sha256 = 'a'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      phase6Claims: [{
        id: 'claim-1',
        tax_profile_id: 'profile-1',
        tax_year: 2025,
        claim_key: 'claim-key',
        supersedes_id: null,
        credit_family: 'education',
        reported_facts: { studentId: 'student-1' },
        source_document_reference: null,
        fact_status: 'reported_needs_review',
      }],
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-1',
          tax_profile_id: 'profile-1',
          tax_year: 2025,
          document_id: 'document-1',
          source_record_table: 'tax_federal_credit_claim_inventory',
          source_record_id: 'claim-1',
          source_kind: 'federal_credit',
          page_locator: 'Form 8863, Part III',
          sha256_at_link: sha256,
          document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1',
          evidence_status: 'uploaded_needs_review',
        }],
      },
    }));

    expect(result.sourceArtifacts).toEqual([{
      sourceArtifactId: 'artifact-1',
      sourceTable: 'tax_federal_credit_claim_inventory',
      sourceRecordId: 'claim-1',
      documentId: 'document-1',
      sourceKind: 'federal_credit',
      pageLocator: 'Form 8863, Part III',
      sha256,
      reviewStatus: 'uploaded_needs_review',
    }]);
    expect(result.diagnostics).toMatchObject({ linkedSourceArtifactCount: 1, verifiedFactCount: 0 });
    expect(result.records.find((record) => record.sourceRecordId === 'claim-1')?.sourceArtifact).toMatchObject({
      status: 'linked_needs_review',
      documentId: 'document-1',
      sha256,
    });
    expect(result.blockers).toContain(
      'Linked source documents establish file identity and row association only; extracted values still require fact-level review and source-form reconciliation.',
    );
  });

  it('rejects a source artifact whose current stored document digest differs from the digest at link time', () => {
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-1', tax_profile_id: 'profile-1', tax_year: 2025,
          document_id: 'document-1', source_record_table: 'tax_federal_credit_claim_inventory',
          source_record_id: 'claim-1', source_kind: 'federal_credit', page_locator: null,
          sha256_at_link: 'a'.repeat(64), document_checksum_sha256: 'b'.repeat(64),
          document_owner_user_id: 'user-1', evidence_status: 'uploaded_needs_review',
        }],
      },
    }));

    expect(result.sourceArtifacts).toHaveLength(0);
    expect(result.diagnostics.linkedSourceArtifactCount).toBe(0);
    expect(result.blockers).toContain(
      'A return source-artifact link has an invalid owner, year, kind, review status, or document hash match.',
    );
  });

  it('does not count a hashed document link when its referenced fact row was not loaded', () => {
    const sha256 = 'c'.repeat(64);
    const result = buildCanonicalFederalReturnFacts(input({
      ownerUserId: 'user-1',
      sourceArtifacts: {
        loadStatus: 'loaded',
        records: [{
          id: 'artifact-1', tax_profile_id: 'profile-1', tax_year: 2025,
          document_id: 'document-1', source_record_table: 'tax_federal_credit_claim_inventory',
          source_record_id: 'claim-not-loaded', source_kind: 'federal_credit', page_locator: null,
          sha256_at_link: sha256, document_checksum_sha256: sha256,
          document_owner_user_id: 'user-1', evidence_status: 'uploaded_needs_review',
        }],
      },
    }));

    expect(result.sourceArtifacts).toHaveLength(0);
    expect(result.diagnostics.linkedSourceArtifactCount).toBe(0);
    expect(result.blockers).toContain('A source-artifact link does not point to a fact row assembled for this return.');
  });

  it('adds only readiness blockers and never serializes canonical money fields into the response', () => {
    const facts = buildCanonicalFederalReturnFacts(input());
    const readiness = assessFederalReturnReadiness({
      taxYear: 2025,
      familyStatusResolved: true,
      familyBlockers: [],
      w2RecordCount: 0,
      phase345Review: review,
      phase1IndependentSourceReview: {
        loadStatus: 'loaded',
        currentHouseholdMemberCount: 0,
        linkedHouseholdSourceCount: 0,
        currentComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        staleComparisonCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
      phase6FactCount: 0,
      phase6IndependentSourceReview: {
        loadStatus: 'loaded',
        currentStructuredClaimCount: 0,
        requiredComparisonCount: 0,
        currentComparisonCount: 0,
        pendingComparisonCount: 0,
        currentMatchCount: 0,
        currentConflictCount: 0,
        currentUnreconciledCount: 0,
        calculationPermitted: false,
        verifiedFactCount: 0,
        blockers: [],
      },
      canonicalFactBlockers: facts.blockers,
    });

    expect(readiness.blockers).toContain(
      'Canonical return facts are an internal review contract; no persisted value is authorized for tax calculation.',
    );
    expect(readiness.outputs).toEqual({ federalTaxLiabilityCents: null, refundCents: null, balanceDueCents: null });
    expect(JSON.stringify(readiness)).not.toContain('family_facts');
    expect(JSON.stringify(readiness)).not.toContain('reported_facts');
  });
});
