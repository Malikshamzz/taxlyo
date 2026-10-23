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
      'Phase 2 has no rows in 3 loaded source collection(s); absence does not establish zero activity or that a fact is not applicable.',
    );
    expect(result.collections.every((collection) => collection.emptyMeaning === 'unresolved_no_activity_or_missing_record')).toBe(true);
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
