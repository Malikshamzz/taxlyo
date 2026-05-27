import type { FilingStatus, StateTaxStructure, TaxBracket, TaxRuleReference } from "../../types";

export type StateCode =
  | "AL" | "AK" | "AZ" | "AR" | "CA" | "CO" | "CT" | "DE" | "DC" | "FL"
  | "GA" | "HI" | "ID" | "IL" | "IN" | "IA" | "KS" | "KY" | "LA" | "ME"
  | "MD" | "MA" | "MI" | "MN" | "MS" | "MO" | "MT" | "NE" | "NV" | "NH"
  | "NJ" | "NM" | "NY" | "NC" | "ND" | "OH" | "OK" | "OR" | "PA" | "RI"
  | "SC" | "SD" | "TN" | "TX" | "UT" | "VT" | "VA" | "WA" | "WV" | "WI"
  | "WY";

export interface LocalIncomeTaxRule {
  locality: string;
  rate: number;
  appliesTo: "resident" | "nonresident" | "all";
  description: string;
}

export interface StatePayrollTaxRule {
  id: string;
  rate: number;
  wageBase: number | null;
  description: string;
}

export interface StateTaxRuleSet2026 {
  stateCode: StateCode;
  stateName: string;
  taxYear: 2026;
  hasStateTax: boolean;
  brackets: Record<FilingStatus, TaxBracket[]> | null;
  standardDeduction: Partial<Record<FilingStatus, number>>;
  personalExemption: Partial<Record<FilingStatus, number>>;
  credits: string[];
  localIncomeTaxes: LocalIncomeTaxRule[];
  payrollTaxes: StatePayrollTaxRule[];
  capitalGainsTreatment: "ordinary" | "none" | "preferential" | "deduction" | "surcharge";
  retirementIncomeTreatment: string;
  reciprocityStates: StateCode[];
  annualFranchiseFee: number;
  grossReceiptsTaxRate: number;
  methodologyNotes: string[];
  sources: TaxRuleReference[];
}

const TAX_FOUNDATION_2026: TaxRuleReference = {
  authority: "TAX_FOUNDATION",
  title: "State Individual Income Tax Rates and Brackets, 2026",
  url: "https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const STATE_SOURCE_2026: TaxRuleReference = {
  authority: "STATE",
  title: "State revenue department tax table and instruction source",
  url: "https://www.taxadmin.org/state-tax-agencies",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

function fromLowerBounds(bounds: { over: number; rate: number }[]): TaxBracket[] {
  return bounds.map((bracket, index) => ({
    limit: bounds[index + 1]?.over ?? null,
    rate: bracket.rate,
  }));
}

function scaleBounds(
  bounds: { over: number; rate: number }[],
  multiplier: number,
): { over: number; rate: number }[] {
  return bounds.map((bracket) => ({
    over: Math.round(bracket.over * multiplier),
    rate: bracket.rate,
  }));
}

function statusBrackets(
  singleBounds: { over: number; rate: number }[],
  options: { jointMultiplier?: number; separateMultiplier?: number; headMultiplier?: number } = {},
): Record<FilingStatus, TaxBracket[]> {
  const jointMultiplier = options.jointMultiplier ?? 2;
  const separateMultiplier = options.separateMultiplier ?? 1;
  const headMultiplier = options.headMultiplier ?? options.jointMultiplier ?? 1.5;

  return {
    single: fromLowerBounds(singleBounds),
    married_jointly: fromLowerBounds(scaleBounds(singleBounds, jointMultiplier)),
    married_separately: fromLowerBounds(scaleBounds(singleBounds, separateMultiplier)),
    head_of_household: fromLowerBounds(scaleBounds(singleBounds, headMultiplier)),
  };
}

function flat(rate: number): Record<FilingStatus, TaxBracket[]> {
  return {
    single: [{ limit: null, rate }],
    married_jointly: [{ limit: null, rate }],
    married_separately: [{ limit: null, rate }],
    head_of_household: [{ limit: null, rate }],
  };
}

function noTax(
  stateCode: StateCode,
  stateName: string,
  notes: string[] = [],
  overrides: Partial<StateTaxRuleSet2026> = {},
): StateTaxRuleSet2026 {
  return {
    stateCode,
    stateName,
    taxYear: 2026,
    hasStateTax: false,
    brackets: null,
    standardDeduction: {},
    personalExemption: {},
    credits: [],
    localIncomeTaxes: [],
    payrollTaxes: [],
    capitalGainsTreatment: "none",
    retirementIncomeTreatment: "No broad individual wage income tax.",
    reciprocityStates: [],
    annualFranchiseFee: 0,
    grossReceiptsTaxRate: 0,
    methodologyNotes: notes,
    sources: [TAX_FOUNDATION_2026, STATE_SOURCE_2026],
    ...overrides,
  };
}

function taxableState(
  stateCode: StateCode,
  stateName: string,
  brackets: Record<FilingStatus, TaxBracket[]>,
  overrides: Partial<StateTaxRuleSet2026> = {},
): StateTaxRuleSet2026 {
  return {
    stateCode,
    stateName,
    taxYear: 2026,
    hasStateTax: true,
    brackets,
    standardDeduction: {},
    personalExemption: {},
    credits: [],
    localIncomeTaxes: [],
    payrollTaxes: [],
    capitalGainsTreatment: "ordinary",
    retirementIncomeTreatment: "State-specific exclusions are applied upstream when a state taxable income input is provided.",
    reciprocityStates: [],
    annualFranchiseFee: 0,
    grossReceiptsTaxRate: 0,
    methodologyNotes: [
      "State engine expects state taxable income unless calculateStateIncomeTax is called with inputIsPreDeductionIncome.",
      "Credits and exclusions are represented as rule metadata and applied only when explicit inputs are available.",
    ],
    sources: [TAX_FOUNDATION_2026, STATE_SOURCE_2026],
    ...overrides,
  };
}

export const ALL_STATE_CODES: StateCode[] = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL",
  "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME",
  "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH",
  "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI",
  "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI",
  "WY",
];

export const STATE_TAX_RULES_2026: Record<StateCode, StateTaxRuleSet2026> = {
  AL: taxableState("AL", "Alabama", statusBrackets([
    { over: 0, rate: 0.02 },
    { over: 500, rate: 0.04 },
    { over: 3000, rate: 0.05 },
  ]), {
    standardDeduction: { single: 3000, married_jointly: 8500, married_separately: 4250, head_of_household: 3000 },
    personalExemption: { single: 1500, married_jointly: 3000, married_separately: 1500, head_of_household: 1500 },
  }),
  AK: noTax("AK", "Alaska", ["Alaska does not impose a broad individual income tax."]),
  AZ: taxableState("AZ", "Arizona", flat(0.025), {
    standardDeduction: { single: 14600, married_jointly: 29200, married_separately: 14600, head_of_household: 21900 },
  }),
  AR: taxableState("AR", "Arkansas", statusBrackets([
    { over: 0, rate: 0.02 },
    { over: 5300, rate: 0.039 },
  ]), {
    standardDeduction: { single: 2340, married_jointly: 4680, married_separately: 2340, head_of_household: 2340 },
  }),
  CA: taxableState("CA", "California", {
    single: [
      { limit: 10756, rate: 0.01 },
      { limit: 25499, rate: 0.02 },
      { limit: 40245, rate: 0.04 },
      { limit: 55866, rate: 0.06 },
      { limit: 70606, rate: 0.08 },
      { limit: 360659, rate: 0.093 },
      { limit: 432787, rate: 0.103 },
      { limit: 721314, rate: 0.113 },
      { limit: null, rate: 0.123 },
    ],
    married_jointly: [
      { limit: 21512, rate: 0.01 },
      { limit: 50998, rate: 0.02 },
      { limit: 80490, rate: 0.04 },
      { limit: 111732, rate: 0.06 },
      { limit: 141212, rate: 0.08 },
      { limit: 721318, rate: 0.093 },
      { limit: 865574, rate: 0.103 },
      { limit: 1442628, rate: 0.113 },
      { limit: null, rate: 0.123 },
    ],
    married_separately: [
      { limit: 10756, rate: 0.01 },
      { limit: 25499, rate: 0.02 },
      { limit: 40245, rate: 0.04 },
      { limit: 55866, rate: 0.06 },
      { limit: 70606, rate: 0.08 },
      { limit: 360659, rate: 0.093 },
      { limit: 432787, rate: 0.103 },
      { limit: 721314, rate: 0.113 },
      { limit: null, rate: 0.123 },
    ],
    head_of_household: [
      { limit: 21527, rate: 0.01 },
      { limit: 51000, rate: 0.02 },
      { limit: 65744, rate: 0.04 },
      { limit: 81364, rate: 0.06 },
      { limit: 96107, rate: 0.08 },
      { limit: 490493, rate: 0.093 },
      { limit: 588593, rate: 0.103 },
      { limit: 980987, rate: 0.113 },
      { limit: null, rate: 0.123 },
    ],
  }, {
    standardDeduction: { single: 5404, married_jointly: 10808, married_separately: 5404, head_of_household: 10808 },
    capitalGainsTreatment: "ordinary",
    annualFranchiseFee: 800,
    methodologyNotes: [
      "California ordinary brackets are indexed and include the 12.3% top ordinary bracket; mental health services tax is modeled as a surcharge in state calculations.",
      "California LLC/franchise tax is surfaced separately for business comparisons.",
    ],
  }),
  CO: taxableState("CO", "Colorado", flat(0.044)),
  CT: taxableState("CT", "Connecticut", statusBrackets([
    { over: 0, rate: 0.02 },
    { over: 10000, rate: 0.045 },
    { over: 50000, rate: 0.055 },
    { over: 100000, rate: 0.06 },
    { over: 200000, rate: 0.065 },
    { over: 250000, rate: 0.069 },
    { over: 500000, rate: 0.0699 },
  ])),
  DE: taxableState("DE", "Delaware", statusBrackets([
    { over: 0, rate: 0 },
    { over: 2000, rate: 0.022 },
    { over: 5000, rate: 0.039 },
    { over: 10000, rate: 0.048 },
    { over: 20000, rate: 0.052 },
    { over: 25000, rate: 0.0555 },
    { over: 60000, rate: 0.066 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 })),
  DC: taxableState("DC", "District of Columbia", statusBrackets([
    { over: 0, rate: 0.04 },
    { over: 10000, rate: 0.06 },
    { over: 40000, rate: 0.065 },
    { over: 60000, rate: 0.085 },
    { over: 250000, rate: 0.0925 },
    { over: 500000, rate: 0.0975 },
    { over: 1000000, rate: 0.1075 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 })),
  FL: noTax("FL", "Florida", ["Florida does not impose a broad individual income tax."]),
  GA: taxableState("GA", "Georgia", flat(0.0499)),
  HI: taxableState("HI", "Hawaii", statusBrackets([
    { over: 0, rate: 0.014 },
    { over: 2400, rate: 0.032 },
    { over: 4800, rate: 0.055 },
    { over: 9600, rate: 0.064 },
    { over: 14400, rate: 0.068 },
    { over: 19200, rate: 0.072 },
    { over: 24000, rate: 0.076 },
    { over: 36000, rate: 0.079 },
    { over: 48000, rate: 0.0825 },
    { over: 150000, rate: 0.09 },
    { over: 175000, rate: 0.10 },
    { over: 200000, rate: 0.11 },
  ])),
  ID: taxableState("ID", "Idaho", statusBrackets([
    { over: 0, rate: 0 },
    { over: 5000, rate: 0.053 },
  ])),
  IL: taxableState("IL", "Illinois", flat(0.0495)),
  IN: taxableState("IN", "Indiana", flat(0.03), {
    localIncomeTaxes: [
      { locality: "county", rate: 0.015, appliesTo: "resident", description: "County income tax varies by Indiana county; 1.5% is an explicit user-provided fallback only." },
    ],
  }),
  IA: taxableState("IA", "Iowa", flat(0.038)),
  KS: taxableState("KS", "Kansas", statusBrackets([
    { over: 0, rate: 0.052 },
    { over: 23000, rate: 0.0558 },
  ])),
  KY: taxableState("KY", "Kentucky", flat(0.035)),
  LA: taxableState("LA", "Louisiana", flat(0.03)),
  ME: taxableState("ME", "Maine", statusBrackets([
    { over: 0, rate: 0.058 },
    { over: 26850, rate: 0.0675 },
    { over: 63450, rate: 0.0715 },
  ])),
  MD: taxableState("MD", "Maryland", statusBrackets([
    { over: 0, rate: 0.02 },
    { over: 1000, rate: 0.03 },
    { over: 2000, rate: 0.04 },
    { over: 3000, rate: 0.0475 },
    { over: 100000, rate: 0.05 },
    { over: 125000, rate: 0.0525 },
    { over: 150000, rate: 0.055 },
    { over: 250000, rate: 0.0575 },
  ]), {
    localIncomeTaxes: [
      { locality: "county", rate: 0.032, appliesTo: "resident", description: "Maryland county income tax varies by county; this fallback requires an explicit locality match or provided local rate." },
    ],
  }),
  MA: taxableState("MA", "Massachusetts", statusBrackets([
    { over: 0, rate: 0.05 },
    { over: 1000000, rate: 0.09 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 }), {
    capitalGainsTreatment: "ordinary",
    methodologyNotes: ["Massachusetts includes the 4% surtax on taxable income above $1 million."],
  }),
  MI: taxableState("MI", "Michigan", flat(0.0425), {
    localIncomeTaxes: [
      { locality: "Detroit", rate: 0.024, appliesTo: "resident", description: "Detroit resident city income tax." },
      { locality: "Detroit nonresident", rate: 0.012, appliesTo: "nonresident", description: "Detroit nonresident city income tax." },
    ],
  }),
  MN: taxableState("MN", "Minnesota", statusBrackets([
    { over: 0, rate: 0.0535 },
    { over: 33070, rate: 0.068 },
    { over: 108320, rate: 0.0785 },
    { over: 193240, rate: 0.0985 },
  ])),
  MS: taxableState("MS", "Mississippi", statusBrackets([
    { over: 0, rate: 0 },
    { over: 10000, rate: 0.04 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 })),
  MO: taxableState("MO", "Missouri", statusBrackets([
    { over: 0, rate: 0 },
    { over: 1299, rate: 0.02 },
    { over: 2598, rate: 0.025 },
    { over: 3897, rate: 0.03 },
    { over: 5196, rate: 0.035 },
    { over: 6495, rate: 0.04 },
    { over: 7794, rate: 0.045 },
    { over: 9093, rate: 0.047 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 }), {
    capitalGainsTreatment: "deduction",
    methodologyNotes: ["Missouri capital gains deductions should be applied before calling this progressive income tax function."],
  }),
  MT: taxableState("MT", "Montana", statusBrackets([
    { over: 0, rate: 0.047 },
    { over: 21100, rate: 0.059 },
  ])),
  NE: taxableState("NE", "Nebraska", statusBrackets([
    { over: 0, rate: 0.0246 },
    { over: 3700, rate: 0.0351 },
    { over: 22170, rate: 0.044 },
    { over: 35730, rate: 0.0455 },
  ])),
  NV: noTax("NV", "Nevada", ["Nevada does not impose a broad individual income tax."]),
  NH: noTax("NH", "New Hampshire", ["New Hampshire repealed its interest and dividends tax for tax years beginning after 2024."]),
  NJ: taxableState("NJ", "New Jersey", {
    single: fromLowerBounds([
      { over: 0, rate: 0.014 },
      { over: 20000, rate: 0.0175 },
      { over: 35000, rate: 0.035 },
      { over: 40000, rate: 0.05525 },
      { over: 75000, rate: 0.0637 },
      { over: 500000, rate: 0.0897 },
      { over: 1000000, rate: 0.1075 },
    ]),
    married_jointly: fromLowerBounds([
      { over: 0, rate: 0.014 },
      { over: 20000, rate: 0.0175 },
      { over: 50000, rate: 0.0245 },
      { over: 70000, rate: 0.035 },
      { over: 80000, rate: 0.05525 },
      { over: 150000, rate: 0.0637 },
      { over: 500000, rate: 0.0897 },
      { over: 1000000, rate: 0.1075 },
    ]),
    married_separately: fromLowerBounds([
      { over: 0, rate: 0.014 },
      { over: 20000, rate: 0.0175 },
      { over: 35000, rate: 0.035 },
      { over: 40000, rate: 0.05525 },
      { over: 75000, rate: 0.0637 },
      { over: 500000, rate: 0.0897 },
      { over: 1000000, rate: 0.1075 },
    ]),
    head_of_household: fromLowerBounds([
      { over: 0, rate: 0.014 },
      { over: 20000, rate: 0.0175 },
      { over: 50000, rate: 0.0245 },
      { over: 70000, rate: 0.035 },
      { over: 80000, rate: 0.05525 },
      { over: 150000, rate: 0.0637 },
      { over: 500000, rate: 0.0897 },
      { over: 1000000, rate: 0.1075 },
    ]),
  }),
  NM: taxableState("NM", "New Mexico", statusBrackets([
    { over: 0, rate: 0.017 },
    { over: 5500, rate: 0.032 },
    { over: 11000, rate: 0.047 },
    { over: 16000, rate: 0.049 },
    { over: 210000, rate: 0.059 },
  ])),
  NY: taxableState("NY", "New York", {
    single: [
      { limit: 8500, rate: 0.04 },
      { limit: 11700, rate: 0.045 },
      { limit: 13900, rate: 0.0525 },
      { limit: 80650, rate: 0.055 },
      { limit: 215400, rate: 0.06 },
      { limit: 1077550, rate: 0.0685 },
      { limit: 5000000, rate: 0.0965 },
      { limit: 25000000, rate: 0.103 },
      { limit: null, rate: 0.109 },
    ],
    married_jointly: [
      { limit: 17150, rate: 0.04 },
      { limit: 23600, rate: 0.045 },
      { limit: 27900, rate: 0.0525 },
      { limit: 161550, rate: 0.055 },
      { limit: 323200, rate: 0.06 },
      { limit: 2155350, rate: 0.0685 },
      { limit: 5000000, rate: 0.0965 },
      { limit: 25000000, rate: 0.103 },
      { limit: null, rate: 0.109 },
    ],
    married_separately: [
      { limit: 8500, rate: 0.04 },
      { limit: 11700, rate: 0.045 },
      { limit: 13900, rate: 0.0525 },
      { limit: 80650, rate: 0.055 },
      { limit: 215400, rate: 0.06 },
      { limit: 1077550, rate: 0.0685 },
      { limit: 5000000, rate: 0.0965 },
      { limit: 25000000, rate: 0.103 },
      { limit: null, rate: 0.109 },
    ],
    head_of_household: [
      { limit: 12800, rate: 0.04 },
      { limit: 17650, rate: 0.045 },
      { limit: 20900, rate: 0.0525 },
      { limit: 107650, rate: 0.055 },
      { limit: 269300, rate: 0.06 },
      { limit: 1616450, rate: 0.0685 },
      { limit: 5000000, rate: 0.0965 },
      { limit: 25000000, rate: 0.103 },
      { limit: null, rate: 0.109 },
    ],
  }, {
    localIncomeTaxes: [
      { locality: "NYC", rate: 0.03078, appliesTo: "resident", description: "New York City resident income tax floor; exact NYC brackets are resolved by the local tax resolver." },
      { locality: "Yonkers", rate: 0.1675, appliesTo: "resident", description: "Yonkers resident surcharge as a percentage of New York State tax." },
    ],
  }),
  NC: taxableState("NC", "North Carolina", flat(0.0399)),
  ND: taxableState("ND", "North Dakota", statusBrackets([
    { over: 0, rate: 0 },
    { over: 48475, rate: 0.0195 },
    { over: 244825, rate: 0.025 },
  ])),
  OH: taxableState("OH", "Ohio", statusBrackets([
    { over: 0, rate: 0 },
    { over: 26050, rate: 0.0275 },
    { over: 100000, rate: 0.035 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 }), {
    localIncomeTaxes: [
      { locality: "municipal", rate: 0.02, appliesTo: "all", description: "Ohio municipal income taxes vary by city; this is an explicit fallback only." },
    ],
  }),
  OK: taxableState("OK", "Oklahoma", statusBrackets([
    { over: 0, rate: 0.0025 },
    { over: 1000, rate: 0.0075 },
    { over: 2500, rate: 0.0175 },
    { over: 3750, rate: 0.0275 },
    { over: 4900, rate: 0.0375 },
    { over: 7200, rate: 0.0475 },
  ])),
  OR: taxableState("OR", "Oregon", statusBrackets([
    { over: 0, rate: 0.0475 },
    { over: 4300, rate: 0.0675 },
    { over: 10750, rate: 0.0875 },
    { over: 125000, rate: 0.099 },
  ])),
  PA: taxableState("PA", "Pennsylvania", flat(0.0307), {
    localIncomeTaxes: [
      { locality: "Philadelphia", rate: 0.0375, appliesTo: "resident", description: "Philadelphia resident wage tax rounded for planning; exact annual city rate table should be used for filing." },
      { locality: "Pittsburgh", rate: 0.01, appliesTo: "resident", description: "Pittsburgh earned income tax." },
    ],
  }),
  RI: taxableState("RI", "Rhode Island", statusBrackets([
    { over: 0, rate: 0.0375 },
    { over: 77450, rate: 0.0475 },
    { over: 176050, rate: 0.0599 },
  ])),
  SC: taxableState("SC", "South Carolina", statusBrackets([
    { over: 0, rate: 0 },
    { over: 3460, rate: 0.03 },
    { over: 17330, rate: 0.062 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 })),
  SD: noTax("SD", "South Dakota", ["South Dakota does not impose a broad individual income tax."]),
  TN: noTax("TN", "Tennessee", ["Tennessee does not impose a broad individual income tax."]),
  TX: noTax("TX", "Texas", ["Texas does not impose a broad individual income tax."]),
  UT: taxableState("UT", "Utah", flat(0.0455)),
  VT: taxableState("VT", "Vermont", statusBrackets([
    { over: 0, rate: 0.0335 },
    { over: 47900, rate: 0.066 },
    { over: 116650, rate: 0.076 },
    { over: 242550, rate: 0.0875 },
  ])),
  VA: taxableState("VA", "Virginia", statusBrackets([
    { over: 0, rate: 0.02 },
    { over: 3000, rate: 0.03 },
    { over: 5000, rate: 0.05 },
    { over: 17000, rate: 0.0575 },
  ], { jointMultiplier: 1, headMultiplier: 1, separateMultiplier: 1 })),
  WA: noTax("WA", "Washington", ["Washington has no broad wage income tax but taxes certain high-income capital gains."], {
    capitalGainsTreatment: "surcharge",
    grossReceiptsTaxRate: 0.015,
    methodologyNotes: [
      "Washington B&O gross receipts tax is business-activity-specific; 1.5% is used only for service-business planning comparisons.",
      "Washington capital gains excise tax is resolved only when longTermCapitalGains are provided to calculateStateIncomeTax.",
    ],
  }),
  WV: taxableState("WV", "West Virginia", statusBrackets([
    { over: 0, rate: 0.0236 },
    { over: 10000, rate: 0.0315 },
    { over: 25000, rate: 0.0354 },
    { over: 40000, rate: 0.0472 },
    { over: 60000, rate: 0.0512 },
  ])),
  WI: taxableState("WI", "Wisconsin", statusBrackets([
    { over: 0, rate: 0.035 },
    { over: 14760, rate: 0.044 },
    { over: 29520, rate: 0.053 },
    { over: 325170, rate: 0.0765 },
  ])),
  WY: noTax("WY", "Wyoming", ["Wyoming does not impose a broad individual income tax."]),
};

export const STATE_TAX_STRUCTURES: Record<string, StateTaxStructure> =
  Object.fromEntries(
    ALL_STATE_CODES.map((stateCode) => {
      const rules = STATE_TAX_RULES_2026[stateCode];
      return [
        stateCode,
        {
          stateCode,
          hasStateTax: rules.hasStateTax,
          brackets: rules.brackets,
        },
      ];
    }),
  ) as Record<string, StateTaxStructure>;

export function getStateTaxRuleSet2026(stateCode: string): StateTaxRuleSet2026 | undefined {
  return STATE_TAX_RULES_2026[stateCode.toUpperCase() as StateCode];
}
