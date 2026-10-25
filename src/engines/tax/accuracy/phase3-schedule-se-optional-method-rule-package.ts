import { deepFreeze } from '@/engines/tax/accuracy/integrity';

export type ScheduleSEOptionalMethodTaxYear = 2024 | 2025 | 2026;
export type ScheduleSEOptionalMethodSourceState = 'final' | 'draft';

export interface ScheduleSEOptionalMethodYearRules {
  readonly taxYear: ScheduleSEOptionalMethodTaxYear;
  readonly ruleId: string;
  readonly ruleVersion: string;
  readonly formulaId: string;
  readonly sourceState: ScheduleSEOptionalMethodSourceState;
  readonly formAuthorityId: string;
  readonly instructionsAuthorityId: string;
  readonly formAuthority: {
    readonly url: string;
    readonly sha256: string;
    readonly locator: string;
  };
  readonly instructionsAuthority: {
    readonly url: string;
    readonly sha256: string;
    readonly locator: string;
  };
  /** Schedule SE Part II line 14 maximum for the optional methods. */
  readonly maxEarningsCents: number;
  /** Farm eligibility: Schedule F line 9 may not exceed this amount. */
  readonly grossFarmIncomeLimitCents: number;
  /** Farm eligibility: adjusted farm net profits must be strictly below this amount. */
  readonly netFarmProfitLimitCents: number;
  /** Nonfarm eligibility: net nonfarm profits must be strictly below this amount. */
  readonly netNonfarmProfitLimitCents: number;
  readonly profitToGrossNumerator: 72_189;
  readonly profitToGrossDenominator: 100_000;
  /** Regularly-self-employed test: actual SE net earnings threshold for each prior year. */
  readonly priorYearEarningsThresholdCents: 40_000;
  /** A current election is allowed only when no more than four prior uses exist. */
  readonly maxPriorYearsUsed: 4;
}

/**
 * Annual Schedule SE Part II rules retained from the exact-year IRS form and
 * instructions. The 2026 row is a draft reference only and is never enabled
 * for calculation by the Phase 3 engine.
 */
export const SCHEDULE_SE_OPTIONAL_METHOD_RULES_BY_YEAR: Readonly<Record<ScheduleSEOptionalMethodTaxYear, ScheduleSEOptionalMethodYearRules>> = deepFreeze({
  2024: {
    taxYear: 2024,
    ruleId: 'FED-SE-OPTIONAL-METHOD-2024',
    ruleVersion: '2024.1.0',
    formulaId: 'schedule-se-part-ii-optional-method-v1',
    sourceState: 'final',
    formAuthorityId: 'irs.schedule-se-form.2024',
    instructionsAuthorityId: 'irs.schedule-se-instructions.2024',
    formAuthority: {
      url: 'https://www.irs.gov/pub/irs-prior/f1040sse--2024.pdf',
      sha256: 'ac8ba97e554b67275d0e888d709e0ecadc9b45634c52cd934fa9bdcfd15179b0',
      locator: 'Schedule SE Part II lines 14–17; line 14 maximum $6,920.',
    },
    instructionsAuthority: {
      url: 'https://www.irs.gov/pub/irs-prior/i1040sse--2024.pdf',
      sha256: '8cc5629c3032491e06b72c968f7dae958e1473d744d7f0a8fd808c71cda7a30b',
      locator: 'Part II: farm and nonfarm eligibility, prior-three-year $400 earnings test, five-use history, line 1b adjustment, and two-thirds method.',
    },
    maxEarningsCents: 692_000,
    grossFarmIncomeLimitCents: 1_038_000,
    netFarmProfitLimitCents: 749_300,
    netNonfarmProfitLimitCents: 749_300,
    profitToGrossNumerator: 72_189,
    profitToGrossDenominator: 100_000,
    priorYearEarningsThresholdCents: 40_000,
    maxPriorYearsUsed: 4,
  },
  2025: {
    taxYear: 2025,
    ruleId: 'FED-SE-OPTIONAL-METHOD-2025',
    ruleVersion: '2025.1.0',
    formulaId: 'schedule-se-part-ii-optional-method-v1',
    sourceState: 'final',
    formAuthorityId: 'irs.schedule-se-form.2025',
    instructionsAuthorityId: 'irs.schedule-se-instructions.2025',
    formAuthority: {
      url: 'https://www.irs.gov/pub/irs-prior/f1040sse--2025.pdf',
      sha256: '05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347',
      locator: 'Schedule SE Part II lines 14–17; line 14 maximum $7,240.',
    },
    instructionsAuthority: {
      url: 'https://www.irs.gov/pub/irs-prior/i1040sse--2025.pdf',
      sha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800',
      locator: 'Part II: farm and nonfarm eligibility, prior-three-year $400 earnings test, five-use history, line 1b adjustment, and two-thirds method.',
    },
    maxEarningsCents: 724_000,
    grossFarmIncomeLimitCents: 1_086_000,
    netFarmProfitLimitCents: 784_000,
    netNonfarmProfitLimitCents: 784_000,
    profitToGrossNumerator: 72_189,
    profitToGrossDenominator: 100_000,
    priorYearEarningsThresholdCents: 40_000,
    maxPriorYearsUsed: 4,
  },
  2026: {
    taxYear: 2026,
    ruleId: 'FED-SE-OPTIONAL-METHOD-2026-DRAFT',
    ruleVersion: '2026-draft.1.0',
    formulaId: 'schedule-se-part-ii-optional-method-draft-v1',
    sourceState: 'draft',
    formAuthorityId: 'irs.schedule-se-form.2026-draft',
    instructionsAuthorityId: 'irs.schedule-se-instructions.2026-draft',
    formAuthority: {
      url: 'https://www.irs.gov/pub/irs-dft/f1040sse--dft.pdf',
      sha256: 'a59fa5dcf2f0a8a5a71c46aa3837e9e8e605eeecc0a666bcb784a368900d141c',
      locator: 'Draft Schedule SE Part II lines 14–17; draft line 14 maximum $7,560.',
    },
    instructionsAuthority: {
      url: 'https://www.irs.gov/pub/irs-dft/i1040sse--dft.pdf',
      sha256: '8c6b42b7d5852813bd03030c05afcd7d3126f3271a463ed007918165a0e388d3',
      locator: 'Draft Part II farm/nonfarm optional-method thresholds and history requirements; draft materials are not filing authority.',
    },
    maxEarningsCents: 756_000,
    grossFarmIncomeLimitCents: 1_134_000,
    netFarmProfitLimitCents: 818_600,
    netNonfarmProfitLimitCents: 818_600,
    profitToGrossNumerator: 72_189,
    profitToGrossDenominator: 100_000,
    priorYearEarningsThresholdCents: 40_000,
    maxPriorYearsUsed: 4,
  },
});

export function getScheduleSEOptionalMethodYearRules(
  taxYear: number,
): ScheduleSEOptionalMethodYearRules | null {
  if (taxYear !== 2024 && taxYear !== 2025 && taxYear !== 2026) return null;
  return SCHEDULE_SE_OPTIONAL_METHOD_RULES_BY_YEAR[taxYear];
}
