export type TaxYear = 2024 | 2025 | 2026;

export type FilingStatus =
  | "single"
  | "married_jointly"
  | "married_separately"
  | "head_of_household";

export interface TaxBracket {
  limit: number | null;
  rate: number;
}

export interface TaxRuleReference {
  authority: "IRS" | "SSA" | "STATE" | "LOCAL" | "TAX_FOUNDATION" | "INTERNAL_POLICY";
  title: string;
  url: string;
  effectiveTaxYear: TaxYear;
  retrievedAt: string;
}

export interface FederalEitcBand {
  earnedIncomeAmount: number;
  maximumCredit: number;
  phaseoutStart: Record<"married_jointly" | "other", number>;
  phaseoutEnd: Record<"married_jointly" | "other", number>;
}

export interface FederalTaxYearRules {
  taxYear: TaxYear;
  ordinaryIncomeBrackets: Record<FilingStatus, TaxBracket[]>;
  standardDeductions: Record<FilingStatus, number>;
  capitalGains: Record<FilingStatus, { zeroRateLimit: number; fifteenRateLimit: number }>;
  payrollTax: {
    socialSecurityEmployeeRate: number;
    socialSecurityEmployerRate: number;
    socialSecuritySelfEmploymentRate: number;
    medicareEmployeeRate: number;
    medicareEmployerRate: number;
    medicareSelfEmploymentRate: number;
    socialSecurityWageBase: number;
    additionalMedicareRate: number;
    additionalMedicareThresholds: Record<FilingStatus, number>;
    netEarningsMultiplier: number;
  };
  childTaxCredit: {
    amountPerQualifyingChild: number;
    refundableLimit: number;
    otherDependentCredit: number;
    phaseoutStart: Record<FilingStatus, number>;
    phaseoutRatePerThousand: number;
  };
  earnedIncomeCredit: {
    investmentIncomeLimit: number;
    bandsByChildren: Record<0 | 1 | 2 | 3, FederalEitcBand>;
  };
  amt: {
    exemption: Record<FilingStatus, number>;
    phaseoutStart: Record<FilingStatus, number>;
    phaseoutEnd: Record<FilingStatus, number>;
    twentyEightPercentThreshold: Record<FilingStatus, number>;
    phaseoutRate: number;
  };
  obbba?: {
    tipDeduction: {
      maxCap: number;
      phaseoutStart: Record<FilingStatus, number>;
      phaseoutEnd: Record<FilingStatus, number>;
    };
    overtimeDeduction: {
      maxCap: Record<FilingStatus, number>;
      phaseoutStart: Record<FilingStatus, number>;
      phaseoutEnd: Record<FilingStatus, number>;
    };
    seniorDeduction: {
      amount: Record<FilingStatus, number>;
      phaseoutStart: Record<FilingStatus, number>;
      phaseoutEnd: Record<FilingStatus, number>;
    };
  };
  salt: {
    cap: number;
    phaseoutStart: Record<FilingStatus, number>;
    phaseoutEnd: Record<FilingStatus, number>;
  };
  elderlyBlind: {
    marriedAmount: number;
    singleAmount: number;
  };
  dependentCareCredit: {
    maxExpensesOneChild: number;
    maxExpensesTwoOrMore: number;
    initialRate: number;
    minRate: number;
    phaseoutStartAgi: number;
  };
  saversCredit: {
    tiers: Array<{
      maxAgi: Record<FilingStatus, number>;
      rate: number;
    }>;
  };
  charitableLimits: {
    cashAgiLimit: number;
    ordinaryAgiLimit: number;
    capitalGainAgiLimit: number;
  };
  qbi: {
    deductionRate: number;
    threshold: Record<FilingStatus, number>;
    phaseInEnd: Record<FilingStatus, number>;
  };
  retirement: {
    elective401kLimit: number;
    elective401kCatchUpLimit: number;
    iraLimit: number;
    iraCatchUpLimit: number;
    sepDefinedContributionLimit: number;
  };
  sources: TaxRuleReference[];
}

export interface StateTaxStructure {
  stateCode: string;
  hasStateTax: boolean;
  brackets: Record<FilingStatus, TaxBracket[]> | null;
}
