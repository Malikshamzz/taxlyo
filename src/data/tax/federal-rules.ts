import type { FederalTaxYearRules, FilingStatus, TaxBracket, TaxYear } from "./types";

const IRS_2024 =
  "https://www.irs.gov/irb/2023-48_IRB";
const IRS_2025 =
  "https://www.irs.gov/irb/2024-45_IRB";
const IRS_2026 =
  "https://www.irs.gov/irb/2025-45_IRB";
const IRS_2026_NEWS =
  "https://www.irs.gov/newsroom/irs-releases-tax-inflation-adjustments-for-tax-year-2026-including-amendments-from-the-one-big-beautiful-bill";
const SSA_WAGE_BASE =
  "https://www.ssa.gov/oact/cola/cbb.html";
const IRS_RETIREMENT_2026 =
  "https://www.irs.gov/newsroom/401k-limit-increases-to-24500-for-2026-ira-limit-increases-to-7500";

function brackets(...items: TaxBracket[]): TaxBracket[] {
  return items;
}

function thresholds(
  marriedJointly: number,
  marriedSeparately: number,
  single: number,
  headOfHousehold: number,
): Record<FilingStatus, number> {
  return {
    single,
    married_jointly: marriedJointly,
    married_separately: marriedSeparately,
    head_of_household: headOfHousehold,
  };
}

export const FEDERAL_TAX_RULES_BY_YEAR: Record<TaxYear, FederalTaxYearRules> = {
  2024: {
    taxYear: 2024,
    ordinaryIncomeBrackets: {
      married_jointly: brackets(
        { limit: 23200, rate: 0.1 },
        { limit: 94300, rate: 0.12 },
        { limit: 201050, rate: 0.22 },
        { limit: 383900, rate: 0.24 },
        { limit: 487450, rate: 0.32 },
        { limit: 731200, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      head_of_household: brackets(
        { limit: 16550, rate: 0.1 },
        { limit: 63100, rate: 0.12 },
        { limit: 100500, rate: 0.22 },
        { limit: 191950, rate: 0.24 },
        { limit: 243700, rate: 0.32 },
        { limit: 609350, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      single: brackets(
        { limit: 11600, rate: 0.1 },
        { limit: 47150, rate: 0.12 },
        { limit: 100525, rate: 0.22 },
        { limit: 191950, rate: 0.24 },
        { limit: 243725, rate: 0.32 },
        { limit: 609350, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      married_separately: brackets(
        { limit: 11600, rate: 0.1 },
        { limit: 47150, rate: 0.12 },
        { limit: 100525, rate: 0.22 },
        { limit: 191950, rate: 0.24 },
        { limit: 243725, rate: 0.32 },
        { limit: 365600, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
    },
    standardDeductions: {
      single: 14600,
      married_jointly: 29200,
      married_separately: 14600,
      head_of_household: 21900,
    },
    capitalGains: {
      married_jointly: { zeroRateLimit: 94050, fifteenRateLimit: 583750 },
      married_separately: { zeroRateLimit: 47025, fifteenRateLimit: 291850 },
      head_of_household: { zeroRateLimit: 63000, fifteenRateLimit: 551350 },
      single: { zeroRateLimit: 47025, fifteenRateLimit: 518900 },
    },
    payrollTax: {
      socialSecurityEmployeeRate: 0.062,
      socialSecurityEmployerRate: 0.062,
      socialSecuritySelfEmploymentRate: 0.124,
      medicareEmployeeRate: 0.0145,
      medicareEmployerRate: 0.0145,
      medicareSelfEmploymentRate: 0.029,
      socialSecurityWageBase: 168600,
      additionalMedicareRate: 0.009,
      additionalMedicareThresholds: thresholds(250000, 125000, 200000, 200000),
      netEarningsMultiplier: 0.9235,
    },
    childTaxCredit: {
      amountPerQualifyingChild: 2000,
      refundableLimit: 1700,
      otherDependentCredit: 500,
      phaseoutStart: thresholds(400000, 200000, 200000, 200000),
      phaseoutRatePerThousand: 50,
    },
    earnedIncomeCredit: {
      investmentIncomeLimit: 11600,
      bandsByChildren: {
        0: {
          earnedIncomeAmount: 8260,
          maximumCredit: 632,
          phaseoutStart: { married_jointly: 17250, other: 10330 },
          phaseoutEnd: { married_jointly: 25511, other: 18591 },
        },
        1: {
          earnedIncomeAmount: 12390,
          maximumCredit: 4213,
          phaseoutStart: { married_jointly: 29640, other: 22720 },
          phaseoutEnd: { married_jointly: 56004, other: 49084 },
        },
        2: {
          earnedIncomeAmount: 17400,
          maximumCredit: 6960,
          phaseoutStart: { married_jointly: 29640, other: 22720 },
          phaseoutEnd: { married_jointly: 62688, other: 55768 },
        },
        3: {
          earnedIncomeAmount: 17400,
          maximumCredit: 7830,
          phaseoutStart: { married_jointly: 29640, other: 22720 },
          phaseoutEnd: { married_jointly: 66819, other: 59899 },
        },
      },
    },
    amt: {
      exemption: thresholds(133300, 66650, 85700, 85700),
      phaseoutStart: thresholds(1218700, 609350, 609350, 609350),
      phaseoutEnd: thresholds(1751900, 875950, 952150, 952150),
      twentyEightPercentThreshold: thresholds(232600, 116300, 232600, 232600),
      phaseoutRate: 0.25,
    },
    salt: {
      cap: 10000,
      phaseoutStart: thresholds(500000, 250000, 250000, 250000),
      phaseoutEnd: thresholds(600000, 300000, 300000, 300000),
    },
    elderlyBlind: {
      marriedAmount: 1550,
      singleAmount: 1950,
    },
    dependentCareCredit: {
      maxExpensesOneChild: 3000,
      maxExpensesTwoOrMore: 6000,
      initialRate: 0.35,
      minRate: 0.20,
      phaseoutStartAgi: 15000,
    },
    saversCredit: {
      tiers: [
        { maxAgi: thresholds(46000, 23000, 23000, 34500), rate: 0.5 },
        { maxAgi: thresholds(50000, 25000, 25000, 37500), rate: 0.2 },
        { maxAgi: thresholds(76500, 38250, 38250, 57375), rate: 0.1 },
      ],
    },
    charitableLimits: {
      cashAgiLimit: 0.60,
      ordinaryAgiLimit: 0.50,
      capitalGainAgiLimit: 0.30,
    },
    qbi: {
      deductionRate: 0.2,
      threshold: thresholds(383900, 191950, 191950, 191950),
      phaseInEnd: thresholds(483900, 241950, 241950, 241950),
    },
    retirement: {
      elective401kLimit: 23000,
      elective401kCatchUpLimit: 7500,
      iraLimit: 7000,
      iraCatchUpLimit: 1000,
      sepDefinedContributionLimit: 69000,
    },
    sources: [
      {
        authority: "IRS",
        title: "Rev. Proc. 2023-34, 2024 inflation adjusted tax items",
        url: IRS_2024,
        effectiveTaxYear: 2024,
        retrievedAt: "2026-05-27",
      },
      {
        authority: "SSA",
        title: "Contribution and benefit base, 2024",
        url: SSA_WAGE_BASE,
        effectiveTaxYear: 2024,
        retrievedAt: "2026-05-27",
      },
    ],
  },
  2025: {
    taxYear: 2025,
    ordinaryIncomeBrackets: {
      married_jointly: brackets(
        { limit: 23850, rate: 0.1 },
        { limit: 96950, rate: 0.12 },
        { limit: 206700, rate: 0.22 },
        { limit: 394600, rate: 0.24 },
        { limit: 501050, rate: 0.32 },
        { limit: 751600, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      head_of_household: brackets(
        { limit: 17000, rate: 0.1 },
        { limit: 64850, rate: 0.12 },
        { limit: 103350, rate: 0.22 },
        { limit: 197300, rate: 0.24 },
        { limit: 250500, rate: 0.32 },
        { limit: 626350, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      single: brackets(
        { limit: 11925, rate: 0.1 },
        { limit: 48475, rate: 0.12 },
        { limit: 103350, rate: 0.22 },
        { limit: 197300, rate: 0.24 },
        { limit: 250525, rate: 0.32 },
        { limit: 626350, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      married_separately: brackets(
        { limit: 11925, rate: 0.1 },
        { limit: 48475, rate: 0.12 },
        { limit: 103350, rate: 0.22 },
        { limit: 197300, rate: 0.24 },
        { limit: 250525, rate: 0.32 },
        { limit: 375800, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
    },
    standardDeductions: {
      single: 15750,
      married_jointly: 31500,
      married_separately: 15750,
      head_of_household: 23625,
    },
    capitalGains: {
      married_jointly: { zeroRateLimit: 96700, fifteenRateLimit: 600050 },
      married_separately: { zeroRateLimit: 48350, fifteenRateLimit: 300000 },
      head_of_household: { zeroRateLimit: 64750, fifteenRateLimit: 566700 },
      single: { zeroRateLimit: 48350, fifteenRateLimit: 533400 },
    },
    payrollTax: {
      socialSecurityEmployeeRate: 0.062,
      socialSecurityEmployerRate: 0.062,
      socialSecuritySelfEmploymentRate: 0.124,
      medicareEmployeeRate: 0.0145,
      medicareEmployerRate: 0.0145,
      medicareSelfEmploymentRate: 0.029,
      socialSecurityWageBase: 176100,
      additionalMedicareRate: 0.009,
      additionalMedicareThresholds: thresholds(250000, 125000, 200000, 200000),
      netEarningsMultiplier: 0.9235,
    },
    childTaxCredit: {
      amountPerQualifyingChild: 2200,
      refundableLimit: 1700,
      otherDependentCredit: 500,
      phaseoutStart: thresholds(400000, 200000, 200000, 200000),
      phaseoutRatePerThousand: 50,
    },
    earnedIncomeCredit: {
      investmentIncomeLimit: 11950,
      bandsByChildren: {
        0: {
          earnedIncomeAmount: 8490,
          maximumCredit: 649,
          phaseoutStart: { married_jointly: 17730, other: 10620 },
          phaseoutEnd: { married_jointly: 26214, other: 19104 },
        },
        1: {
          earnedIncomeAmount: 12730,
          maximumCredit: 4328,
          phaseoutStart: { married_jointly: 30470, other: 23350 },
          phaseoutEnd: { married_jointly: 57554, other: 50434 },
        },
        2: {
          earnedIncomeAmount: 17880,
          maximumCredit: 7152,
          phaseoutStart: { married_jointly: 30470, other: 23350 },
          phaseoutEnd: { married_jointly: 64430, other: 57310 },
        },
        3: {
          earnedIncomeAmount: 17880,
          maximumCredit: 8046,
          phaseoutStart: { married_jointly: 30470, other: 23350 },
          phaseoutEnd: { married_jointly: 68675, other: 61555 },
        },
      },
    },
    amt: {
      exemption: thresholds(137000, 68500, 88100, 88100),
      phaseoutStart: thresholds(1252700, 626350, 626350, 626350),
      phaseoutEnd: thresholds(1800700, 900350, 978750, 978750),
      twentyEightPercentThreshold: thresholds(239100, 119550, 239100, 239100),
      phaseoutRate: 0.25,
    },
    salt: {
      cap: 10000,
      phaseoutStart: thresholds(500000, 250000, 250000, 250000),
      phaseoutEnd: thresholds(600000, 300000, 300000, 300000),
    },
    elderlyBlind: {
      marriedAmount: 1600,
      singleAmount: 2000,
    },
    dependentCareCredit: {
      maxExpensesOneChild: 3000,
      maxExpensesTwoOrMore: 6000,
      initialRate: 0.35,
      minRate: 0.20,
      phaseoutStartAgi: 15000,
    },
    saversCredit: {
      tiers: [
        { maxAgi: thresholds(47000, 23500, 23500, 35250), rate: 0.5 },
        { maxAgi: thresholds(51000, 25500, 25500, 38250), rate: 0.2 },
        { maxAgi: thresholds(78000, 39000, 39000, 58500), rate: 0.1 },
      ],
    },
    charitableLimits: {
      cashAgiLimit: 0.60,
      ordinaryAgiLimit: 0.50,
      capitalGainAgiLimit: 0.30,
    },
    qbi: {
      deductionRate: 0.2,
      threshold: thresholds(394600, 197300, 197300, 197300),
      phaseInEnd: thresholds(494600, 247300, 247300, 247300),
    },
    retirement: {
      elective401kLimit: 23500,
      elective401kCatchUpLimit: 7500,
      iraLimit: 7000,
      iraCatchUpLimit: 1000,
      sepDefinedContributionLimit: 70000,
    },
    sources: [
      {
        authority: "IRS",
        title: "Rev. Proc. 2024-40, 2025 inflation adjusted tax items",
        url: IRS_2025,
        effectiveTaxYear: 2025,
        retrievedAt: "2026-05-27",
      },
      {
        authority: "IRS",
        title: "IR-2025-103 OBBBA standard deduction update for 2025",
        url: IRS_2026_NEWS,
        effectiveTaxYear: 2025,
        retrievedAt: "2026-05-27",
      },
      {
        authority: "SSA",
        title: "Contribution and benefit base, 2025",
        url: SSA_WAGE_BASE,
        effectiveTaxYear: 2025,
        retrievedAt: "2026-05-27",
      },
    ],
  },
  2026: {
    taxYear: 2026,
    ordinaryIncomeBrackets: {
      married_jointly: brackets(
        { limit: 24800, rate: 0.1 },
        { limit: 100800, rate: 0.12 },
        { limit: 211400, rate: 0.22 },
        { limit: 403550, rate: 0.24 },
        { limit: 512450, rate: 0.32 },
        { limit: 768700, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      head_of_household: brackets(
        { limit: 17700, rate: 0.1 },
        { limit: 67450, rate: 0.12 },
        { limit: 105700, rate: 0.22 },
        { limit: 201750, rate: 0.24 },
        { limit: 256200, rate: 0.32 },
        { limit: 640600, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      single: brackets(
        { limit: 12400, rate: 0.1 },
        { limit: 50400, rate: 0.12 },
        { limit: 105700, rate: 0.22 },
        { limit: 201775, rate: 0.24 },
        { limit: 256225, rate: 0.32 },
        { limit: 640600, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
      married_separately: brackets(
        { limit: 12400, rate: 0.1 },
        { limit: 50400, rate: 0.12 },
        { limit: 105700, rate: 0.22 },
        { limit: 201775, rate: 0.24 },
        { limit: 256225, rate: 0.32 },
        { limit: 384350, rate: 0.35 },
        { limit: null, rate: 0.37 },
      ),
    },
    standardDeductions: {
      single: 16100,
      married_jointly: 32200,
      married_separately: 16100,
      head_of_household: 24150,
    },
    capitalGains: {
      married_jointly: { zeroRateLimit: 98900, fifteenRateLimit: 613700 },
      married_separately: { zeroRateLimit: 49450, fifteenRateLimit: 306850 },
      head_of_household: { zeroRateLimit: 66200, fifteenRateLimit: 579600 },
      single: { zeroRateLimit: 49450, fifteenRateLimit: 545500 },
    },
    payrollTax: {
      socialSecurityEmployeeRate: 0.062,
      socialSecurityEmployerRate: 0.062,
      socialSecuritySelfEmploymentRate: 0.124,
      medicareEmployeeRate: 0.0145,
      medicareEmployerRate: 0.0145,
      medicareSelfEmploymentRate: 0.029,
      socialSecurityWageBase: 184500,
      additionalMedicareRate: 0.009,
      additionalMedicareThresholds: thresholds(250000, 125000, 200000, 200000),
      netEarningsMultiplier: 0.9235,
    },
    childTaxCredit: {
      amountPerQualifyingChild: 2200,
      refundableLimit: 1700,
      otherDependentCredit: 500,
      phaseoutStart: thresholds(400000, 200000, 200000, 200000),
      phaseoutRatePerThousand: 50,
    },
    earnedIncomeCredit: {
      investmentIncomeLimit: 12200,
      bandsByChildren: {
        0: {
          earnedIncomeAmount: 8680,
          maximumCredit: 664,
          phaseoutStart: { married_jointly: 18140, other: 10860 },
          phaseoutEnd: { married_jointly: 26820, other: 19540 },
        },
        1: {
          earnedIncomeAmount: 13020,
          maximumCredit: 4427,
          phaseoutStart: { married_jointly: 31160, other: 23890 },
          phaseoutEnd: { married_jointly: 58863, other: 51593 },
        },
        2: {
          earnedIncomeAmount: 18290,
          maximumCredit: 7316,
          phaseoutStart: { married_jointly: 31160, other: 23890 },
          phaseoutEnd: { married_jointly: 65899, other: 58629 },
        },
        3: {
          earnedIncomeAmount: 18290,
          maximumCredit: 8231,
          phaseoutStart: { married_jointly: 31160, other: 23890 },
          phaseoutEnd: { married_jointly: 70244, other: 62974 },
        },
      },
    },
    amt: {
      exemption: thresholds(140200, 70100, 90100, 90100),
      phaseoutStart: thresholds(1000000, 500000, 500000, 500000),
      phaseoutEnd: thresholds(1280400, 640200, 680200, 680200),
      twentyEightPercentThreshold: thresholds(244500, 122250, 244500, 244500),
      phaseoutRate: 0.50,
    },
    obbba: {
      tipDeduction: {
        maxCap: 25000,
        phaseoutStart: thresholds(300000, 150000, 150000, 150000),
        phaseoutEnd: thresholds(400000, 200000, 200000, 200000),
      },
      overtimeDeduction: {
        maxCap: thresholds(25000, 12500, 12500, 12500),
        phaseoutStart: thresholds(300000, 150000, 150000, 150000),
        phaseoutEnd: thresholds(400000, 200000, 200000, 200000),
      },
      seniorDeduction: {
        amount: thresholds(12000, 6000, 6000, 6000),
        phaseoutStart: thresholds(150000, 75000, 75000, 75000),
        phaseoutEnd: thresholds(200000, 100000, 100000, 100000),
      },
    },
    salt: {
      cap: 40400,
      phaseoutStart: thresholds(500000, 250000, 250000, 250000),
      phaseoutEnd: thresholds(600000, 300000, 300000, 300000),
    },
    elderlyBlind: {
      marriedAmount: 1600,
      singleAmount: 2000,
    },
    dependentCareCredit: {
      maxExpensesOneChild: 3000,
      maxExpensesTwoOrMore: 6000,
      initialRate: 0.35,
      minRate: 0.20,
      phaseoutStartAgi: 15000,
    },
    saversCredit: {
      tiers: [
        { maxAgi: thresholds(48000, 24000, 24000, 36000), rate: 0.5 },
        { maxAgi: thresholds(52000, 26000, 26000, 39000), rate: 0.2 },
        { maxAgi: thresholds(79000, 39500, 39500, 59250), rate: 0.1 },
      ],
    },
    charitableLimits: {
      cashAgiLimit: 0.60,
      ordinaryAgiLimit: 0.50,
      capitalGainAgiLimit: 0.30,
    },
    qbi: {
      deductionRate: 0.2,
      threshold: thresholds(403500, 201775, 201750, 201750),
      phaseInEnd: thresholds(553500, 276775, 276750, 276750),
    },
    retirement: {
      elective401kLimit: 24500,
      elective401kCatchUpLimit: 8000,
      iraLimit: 7500,
      iraCatchUpLimit: 1100,
      sepDefinedContributionLimit: 72000,
    },
    sources: [
      {
        authority: "IRS",
        title: "Rev. Proc. 2025-32, 2026 inflation adjusted tax items",
        url: IRS_2026,
        effectiveTaxYear: 2026,
        retrievedAt: "2026-05-27",
      },
      {
        authority: "IRS",
        title: "IR-2025-103, 2026 inflation adjustments and OBBBA changes",
        url: IRS_2026_NEWS,
        effectiveTaxYear: 2026,
        retrievedAt: "2026-05-27",
      },
      {
        authority: "SSA",
        title: "Contribution and benefit base, 2026",
        url: SSA_WAGE_BASE,
        effectiveTaxYear: 2026,
        retrievedAt: "2026-05-27",
      },
      {
        authority: "IRS",
        title: "2026 retirement plan contribution limit announcement",
        url: IRS_RETIREMENT_2026,
        effectiveTaxYear: 2026,
        retrievedAt: "2026-05-27",
      },
    ],
  },
};

export const SUPPORTED_FEDERAL_TAX_YEARS = [2024, 2025, 2026] as const;

export function normalizeTaxYear(taxYear: number | undefined): TaxYear {
  if (taxYear === 2024 || taxYear === 2025 || taxYear === 2026) {
    return taxYear;
  }

  return 2026;
}

export function getFederalTaxRules(taxYear: number | undefined = 2026): FederalTaxYearRules {
  return FEDERAL_TAX_RULES_BY_YEAR[normalizeTaxYear(taxYear)];
}
