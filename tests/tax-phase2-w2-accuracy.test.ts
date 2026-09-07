import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  FEDERAL_W2_2024_RULE_PACKAGE,
  FEDERAL_W2_2025_RULE_PACKAGE,
  FEDERAL_W2_2026_RULE_PACKAGE,
  assessFederalW2AccuracySupport,
  calculateFederalW2Accuracy,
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
import { assessTaxRulePackageRelease } from '@/engines/tax/accuracy/release-gate';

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

function outputSha256(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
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
      }],
    });

    const result2024 = calculateForYear(2024);
    const result2025 = calculateForYear(2025);
    const result2026 = calculateForYear(2026);

    expect(result2024.status).toBe('supported');
    expect(result2025.status).toBe('supported');
    expect(result2026.status).toBe('needs_review');
    expect(result2024.outputs.regularIncomeTaxBeforeCreditsCents).toBe(1_384_100);
    expect(result2025.outputs.regularIncomeTaxBeforeCreditsCents).toBe(1_344_900);
    expect(result2026.outputs.regularIncomeTaxBeforeCreditsCents).toBe(1_317_000);
    expect(result2024.outputs.employeeSocialSecurityTaxCents).toBe(620_000);
    expect(result2025.outputs.employeeSocialSecurityTaxCents).toBe(620_000);
    expect(result2026.outputs.employeeSocialSecurityTaxCents).toBe(620_000);
    expect(result2026.blockers).toContain('Tax year 2026 remains a planning-year result until final 2026 return instructions and complete year-end W-2 facts are available.');

    expect(FEDERAL_W2_2024_RULE_PACKAGE.taxYear).toBe(2024);
    expect(FEDERAL_W2_2025_RULE_PACKAGE.taxYear).toBe(2025);
    expect(FEDERAL_W2_2026_RULE_PACKAGE.taxYear).toBe(2026);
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
      expect(outputSha256(result.actual?.outputs)).toBe(golden?.output);
    }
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

    const niit = supportedCalculation('W2-X-002').outputs;
    expect(niit.netInvestmentIncomeTaxCents).toBe(190_000);
    expect(niit.additionalMedicareTaxCents).toBe(18_000);

    const salt = supportedCalculation('W2-X-003').outputs;
    expect(salt.saltDeductionCents).toBe(2_500_000);
    expect(salt.standardOrItemizedDeductionCents).toBe(2_500_000);

    const senior = supportedCalculation('W2-X-004').outputs;
    expect(senior.enhancedSeniorDeductionCents).toBe(330_000);
    expect(senior.schedule1ADeductionsCents).toBe(1_830_000);

    const credits = supportedCalculation('W2-X-008').outputs;
    expect(credits.childTaxCreditCents).toBe(23_739);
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
      }],
      itemizedDeductions: { stateAndLocalTaxPaidCents: 3_000_000 },
    });

    // Schedule A worksheet: (($40,000 - 30% × ($300,000 - $250,000)) / 2).
    expect(result.outputs.saltDeductionCents).toBe(1_250_000);
  });

  it('fails closed for out-of-package years and fact patterns that need a dedicated worksheet', () => {
    const outsideYear = calculateFederalW2Accuracy({
      ...scenarioInput('FED-W2-001'),
      taxYear: 2026,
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
    expect(multiEmployerTips.status).toBe('needs_review');
    expect(multiEmployerTips.blockers.join(' ')).toContain('more than one employer');

    const jointInput = scenarioInput('FED-W2-005');
    const mfsIncludingSpouseW2 = calculateFederalW2Accuracy({
      ...jointInput,
      filingStatus: 'married_separately',
      mfsSpouseItemizes: false,
    });
    expect(mfsIncludingSpouseW2.status).toBe('needs_review');
    expect(mfsIncludingSpouseW2.blockers.join(' ')).toContain('cannot include a spouse Form W-2');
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
