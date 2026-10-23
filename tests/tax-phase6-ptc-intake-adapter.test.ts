import { describe, expect, it } from 'vitest';
import {
  blankPtcStatement,
  buildPhase6PtcReportedFacts,
  ptcDraftsFromStatements,
  type StatementDraft,
} from '@/features/dashboard/services/phase6-ptc-intake-adapter';
import { isBoundedPhase6CreditClaimFacts } from '@/engines/tax/accuracy/phase6-credit-claim-intake-contract';

function withMonthlyAmount(
  statement: StatementDraft,
  monthNumber: number,
  field: 'columnAEnrollmentPremiumDollars' | 'columnBSLCSPPremiumDollars' | 'columnCAdvancePremiumTaxCreditDollars',
  value: string,
): StatementDraft {
  return {
    ...statement,
    monthlyAmounts: statement.monthlyAmounts.map((month) => month.month === monthNumber
      ? { ...month, [field]: value }
      : month),
  };
}

describe('Phase 6 Form 1095-A intake adapter', () => {
  it('keeps an explicit zero distinct from a blank source line', async () => {
    let statement = blankPtcStatement('statement-local', 'chain-local');
    statement = withMonthlyAmount(statement, 1, 'columnAEnrollmentPremiumDollars', '0');
    statement = withMonthlyAmount(statement, 1, 'columnBSLCSPPremiumDollars', '120');

    const report = await buildPhase6PtcReportedFacts([statement]);
    const monthOne = report.statements[0]?.monthlyAmounts[0];
    const monthTwo = report.statements[0]?.monthlyAmounts[1];

    expect(monthOne).toMatchObject({
      columnAEnrollmentPremiumDollars: 0,
      columnBSLCSPPremiumDollars: 120,
      columnCAdvancePremiumTaxCreditDollars: null,
    });
    expect(monthTwo?.columnAEnrollmentPremiumDollars).toBeNull();

    const editedDraft = ptcDraftsFromStatements(report.statements)[0];
    expect(editedDraft?.monthlyAmounts[0]?.columnAEnrollmentPremiumDollars).toBe('0');
    expect(editedDraft?.monthlyAmounts[0]?.columnCAdvancePremiumTaxCreditDollars).toBe('');
  });

  it('maps statement correction links into a valid immutable report chain', async () => {
    const original = blankPtcStatement('original-local', 'policy-chain-local');
    const corrected: StatementDraft = {
      ...blankPtcStatement('corrected-local', 'policy-chain-local'),
      formStatus: 'corrected',
      supersedesDraftId: 'original-local',
    };

    const report = await buildPhase6PtcReportedFacts([original, corrected]);
    const root = report.statements[0];
    const replacement = report.statements[1];

    expect(root?.formStatus).toBe('original');
    expect(root?.supersedesStatementRecordKey).toBeNull();
    expect(replacement?.formStatus).toBe('corrected');
    expect(replacement?.correctionChainKey).toBe(root?.correctionChainKey);
    expect(replacement?.supersedesStatementRecordKey).toBe(root?.statementRecordKey);
    expect(report.statements[0]?.statementRecordKey).not.toBe(report.statements[1]?.statementRecordKey);
  });

  it('rejects fractional dollars and annual totals inconsistent with twelve complete months', async () => {
    const fractional = withMonthlyAmount(
      blankPtcStatement('fractional-local', 'fractional-chain-local'),
      1,
      'columnAEnrollmentPremiumDollars',
      '12.50',
    );
    await expect(buildPhase6PtcReportedFacts([fractional])).rejects.toThrow('nonnegative whole-dollar amount');

    const inconsistent: StatementDraft = {
      ...blankPtcStatement('annual-local', 'annual-chain-local'),
      monthlyAmounts: blankPtcStatement('annual-months-local', 'annual-months-chain').monthlyAmounts.map((month) => ({
        ...month,
        columnAEnrollmentPremiumDollars: '100',
      })),
      annualTotals: {
        columnAEnrollmentPremiumDollars: '1199',
        columnBSLCSPPremiumDollars: '',
        columnCAdvancePremiumTaxCreditDollars: '',
      },
    };
    await expect(buildPhase6PtcReportedFacts([inconsistent])).rejects.toThrow('annual total does not equal');
  });

  it.each(['1e2', '0x10', '+25', '-0'])('rejects non-decimal amount notation %s', async (value) => {
    const statement = withMonthlyAmount(
      blankPtcStatement(`invalid-number-${value}`, `invalid-number-chain-${value}`),
      1,
      'columnAEnrollmentPremiumDollars',
      value,
    );

    await expect(buildPhase6PtcReportedFacts([statement])).rejects.toThrow('nonnegative whole-dollar amount');
  });

  it('allows the maximum valid 1095-A statement inventory without widening other claim payloads', async () => {
    const fullStatements = Array.from({ length: 25 }, (_, index) => {
      const blank = blankPtcStatement(`statement-${index}`, `chain-${index}`);
      const columnBKey = (Object.keys(blank.annualTotals) as Array<keyof StatementDraft['annualTotals']>)[1]!;
      return {
        ...blank,
        monthlyAmounts: blank.monthlyAmounts.map((month) => ({
          ...month,
          columnAEnrollmentPremiumDollars: '0',
          [columnBKey]: '0',
          columnCAdvancePremiumTaxCreditDollars: '0',
        })),
        annualTotals: {
          ...blank.annualTotals,
          columnAEnrollmentPremiumDollars: '0',
          [columnBKey]: '0',
          columnCAdvancePremiumTaxCreditDollars: '0',
        },
      };
    });
    const report = await buildPhase6PtcReportedFacts(fullStatements);
    const claimFacts = { form1095AReportedFacts: report };

    expect(JSON.stringify(claimFacts).length).toBeGreaterThan(32_000);
    expect(isBoundedPhase6CreditClaimFacts(claimFacts)).toBe(true);
    expect(isBoundedPhase6CreditClaimFacts({ ...claimFacts, unrelated: 'not allowed with the extended bound' })).toBe(false);
    expect(isBoundedPhase6CreditClaimFacts({ otherClaimFacts: 'x'.repeat(32_001) })).toBe(false);
  });

  it('measures the standard payload ceiling in serialized UTF-8 bytes', () => {
    const exactLimitPayload = {
      x: [
        ...Array.from({ length: 31 }, () => 'a'.repeat(1000)),
        'a'.repeat(897),
      ],
    };
    const overLimitByOnePayload = {
      x: [
        ...Array.from({ length: 31 }, () => 'a'.repeat(1000)),
        'a'.repeat(898),
      ],
    };
    const multibytePayload = { otherClaimFacts: Array.from({ length: 20 }, () => 'é'.repeat(1000)) };

    expect(JSON.stringify(exactLimitPayload)).toHaveLength(32_000);
    expect(isBoundedPhase6CreditClaimFacts(exactLimitPayload)).toBe(true);
    expect(isBoundedPhase6CreditClaimFacts(overLimitByOnePayload)).toBe(false);
    expect(JSON.stringify(multibytePayload)).toHaveLength(20_081);
    expect(new TextEncoder().encode(JSON.stringify(multibytePayload)).byteLength).toBeGreaterThan(32_000);
    expect(isBoundedPhase6CreditClaimFacts(multibytePayload)).toBe(false);
  });

  it('measures the extended Form 1095-A payload ceiling in serialized UTF-8 bytes', () => {
    const multibyteForm1095APayload = {
      form1095AReportedFacts: Array.from({ length: 9 }, () =>
        Array.from({ length: 100 }, () => 'é'.repeat(1000))),
    };
    const serialized = JSON.stringify(multibyteForm1095APayload);

    expect(serialized.length).toBeLessThan(1_000_000);
    expect(new TextEncoder().encode(serialized).byteLength).toBeGreaterThan(1_000_000);
    expect(isBoundedPhase6CreditClaimFacts(multibyteForm1095APayload)).toBe(false);
  });
});
