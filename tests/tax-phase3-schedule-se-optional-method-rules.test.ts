import { describe, expect, it } from 'vitest';
import { calculateFederalScheduleCAccuracy, type FederalScheduleCAccuracyInput } from '@/engines/tax/accuracy/federal-schedule-c-accuracy';
import { SCHEDULE_SE_OPTIONAL_METHOD_RULES_BY_YEAR, getScheduleSEOptionalMethodYearRules } from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-rule-package';
import { PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN } from './fixtures/phase3-5-independent-golden-locks';

const PRIMARY_ZERO_SCHEDULE_SE_COORDINATION = [{
  recipient: 'primary' as const,
  churchEmployeeIncomeCents: 0,
  churchEmployeeIncomeReconciliationVerified: true,
  form4137Filed: false,
  form4137Line10SocialSecurityTipsCents: 0,
  form8919Filed: false,
  form8919Line10SocialSecurityWagesCents: 0,
  railroadTier1CompensationCents: 0,
  reconciliationVerified: true,
}];

function baseInput(taxYear: 2024 | 2025 | 2026): FederalScheduleCAccuracyInput {
  return {
    taxYear,
    filingStatus: 'single',
    primaryHasValidEmploymentSsn: true,
    scheduleSeWageCoordinationByRecipient: PRIMARY_ZERO_SCHEDULE_SE_COORDINATION,
    businesses: [],
  };
}

function farmElection(
  grossFarmIncomeCents: number,
  netFarmProfitCents: number,
  line1bCents = 0,
): NonNullable<FederalScheduleCAccuracyInput['scheduleSeOptionalMethodElections']>[number] {
  return {
    recipient: 'primary',
    method: 'farm',
    electionReconciliationVerified: true,
    farmOptionalMethodFacts: {
      scheduleFLine9GrossIncomeCents: grossFarmIncomeCents,
      scheduleFLine34NetProfitCents: netFarmProfitCents,
      scheduleSeLine1bConservationReservePaymentsCents: line1bCents,
      scheduleFLineReconciliationVerified: true,
      scheduleFOnlyFarmIncomeScopeVerified: true,
    },
  };
}

describe('year-specific Schedule SE optional-method rule package', () => {
  it('binds final 2024/2025 and draft-only 2026 rules to the retained annual IRS form and instruction hashes', () => {
    expect(SCHEDULE_SE_OPTIONAL_METHOD_RULES_BY_YEAR[2024]).toMatchObject({
      sourceState: 'final',
      formAuthority: { sha256: 'ac8ba97e554b67275d0e888d709e0ecadc9b45634c52cd934fa9bdcfd15179b0' },
      instructionsAuthority: { sha256: '8cc5629c3032491e06b72c968f7dae958e1473d744d7f0a8fd808c71cda7a30b' },
      maxEarningsCents: 692_000,
      grossFarmIncomeLimitCents: 1_038_000,
      netFarmProfitLimitCents: 749_300,
      netNonfarmProfitLimitCents: 749_300,
    });
    expect(SCHEDULE_SE_OPTIONAL_METHOD_RULES_BY_YEAR[2025]).toMatchObject({
      sourceState: 'final',
      formAuthority: { sha256: '05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347' },
      instructionsAuthority: { sha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800' },
      maxEarningsCents: 724_000,
      grossFarmIncomeLimitCents: 1_086_000,
      netFarmProfitLimitCents: 784_000,
      netNonfarmProfitLimitCents: 784_000,
    });
    expect(SCHEDULE_SE_OPTIONAL_METHOD_RULES_BY_YEAR[2026]).toMatchObject({
      sourceState: 'draft',
      formAuthority: { sha256: 'a59fa5dcf2f0a8a5a71c46aa3837e9e8e605eeecc0a666bcb784a368900d141c' },
      instructionsAuthority: { sha256: '8c6b42b7d5852813bd03030c05afcd7d3126f3271a463ed007918165a0e388d3' },
      maxEarningsCents: 756_000,
      grossFarmIncomeLimitCents: 1_134_000,
      netFarmProfitLimitCents: 818_600,
      netNonfarmProfitLimitCents: 818_600,
    });
    expect(getScheduleSEOptionalMethodYearRules(2023)).toBeNull();
  });

  it('independently locks 2024 farm optional-method eligibility, line 15 cap, SE tax and half-tax deduction', () => {
    const input: FederalScheduleCAccuracyInput = {
      ...baseInput(2024),
      scheduleSeOptionalMethodElections: [farmElection(1_038_000, 750_000)],
    };
    const result = calculateFederalScheduleCAccuracy(input);

    expect(result.outputs.selfEmploymentByRecipient).toMatchObject([{
      recipient: 'primary',
      scheduleSeLine1aCents: 0,
      scheduleSeLine1bCents: 0,
      scheduleSeLine4cCents: 692_000,
      scheduleSeOptionalMethodLine15Cents: 692_000,
      scheduleSeOptionalMethodLine16Cents: 0,
      scheduleSeOptionalMethodLine17Cents: 0,
      scheduleSeLine6Cents: 692_000,
      oasdiTaxCents: 85_808,
      medicareTaxCents: 20_068,
      totalSelfEmploymentTaxCents: 105_876,
      deductibleHalfSelfEmploymentTaxCents: 52_938,
    }]);
    expect(result.trace?.intermediateValues).toEqual(expect.arrayContaining([
      { key: 'scheduleSe-primary-line15', label: 'Primary Schedule SE Line 15 Farm Optional-Method Earnings', amountCents: 692_000 },
      { key: 'scheduleSe-primary-line16', label: 'Primary Schedule SE Line 16 Maximum Remaining for the Nonfarm Optional Method', amountCents: 0 },
    ]));
    expect(result.trace?.evaluatedRules).toEqual(expect.arrayContaining([expect.objectContaining({
      ruleId: 'FED-SE-OPTIONAL-METHOD-2024',
      ruleVersion: '2024.1.0',
      outcome: 'blocked',
      authorityIds: ['irs.schedule-se-form.2024', 'irs.schedule-se-instructions.2024'],
    })]));
    expect(result.trace?.authorityIds).toEqual(expect.arrayContaining(['irs.schedule-se-form.2024', 'irs.schedule-se-instructions.2024']));
    expect(result.status).toBe('unsupported');
  });

  it('uses the 2024 strict adjusted-net-profit alternative and subtracts Schedule SE line 1b', () => {
    const input: FederalScheduleCAccuracyInput = {
      ...baseInput(2024),
      scheduleSeOptionalMethodElections: [farmElection(1_100_000, 750_000, 1_000)],
    };
    const result = calculateFederalScheduleCAccuracy(input);

    expect(result.outputs.selfEmploymentByRecipient).toMatchObject([{
      scheduleSeOptionalMethodLine15Cents: 692_000,
      scheduleSeLine6Cents: 692_000,
      farmOptionalMethodFacts: {
        scheduleFLine9GrossIncomeCents: 1_100_000,
        scheduleFLine34NetProfitCents: 750_000,
        scheduleSeLine1bConservationReservePaymentsCents: 1_000,
      },
    }]);
    expect(result.status).toBe('unsupported');
  });

  it('independently locks 2024 nonfarm eligibility, prior-three-year qualification, fifth-use history, and line 17', () => {
    const base = PHASE3_2025_SCHEDULE_SE_NONFARM_OPTIONAL_METHOD_GOLDEN.input;
    const election = base.scheduleSeOptionalMethodElections![0]!;
    const input: FederalScheduleCAccuracyInput = {
      ...base,
      taxYear: 2024,
      scheduleSeOptionalMethodElections: [{
        ...election,
        priorThreeTaxYearsEarnings: [
          { taxYear: 2021, actualNetEarningsCents: 40_000, reconciliationVerified: true },
          { taxYear: 2022, actualNetEarningsCents: 0, reconciliationVerified: true },
          { taxYear: 2023, actualNetEarningsCents: 40_000, reconciliationVerified: true },
        ],
        priorNonfarmOptionalMethodYearsUsed: 4,
      }],
    };
    const result = calculateFederalScheduleCAccuracy(input);

    expect(result.outputs.netScheduleCIncomeCents).toBe(600_000);
    expect(result.outputs.selfEmploymentByRecipient).toMatchObject([{
      recipient: 'primary',
      scheduleSeLine2Cents: 0,
      scheduleSeOptionalMethodLine16Cents: 692_000,
      scheduleSeOptionalMethodLine17Cents: 666_667,
      scheduleSeLine6Cents: 666_667,
      totalSelfEmploymentTaxCents: 102_000,
      deductibleHalfSelfEmploymentTaxCents: 51_000,
    }]);
    expect(result.trace?.evaluatedRules).toEqual(expect.arrayContaining([expect.objectContaining({
      ruleId: 'FED-SE-OPTIONAL-METHOD-2024',
      ruleVersion: '2024.1.0',
    })]));
    expect(result.warnings).toContain('Schedule SE nonfarm optional method for primary is its fifth permitted use; the reviewed use history must be preserved with the return record.');
    expect(result.status).toBe('unsupported');
  });

  it('rejects the 2024 farm method when both strict annual tests fail', () => {
    const input: FederalScheduleCAccuracyInput = {
      ...baseInput(2024),
      scheduleSeOptionalMethodElections: [farmElection(1_038_001, 749_300)],
    };
    const result = calculateFederalScheduleCAccuracy(input);

    expect(result.outputs.selfEmploymentByRecipient).toHaveLength(0);
    expect(result.blockers).toContain(
      'Schedule SE farm optional method for primary is ineligible: 2024 Schedule F line 9 must be $10,380 or less, or adjusted farm net profits must be less than $7,493.',
    );
  });

  it('keeps 2026 optional-method elections blocked because the annual form and instructions are drafts', () => {
    const input: FederalScheduleCAccuracyInput = {
      ...baseInput(2026),
      scheduleSeOptionalMethodElections: [farmElection(1_134_000, 500_000)],
    };
    const result = calculateFederalScheduleCAccuracy(input);

    expect(result.outputs.selfEmploymentByRecipient).toHaveLength(0);
    expect(result.blockers).toContain('The 2026 Schedule SE farm optional-method authority is draft-only; no optional-method or return arithmetic was performed.');
  });
});
