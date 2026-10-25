import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  FEDERAL_W2_2024_RULE_PACKAGE,
  FEDERAL_W2_2025_RULE_PACKAGE,
  FEDERAL_W2_2025_RULES,
  FEDERAL_W2_2026_RULES,
  FEDERAL_W2_2026_RULE_PACKAGE,
  FEDERAL_W2_2024_AUTHORITIES,
  FEDERAL_W2_2025_AUTHORITIES,
  FEDERAL_W2_2026_AUTHORITIES,
  assessFederalW2AccuracySupport,
  calculateFederalW2Accuracy,
  calculateFederalW2Schedule1A2026DraftTipCandidate,
  validateFederalW2AnnualRulePackages,
  validateFederalW2RulePackage,
} from '@/engines/tax/accuracy/federal-w2-accuracy';
import {
  FEDERAL_W2_PHASE2_BASE_SCENARIO_COUNT,
  FEDERAL_W2_PHASE2_BOUNDARY_SCENARIO_COUNT,
  FEDERAL_W2_PHASE2_CROSS_ENGINE_SCENARIO_COUNT,
} from '@/engines/tax/accuracy/federal-w2-scenario-inputs';
import {
  FEDERAL_W2_PHASE2_GOLDEN_LOCKS,
  FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS,
  runFederalW2Phase2GoldenSuite,
  validateFederalW2Phase2GoldenScenarios,
} from '@/engines/tax/accuracy/federal-w2-scenarios';
import { PHASE2_2025_FORM8959_RRTA_SINGLE_GOLDEN } from './fixtures/phase2-2025-rrta-independent-golden-locks';
import { PHASE2_2025_SCHEDULE1A_MAGI_ADDBACK_GOLDEN } from './fixtures/phase2-2025-schedule1a-magi-addback-independent-golden';
import { PHASE2_2026_SCHEDULE1A_DRAFT_TIP_GOLDEN_LOCK } from './fixtures/phase2-2026-schedule1a-draft-tip-independent-golden-lock';
import { PHASE2_2026_SCHEDULE1A_JOINT_TIP_GOLDEN_LOCK } from './fixtures/phase2-2026-schedule1a-joint-tip-independent-golden-lock';
import { PHASE2_SOCIAL_SECURITY_MULTI_EMPLOYER_INDEPENDENT_GOLDENS } from './fixtures/phase2-social-security-multi-employer-independent-golden-locks';
import {
  PHASE2_2024_FORM4952_SCHEDULE_D_INDEPENDENT_GOLDEN,
  PHASE2_2025_FORM4952_SCHEDULE_D_INDEPENDENT_GOLDEN,
  PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN,
} from './fixtures/phase2-form4952-independent-golden-locks';
import {
  calculateFederalForm4952_2024,
  calculateFederalForm4952_2025,
} from '@/engines/tax/accuracy/federal-form-4952';
import { createDeterministicFingerprint } from '@/engines/tax/accuracy/integrity';
import { IRS_2026_TIPPED_OCCUPATION_CODES } from '@/engines/tax/accuracy/treasury-tipped-occupation-codes-2026';
import { assessTaxRulePackageRelease } from '@/engines/tax/accuracy/release-gate';
import { expectRetainedTaxAuthorityMatchesSnapshot } from './helpers/expect-retained-tax-authority';

function scenarioInput(id: string) {
  const scenario = FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS.find((candidate) => candidate.id === id);
  if (!scenario) throw new Error(`Missing Phase 2 fixture ${id}.`);
  return scenario.input;
}

function supportedCalculation(id: string) {
  const calculation = calculateFederalW2Accuracy(scenarioInput(id));
  expect(calculation.status, id).toBe('supported');
  if (calculation.status !== 'supported') {
    throw new Error(`${id} unexpectedly requires review: ${calculation.blockers.join(' | ')}`);
  }
  return calculation;
}

function qualifiedOvertimeW2Input(
  wagesDollars: number,
  filingStatus: 'single' | 'married_separately' = 'single',
) {
  const wagesCents = wagesDollars * 100;
  const overtimeGrossCents = 500_000;
  const recordId = `phase2-overtime-${filingStatus}-${wagesDollars}`;
  return {
    taxYear: 2025,
    filingStatus,
    primaryHasValidEmploymentSsn: true,
    schedule1AMagiAddbacks: {
      puertoRicoExcludedIncomeCents: 0,
      form2555Line45Cents: 0,
      form2555Line50Cents: 0,
      form4563Line15Cents: 0,
    },
    ...(filingStatus === 'married_separately' ? { mfsSpouseItemizes: false } : {}),
    w2Records: [{
      id: recordId,
      employerId: `${recordId}-employer`,
      employmentRelationshipId: `${recordId}-job`,
      recipient: 'primary' as const,
      reportingStatus: 'original' as const,
      box1FederalTaxableWagesCents: wagesCents,
      box2FederalIncomeTaxWithheldCents: 0,
      box3SocialSecurityWagesCents: wagesCents,
      box4SocialSecurityTaxWithheldCents: Math.round(wagesCents * 62 / 1000),
      box5MedicareWagesCents: wagesCents,
      box6MedicareTaxWithheldCents: Math.round(wagesCents * 145 / 10_000),
      box7SocialSecurityTipsCents: 0,
      box14RrtaCompensationCents: 0,
      box14AdditionalMedicareTaxWithheldCents: 0,
      compensationLines: [
        { kind: 'salary' as const, amountCents: wagesCents - overtimeGrossCents },
        {
          kind: 'qualified_overtime_wages' as const,
          amountCents: overtimeGrossCents,
          qualifiedOvertimePremiumCents: overtimeGrossCents,
          supportingStatementAvailable: true,
        },
      ],
    }],
  };
}

function outputSha256(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return createHash('sha256').update(JSON.stringify(value)).digest('hex');
  }
  // Preserve the pre-Form-4137 regression contract. The independent Form
  // 4137 fixture locks its new outputs separately below.
  const legacyOutputs = { ...(value as Record<string, unknown>) };
  delete legacyOutputs.form4137UnreportedTipIncomeCents;
  delete legacyOutputs.form4137MedicareTipsCents;
  delete legacyOutputs.form4137PayrollTaxCents;
  delete legacyOutputs.form8919WagesCents;
  delete legacyOutputs.form8919SocialSecurityTaxCents;
  delete legacyOutputs.form8919MedicareTaxCents;
  delete legacyOutputs.form8919PayrollTaxCents;
  delete legacyOutputs.rrtaCompensationCents;
  delete legacyOutputs.rrtaAdditionalMedicareTaxCents;
  delete legacyOutputs.rrtaAdditionalMedicareTaxWithheldCents;
  return createHash('sha256').update(JSON.stringify(legacyOutputs)).digest('hex');
}

function qssW2Input(taxYear: 2024 | 2025 | 2026, box1WagesCents = 6_000_000) {
  const socialSecurityWagesCents = Math.min(box1WagesCents, taxYear === 2024 ? 16_860_000 : taxYear === 2025 ? 17_610_000 : 18_450_000);
  return {
    taxYear,
    filingStatus: 'qualifying_surviving_spouse' as const,
    primaryHasValidEmploymentSsn: true,
    w2Records: [{
      id: `qss-w2-${taxYear}`,
      employerId: 'qss-employer',
      employmentRelationshipId: 'qss-employment',
      recipient: 'primary' as const,
      reportingStatus: 'original' as const,
      box1FederalTaxableWagesCents: box1WagesCents,
      box2FederalIncomeTaxWithheldCents: 0,
      box3SocialSecurityWagesCents: socialSecurityWagesCents,
      box4SocialSecurityTaxWithheldCents: Math.round(socialSecurityWagesCents * 0.062),
      box5MedicareWagesCents: box1WagesCents,
      box6MedicareTaxWithheldCents: Math.ceil(box1WagesCents * 0.0145),
      box7SocialSecurityTipsCents: 0,
      ...(taxYear === 2026 ? { box12CodeTpTipsCents: 0, box14bTippedOccupationCodes: [] as const } : {}),
      box14RrtaCompensationCents: 0,
      box14AdditionalMedicareTaxWithheldCents: 0,
    }],
  };
}

describe('Phase 2 W-2, compensation, and payroll-tax accuracy', () => {
  it('registers all requested base, generated-boundary, and cross-engine scenarios as immutable fixtures', () => {
    expect(FEDERAL_W2_PHASE2_BASE_SCENARIO_COUNT).toBe(60);
    expect(FEDERAL_W2_PHASE2_BOUNDARY_SCENARIO_COUNT).toBeGreaterThan(0);
    expect(FEDERAL_W2_PHASE2_CROSS_ENGINE_SCENARIO_COUNT).toBe(8);
    expect(FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS).toHaveLength(
      FEDERAL_W2_PHASE2_BASE_SCENARIO_COUNT
        + FEDERAL_W2_PHASE2_BOUNDARY_SCENARIO_COUNT
        + FEDERAL_W2_PHASE2_CROSS_ENGINE_SCENARIO_COUNT,
    );
    expect(Object.isFrozen(FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS)).toBe(true);
    expect(Object.isFrozen(FEDERAL_W2_PHASE2_GOLDEN_SCENARIOS[0]?.input)).toBe(true);
    expect(validateFederalW2RulePackage()).toEqual([]);
    expect(validateFederalW2AnnualRulePackages()).toEqual([]);
    expect(validateFederalW2Phase2GoldenScenarios()).toEqual([]);
    const additionalMedicareRule = FEDERAL_W2_2025_RULES.find(({ id }) => id.endsWith('.additional-medicare'));
    const form4137Rule = FEDERAL_W2_2025_RULES.find(({ id }) => id.endsWith('.form-4137-unreported-tip-tax'));
    const form8919Rule = FEDERAL_W2_2025_RULES.find(({ id }) => id.endsWith('.form-8919-uncollected-wage-tax'));
    expect(additionalMedicareRule?.dependencies).toContain(form8919Rule?.id);
    expect(form8919Rule?.dependencies).toContain(form4137Rule?.id);
    expect(form4137Rule?.dependencies).not.toContain(additionalMedicareRule?.id);
  });

  it('uses separate 2024, 2025, and 2026 annual packages for the same reconciled W-2 facts', () => {
    const calculateForYear = (taxYear: 2024 | 2025 | 2026) => calculateFederalW2Accuracy({
      taxYear,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [{
        id: `annual-${taxYear}`,
        employerId: 'annual-employer',
        employmentRelationshipId: 'annual-employment',
        recipient: 'primary',
        reportingStatus: 'original',
        box1FederalTaxableWagesCents: 10_000_000,
        box2FederalIncomeTaxWithheldCents: 1_000_000,
        box3SocialSecurityWagesCents: 10_000_000,
        box4SocialSecurityTaxWithheldCents: 620_000,
        box5MedicareWagesCents: 10_000_000,
        box6MedicareTaxWithheldCents: 145_000,
        box7SocialSecurityTipsCents: 0,
        ...(taxYear === 2026 ? { box12CodeTpTipsCents: 0, box14bTippedOccupationCodes: [] as const } : {}),
        box14RrtaCompensationCents: 0,
        box14AdditionalMedicareTaxWithheldCents: 0,
      }],
    });

    const result2024 = calculateForYear(2024);
    const result2025 = calculateForYear(2025);
    const result2026 = calculateForYear(2026);

    expect(result2024.status).toBe('supported');
    expect(result2025.status).toBe('supported');
    expect(result2026.status).toBe('needs_review');
    // IRS Tax Table: 2024 $85,400–$85,450 = $13,847; 2025
    // $84,250–$84,300 = $13,455. Positive-taxable 2026 has no final table.
    expect(result2024.outputs.regularIncomeTaxBeforeCreditsCents).toBe(1_384_700);
    expect(result2025.outputs.regularIncomeTaxBeforeCreditsCents).toBe(1_345_500);
    expect(result2026.outputs.regularIncomeTaxBeforeCreditsCents).toBeNull();
    expect(result2024.outputs.employeeSocialSecurityTaxCents).toBe(620_000);
    expect(result2025.outputs.employeeSocialSecurityTaxCents).toBe(620_000);
    expect(result2026.outputs.employeeSocialSecurityTaxCents).toBe(620_000);
    expect(result2026.blockers).toContain('Tax year 2026 remains a planning-year result until final 2026 return instructions and complete year-end W-2 facts are available.');
    expect(result2026.blockers).toContain('The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.');
    expect(result2026.outputs.returnTaxCents).toBeNull();

    expect(FEDERAL_W2_2024_RULE_PACKAGE.taxYear).toBe(2024);
    expect(FEDERAL_W2_2025_RULE_PACKAGE.taxYear).toBe(2025);
    expect(FEDERAL_W2_2026_RULE_PACKAGE.taxYear).toBe(2026);
    expect(FEDERAL_W2_2024_RULE_PACKAGE.version).toBe('2024.8.0');
    expect(FEDERAL_W2_2025_RULE_PACKAGE.version).toBe('2025.15.0');
    expect(FEDERAL_W2_2026_RULE_PACKAGE.version).toBe('2026.8.0');
    expect(FEDERAL_W2_2026_RULES.find(({ id }) => id.endsWith('.social-security-wage-base'))).toMatchObject({
      version: '2026.2.0',
      authorityIds: ['irs.w2-w3-instructions.2026'],
    });
    expect(FEDERAL_W2_2026_RULES.find(({ id }) => id.endsWith('.social-security-multiple-employer-credit'))).toMatchObject({
      version: '2026.2.0',
      authorityIds: ['irs.w2-w3-instructions.2026'],
    });
    expect(FEDERAL_W2_2026_RULES.some(({ id }) => id.endsWith('.form-1040-line16-tax-computation'))).toBe(false);
    const line16Rule = FEDERAL_W2_2025_RULES.find(({ id }) => id.endsWith('.form-1040-line16-tax-computation'));
    expect(line16Rule).toMatchObject({
      authorityIds: ['irs.form-1040-instructions.2025'],
      dependencies: ['federal.2025.w2.standard-deduction-and-rate-table'],
      implementation: { formulaId: 'form1040-source-tax-table-under-100k-worksheet-otherwise-v2' },
    });
    expect(FEDERAL_W2_2026_RULES.some(({ id }) => id.endsWith('.form-1040-qualified-dividends-capital-gain-tax-worksheet'))).toBe(false);
    expect(FEDERAL_W2_2025_RULES.find(({ id }) => id.endsWith('.form-1040-qualified-dividends-capital-gain-tax-worksheet'))).toMatchObject({
      authorityIds: ['irs.form-1040-instructions.2025', 'irs.schedule-d-instructions.2025'],
      dependencies: ['federal.2025.w2.form-1040-line16-tax-computation'],
      implementation: { formulaId: 'form1040-qualified-dividends-capital-gain-tax-worksheet-v2' },
    });
    expect(FEDERAL_W2_2025_RULES.find(({ id }) => id.endsWith('.schedule-d-tax-worksheet'))).toMatchObject({
      authorityIds: ['irs.schedule-d-instructions.2025', 'irs.form-1040-instructions.2025', 'irs.form.4952.investment-interest.2025'],
      dependencies: [
        'federal.2025.w2.form-1040-line16-tax-computation',
        'federal.2025.w2.form-4952-schedule-d-integration',
      ],
      implementation: { formulaId: 'schedule-d-tax-worksheet-lines-1-through-47-form-4952-v2' },
    });
  });

  it('locks the 2025 W-2 income-withholding versus FICA boundary against retained IRS sources', () => {
    for (const authorityId of ['irs.w2-w3-instructions.2025', 'irs.form-1040-instructions.2025']) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const result = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'married_separately',
      primaryHasValidEmploymentSsn: true,
      mfsSpouseItemizes: false,
      w2Records: [{
        id: 'phase2-source-golden-w2',
        employerId: 'phase2-source-golden-employer',
        employmentRelationshipId: 'phase2-source-golden-job',
        recipient: 'primary',
        reportingStatus: 'original',
        box1FederalTaxableWagesCents: 1_575_000,
        box2FederalIncomeTaxWithheldCents: 100_000,
        box3SocialSecurityWagesCents: 1_575_000,
        box4SocialSecurityTaxWithheldCents: 97_650,
        box5MedicareWagesCents: 1_575_000,
        box6MedicareTaxWithheldCents: 22_838,
        box7SocialSecurityTipsCents: 0,
        box14RrtaCompensationCents: 0,
        box14AdditionalMedicareTaxWithheldCents: 0,
      }],
    });

    expect(result.status).toBe('supported');
    expect(result.blockers).toEqual([]);
    expect(result.outputs).toMatchObject({
      federalTaxableWagesCents: 1_575_000,
      federalIncomeTaxWithheldCents: 100_000,
      socialSecurityTaxWithheldCents: 97_650,
      medicareTaxWithheldCents: 22_838,
      standardOrItemizedDeductionCents: 1_575_000,
      adjustedGrossIncomeCents: 1_575_000,
      taxableIncomeCents: 0,
      regularIncomeTaxBeforeCreditsCents: 0,
      federalIncomeTaxAfterCreditsCents: 0,
      returnTaxCents: 0,
      totalPaymentsCents: 100_000,
      balanceDueCents: 0,
      refundCents: 100_000,
    });
  });

  it('locks excess Social Security withholding per recipient and exact tax year for 2024–2026', () => {
    const authoritiesByTaxYear = new Map([
      [2024, FEDERAL_W2_2024_AUTHORITIES],
      [2025, FEDERAL_W2_2025_AUTHORITIES],
      [2026, FEDERAL_W2_2026_AUTHORITIES],
    ] as const);

    expect(PHASE2_SOCIAL_SECURITY_MULTI_EMPLOYER_INDEPENDENT_GOLDENS.map(({ taxYear }) => taxYear))
      .toEqual([2024, 2025, 2026]);

    for (const golden of PHASE2_SOCIAL_SECURITY_MULTI_EMPLOYER_INDEPENDENT_GOLDENS) {
      const { inputFingerprint, goldenFingerprint, ...fixtureContent } = golden;
      expect(createDeterministicFingerprint(golden.input), golden.id).toBe(inputFingerprint);
      expect(createDeterministicFingerprint(fixtureContent), golden.id).toBe(goldenFingerprint);

      for (const source of golden.sourceAuthorities) {
        const authority = authoritiesByTaxYear.get(golden.taxYear)?.find(({ id }) => id === source.id);
        expect(authority, `${golden.id}: missing exact-year authority ${source.id}`).toBeDefined();
        expect(authority?.contentSha256, `${golden.id}: source digest drifted`).toBe(source.sha256);
        expect(authority?.immutableSnapshotRef, `${golden.id}: snapshot ref drifted`).toBe(source.immutableSnapshotRef);
        expectRetainedTaxAuthorityMatchesSnapshot({
          id: source.id,
          sourceEvidenceStatus: authority?.sourceEvidenceStatus,
          contentSha256: authority?.contentSha256,
          immutableSnapshotRef: authority?.immutableSnapshotRef,
        });
      }

      const result = calculateFederalW2Accuracy(golden.input);
      if (golden.taxYear === 2026) {
        expect(result.status, golden.id).toBe('needs_review');
        expect(result.blockers, golden.id).toContain(
          'Tax year 2026 remains a planning-year result until final 2026 return instructions and complete year-end W-2 facts are available.',
        );
      } else {
        expect(result.status, golden.id).toBe('supported');
        expect(result.blockers, golden.id).toEqual([]);
      }
      expect(result.outputs, golden.id).toMatchObject(golden.expected);
    }
  });

  it('applies QSS-specific filing-status rules without aliasing all provisions to joint treatment', () => {
    const qssByYear = ([2024, 2025, 2026] as const).map((taxYear) =>
      calculateFederalW2Accuracy(qssW2Input(taxYear)),
    );
    expect(qssByYear.map((result) => result.outputs.standardOrItemizedDeductionCents)).toEqual([
      2_920_000,
      3_150_000,
      3_220_000,
    ]);
    // The IRS Tax Table uses the MFJ/QSS column: 2024 $3,235 and 2025
    // $2,946. Positive-taxable 2026 remains uncalculated pending final forms.
    expect(qssByYear.map((result) => result.outputs.regularIncomeTaxBeforeCreditsCents)).toEqual([
      323_500,
      294_600,
      null,
    ]);
    expect(qssByYear.map((result) => result.status)).toEqual(['supported', 'supported', 'needs_review']);
    expect(qssByYear[0]?.trace?.authorityIds).toEqual(expect.arrayContaining([
      'irs.form-1040-instructions.2024',
      'irs.form-8959-instructions.2024',
      'irs.form-8960-instructions.2024',
      'irs.pub-596.2024',
    ]));
    expect(qssByYear[1]?.trace?.authorityIds).toEqual(expect.arrayContaining([
      'irs.form-1040-instructions.2025',
      'irs.form-8959-instructions.2025',
      'irs.form-8960-instructions.2025',
      'irs.pub-596.2025',
    ]));

    const qssPayrollAndNiit = calculateFederalW2Accuracy({
      ...qssW2Input(2025, 23_000_000),
      longTermCapitalGainCents: 10_000_000,
      netInvestmentIncomeCents: 10_000_000,
    });
    expect(qssPayrollAndNiit.status).toBe('needs_review');
    expect(qssPayrollAndNiit.outputs.regularIncomeTaxBeforeCreditsCents).toBeNull();
    expect(qssPayrollAndNiit.outputs.returnTaxCents).toBeNull();
    expect(qssPayrollAndNiit.blockers.some((reason) => reason.includes('explicit Form 1040 line 3a/7a and Schedule D line 15/16/18/19 facts'))).toBe(true);
    expect(qssPayrollAndNiit.outputs.additionalMedicareWagesCents).toBe(3_000_000);
    expect(qssPayrollAndNiit.outputs.additionalMedicareTaxCents).toBe(27_000);
    expect(qssPayrollAndNiit.outputs.netInvestmentIncomeTaxCents).toBe(304_000);

    const qssCtc = calculateFederalW2Accuracy({
      ...qssW2Input(2025, 20_000_100),
      creditFacts: { ctcEligibilityVerified: true, qualifyingChildrenForCtc: 1 },
    });
    expect(qssCtc.outputs.adjustedGrossIncomeCents).toBe(20_000_100);
    expect(qssCtc.outputs.childTaxCreditCents).toBe(215_000);
  });

  it('calculates preferential-income line 16 from the retained 2025 IRS worksheet and exact line facts', () => {
    const scheduleDAuthority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === 'irs.schedule-d-instructions.2025');
    expect(scheduleDAuthority).toBeDefined();
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: 'irs.schedule-d-instructions.2025',
      sourceEvidenceStatus: scheduleDAuthority!.sourceEvidenceStatus,
      contentSha256: scheduleDAuthority!.contentSha256,
      immutableSnapshotRef: scheduleDAuthority!.immutableSnapshotRef,
    });
    const expected = [
      { id: 'FED-W2-020', line16Cents: 1_715_500, line5Cents: 9_425_000, line18Cents: 150_000, line22Cents: 1_565_500, line24Cents: 1_786_700 },
      { id: 'W2-X-002', line16Cents: 4_992_300, line5Cents: 20_425_000, line18Cents: 750_000, line22Cents: 4_242_300, line24Cents: 5_853_475 },
      { id: 'W2-X-007', line16Cents: 6_963_400, line5Cents: 31_850_000, line18Cents: 750_000, line22Cents: 6_213_400, line24Cents: 7_413_400 },
    ] as const;

    for (const expectedCase of expected) {
      const result = calculateFederalW2Accuracy(scenarioInput(expectedCase.id));
      expect(result.status, expectedCase.id).toBe('supported');
      expect(result.outputs.regularIncomeTaxBeforeCreditsCents, expectedCase.id).toBe(expectedCase.line16Cents);
      expect(result.outputs.returnTaxCents, expectedCase.id).not.toBeNull();
      const worksheet = result.worksheets.find((candidate) => candidate.form.startsWith('Qualified Dividends and Capital Gain Tax Worksheet'));
      expect(worksheet, expectedCase.id).toMatchObject({
        taxYear: 2025,
        status: 'calculated',
        authorityIds: ['irs.form-1040-instructions.2025', 'irs.schedule-d-instructions.2025'],
      });
      expect(worksheet?.lines).toEqual(expect.arrayContaining([
        { line: '5', amountCents: expectedCase.line5Cents },
        { line: '18', amountCents: expectedCase.line18Cents },
        { line: '22', amountCents: expectedCase.line22Cents },
        { line: '24', amountCents: expectedCase.line24Cents },
        { line: '25', amountCents: expectedCase.line16Cents },
      ]));
      expect(result.trace?.intermediateValues).toEqual(expect.arrayContaining([
        { key: 'form1040QdcgWorksheetLine25', label: 'Form 1040 Qualified Dividends and Capital Gain Tax Worksheet line 25', amountCents: expectedCase.line16Cents },
      ]));
    }
  });

  it('keeps line 16 blocked when the explicit preferential-income worksheet facts are missing', () => {
    const result = calculateFederalW2Accuracy({
      ...scenarioInput('W2-X-002'),
      preferentialIncomeWorksheetFacts: undefined,
    });
    expect(result.status).toBe('needs_review');
    expect(result.outputs.regularIncomeTaxBeforeCreditsCents).toBeNull();
    expect(result.outputs.returnTaxCents).toBeNull();
    expect(result.blockers.some((reason) => reason.includes('explicit Form 1040 line 3a/7a and Schedule D line 15/16/18/19 facts'))).toBe(true);
  });

  it('uses the year-specific 2024 QSS worksheet thresholds and preserves the 0% capital-gain band', () => {
    const form1040Authority = FEDERAL_W2_2024_AUTHORITIES.find(({ id }) => id === 'irs.form-1040-instructions.2024');
    expect(form1040Authority).toBeDefined();
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: 'irs.form-1040-instructions.2024',
      sourceEvidenceStatus: form1040Authority!.sourceEvidenceStatus,
      contentSha256: form1040Authority!.contentSha256,
      immutableSnapshotRef: form1040Authority!.immutableSnapshotRef,
    });
    const scheduleDAuthority = FEDERAL_W2_2024_AUTHORITIES.find(({ id }) => id === 'irs.schedule-d-instructions.2024');
    expect(scheduleDAuthority).toBeDefined();
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: 'irs.schedule-d-instructions.2024',
      sourceEvidenceStatus: scheduleDAuthority!.sourceEvidenceStatus,
      contentSha256: scheduleDAuthority!.contentSha256,
      immutableSnapshotRef: scheduleDAuthority!.immutableSnapshotRef,
    });
    const result = calculateFederalW2Accuracy({
      ...qssW2Input(2024, 7_000_000),
      qualifiedDividendCents: 1_000_000,
      preferentialIncomeWorksheetFacts: { scheduleDFiled: false, line16TaxMethod: 'regular', form4952Filed: false, form1040Line7aCents: 0 },
    });
    expect(result.status).toBe('supported');
    const worksheet = result.worksheets.find((candidate) => candidate.form.startsWith('Qualified Dividends and Capital Gain Tax Worksheet'));
    expect(worksheet).toMatchObject({
      taxYear: 2024,
      authorityIds: ['irs.form-1040-instructions.2024'],
    });
    expect(worksheet?.lines).toEqual(expect.arrayContaining([
      { line: '6', amountCents: 9_405_000 },
      { line: '9', amountCents: 1_000_000 },
      { line: '13', amountCents: 58_375_000 },
      { line: '17', amountCents: 0 },
      { line: '18', amountCents: 0 },
    ]));
  });

  it('applies the 20% qualified-dividend worksheet band above the year-specific 15% threshold', () => {
    const result = calculateFederalW2Accuracy({
      ...scenarioInput('W2-X-002'),
      longTermCapitalGainCents: 40_000_000,
      netInvestmentIncomeCents: 40_000_000,
      preferentialIncomeWorksheetFacts: {
        scheduleDFiled: true,
        line16TaxMethod: 'regular',
        form4952Filed: false,
        scheduleDLine15Cents: 40_000_000,
        scheduleDLine16Cents: 40_000_000,
        scheduleDLine18Cents: 0,
        scheduleDLine19Cents: 0,
      },
    });
    expect(result.status).toBe('supported');
    const worksheet = result.worksheets.find((candidate) => candidate.form.startsWith('Qualified Dividends and Capital Gain Tax Worksheet'));
    expect(worksheet?.lines).toEqual(expect.arrayContaining([
      { line: '13', amountCents: 53_340_000 },
      { line: '16', amountCents: 32_915_000 },
      { line: '17', amountCents: 32_915_000 },
      { line: '18', amountCents: 4_937_250 },
      { line: '20', amountCents: 7_085_000 },
      { line: '21', amountCents: 1_417_000 },
    ]));
  });

  it('calculates Schedule D lines 18 and 19 through all supported Schedule D Tax Worksheet branches', () => {
    const result = calculateFederalW2Accuracy({
      ...scenarioInput('W2-X-002'),
      preferentialIncomeWorksheetFacts: {
        scheduleDFiled: true,
        line16TaxMethod: 'regular',
        form4952Filed: false,
        scheduleDLine15Cents: 5_000_000,
        scheduleDLine16Cents: 5_000_000,
        scheduleDLine18Cents: 1_000_000,
        scheduleDLine19Cents: 500_000,
      },
    });
    expect(result.status).toBe('supported');
    expect(result.outputs.regularIncomeTaxBeforeCreditsCents).toBe(5_172_300);
    const worksheet = result.worksheets.find((candidate) => candidate.form === 'Schedule D Tax Worksheet (Form 1040 line 16)');
    expect(worksheet).toMatchObject({
      taxYear: 2025,
      authorityIds: ['irs.schedule-d-instructions.2025', 'irs.form-1040-instructions.2025'],
      skippedLines: [],
    });
    expect(worksheet?.lines).toEqual(expect.arrayContaining([
      { line: '1', amountCents: 25_425_000 },
      { line: '9', amountCents: 5_000_000 },
      { line: '11', amountCents: 1_500_000 },
      { line: '31', amountCents: 525_000 },
      { line: '35', amountCents: 500_000 },
      { line: '39', amountCents: 500_000 },
      { line: '40', amountCents: 125_000 },
      { line: '41', amountCents: 24_425_000 },
      { line: '42', amountCents: 1_000_000 },
      { line: '43', amountCents: 280_000 },
      { line: '44', amountCents: 4_242_300 },
      { line: '45', amountCents: 5_172_300 },
      { line: '46', amountCents: 5_853_475 },
      { line: '47', amountCents: 5_172_300 },
    ]));
    expect(result.trace?.intermediateValues).toEqual(expect.arrayContaining([
      { key: 'form1040ScheduleDTaxWorksheetLine47', label: 'Schedule D Tax Worksheet line 47', amountCents: 5_172_300 },
    ]));
  });

  it('locks 2025 Form 4952 lines and the Schedule D Tax Worksheet interaction to independent IRS amounts', () => {
    const golden = PHASE2_2025_FORM4952_SCHEDULE_D_INDEPENDENT_GOLDEN;
    expect(createDeterministicFingerprint(golden.input)).toBe(golden.inputFingerprint);
    for (const authorityId of golden.sourceAuthorities.map(({ id }) => id)) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      const source = golden.sourceAuthorities.find(({ id }) => id === authorityId)!;
      expect(authority!.contentSha256).toBe(source.sha256);
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const result = calculateFederalW2Accuracy(golden.input);
    expect(result.status).toBe('needs_review');
    expect(result.blockers).toContain(
      'Form 4952 reported subtotals are replayed for research only; investment-interest eligibility, source completeness, and election validity remain unverified.',
    );
    expect(result.outputs).toMatchObject({
      taxableIncomeCents: golden.expectedTaxableIncomeCents,
      regularIncomeTaxBeforeCreditsCents: golden.expectedLine16TaxCents,
      standardOrItemizedDeductionCents: 1_575_000,
    });

    const form4952 = result.worksheets.find((candidate) => candidate.form === 'Form 4952');
    expect(form4952).toMatchObject({
      taxYear: 2025,
      authorityIds: ['irs.form.4952.investment-interest.2025'],
      limitations: expect.arrayContaining([
        expect.stringContaining('does not determine debt-proceeds allocation'),
      ]),
    });
    expect(form4952?.lines).toEqual(PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.expectedLines);

    const scheduleD = result.worksheets.find((candidate) => candidate.form === 'Schedule D Tax Worksheet (Form 1040 line 16)');
    expect(scheduleD).toMatchObject({
      taxYear: 2025,
      authorityIds: ['irs.schedule-d-instructions.2025', 'irs.form-1040-instructions.2025', 'irs.form.4952.investment-interest.2025'],
      skippedLines: expect.arrayContaining([
        expect.objectContaining({ line: '35-40' }),
        expect.objectContaining({ line: '41-43' }),
      ]),
    });
    expect(scheduleD?.lines).toEqual(golden.expectedScheduleDLines);
    expect(scheduleD?.skippedLines.map(({ line }) => line)).toEqual(golden.expectedSkippedLines);

    const defaultScheduleDLine4 = calculateFederalForm4952_2025({
      ...golden.input.form4952Facts!,
      scheduleDTaxWorksheetLine4eElectionCents: undefined,
    });
    expect(defaultScheduleDLine4.calculation?.scheduleDTaxWorksheetLine4Cents).toBe(2_000_000);
  });

  it('rejects malformed and out-of-range Form 4952 line facts instead of coercing them', () => {
    const input = PHASE2_2025_FORM4952_SCHEDULE_D_INDEPENDENT_GOLDEN.input.form4952Facts!;
    const invalidCases = [
      { input: { ...input, taxYear: 2024 } as never, status: 'unsupported', blocker: 'supports tax year 2025 only' },
      { input: { ...input, investmentInterestExpensePaidCents: -1 }, status: 'invalid_input', blocker: 'safe non-negative integer-cent amounts' },
      { input: { ...input, investmentInterestExpensePaidCents: 1.5 }, status: 'invalid_input', blocker: 'safe non-negative integer-cent amounts' },
      { input: { ...input, investmentInterestExpensePaidCents: Number.MAX_SAFE_INTEGER + 1 }, status: 'invalid_input', blocker: 'safe non-negative integer-cent amounts' },
      { input: { ...input, qualifiedDividendsIncludedCents: 1_100_001 }, status: 'invalid_input', blocker: 'line 4b cannot exceed line 4a' },
      { input: { ...input, electedInvestmentIncomeCents: 2_100_001 }, status: 'invalid_input', blocker: 'line 4g cannot exceed the sum of lines 4b and 4e' },
      { input: { ...input, scheduleDTaxWorksheetLine4eElectionCents: 99_999 }, status: 'invalid_input', blocker: 'dotted-line amount must be within' },
      { input: { ...input, scheduleDTaxWorksheetLine4eElectionCents: 200_001 }, status: 'invalid_input', blocker: 'dotted-line amount must be within' },
      {
        input: { ...input, investmentInterestExpensePaidCents: Number.MAX_SAFE_INTEGER, priorYearDisallowedInterestExpenseCents: 1 },
        status: 'invalid_input',
        blocker: 'exceeds the safe integer-cent range',
      },
    ];

    for (const invalidCase of invalidCases) {
      const result = calculateFederalForm4952_2025(invalidCase.input);
      expect(result.status).toBe(invalidCase.status);
      expect(result.calculation).toBeNull();
      expect(result.blockers.join(' | ')).toContain(invalidCase.blocker);
    }
  });

  it('replays 2024 Form 4952 and the Schedule D Tax Worksheet against independent source locks', () => {
    const golden = PHASE2_2024_FORM4952_SCHEDULE_D_INDEPENDENT_GOLDEN;
    expect(createDeterministicFingerprint(golden.input)).toBe(golden.inputFingerprint);
    for (const source of golden.sourceAuthorities) {
      const authority = FEDERAL_W2_2024_AUTHORITIES.find(({ id }) => id === source.id);
      expect(authority, source.id).toBeDefined();
      expect(authority!.contentSha256).toBe(source.sha256);
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: source.id,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const form4952Result = calculateFederalForm4952_2024(golden.input.form4952Facts!);
    expect(form4952Result.status).toBe('calculated');
    expect(form4952Result.calculation).toMatchObject({
      taxYear: 2024,
      authorityIds: ['irs.form.4952.investment-interest.2024'],
      scheduleDTaxWorksheetLine3Cents: 200_000,
      scheduleDTaxWorksheetLine4Cents: 100_000,
    });
    expect(form4952Result.calculation?.lines).toEqual(golden.expectedForm4952Lines);

    const result = calculateFederalW2Accuracy(golden.input);
    expect(result.status).toBe('needs_review');
    expect(result.outputs).toMatchObject({
      taxableIncomeCents: golden.expectedTaxableIncomeCents,
      regularIncomeTaxBeforeCreditsCents: golden.expectedLine16TaxCents,
      standardOrItemizedDeductionCents: 1_460_000,
    });
    expect(FEDERAL_W2_2024_RULE_PACKAGE).toMatchObject({
      version: '2024.8.0',
      status: 'in_review',
      ruleIds: expect.arrayContaining([
        'federal.2024.w2.form-4952-schedule-d-integration',
        'federal.2024.w2.schedule-d-tax-worksheet',
      ]),
    });

    const form4952 = result.worksheets.find((candidate) => candidate.form === 'Form 4952');
    expect(form4952).toMatchObject({
      taxYear: 2024,
      authorityIds: ['irs.form.4952.investment-interest.2024'],
      limitations: expect.arrayContaining([
        expect.stringContaining('research-only'),
        expect.stringContaining('carryforward to tax year 2025'),
      ]),
    });
    expect(form4952?.lines).toEqual(golden.expectedForm4952Lines);

    const scheduleD = result.worksheets.find((candidate) => candidate.form === 'Schedule D Tax Worksheet (Form 1040 line 16)');
    expect(scheduleD).toMatchObject({
      taxYear: 2024,
      authorityIds: ['irs.schedule-d-instructions.2024', 'irs.form-1040-instructions.2024', 'irs.form.4952.investment-interest.2024'],
      skippedLines: expect.arrayContaining([
        expect.objectContaining({ line: '35-40' }),
        expect.objectContaining({ line: '41-43' }),
      ]),
    });
    expect(scheduleD?.lines).toEqual(golden.expectedScheduleDLines);
    expect(scheduleD?.skippedLines.map(({ line }) => line)).toEqual(golden.expectedSkippedLines);

    const mismatchedTaxYear = calculateFederalW2Accuracy({
      ...golden.input,
      form4952Facts: PHASE5_2025_FORM4952_INDEPENDENT_GOLDEN.input,
    });
    expect(mismatchedTaxYear.status).toBe('needs_review');
    expect(mismatchedTaxYear.blockers).toContain('Form 4952 tax year must match the W-2 calculation tax year.');
    expect(mismatchedTaxYear.worksheets.some((candidate) => candidate.form === 'Form 4952')).toBe(false);
  });

  it('fails closed when Form 4952 line facts are missing and for special Form 1040 line 16 methods', () => {
    const baseFacts = {
      scheduleDFiled: true as const,
      line16TaxMethod: 'regular' as const,
      form4952Filed: false,
      scheduleDLine15Cents: 5_000_000,
      scheduleDLine16Cents: 5_000_000,
      scheduleDLine18Cents: 1_000_000,
      scheduleDLine19Cents: 500_000,
    };
    const form4952 = calculateFederalW2Accuracy({
      ...scenarioInput('W2-X-002'),
      preferentialIncomeWorksheetFacts: { ...baseFacts, form4952Filed: true },
    });
    const specialMethod = calculateFederalW2Accuracy({
      ...scenarioInput('W2-X-002'),
      preferentialIncomeWorksheetFacts: { ...baseFacts, line16TaxMethod: 'form2555' },
    });
    expect(form4952.status).toBe('needs_review');
    expect(form4952.blockers.some((reason) => reason.includes('Form 4952'))).toBe(true);
    expect(form4952.outputs.regularIncomeTaxBeforeCreditsCents).toBeNull();
    expect(specialMethod.status).toBe('needs_review');
    expect(specialMethod.blockers.some((reason) => reason.includes('regular tax worksheet path'))).toBe(true);
  });

  it('uses the 2024 Schedule D Tax Worksheet and year-specific capital-gain thresholds', () => {
    const result = calculateFederalW2Accuracy({
      ...qssW2Input(2024, 6_000_000),
      longTermCapitalGainCents: 1_000_000,
      preferentialIncomeWorksheetFacts: {
        scheduleDFiled: true,
        line16TaxMethod: 'regular',
        form4952Filed: false,
        scheduleDLine15Cents: 1_000_000,
        scheduleDLine16Cents: 1_000_000,
        scheduleDLine18Cents: 100_000,
        scheduleDLine19Cents: 0,
      },
    });
    expect(result.status).toBe('supported');
    const worksheet = result.worksheets.find((candidate) => candidate.form === 'Schedule D Tax Worksheet (Form 1040 line 16)');
    expect(worksheet).toMatchObject({
      taxYear: 2024,
      authorityIds: ['irs.schedule-d-instructions.2024', 'irs.form-1040-instructions.2024'],
      skippedLines: [{ line: '23-43', reason: 'Schedule D Tax Worksheet lines 23 through 43 are skipped because line 1 equals line 16.' }],
    });
    expect(worksheet?.lines).toEqual(expect.arrayContaining([
      { line: '15', amountCents: 9_405_000 },
      { line: '16', amountCents: 4_080_000 },
      { line: '22', amountCents: 900_000 },
      { line: '44', amountCents: 335_500 },
      { line: '47', amountCents: 335_500 },
    ]));
  });

  it('replays every Phase 2 golden scenario with all rule and authority trace requirements', () => {
    const suite = runFederalW2Phase2GoldenSuite();

    expect(suite.status).toBe('passed');
    expect(suite.total).toBe(104);
    expect(suite.passed).toBe(104);
    expect(suite.failed).toBe(0);
    expect(suite.unsupported).toBe(0);

    for (const result of suite.results) {
      expect(result.status, result.scenarioId).toBe('passed');
      expect(result.actual?.trace?.intermediateValues).toEqual(expect.arrayContaining([
        expect.objectContaining({ key: 'federalTaxableWages' }),
        expect.objectContaining({ key: 'socialSecurityWages' }),
        expect.objectContaining({ key: 'medicareWages' }),
        expect.objectContaining({ key: 'additionalMedicareWages' }),
        expect.objectContaining({ key: 'qualifiedTipDeduction' }),
        expect.objectContaining({ key: 'qualifiedOvertimeDeduction' }),
        expect.objectContaining({ key: 'adjustedGrossIncome' }),
        expect.objectContaining({ key: 'returnTax' }),
        expect.objectContaining({ key: 'totalPayments' }),
      ]));

      const golden = FEDERAL_W2_PHASE2_GOLDEN_LOCKS[result.scenarioId];
      expect(golden, result.scenarioId).toBeDefined();
      expect(outputSha256(result.actual?.outputs), result.scenarioId).toBe(golden?.output);
    }
  });

  it('locks the 2025 qualified-overtime Schedule 1-A lines to retained IRS sources and independent amounts', () => {
    for (const authorityId of ['irs.schedule-1-a.additional-deductions.2025', 'irs.notice.2025-69']) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const overtimeRule = FEDERAL_W2_2025_RULES.find(({ id }) => id === 'federal.2025.w2.qualified-overtime-deduction');
    expect(FEDERAL_W2_2025_RULE_PACKAGE).toMatchObject({ version: '2025.15.0', status: 'in_review' });
    expect(overtimeRule).toMatchObject({
      version: '2025.4.0',
      authorityIds: ['irs.schedule-1-a.additional-deductions.2025', 'irs.notice.2025-69'],
      implementation: { formulaId: 'schedule-1a-qualified-overtime-v4-complete-part-i-magi' },
    });

    const calculation = supportedCalculation('FED-W2-054');
    expect(calculation.outputs.qualifiedOvertimeDeductionCents).toBe(850_000);
    expect(calculation.worksheets).toHaveLength(3);
    expect(calculation.worksheets[0]).toMatchObject({
      form: 'Schedule 1-A (Form 1040)',
      part: 'III',
      taxYear: 2025,
      scope: 'w2-qualified-overtime-slice',
      status: 'calculated',
      authorityIds: ['irs.schedule-1-a.additional-deductions.2025', 'irs.notice.2025-69'],
      lines: [
        { line: '14a', amountCents: 1_500_000 },
        { line: '14b', amountCents: 0 },
        { line: '14c', amountCents: 1_500_000 },
        { line: '15', amountCents: 1_250_000 },
        { line: '16', amountCents: 19_000_000 },
        { line: '17', amountCents: 15_000_000 },
        { line: '18', amountCents: 4_000_000 },
        { line: '19', wholeThousands: 40 },
        { line: '20', amountCents: 400_000 },
        { line: '21', amountCents: 850_000 },
      ],
      limitations: expect.arrayContaining([
        expect.stringContaining('only qualified overtime represented by the supplied Form W-2 records'),
        expect.stringContaining('does not reconcile qualified overtime reported on Form 1099-NEC or Form 1099-MISC'),
      ]),
    });
  });

  it('drops fractional thousands for Schedule 1-A line 19 and blocks the married-filing-separately deduction', () => {
    const belowOneThousand = calculateFederalW2Accuracy(qualifiedOvertimeW2Input(150_999));
    const atOneThousand = calculateFederalW2Accuracy(qualifiedOvertimeW2Input(151_000));
    expect(belowOneThousand.status).toBe('supported');
    expect(belowOneThousand.outputs.qualifiedOvertimeDeductionCents).toBe(500_000);
    expect(belowOneThousand.worksheets[0]?.lines).toContainEqual({ line: '18', amountCents: 99_900 });
    expect(belowOneThousand.worksheets[0]?.lines).toContainEqual({ line: '19', wholeThousands: 0 });
    expect(belowOneThousand.worksheets[0]?.lines).toContainEqual({ line: '20', amountCents: 0 });
    expect(atOneThousand.status).toBe('supported');
    expect(atOneThousand.outputs.qualifiedOvertimeDeductionCents).toBe(490_000);
    expect(atOneThousand.worksheets[0]?.lines).toContainEqual({ line: '19', wholeThousands: 1 });
    expect(atOneThousand.worksheets[0]?.lines).toContainEqual({ line: '20', amountCents: 10_000 });

    const marriedFilingSeparately = calculateFederalW2Accuracy(qualifiedOvertimeW2Input(151_000, 'married_separately'));
    expect(marriedFilingSeparately.status).toBe('supported');
    expect(marriedFilingSeparately.outputs.qualifiedOvertimeDeductionCents).toBe(0);
    expect(marriedFilingSeparately.worksheets[0]).toMatchObject({
      status: 'ineligible',
      lines: [],
      reason: expect.stringContaining('married filing separately'),
    });
  });

  it('locks the 2025 qualified-tip Schedule 1-A Part II W-2 slice to static form lines', () => {
    for (const authorityId of [
      'irs.schedule-1-a.additional-deductions.2025',
      'irs.notice.2025-69',
      'irs.form-4137.2025',
      'irs.form-1040-instructions.2025',
      'irs.treasury-reg.1.224-1.final.2026',
    ]) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const tipsRule = FEDERAL_W2_2025_RULES.find(({ id }) => id === 'federal.2025.w2.qualified-tips-deduction');
    expect(FEDERAL_W2_2025_RULE_PACKAGE).toMatchObject({ version: '2025.15.0', status: 'in_review' });
    expect(tipsRule).toMatchObject({
      version: '2025.8.0',
      authorityIds: [
        'irs.schedule-1-a.additional-deductions.2025',
        'irs.notice.2025-69',
        'irs.form-4137.2025',
        'irs.form-1040-instructions.2025',
        'irs.treasury-reg.1.224-1.final.2026',
      ],
      implementation: { formulaId: 'schedule-1a-qualified-tips-v6-complete-part-i-magi' },
    });

    const calculation = supportedCalculation('FED-W2-047');
    expect(calculation.outputs.qualifiedTipDeductionCents).toBe(1_000_000);
    const schedule1ATips = calculation.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && 'part' in worksheet && worksheet.part === 'II',
    );
    expect(schedule1ATips).toMatchObject({
      form: 'Schedule 1-A (Form 1040)',
      part: 'II',
      taxYear: 2025,
      scope: 'w2-and-form4137-qualified-tips-slice',
      status: 'calculated',
      authorityIds: [
        'irs.schedule-1-a.additional-deductions.2025',
        'irs.notice.2025-69',
        'irs.form-4137.2025',
        'irs.form-1040-instructions.2025',
        'irs.treasury-reg.1.224-1.final.2026',
      ],
      lines: [
        { line: '4a', amountCents: 1_000_000 },
        { line: '4b', amountCents: 0 },
        { line: '4c', amountCents: 1_000_000 },
        { line: '5', amountCents: 0 },
        { line: '6', amountCents: 1_000_000 },
        { line: '7', amountCents: 1_000_000 },
        { line: '8', amountCents: 7_000_000 },
        { line: '9', amountCents: 15_000_000 },
        { line: '10', amountCents: 0 },
        { line: '11', wholeThousands: 0 },
        { line: '12', amountCents: 0 },
        { line: '13', amountCents: 1_000_000 },
      ],
      limitations: expect.arrayContaining([
        expect.stringContaining('Form W-2 compensation ledger and employer-specific Form 4137 facts only'),
        expect.stringContaining('Forms 1099-NEC, 1099-MISC, or 1099-K'),
      ]),
    });
  });

  it('derives 2025 Schedule 1-A MAGI from Part I addbacks and blocks incomplete or unreconciled returns', () => {
    const { fixtureFingerprint, ...fingerprintBody } = PHASE2_2025_SCHEDULE1A_MAGI_ADDBACK_GOLDEN;
    expect(createDeterministicFingerprint(fingerprintBody)).toBe(fixtureFingerprint);

    const golden = PHASE2_2025_SCHEDULE1A_MAGI_ADDBACK_GOLDEN;
    for (const source of golden.sourceAuthorities) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === source.id);
      expect(authority, source.id).toBeDefined();
      expect(authority).toMatchObject({
        contentSha256: source.sha256,
        immutableSnapshotRef: source.immutableSnapshotRef,
      });
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: source.id,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const calculation = calculateFederalW2Accuracy(golden.input);
    expect(calculation.status).toBe(golden.expected.status);
    expect(calculation.outputs).toMatchObject({
      returnTaxCents: golden.expected.returnTaxCents,
      refundCents: golden.expected.refundCents,
      balanceDueCents: golden.expected.balanceDueCents,
    });
    const schedule1ATips = calculation.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && 'part' in worksheet && worksheet.part === 'II',
    );
    expect(schedule1ATips).toMatchObject({
      status: golden.expected.schedule1ATipStatus,
      partIMagiLines: golden.expected.partIMagiLines,
      lines: golden.expected.partIILines,
    });
    expect(calculation.blockers.join(' ')).toContain('Nonzero Puerto Rico or foreign-income MAGI addbacks affect NIIT');

    const missingAddbacks = calculateFederalW2Accuracy({
      ...scenarioInput('FED-W2-047'),
      schedule1AMagiAddbacks: undefined,
    });
    expect(missingAddbacks.status).toBe('needs_review');
    expect(missingAddbacks.outputs).toMatchObject({
      returnTaxCents: null,
      refundCents: null,
      balanceDueCents: null,
    });
    expect(missingAddbacks.blockers.join(' ')).toContain('omitted addbacks are not assumed to be zero');
    expect(missingAddbacks.worksheets).toEqual(expect.arrayContaining([
      expect.objectContaining({
        form: 'Schedule 1-A (Form 1040)',
        part: 'II',
        status: 'needs_review',
        lines: [],
      }),
    ]));
    expect(missingAddbacks.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && 'part' in worksheet && worksheet.part === 'II',
    )).not.toHaveProperty('partIMagiLines');
  });

  it('traces Form 8959 against the published 2025 joint-filer example and aggregate withholding lines', () => {
    for (const authorityId of ['irs.form-8959.2025', 'irs.form-8959-instructions.2025']) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }

    const w2 = (id: string, recipient: 'primary' | 'spouse', wagesCents: number) => ({
      id,
      employerId: `${id}-employer`,
      employmentRelationshipId: `${id}-job`,
      recipient,
      reportingStatus: 'original' as const,
      box1FederalTaxableWagesCents: wagesCents,
      box2FederalIncomeTaxWithheldCents: 0,
      box3SocialSecurityWagesCents: wagesCents,
      box4SocialSecurityTaxWithheldCents: Math.round(wagesCents * 62 / 1000),
      box5MedicareWagesCents: wagesCents,
      box6MedicareTaxWithheldCents: Math.round(wagesCents * 145 / 10_000),
      box7SocialSecurityTipsCents: 0,
      box14RrtaCompensationCents: 0,
      box14AdditionalMedicareTaxWithheldCents: 0,
    });
    const example = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'married_jointly',
      primaryHasValidEmploymentSsn: true,
      spouseHasValidEmploymentSsn: true,
      w2Records: [
        w2('8959-example-5-primary', 'primary', 15_000_000),
        w2('8959-example-5-spouse', 'spouse', 17_500_000),
      ],
    });
    expect(example.status).toBe('supported');
    expect(example.outputs.additionalMedicareTaxCents).toBe(67_500);
    expect(example.outputs.additionalMedicareTaxWithheldCents).toBe(0);
    const form8959 = example.worksheets.find(({ form }) => form === 'Form 8959');
    expect(form8959).toMatchObject({
      form: 'Form 8959',
      taxYear: 2025,
      scope: 'w2-form4137-form8919-and-modeled-schedule-se-slice',
      status: 'calculated',
      authorityIds: ['irs.form-8959.2025', 'irs.form-8959-instructions.2025'],
      lines: [
        { line: '1', amountCents: 32_500_000 },
        { line: '2', amountCents: 0 },
        { line: '3', amountCents: 0 },
        { line: '4', amountCents: 32_500_000 },
        { line: '5', amountCents: 25_000_000 },
        { line: '6', amountCents: 7_500_000 },
        { line: '7', amountCents: 67_500 },
        { line: '8', amountCents: 0 },
        { line: '9', amountCents: 25_000_000 },
        { line: '10', amountCents: 32_500_000 },
        { line: '11', amountCents: 0 },
        { line: '12', amountCents: 0 },
        { line: '13', amountCents: 0 },
        { line: '14', amountCents: 0 },
        { line: '15', amountCents: 25_000_000 },
        { line: '16', amountCents: 0 },
        { line: '17', amountCents: 0 },
        { line: '18', amountCents: 67_500 },
        { line: '19', amountCents: 471_250 },
        { line: '20', amountCents: 32_500_000 },
        { line: '21', amountCents: 471_250 },
        { line: '22', amountCents: 0 },
        { line: '23', amountCents: 0 },
        { line: '24', amountCents: 0 },
      ],
      limitations: expect.arrayContaining([
        expect.stringContaining('Employee-representative Form CT-2 amounts'),
        expect.stringContaining('Schedule SE income is limited'),
      ]),
    });
    expect(form8959?.lines).toEqual(expect.arrayContaining([
      expect.objectContaining({ line: '18', note: expect.stringContaining('Schedule 2 line 11') }),
    ]));

    const roundingEdge = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'single',
      primaryHasValidEmploymentSsn: true,
      w2Records: [
        w2('8959-rounding-primary-1', 'primary', 1_000_100),
        w2('8959-rounding-primary-2', 'primary', 1_000_100),
      ],
    });
    expect(roundingEdge.status).toBe('supported');
    expect(roundingEdge.outputs.additionalMedicareTaxWithheldCents).toBe(0);
    expect(roundingEdge.warnings).toEqual(expect.arrayContaining([
      expect.stringContaining('Form 8959 line 22 withholding is floored at zero'),
    ]));
    expect(roundingEdge.worksheets.find(({ form }) => form === 'Form 8959')).toMatchObject({
      lines: expect.arrayContaining([
        expect.objectContaining({ line: '19', amountCents: 29_002 }),
        expect.objectContaining({ line: '20', amountCents: 2_000_200 }),
        expect.objectContaining({ line: '21', amountCents: 29_003 }),
        expect.objectContaining({ line: '22', amountCents: 0 }),
        expect.objectContaining({ line: '24', amountCents: 0 }),
      ]),
    });
  });

  it('matches the independent Form 8959 RRTA golden lock for liability and withholding', () => {
    const golden = PHASE2_2025_FORM8959_RRTA_SINGLE_GOLDEN;
    for (const authorityId of golden.authorityIds) {
      const authority = FEDERAL_W2_2025_AUTHORITIES.find(({ id }) => id === authorityId);
      expect(authority, authorityId).toBeDefined();
      expectRetainedTaxAuthorityMatchesSnapshot({
        id: authorityId,
        sourceEvidenceStatus: authority!.sourceEvidenceStatus,
        contentSha256: authority!.contentSha256,
        immutableSnapshotRef: authority!.immutableSnapshotRef,
      });
    }
    const calculation = calculateFederalW2Accuracy(golden.input as Parameters<typeof calculateFederalW2Accuracy>[0]);
    expect(calculation.status).toBe('supported');
    expect(calculation.outputs).toMatchObject({
      rrtaCompensationCents: golden.expected.rrtaCompensationCents,
      rrtaAdditionalMedicareTaxCents: golden.expected.rrtaAdditionalMedicareTaxCents,
      rrtaAdditionalMedicareTaxWithheldCents: golden.expected.rrtaAdditionalMedicareTaxWithheldCents,
      additionalMedicareTaxCents: golden.expected.additionalMedicareTaxCents,
      additionalMedicareTaxWithheldCents: golden.expected.additionalMedicareTaxWithheldCents,
      totalPaymentsCents: 90_000,
    });
    expect(calculation.worksheets.find(({ form }) => form === 'Form 8959')).toMatchObject({
      authorityIds: golden.authorityIds,
      lines: expect.arrayContaining(golden.expected.form8959Lines.map((line) => expect.objectContaining(line))),
    });
  });

  it('uses Form 8959 RRTA thresholds separately by filing status and aggregates spouses on joint returns', () => {
    const rrtaW2 = (id: string, recipient: 'primary' | 'spouse', amountCents: number) => ({
      id,
      employerId: `${id}-employer`,
      employmentRelationshipId: `${id}-employment`,
      recipient,
      reportingStatus: 'original' as const,
      box1FederalTaxableWagesCents: amountCents,
      box2FederalIncomeTaxWithheldCents: 0,
      box3SocialSecurityWagesCents: 0,
      box4SocialSecurityTaxWithheldCents: 0,
      box5MedicareWagesCents: 0,
      box6MedicareTaxWithheldCents: 0,
      box7SocialSecurityTipsCents: 0,
      box14RrtaCompensationCents: amountCents,
      box14AdditionalMedicareTaxWithheldCents: 0,
    });
    const statusThresholds = [
      ['single', 20_000_000],
      ['head_of_household', 20_000_000],
      ['qualifying_surviving_spouse', 20_000_000],
      ['married_separately', 12_500_000],
      ['married_jointly', 25_000_000],
    ] as const;

    for (const [filingStatus, thresholdCents] of statusThresholds) {
      const atThreshold = calculateFederalW2Accuracy({
        taxYear: 2025,
        filingStatus,
        primaryHasValidEmploymentSsn: true,
        ...(filingStatus === 'married_jointly' ? { spouseHasValidEmploymentSsn: true } : {}),
        ...(filingStatus === 'married_separately' ? { mfsSpouseItemizes: false } : {}),
        w2Records: [rrtaW2(`rrta-boundary-${filingStatus}`, 'primary', thresholdCents)],
      });
      expect(atThreshold.status, filingStatus).toBe('supported');
      expect(atThreshold.outputs.rrtaAdditionalMedicareTaxCents, filingStatus).toBe(0);
      expect(atThreshold.worksheets.find(({ form }) => form === 'Form 8959')).toMatchObject({
        lines: expect.arrayContaining([
          expect.objectContaining({ line: '14', amountCents: thresholdCents }),
          expect.objectContaining({ line: '15', amountCents: thresholdCents }),
          expect.objectContaining({ line: '17', amountCents: 0 }),
        ]),
      });
    }

    const joint = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'married_jointly',
      primaryHasValidEmploymentSsn: true,
      spouseHasValidEmploymentSsn: true,
      w2Records: [
        rrtaW2('rrta-joint-primary', 'primary', 15_000_000),
        rrtaW2('rrta-joint-spouse', 'spouse', 15_000_000),
      ],
    });
    expect(joint.status).toBe('supported');
    expect(joint.outputs.rrtaCompensationCents).toBe(30_000_000);
    expect(joint.outputs.rrtaAdditionalMedicareTaxCents).toBe(45_000);
    expect(joint.worksheets.find(({ form }) => form === 'Form 8959')).toMatchObject({
      lines: expect.arrayContaining([
        expect.objectContaining({ line: '14', amountCents: 30_000_000 }),
        expect.objectContaining({ line: '15', amountCents: 25_000_000 }),
        expect.objectContaining({ line: '16', amountCents: 5_000_000 }),
        expect.objectContaining({ line: '17', amountCents: 45_000 }),
      ]),
    });
  });

  it('requires explicit box 14 source facts and keeps non-2025 RRTA outside calculation', () => {
    const unresolved = calculateFederalW2Accuracy({
      ...PHASE2_2025_FORM8959_RRTA_SINGLE_GOLDEN.input,
      w2Records: [{
        ...PHASE2_2025_FORM8959_RRTA_SINGLE_GOLDEN.input.w2Records[0],
        box14RrtaCompensationCents: null,
        box14AdditionalMedicareTaxWithheldCents: null,
      }],
    } as Parameters<typeof calculateFederalW2Accuracy>[0]);
    expect(unresolved.status).toBe('needs_review');
    expect(unresolved.blockers.join(' ')).toContain('Form W-2 box 14 RRTA compensation is unresolved');
    expect(unresolved.blockers.join(' ')).toContain('Form W-2 box 14 RRTA Additional Medicare withholding is unresolved');

    const non2025 = calculateFederalW2Accuracy({
      ...PHASE2_2025_FORM8959_RRTA_SINGLE_GOLDEN.input,
      taxYear: 2024,
    } as Parameters<typeof calculateFederalW2Accuracy>[0]);
    expect(non2025.status).toBe('needs_review');
    expect(non2025.blockers.join(' ')).toContain('RRTA Form 8959 calculation is implemented only for tax year 2025');
  });

  it('keeps W-2 box facts, payroll tax, withholding, and special compensation distinct', () => {
    const corrected = supportedCalculation('FED-W2-002').outputs;
    expect(corrected.federalTaxableWagesCents).toBe(7_500_000);

    const multipleEmployer = supportedCalculation('FED-W2-012').outputs;
    expect(multipleEmployer.socialSecurityWagesCents).toBe(18_000_000);
    expect(multipleEmployer.employeeSocialSecurityTaxCents).toBe(1_091_820);
    expect(multipleEmployer.excessSocialSecurityCreditCents).toBe(24_180);
    expect(multipleEmployer.employerRefundRequiredForExcessSocialSecurityCents).toBe(0);

    const oneDollarAboveAdditionalMedicare = supportedCalculation('FED-W2-027').outputs;
    expect(oneDollarAboveAdditionalMedicare.additionalMedicareWagesCents).toBe(100);
    expect(oneDollarAboveAdditionalMedicare.additionalMedicareTaxCents).toBe(1);
    expect(oneDollarAboveAdditionalMedicare.additionalMedicareTaxWithheldCents).toBe(1);

    const qualifiedTip = supportedCalculation('FED-W2-047').outputs;
    const ineligibleTip = supportedCalculation('FED-W2-048').outputs;
    expect(qualifiedTip.qualifiedTipIncomeCents).toBe(1_000_000);
    expect(qualifiedTip.qualifiedTipDeductionCents).toBe(1_000_000);
    expect(ineligibleTip.qualifiedTipIncomeCents).toBe(0);
    expect(ineligibleTip.qualifiedTipDeductionCents).toBe(0);

    const overtime = supportedCalculation('FED-W2-054').outputs;
    expect(overtime.grossOvertimeCompensationCents).toBe(3_000_000);
    expect(overtime.qualifiedOvertimeCompensationCents).toBe(1_500_000);
    expect(overtime.qualifiedOvertimeDeductionCents).toBe(850_000);

    const benefits = supportedCalculation('W2-X-005').outputs;
    expect(benefits.federalTaxableWagesCents).toBe(10_200_000);
    expect(benefits.socialSecurityWagesCents).toBe(11_200_000);
    expect(benefits.medicareWagesCents).toBe(11_200_000);
  });

  it('covers Schedule C, QBI, NIIT, SALT, senior deduction, and credits without treating them as W-2 fields', () => {
    const scheduleC = supportedCalculation('W2-X-001').outputs;
    expect(scheduleC.selfEmploymentTaxCents).toBe(282_591);
    expect(scheduleC.qbiDeductionCents).toBe(340_000);

    const niitResult = calculateFederalW2Accuracy(scenarioInput('W2-X-002'));
    expect(niitResult.status).toBe('supported');
    expect(niitResult.outputs.regularIncomeTaxBeforeCreditsCents).toBe(4_992_300);
    const niit = niitResult.outputs;
    expect(niit.netInvestmentIncomeTaxCents).toBe(190_000);
    expect(niit.additionalMedicareTaxCents).toBe(18_000);

    const salt = supportedCalculation('W2-X-003').outputs;
    expect(salt.saltDeductionCents).toBe(2_500_000);
    expect(salt.standardOrItemizedDeductionCents).toBe(2_500_000);

    const senior = supportedCalculation('W2-X-004').outputs;
    expect(senior.enhancedSeniorDeductionCents).toBe(330_000);
    expect(senior.schedule1ADeductionsCents).toBe(1_830_000);

    const credits = supportedCalculation('W2-X-008').outputs;
    // IRS 2025 Tax Table row $2,350–$2,375 caps this nonrefundable credit at $236.
    expect(credits.childTaxCreditCents).toBe(23_600);
    expect(credits.earnedIncomeCreditCents).toBe(432_800);
    expect(credits.refundCents).toBe(376_281);
  });

  it('uses the official 2025 MFS SALT worksheet order rather than phasing down the already-halved cap', () => {
    const result = calculateFederalW2Accuracy({
      taxYear: 2025,
      filingStatus: 'married_separately',
      mfsSpouseItemizes: false,
      primaryHasValidEmploymentSsn: true,
      w2Records: [{
        id: 'mfs-salt-worksheet',
        employerId: 'mfs-salt-employer',
        employmentRelationshipId: 'mfs-salt-employment',
        recipient: 'primary',
        reportingStatus: 'original',
        box1FederalTaxableWagesCents: 30_000_000,
        box2FederalIncomeTaxWithheldCents: 0,
        box3SocialSecurityWagesCents: 17_610_000,
        box4SocialSecurityTaxWithheldCents: 1_091_820,
        box5MedicareWagesCents: 30_000_000,
        box6MedicareTaxWithheldCents: 435_000,
        box7SocialSecurityTipsCents: 0,
        box14RrtaCompensationCents: 0,
        box14AdditionalMedicareTaxWithheldCents: 0,
      }],
      itemizedDeductions: { stateAndLocalTaxPaidCents: 3_000_000 },
    });

    // Schedule A worksheet: (($40,000 - 30% × ($300,000 - $250,000)) / 2).
    expect(result.outputs.saltDeductionCents).toBe(1_250_000);
  });

  it('uses the 2025 multi-employer qualified-tip worksheet and fails closed for unsupported years', () => {
    const outsideYear = calculateFederalW2Accuracy({
      ...scenarioInput('FED-W2-001'),
      taxYear: 2026,
      w2Records: scenarioInput('FED-W2-001').w2Records.map((record) => ({
        ...record,
        box12CodeTpTipsCents: 0,
        box14bTippedOccupationCodes: [],
      })),
    });
    expect(outsideYear.status).toBe('needs_review');
    expect(outsideYear.blockers).toContain('Tax year 2026 remains a planning-year result until final 2026 return instructions and complete year-end W-2 facts are available.');

    const qualifiedTipInput = scenarioInput('FED-W2-047');
    const existingTipW2 = qualifiedTipInput.w2Records[0];
    if (!existingTipW2) throw new Error('FED-W2-047 needs a W-2 fixture.');
    const multiEmployerTips = calculateFederalW2Accuracy({
      ...qualifiedTipInput,
      w2Records: [
        existingTipW2,
        {
          ...existingTipW2,
          id: 'second-qualified-tip-w2',
          employerId: 'second-qualified-tip-employer',
          employmentRelationshipId: 'second-qualified-tip-employment',
        },
      ],
    });
    // Independent IRS worksheet oracle: two employers each report $10,000 of qualified tips,
    // so line 4c is $20,000; $140,000 MAGI is below the $150,000 phaseout threshold.
    expect(multiEmployerTips.status).toBe('supported');
    expect(multiEmployerTips.outputs.federalTaxableWagesCents).toBe(14_000_000);
    expect(multiEmployerTips.outputs.qualifiedTipIncomeCents).toBe(2_000_000);
    expect(multiEmployerTips.outputs.qualifiedTipDeductionCents).toBe(2_000_000);
    const multiEmployerSchedule1A = multiEmployerTips.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && 'part' in worksheet && worksheet.part === 'II',
    );
    expect(multiEmployerSchedule1A?.status).toBe('calculated');
    for (const expectedLine of [
      { line: '4a', amountCents: 0 },
      { line: '4b', amountCents: 0 },
      { line: '4c', amountCents: 2_000_000 },
      { line: '6', amountCents: 2_000_000 },
      { line: '13', amountCents: 2_000_000 },
    ]) {
      expect(multiEmployerSchedule1A?.lines).toContainEqual(expect.objectContaining(expectedLine));
    }
    expect(multiEmployerSchedule1A && 'employerRows' in multiEmployerSchedule1A
      ? multiEmployerSchedule1A.employerRows
      : undefined).toEqual([
      {
        recipient: 'primary',
        employerId: 'second-qualified-tip-employer',
        w2QualifiedTipsCents: 1_000_000,
        form4137Line1ColumnCQualifiedTipsCents: 0,
        worksheetQualifiedTipsCents: 1_000_000,
      },
      {
        recipient: 'primary',
        employerId: existingTipW2.employerId,
        w2QualifiedTipsCents: 1_000_000,
        form4137Line1ColumnCQualifiedTipsCents: 0,
        worksheetQualifiedTipsCents: 1_000_000,
      },
    ]);

    const unreviewedBusinessTipScope = calculateFederalW2Accuracy({
      ...qualifiedTipInput,
      schedule1ABusinessTipFactsReviewedZero: false,
    });
    expect(unreviewedBusinessTipScope.status).toBe('needs_review');
    expect(unreviewedBusinessTipScope.outputs.returnTaxCents).toBeNull();
    const unreviewedSchedule1A = unreviewedBusinessTipScope.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && 'part' in worksheet && worksheet.part === 'II',
    );
    expect(unreviewedSchedule1A?.status).toBe('needs_review');
    expect(unreviewedSchedule1A?.lines).toEqual([]);
    expect(unreviewedBusinessTipScope.blockers.join(' ')).toContain(
      'line 5 business tips are unresolved; the W-2 adapter cannot enter zero',
    );

    const w2WithoutLedger = { ...existingTipW2, compensationLines: undefined };
    const unresolvedBox7Classification = calculateFederalW2Accuracy({
      ...qualifiedTipInput,
      w2Records: [{ ...w2WithoutLedger }],
    });
    expect(unresolvedBox7Classification.status).toBe('needs_review');
    expect(unresolvedBox7Classification.blockers.join(' ')).toContain('positive Form W-2 box 7 tips require a complete compensation ledger');

    const jointInput = scenarioInput('FED-W2-005');
    const mfsIncludingSpouseW2 = calculateFederalW2Accuracy({
      ...jointInput,
      filingStatus: 'married_separately',
      mfsSpouseItemizes: false,
    });
    expect(mfsIncludingSpouseW2.status).toBe('needs_review');
    expect(mfsIncludingSpouseW2.blockers.join(' ')).toContain('cannot include a spouse Form W-2');
  });

  it('requires unresolved 2026 code TP and consistent box 14b codes before using a W-2 in tax outputs', () => {
    const complete = qssW2Input(2026);
    const sourceRecord = complete.w2Records[0];
    if (!sourceRecord) throw new Error('The 2026 W-2 fact test needs one record.');

    const unresolvedTp = calculateFederalW2Accuracy({
      ...complete,
      w2Records: [{ ...sourceRecord, box12CodeTpTipsCents: null }],
    });
    expect(unresolvedTp.status).toBe('needs_review');
    expect(unresolvedTp.blockers.join(' ')).toContain('box 12 code TP is unresolved');
    expect(unresolvedTp.outputs.returnTaxCents).toBeNull();

    const tipsWithoutCodes = calculateFederalW2Accuracy({
      ...complete,
      w2Records: [{ ...sourceRecord, box12CodeTpTipsCents: 25_000, box14bTippedOccupationCodes: [] }],
    });
    expect(tipsWithoutCodes.status).toBe('needs_review');
    expect(tipsWithoutCodes.blockers.join(' ')).toContain('require one or two source-reported box 14b');
    expect(tipsWithoutCodes.outputs.returnTaxCents).toBeNull();

    const nonqualifyingCode = calculateFederalW2Accuracy({
      ...complete,
      w2Records: [{ ...sourceRecord, box12CodeTpTipsCents: 25_000, box14bTippedOccupationCodes: ['000'] }],
    });
    expect(nonqualifyingCode.status).toBe('needs_review');
    expect(nonqualifyingCode.blockers.join(' ')).toContain('draft Schedule 1-A qualified-tip worksheet');
    expect(nonqualifyingCode.outputs.returnTaxCents).toBeNull();
    const sourceReview = nonqualifyingCode.worksheets.find((worksheet) =>
      worksheet.form === 'Schedule 1-A (Form 1040)' && worksheet.taxYear === 2026,
    );
    expect(sourceReview).toMatchObject({
      part: 'II',
      scope: 'source-reported-tip-input-review-only',
      status: 'needs_review',
      sourceRows: [{
        recipient: 'primary',
        w2Box12CodeTpReportedTipsCents: 25_000,
        box14bOccupationCodes: ['000'],
      }],
      candidateLines: [],
      blockers: expect.arrayContaining([expect.stringContaining('No current independent eligibility adjudication')]),
    });
    expect(nonqualifyingCode.outputs.refundCents).toBeNull();
    expect(nonqualifyingCode.outputs.balanceDueCents).toBeNull();

    const unknownCode = calculateFederalW2Accuracy({
      ...complete,
      w2Records: [{ ...sourceRecord, box12CodeTpTipsCents: 25_000, box14bTippedOccupationCodes: ['999'] }],
    });
    expect(unknownCode.status).toBe('needs_review');
    expect(unknownCode.blockers.join(' ')).toContain('not recognized in the retained IRS 2026 Tipped Occupations list');
    expect(unknownCode.outputs.returnTaxCents).toBeNull();
  });

  it('locks 2026 draft Schedule 1-A employee-tip worksheet candidates without releasing tax outputs', () => {
    const { fixtureFingerprint, ...fingerprintBody } = PHASE2_2026_SCHEDULE1A_DRAFT_TIP_GOLDEN_LOCK;
    expect(createDeterministicFingerprint(fingerprintBody)).toBe(fixtureFingerprint);

    const golden = PHASE2_2026_SCHEDULE1A_DRAFT_TIP_GOLDEN_LOCK;
    const candidate = calculateFederalW2Schedule1A2026DraftTipCandidate(golden.input);
    expect(candidate).toMatchObject({
      status: 'needs_review',
      employerRows: golden.expected.employerRows,
      candidateLines: golden.expected.candidateLines,
      authorityIds: [
        'irs.schedule-1-a.additional-deductions.2026-draft',
        'irs.form-1040.2026-draft',
        'irs.w2-w3-instructions.2026',
        'irs.form-4137.2026-draft',
        'irs.treasury-reg.1.224-1.final.2026',
        'irs.tipped-occupations.list.2026',
      ],
      blockers: expect.arrayContaining([expect.stringContaining('draft candidate trace only')]),
    });
    expect(candidate.candidateLines.find(({ line }) => line === '15')).toMatchObject({ amountCents: 2_430_000 });

    const incomplete = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...golden.input,
      employerRows: golden.input.employerRows.map((row, index) => index === 0
        ? { ...row, qualifiedTipsIncludedInW2Box12CodeTpCents: row.w2Box12CodeTpReportedTipsCents + 1 }
        : row),
    });
    expect(incomplete.status).toBe('needs_review');
    expect(incomplete.candidateLines).toEqual([]);
    expect(incomplete.blockers.join(' ')).toContain('no greater than reported code TP tips');

    const businessTips = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...golden.input,
      qualifiedBusinessTipsCents: 500_000,
    });
    expect(businessTips.status).toBe('needs_review');
    expect(businessTips.candidateLines).toEqual([]);
    expect(businessTips.blockers.join(' ')).toContain('business-tip rows are outside this W-2/Form 4137 candidate');
  });

  it('locks the joint-return spouse row and $300,000 phaseout boundary for draft Schedule 1-A', () => {
    const { fixtureFingerprint, ...fingerprintBody } = PHASE2_2026_SCHEDULE1A_JOINT_TIP_GOLDEN_LOCK;
    expect(createDeterministicFingerprint(fingerprintBody)).toBe(fixtureFingerprint);

    const golden = PHASE2_2026_SCHEDULE1A_JOINT_TIP_GOLDEN_LOCK;
    const candidate = calculateFederalW2Schedule1A2026DraftTipCandidate(golden.input);
    expect(candidate).toMatchObject({
      status: 'needs_review',
      employerRows: golden.expected.employerRows,
      candidateLines: golden.expected.candidateLines,
      blockers: expect.arrayContaining([expect.stringContaining('draft candidate trace only')]),
    });
    expect(candidate.candidateLines.find(({ line }) => line === '11')).toMatchObject({ amountCents: 30_000_000 });
    expect(candidate.candidateLines.find(({ line }) => line === '13')).toMatchObject({ wholeThousands: 1 });
    expect(candidate.candidateLines.find(({ line }) => line === '15')).toMatchObject({ amountCents: 290_000 });
  });

  it('rejects malformed runtime status and recipient combinations before candidate arithmetic', () => {
    const { input: goldenInput } = PHASE2_2026_SCHEDULE1A_DRAFT_TIP_GOLDEN_LOCK;
    const invalidStatus = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      filingStatus: 'unsupported' as typeof goldenInput.filingStatus,
    });
    expect(invalidStatus.status).toBe('needs_review');
    expect(invalidStatus.candidateLines).toEqual([]);
    expect(invalidStatus.blockers.join(' ')).toContain('supported 2026 Form 1040 filing status');

    const spouseOnSingle = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      employerRows: goldenInput.employerRows.map((row, index) => index === 0
        ? { ...row, recipient: 'spouse' as const }
        : row),
    });
    expect(spouseOnSingle.status).toBe('needs_review');
    expect(spouseOnSingle.candidateLines).toEqual([]);
    expect(spouseOnSingle.blockers.join(' ')).toContain('only on a married-filing-jointly return');

    const malformedRow = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      employerRows: [null, ...goldenInput.employerRows] as unknown as typeof goldenInput.employerRows,
    });
    expect(malformedRow.status).toBe('needs_review');
    expect(malformedRow.candidateLines).toEqual([]);
    expect(malformedRow.blockers.join(' ')).toContain('structured, source-bound record');

    const missingMagiPackage = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      schedule1AMagiPartI: null as unknown as typeof goldenInput.schedule1AMagiPartI,
    });
    expect(missingMagiPackage.candidateLines).toEqual([]);
    expect(missingMagiPackage.blockers.join(' ')).toContain('structured Schedule 1-A Part I MAGI source package');

    const missingMagiComponent = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      schedule1AMagiPartI: {
        ...goldenInput.schedule1AMagiPartI,
        form4563Line15Cents: undefined as unknown as number,
      },
    });
    expect(missingMagiComponent.candidateLines).toEqual([]);
    expect(missingMagiComponent.blockers.join(' ')).toContain('lines 1 and 2a–2d');
  });

  it('blocks duplicate or over-limit employer rows and malformed review bindings', () => {
    const { input: goldenInput } = PHASE2_2026_SCHEDULE1A_DRAFT_TIP_GOLDEN_LOCK;
    const duplicateEmployer = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      employerRows: [goldenInput.employerRows[0]!, {
        ...goldenInput.employerRows[1]!,
        employerId: goldenInput.employerRows[0]!.employerId.toUpperCase(),
      }],
    });
    expect(duplicateEmployer.candidateLines).toEqual([]);
    expect(duplicateEmployer.blockers.join(' ')).toContain('unique, source-bound employer keys');

    const tooManyRows = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      employerRows: Array.from({ length: 6 }, (_, index) => ({
        ...goldenInput.employerRows[index % goldenInput.employerRows.length]!,
        employerId: `employer-${index}`,
      })),
    });
    expect(tooManyRows.candidateLines).toEqual([]);
    expect(tooManyRows.blockers.join(' ')).toContain('has five employee-employer rows');

    const missingEmployerIdentity = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      employerRows: goldenInput.employerRows.map((row, index) => index === 0 ? { ...row, employerEin: '' } : row),
    });
    expect(missingEmployerIdentity.candidateLines).toEqual([]);
    expect(missingEmployerIdentity.blockers.join(' ')).toContain('source-reviewed nine-digit W-2 box b EIN');

    const duplicateEmployerEin = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      employerRows: goldenInput.employerRows.map((row, index) => index === 1
        ? { ...row, employerEin: goldenInput.employerRows[0]!.employerEin }
        : row),
    });
    expect(duplicateEmployerEin.candidateLines).toEqual([]);
    expect(duplicateEmployerEin.blockers.join(' ')).toContain('appears more than once');

    const malformedBinding = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      schedule1AMagiPartI: { ...goldenInput.schedule1AMagiPartI, reviewId: 'bad\u0000binding' },
    });
    expect(malformedBinding.candidateLines).toEqual([]);
    expect(malformedBinding.blockers.join(' ')).toContain('Part I source-review binding is required');

    const incompleteMagi = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      schedule1AMagiPartI: {
        ...goldenInput.schedule1AMagiPartI,
        form2555Line45Cents: goldenInput.schedule1AMagiPartI.form2555Line45Cents + 1,
      },
    });
    expect(incompleteMagi.candidateLines).toEqual([]);
    expect(incompleteMagi.blockers.join(' ')).toContain('lines 1 and 2a–2d');

    const overflowingMagi = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      schedule1AMagiPartI: {
        ...goldenInput.schedule1AMagiPartI,
        form2555Line45Cents: Number.MAX_SAFE_INTEGER - (Number.MAX_SAFE_INTEGER % 100),
        form2555Line50Cents: 100,
      },
    });
    expect(overflowingMagi.candidateLines).toEqual([]);
    expect(overflowingMagi.blockers.join(' ')).toContain('MAGI total exceeds safe integer cents');

    const marriedSeparate = calculateFederalW2Schedule1A2026DraftTipCandidate({
      ...goldenInput,
      filingStatus: 'married_separately',
      employerRows: goldenInput.employerRows.map((row) => ({ ...row, recipient: 'primary' as const })),
    });
    expect(marriedSeparate.status).toBe('needs_review');
    expect(marriedSeparate.candidateLines.find(({ line }) => line === '15')).toMatchObject({ amountCents: 0 });
    expect(marriedSeparate.blockers.join(' ')).toContain('unavailable to a married-filing-separately taxpayer');
  });

  it('locks the 2026 Tipped Occupation Code allowlist to the retained IRS source snapshot', () => {
    const authority = FEDERAL_W2_2026_AUTHORITIES.find(({ id }) => id === 'irs.tipped-occupations.list.2026');
    expect(authority).toBeDefined();
    expectRetainedTaxAuthorityMatchesSnapshot({
      id: authority!.id,
      sourceEvidenceStatus: authority!.sourceEvidenceStatus,
      contentSha256: authority!.contentSha256,
      immutableSnapshotRef: authority!.immutableSnapshotRef,
    });
    expect(IRS_2026_TIPPED_OCCUPATION_CODES).toHaveLength(71);
    expect(IRS_2026_TIPPED_OCCUPATION_CODES).toContain('101');
    expect(IRS_2026_TIPPED_OCCUPATION_CODES).toContain('810');
    expect(IRS_2026_TIPPED_OCCUPATION_CODES).not.toContain('111');
    expect(FEDERAL_W2_2026_RULES.find(({ id }) => id.endsWith('.tipped-occupation-code-recognition'))?.authorityIds)
      .toEqual(expect.arrayContaining(['irs.w2-w3-instructions.2026', 'irs.tipped-occupations.list.2026']));
  });

  it('reports deterministic but unreleased coverage as limited and keeps the TAOS release gate blocked', () => {
    expect(assessFederalW2AccuracySupport(scenarioInput('FED-W2-001')).band).toBe('limited');

    const release = assessTaxRulePackageRelease(FEDERAL_W2_2025_RULE_PACKAGE);
    expect(release.decision).toBe('blocked');
    expect(release.blockers).toContain('Rule package status must be approved before release.');
    expect(release.blockers).toContain('Rule package requires a tax_reviewer approval.');
    expect(release.blockers).toContain('Rule package requires a engineering_reviewer approval.');
    expect(release.blockers).toContain('Rule package requires a release_approver approval.');
  });
});
