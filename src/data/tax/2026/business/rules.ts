import { ALL_STATE_CODES, type StateCode } from "../states/income-tax";
import { getFederalTaxRules } from "../../federal-rules";
import type { TaxRuleReference } from "../../types";

export type BusinessExpenseCategory =
  | "advertising"
  | "bank_fees"
  | "commissions"
  | "contract_labor"
  | "cost_of_goods_sold"
  | "education"
  | "equipment"
  | "home_office"
  | "insurance"
  | "internet_phone"
  | "legal_professional"
  | "meals"
  | "merchant_fees"
  | "office_supplies"
  | "payroll_wages"
  | "payroll_taxes"
  | "platform_fees"
  | "rent"
  | "software"
  | "taxes_licenses"
  | "travel"
  | "utilities"
  | "vehicle"
  | "entertainment"
  | "federal_income_tax"
  | "owner_draw"
  | "penalties"
  | "personal"
  | "political_contributions"
  | "unknown";

export interface BusinessExpenseRule {
  category: BusinessExpenseCategory;
  scheduleCLine: string;
  defaultDeductiblePercent: number;
  requiresBusinessUsePercent: boolean;
  substantiation: string[];
  notes: string[];
}

export interface BusinessBenchmarkRole {
  role:
    | "software_consultant"
    | "management_consultant"
    | "creator_marketer"
    | "ecommerce_operator"
    | "agency_owner"
    | "general_manager";
  label: string;
  annualMarketCompensation: number;
  source: TaxRuleReference;
}

export interface SalesTaxNexusRule {
  stateCode: StateCode;
  stateName: string;
  hasStatewideSalesTax: boolean;
  revenueThreshold: number | null;
  transactionThreshold: number | null;
  thresholdTest: "none" | "sales_only" | "transactions_only" | "either" | "both";
  measurementPeriod: "current_or_prior_calendar_year" | "prior_12_months" | "previous_calendar_year" | "state_specific";
  marketplaceSalesIncluded: "included" | "excluded" | "state_specific";
  localOnly: boolean;
  digitalProductTaxability: "taxable" | "not_taxable" | "mixed" | "review_required";
  saasTaxability: "taxable" | "not_taxable" | "mixed" | "review_required";
  notes: string[];
}

const IRS_PUB_334: TaxRuleReference = {
  authority: "IRS",
  title: "Publication 334, Tax Guide for Small Business",
  url: "https://www.irs.gov/publications/p334",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const IRS_PUB_463: TaxRuleReference = {
  authority: "IRS",
  title: "Publication 463, Travel, Gift, and Car Expenses",
  url: "https://www.irs.gov/publications/p463",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const IRS_PUB_587: TaxRuleReference = {
  authority: "IRS",
  title: "Publication 587, Business Use of Your Home",
  url: "https://www.irs.gov/publications/p587",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const IRS_MILEAGE_2026: TaxRuleReference = {
  authority: "IRS",
  title: "IRS 2026 standard mileage rate announcement",
  url: "https://www.irs.gov/newsroom/irs-sets-2026-business-standard-mileage-rate-at-725-cents-per-mile-up-25-cents",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const IRS_PUB_15: TaxRuleReference = {
  authority: "IRS",
  title: "Publication 15 (Circular E), Employer's Tax Guide",
  url: "https://www.irs.gov/publications/p15",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const IRS_PUB_505: TaxRuleReference = {
  authority: "IRS",
  title: "Publication 505, Tax Withholding and Estimated Tax",
  url: "https://www.irs.gov/publications/p505",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const IRS_S_CORP_COMP: TaxRuleReference = {
  authority: "IRS",
  title: "S corporation compensation and medical insurance issues",
  url: "https://www.irs.gov/businesses/small-businesses-self-employed/s-corporation-compensation-and-medical-insurance-issues",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const IRS_PUB_542: TaxRuleReference = {
  authority: "IRS",
  title: "Publication 542, Corporations",
  url: "https://www.irs.gov/publications/p542",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const SALES_TAX_INSTITUTE_NEXUS: TaxRuleReference = {
  authority: "INTERNAL_POLICY",
  title: "Sales Tax Institute economic nexus state guide, reviewed 2026",
  url: "https://www.salestaxinstitute.com/resources/economic-nexus-state-guide",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const TAXJAR_NEXUS: TaxRuleReference = {
  authority: "INTERNAL_POLICY",
  title: "TaxJar economic nexus laws by state, 2026",
  url: "https://www.taxjar.com/sales-tax/economic-nexus",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

const BLS_OEWS: TaxRuleReference = {
  authority: "INTERNAL_POLICY",
  title: "BLS Occupational Employment and Wage Statistics, May 2025",
  url: "https://www.bls.gov/oes/tables.htm",
  effectiveTaxYear: 2026,
  retrievedAt: "2026-05-27",
};

export const BUSINESS_TAX_SOURCES = {
  IRS_PUB_334,
  IRS_PUB_463,
  IRS_PUB_587,
  IRS_MILEAGE_2026,
  IRS_PUB_15,
  IRS_PUB_505,
  IRS_S_CORP_COMP,
  IRS_PUB_542,
  SALES_TAX_INSTITUTE_NEXUS,
  TAXJAR_NEXUS,
  BLS_OEWS,
} as const;

export const BUSINESS_STANDARD_MILEAGE_RATE_2026 = 0.725;

export const CORPORATE_INCOME_TAX_RATE = 0.21;

export const PAYROLL_TAX_RULES_2026 = {
  ...getFederalTaxRules(2026).payrollTax,
  futaGrossRate: 0.06,
  futaMaximumCreditRate: 0.054,
  futaNetRateWithFullStateCredit: 0.006,
  futaWageBase: 7000,
  defaultStateUnemploymentRate: 0.027,
  defaultStateUnemploymentWageBase: 7000,
  sources: [IRS_PUB_15, getFederalTaxRules(2026).sources.find((source) => source.authority === "SSA")].filter(Boolean) as TaxRuleReference[],
};

export const BUSINESS_EXPENSE_RULES: Record<BusinessExpenseCategory, BusinessExpenseRule> = {
  advertising: {
    category: "advertising",
    scheduleCLine: "8",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["invoice", "campaign record", "business purpose"],
    notes: ["Ordinary and necessary advertising and promotion expenses are generally deductible."],
  },
  bank_fees: {
    category: "bank_fees",
    scheduleCLine: "27a",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["bank statement", "business account evidence"],
    notes: ["Business banking, wire, and loan fees are generally deductible when business-related."],
  },
  commissions: {
    category: "commissions",
    scheduleCLine: "10",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["contract", "invoice", "payment record"],
    notes: ["Commissions and affiliate payouts are generally deductible."],
  },
  contract_labor: {
    category: "contract_labor",
    scheduleCLine: "11",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["Form W-9", "invoice", "payment record", "Form 1099-NEC review"],
    notes: ["Contract labor should be reviewed for worker classification and Form 1099 reporting."],
  },
  cost_of_goods_sold: {
    category: "cost_of_goods_sold",
    scheduleCLine: "42",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["inventory records", "purchase invoices"],
    notes: ["COGS reduces gross receipts through inventory accounting rather than the ordinary expense lines."],
  },
  education: {
    category: "education",
    scheduleCLine: "27a",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["course receipt", "business skill connection"],
    notes: ["Education must maintain or improve skills used in the current business."],
  },
  equipment: {
    category: "equipment",
    scheduleCLine: "13/Form 4562",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: true,
    substantiation: ["receipt", "placed-in-service date", "business use percent"],
    notes: ["Equipment may require depreciation or section 179/bonus depreciation analysis."],
  },
  home_office: {
    category: "home_office",
    scheduleCLine: "30/Form 8829",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: true,
    substantiation: ["exclusive regular use evidence", "square footage", "home expense records"],
    notes: ["Home office requires exclusive and regular business use unless a special exception applies."],
  },
  insurance: {
    category: "insurance",
    scheduleCLine: "15",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["policy", "premium invoice"],
    notes: ["Business liability, E&O, cyber, and similar business insurance are generally deductible."],
  },
  internet_phone: {
    category: "internet_phone",
    scheduleCLine: "25/27a",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: true,
    substantiation: ["bill", "business use allocation"],
    notes: ["Mixed-use phone and internet expenses require a reasonable business-use allocation."],
  },
  legal_professional: {
    category: "legal_professional",
    scheduleCLine: "17",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["engagement letter", "invoice"],
    notes: ["Accounting, legal, bookkeeping, and tax preparation fees for the business are generally deductible."],
  },
  meals: {
    category: "meals",
    scheduleCLine: "24b",
    defaultDeductiblePercent: 0.5,
    requiresBusinessUsePercent: false,
    substantiation: ["receipt", "attendees", "business purpose"],
    notes: ["Most business meals are limited to 50% when the taxpayer or employee is present and the meal is not lavish."],
  },
  merchant_fees: {
    category: "merchant_fees",
    scheduleCLine: "27a",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["processor statement"],
    notes: ["Payment processor and merchant fees are generally deductible."],
  },
  office_supplies: {
    category: "office_supplies",
    scheduleCLine: "18",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["receipt"],
    notes: ["Supplies consumed in the business are generally deductible."],
  },
  payroll_wages: {
    category: "payroll_wages",
    scheduleCLine: "26",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["payroll register", "Form W-2", "employment records"],
    notes: ["Employee wages are deductible by the employer and subject to payroll tax reporting."],
  },
  payroll_taxes: {
    category: "payroll_taxes",
    scheduleCLine: "23",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["Form 941", "Form 940", "state payroll returns"],
    notes: ["Employer payroll taxes are deductible; employee withholding is not an employer expense."],
  },
  platform_fees: {
    category: "platform_fees",
    scheduleCLine: "27a",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["platform statement"],
    notes: ["Marketplace, creator-platform, app-store, and Shopify fees are generally deductible."],
  },
  rent: {
    category: "rent",
    scheduleCLine: "20b",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["lease", "payment record"],
    notes: ["Business property rent is generally deductible."],
  },
  software: {
    category: "software",
    scheduleCLine: "18/27a",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: true,
    substantiation: ["invoice", "business purpose"],
    notes: ["SaaS subscriptions used in the business are generally deductible to the extent of business use."],
  },
  taxes_licenses: {
    category: "taxes_licenses",
    scheduleCLine: "23",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: false,
    substantiation: ["license", "state or local tax bill"],
    notes: ["State/local business taxes and licenses are generally deductible; federal income tax is not."],
  },
  travel: {
    category: "travel",
    scheduleCLine: "24a",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: true,
    substantiation: ["itinerary", "receipts", "business purpose"],
    notes: ["Travel must be away from the tax home and primarily for business to be fully deductible."],
  },
  utilities: {
    category: "utilities",
    scheduleCLine: "25",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: true,
    substantiation: ["utility bill", "business allocation"],
    notes: ["Mixed-use utilities require a reasonable business-use allocation."],
  },
  vehicle: {
    category: "vehicle",
    scheduleCLine: "9",
    defaultDeductiblePercent: 1,
    requiresBusinessUsePercent: true,
    substantiation: ["mileage log", "business purpose", "receipts if actual method"],
    notes: ["Vehicle deductions require either standard mileage or actual expense substantiation."],
  },
  entertainment: {
    category: "entertainment",
    scheduleCLine: "not deductible",
    defaultDeductiblePercent: 0,
    requiresBusinessUsePercent: false,
    substantiation: ["receipt"],
    notes: ["Entertainment is generally nondeductible; separately stated meals may still be evaluated as meals."],
  },
  federal_income_tax: {
    category: "federal_income_tax",
    scheduleCLine: "not deductible",
    defaultDeductiblePercent: 0,
    requiresBusinessUsePercent: false,
    substantiation: ["tax payment record"],
    notes: ["Federal income tax is not deductible as a business expense."],
  },
  owner_draw: {
    category: "owner_draw",
    scheduleCLine: "not deductible",
    defaultDeductiblePercent: 0,
    requiresBusinessUsePercent: false,
    substantiation: ["equity ledger"],
    notes: ["Owner draws and distributions are equity transactions, not deductible expenses."],
  },
  penalties: {
    category: "penalties",
    scheduleCLine: "not deductible",
    defaultDeductiblePercent: 0,
    requiresBusinessUsePercent: false,
    substantiation: ["notice"],
    notes: ["Fines and penalties paid to a government for violating law are generally nondeductible."],
  },
  personal: {
    category: "personal",
    scheduleCLine: "not deductible",
    defaultDeductiblePercent: 0,
    requiresBusinessUsePercent: false,
    substantiation: ["none"],
    notes: ["Personal expenses are not deductible business expenses."],
  },
  political_contributions: {
    category: "political_contributions",
    scheduleCLine: "not deductible",
    defaultDeductiblePercent: 0,
    requiresBusinessUsePercent: false,
    substantiation: ["receipt"],
    notes: ["Political contributions are not deductible business expenses."],
  },
  unknown: {
    category: "unknown",
    scheduleCLine: "review",
    defaultDeductiblePercent: 0,
    requiresBusinessUsePercent: false,
    substantiation: ["receipt", "business purpose"],
    notes: ["Unknown expenses are excluded until categorized."],
  },
};

export const BUSINESS_ROLE_BENCHMARKS_2026: Record<BusinessBenchmarkRole["role"], BusinessBenchmarkRole> = {
  software_consultant: {
    role: "software_consultant",
    label: "Software developer / technical consultant",
    annualMarketCompensation: 133080,
    source: BLS_OEWS,
  },
  management_consultant: {
    role: "management_consultant",
    label: "Management analyst / consultant",
    annualMarketCompensation: 108100,
    source: BLS_OEWS,
  },
  creator_marketer: {
    role: "creator_marketer",
    label: "Media, communications, or creator marketing lead",
    annualMarketCompensation: 70300,
    source: BLS_OEWS,
  },
  ecommerce_operator: {
    role: "ecommerce_operator",
    label: "Operations manager / ecommerce operator",
    annualMarketCompensation: 81720,
    source: BLS_OEWS,
  },
  agency_owner: {
    role: "agency_owner",
    label: "Advertising, promotions, or marketing manager",
    annualMarketCompensation: 165600,
    source: BLS_OEWS,
  },
  general_manager: {
    role: "general_manager",
    label: "General and operations manager",
    annualMarketCompensation: 122090,
    source: BLS_OEWS,
  },
};

const DEFAULT_NEXUS_RULE: Omit<SalesTaxNexusRule, "stateCode" | "stateName"> = {
  hasStatewideSalesTax: true,
  revenueThreshold: 100000,
  transactionThreshold: null,
  thresholdTest: "sales_only",
  measurementPeriod: "current_or_prior_calendar_year",
  marketplaceSalesIncluded: "state_specific",
  localOnly: false,
  digitalProductTaxability: "review_required",
  saasTaxability: "review_required",
  notes: ["Default remote-seller economic nexus threshold. Review state sourcing and marketplace rules before registration."],
};

const STATE_NAMES: Record<StateCode, string> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California",
  CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida",
  GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana",
  IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine",
  MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi",
  MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire",
  NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota",
  OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island",
  SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin",
  WY: "Wyoming",
};

const NEXUS_OVERRIDES: Partial<Record<StateCode, Partial<SalesTaxNexusRule>>> = {
  AL: { revenueThreshold: 250000 },
  AK: {
    hasStatewideSalesTax: false,
    revenueThreshold: 100000,
    localOnly: true,
    notes: ["Alaska has no statewide sales tax; local jurisdictions may require remote seller collection through local code adoption."],
  },
  CA: { revenueThreshold: 500000 },
  CT: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "both" },
  DC: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  DE: {
    hasStatewideSalesTax: false,
    revenueThreshold: null,
    transactionThreshold: null,
    thresholdTest: "none",
    digitalProductTaxability: "not_taxable",
    saasTaxability: "not_taxable",
    notes: ["Delaware has no statewide sales tax."],
  },
  HI: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  IL: { revenueThreshold: 100000, transactionThreshold: null, thresholdTest: "sales_only" },
  KY: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  MD: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  MI: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  MN: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  MS: { revenueThreshold: 250000 },
  MT: {
    hasStatewideSalesTax: false,
    revenueThreshold: null,
    transactionThreshold: null,
    thresholdTest: "none",
    digitalProductTaxability: "not_taxable",
    saasTaxability: "not_taxable",
    notes: ["Montana has no statewide sales tax."],
  },
  NE: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  NH: {
    hasStatewideSalesTax: false,
    revenueThreshold: null,
    transactionThreshold: null,
    thresholdTest: "none",
    digitalProductTaxability: "not_taxable",
    saasTaxability: "not_taxable",
    notes: ["New Hampshire has no statewide sales tax."],
  },
  NJ: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  NY: { revenueThreshold: 500000, transactionThreshold: 100, thresholdTest: "both", measurementPeriod: "prior_12_months" },
  OH: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  OR: {
    hasStatewideSalesTax: false,
    revenueThreshold: null,
    transactionThreshold: null,
    thresholdTest: "none",
    digitalProductTaxability: "not_taxable",
    saasTaxability: "not_taxable",
    notes: ["Oregon has no statewide sales tax."],
  },
  RI: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  SD: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  TX: { revenueThreshold: 500000 },
  UT: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  VT: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  VA: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  WV: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
  WY: { revenueThreshold: 100000, transactionThreshold: 200, thresholdTest: "either" },
};

const DIGITAL_TAXABILITY_OVERRIDES: Partial<Record<StateCode, Partial<Pick<SalesTaxNexusRule, "digitalProductTaxability" | "saasTaxability">>>> = {
  AL: { digitalProductTaxability: "mixed", saasTaxability: "mixed" },
  AZ: { digitalProductTaxability: "mixed", saasTaxability: "mixed" },
  CT: { digitalProductTaxability: "taxable", saasTaxability: "taxable" },
  DC: { digitalProductTaxability: "taxable", saasTaxability: "mixed" },
  HI: { digitalProductTaxability: "taxable", saasTaxability: "taxable" },
  IA: { digitalProductTaxability: "taxable", saasTaxability: "taxable" },
  MA: { digitalProductTaxability: "mixed", saasTaxability: "mixed" },
  MD: { digitalProductTaxability: "taxable", saasTaxability: "mixed" },
  NY: { digitalProductTaxability: "mixed", saasTaxability: "mixed" },
  OH: { digitalProductTaxability: "mixed", saasTaxability: "mixed" },
  PA: { digitalProductTaxability: "taxable", saasTaxability: "taxable" },
  SD: { digitalProductTaxability: "taxable", saasTaxability: "taxable" },
  TX: { digitalProductTaxability: "taxable", saasTaxability: "taxable" },
  WA: { digitalProductTaxability: "taxable", saasTaxability: "taxable" },
};

export const SALES_TAX_NEXUS_RULES_2026: Record<StateCode, SalesTaxNexusRule> = Object.fromEntries(
  ALL_STATE_CODES.map((stateCode) => [
    stateCode,
    {
      stateCode,
      stateName: STATE_NAMES[stateCode],
      ...DEFAULT_NEXUS_RULE,
      ...(NEXUS_OVERRIDES[stateCode] ?? {}),
      ...(DIGITAL_TAXABILITY_OVERRIDES[stateCode] ?? {}),
    },
  ]),
) as Record<StateCode, SalesTaxNexusRule>;

export function getSalesTaxNexusRule(stateCode: string): SalesTaxNexusRule | undefined {
  return SALES_TAX_NEXUS_RULES_2026[stateCode.toUpperCase() as StateCode];
}
