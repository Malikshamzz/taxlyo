import type {
  BusinessEntity,
  TaxProfile,
  TaxProfileDeduction,
  TaxProfileIncomeSource,
} from "@/services/tax-engine";
import type { FilingStatus } from "@/data/tax";

export const DEFAULT_PROFILE_TAX_YEAR = 2026;

export type QuarterlyPaymentPreference = "safe_harbor" | "current_year" | "manual" | "none";

export interface OnboardingProfileInput {
  userId?: string | null;
  email?: string | null;
  fullName?: string | null;
  state?: string | null;
  city?: string | null;
  filingStatus?: FilingStatus | null;
  businessType?: BusinessEntity | null;
  estimatedIncome?: string | null;
  annualRetirementContribution?: number | null;
  retirementPlanType?: string | null;
  healthcareDeductionEstimate?: number | null;
  quarterlyPaymentPreference?: QuarterlyPaymentPreference | null;
  taxOptimizationGoals?: string[] | null;
  aiPersonalizationEnabled?: boolean | null;
}

export interface StateAwareDefaults {
  stateCode: string;
  locality: string | null;
  localTaxReviewRequired: boolean;
  noIncomeTaxState: boolean;
  estimatedAnnualIncome: number;
  estimatedBusinessDeductions: number;
  estimatedHealthcareDeductions: number;
  estimatedRetirementContribution: number;
  defaultGrowthRate: number;
  priorYearTaxLiabilityEstimate: number;
  quarterlyPaymentPreference: QuarterlyPaymentPreference;
}

export interface TaxProfilePlanningState {
  filingStatus: FilingStatus;
  locality: string | null;
  retirementPlanType: string | null;
  annualRetirementContribution: number;
  healthcareDeductionEstimate: number;
  quarterlyPaymentPreference: QuarterlyPaymentPreference;
  goals: string[];
  aiPersonalizationEnabled: boolean;
}

export interface TaxProfileRecommendation {
  id: string;
  priority: "low" | "medium" | "high";
  title: string;
  rationale: string;
  action: string;
}

export interface CentralTaxProfileState {
  version: 1;
  source: "defaults" | "onboarding" | "profile" | "simulation";
  updatedAt: string;
  profile: TaxProfile;
  defaults: StateAwareDefaults;
  planning: TaxProfilePlanningState;
  recommendations: TaxProfileRecommendation[];
  hydration: {
    completeness: number;
    missingFields: string[];
  };
}

export const STATE_NAME_TO_CODE: Record<string, string> = {
  Alabama: "AL",
  Alaska: "AK",
  Arizona: "AZ",
  Arkansas: "AR",
  California: "CA",
  Colorado: "CO",
  Connecticut: "CT",
  Delaware: "DE",
  "District of Columbia": "DC",
  Florida: "FL",
  Georgia: "GA",
  Hawaii: "HI",
  Idaho: "ID",
  Illinois: "IL",
  Indiana: "IN",
  Iowa: "IA",
  Kansas: "KS",
  Kentucky: "KY",
  Louisiana: "LA",
  Maine: "ME",
  Maryland: "MD",
  Massachusetts: "MA",
  Michigan: "MI",
  Minnesota: "MN",
  Mississippi: "MS",
  Missouri: "MO",
  Montana: "MT",
  Nebraska: "NE",
  Nevada: "NV",
  "New Hampshire": "NH",
  "New Jersey": "NJ",
  "New Mexico": "NM",
  "New York": "NY",
  "North Carolina": "NC",
  "North Dakota": "ND",
  Ohio: "OH",
  Oklahoma: "OK",
  Oregon: "OR",
  Pennsylvania: "PA",
  "Rhode Island": "RI",
  "South Carolina": "SC",
  "South Dakota": "SD",
  Tennessee: "TN",
  Texas: "TX",
  Utah: "UT",
  Vermont: "VT",
  Virginia: "VA",
  Washington: "WA",
  "West Virginia": "WV",
  Wisconsin: "WI",
  Wyoming: "WY",
};

const NO_INCOME_TAX_STATES = new Set(["AK", "FL", "NV", "NH", "SD", "TN", "TX", "WA", "WY"]);
const LOCAL_TAX_REVIEW_STATES = new Set(["AL", "CO", "DC", "DE", "IN", "IA", "KY", "MD", "MI", "MO", "NY", "OH", "OR", "PA", "WV"]);
const HIGH_TAX_PLANNING_STATES = new Set(["CA", "DC", "HI", "MA", "NJ", "NY", "OR"]);

const INCOME_RANGE_DEFAULTS: Record<string, number> = {
  under_50k: 35000,
  "50k_100k": 75000,
  "100k_250k": 175000,
  "250k_500k": 375000,
  over_500k: 750000,
};

function money(value: number): number {
  return Number(Math.max(0, value).toFixed(2));
}

export function normalizeStateCode(value: string | null | undefined): string {
  if (!value) return "CA";

  const trimmed = value.trim();
  if (trimmed.length === 2) return trimmed.toUpperCase();

  return STATE_NAME_TO_CODE[trimmed] ?? "CA";
}

export function inferIncomeFromRange(range: string | null | undefined): number {
  if (!range) return 85000;
  return INCOME_RANGE_DEFAULTS[range] ?? 85000;
}

function normalizeFilingStatus(value: FilingStatus | null | undefined): FilingStatus {
  return value ?? "single";
}

function normalizeBusinessType(value: BusinessEntity | null | undefined): BusinessEntity {
  return value ?? "sole_proprietorship";
}

function getDeductionRate(stateCode: string, businessType: BusinessEntity): number {
  if (businessType === "other") return 0.04;
  if (HIGH_TAX_PLANNING_STATES.has(stateCode)) return 0.18;
  if (NO_INCOME_TAX_STATES.has(stateCode)) return 0.12;
  return 0.15;
}

function getPriorYearTaxRate(stateCode: string, businessType: BusinessEntity): number {
  const selfEmploymentLayer = businessType === "other" || businessType === "c_corp" ? 0 : 0.08;
  if (HIGH_TAX_PLANNING_STATES.has(stateCode)) return 0.18 + selfEmploymentLayer;
  if (NO_INCOME_TAX_STATES.has(stateCode)) return 0.12 + selfEmploymentLayer;
  return 0.15 + selfEmploymentLayer;
}

export function getStateAwareDefaults(input: OnboardingProfileInput): StateAwareDefaults {
  const stateCode = normalizeStateCode(input.state);
  const businessType = normalizeBusinessType(input.businessType);
  const estimatedAnnualIncome = inferIncomeFromRange(input.estimatedIncome);
  const estimatedBusinessDeductions = money(estimatedAnnualIncome * getDeductionRate(stateCode, businessType));
  const estimatedHealthcareDeductions = money(input.healthcareDeductionEstimate ?? 0);
  const estimatedRetirementContribution = money(input.annualRetirementContribution ?? 0);
  const priorYearTaxLiabilityEstimate = money(
    estimatedAnnualIncome * getPriorYearTaxRate(stateCode, businessType)
  );

  return {
    stateCode,
    locality: input.city?.trim() || null,
    localTaxReviewRequired: LOCAL_TAX_REVIEW_STATES.has(stateCode),
    noIncomeTaxState: NO_INCOME_TAX_STATES.has(stateCode),
    estimatedAnnualIncome,
    estimatedBusinessDeductions,
    estimatedHealthcareDeductions,
    estimatedRetirementContribution,
    defaultGrowthRate: HIGH_TAX_PLANNING_STATES.has(stateCode) ? 0.06 : 0.05,
    priorYearTaxLiabilityEstimate,
    quarterlyPaymentPreference: input.quarterlyPaymentPreference ?? "safe_harbor",
  };
}

function buildIncomeSources(input: OnboardingProfileInput, defaults: StateAwareDefaults): TaxProfileIncomeSource[] {
  const businessType = normalizeBusinessType(input.businessType);

  return [
    {
      id: "global-primary-income",
      type: businessType === "other" ? "w2" : "1099_nec",
      amount: defaults.estimatedAnnualIncome,
      description: businessType === "other" ? "Estimated W-2 income" : "Estimated business income",
      metadata: {
        source: "onboarding",
        stateCode: defaults.stateCode,
      },
    },
  ];
}

function buildDeductions(defaults: StateAwareDefaults): TaxProfileDeduction[] {
  const deductions: TaxProfileDeduction[] = [];

  if (defaults.estimatedBusinessDeductions > 0) {
    deductions.push({
      id: "global-business-deductions",
      category: "business",
      amount: defaults.estimatedBusinessDeductions,
      description: "State-aware estimated business deductions from onboarding",
    });
  }

  if (defaults.estimatedHealthcareDeductions > 0) {
    deductions.push({
      id: "global-healthcare-deductions",
      category: "medical",
      amount: defaults.estimatedHealthcareDeductions,
      description: "Estimated deductible healthcare expenses",
    });
  }

  return deductions;
}

function buildGoals(input: OnboardingProfileInput): TaxProfile["goals"] {
  const goals = input.taxOptimizationGoals ?? [];
  const mapped = goals.map((goal) => ({
    id: `goal-${goal}`,
    type: goal === "tax_planning" ? "quarterly_planning" as const : "reduce_liability" as const,
    description: goal.replaceAll("_", " "),
  }));

  return mapped.length > 0 ? mapped : [{ id: "goal-reduce-liability", type: "reduce_liability" }];
}

export function buildTaxProfileFromOnboarding(input: OnboardingProfileInput): TaxProfile {
  const defaults = getStateAwareDefaults(input);
  const businessType = normalizeBusinessType(input.businessType);
  const filingStatus = normalizeFilingStatus(input.filingStatus);
  const id = input.userId ? `global-tax-profile-${input.userId}-${DEFAULT_PROFILE_TAX_YEAR}` : "global-tax-profile-default";

  return {
    id,
    name: input.fullName ? `${input.fullName}'s ${DEFAULT_PROFILE_TAX_YEAR} tax profile` : "Global tax profile",
    taxYear: DEFAULT_PROFILE_TAX_YEAR,
    state: defaults.stateCode,
    entityType: businessType,
    filingStatus,
    incomeSources: buildIncomeSources(input, defaults),
    deductions: buildDeductions(defaults),
    quarterlyPayments: [],
    goals: buildGoals(input),
    lastYearTaxLiability: defaults.priorYearTaxLiabilityEstimate,
    growthRate: defaults.defaultGrowthRate,
  };
}

export function getProfileCompleteness(state: Pick<CentralTaxProfileState, "profile" | "planning">): {
  completeness: number;
  missingFields: string[];
} {
  const missingFields: string[] = [];

  if (!state.profile.state) missingFields.push("state");
  if (!state.planning.locality && getStateAwareDefaults({ state: state.profile.state }).localTaxReviewRequired) {
    missingFields.push("city");
  }
  if (!state.profile.filingStatus) missingFields.push("filing status");
  if (state.profile.incomeSources.length === 0) missingFields.push("income sources");
  if (!state.profile.entityType) missingFields.push("business structure");
  if (!state.planning.quarterlyPaymentPreference) missingFields.push("quarterly preference");

  const totalChecks = 6;
  const completed = Math.max(0, totalChecks - missingFields.length);

  return {
    completeness: Number((completed / totalChecks).toFixed(2)),
    missingFields,
  };
}

export function getTaxProfileRecommendations(input: {
  profile: TaxProfile;
  defaults: StateAwareDefaults;
  planning: TaxProfilePlanningState;
}): TaxProfileRecommendation[] {
  const grossIncome = input.profile.incomeSources.reduce((sum, income) => sum + income.amount, 0);
  const recommendations: TaxProfileRecommendation[] = [];

  if (input.defaults.localTaxReviewRequired && !input.planning.locality) {
    recommendations.push({
      id: "add-locality",
      priority: "medium",
      title: "Add city or locality",
      rationale: `${input.profile.state} can have city, county, school district, or local wage tax considerations.`,
      action: "Add the city where income is earned or where the taxpayer lives.",
    });
  }

  if (["sole_proprietorship", "llc"].includes(input.profile.entityType) && grossIncome >= 80000) {
    recommendations.push({
      id: "model-s-corp",
      priority: "high",
      title: "Model S-Corp compensation",
      rationale: "Higher self-employment income can justify comparing reasonable salary and distribution outcomes.",
      action: "Run an entity comparison scenario before making an election.",
    });
  }

  if (input.planning.annualRetirementContribution === 0 && grossIncome >= 60000) {
    recommendations.push({
      id: "add-retirement-plan",
      priority: "medium",
      title: "Add retirement contribution planning",
      rationale: "Tax-deductible retirement contributions can lower federal adjusted gross income when plan rules allow it.",
      action: "Enter a SEP IRA, Solo 401(k), IRA, or employer plan contribution target.",
    });
  }

  if (input.planning.quarterlyPaymentPreference !== "safe_harbor" && input.profile.entityType !== "other") {
    recommendations.push({
      id: "safe-harbor-quarterlies",
      priority: "medium",
      title: "Use a safe-harbor quarterly plan",
      rationale: "Freelancers and business owners can reduce underpayment penalty risk by planning against IRS safe-harbor thresholds.",
      action: "Switch quarterly preferences to safe harbor unless cash-flow planning requires manual payments.",
    });
  }

  return recommendations;
}

export function buildCentralTaxProfileState(
  input: OnboardingProfileInput,
  source: CentralTaxProfileState["source"] = "onboarding"
): CentralTaxProfileState {
  const defaults = getStateAwareDefaults(input);
  const profile = buildTaxProfileFromOnboarding(input);
  const planning: TaxProfilePlanningState = {
    filingStatus: profile.filingStatus,
    locality: defaults.locality,
    retirementPlanType: input.retirementPlanType ?? null,
    annualRetirementContribution: defaults.estimatedRetirementContribution,
    healthcareDeductionEstimate: defaults.estimatedHealthcareDeductions,
    quarterlyPaymentPreference: defaults.quarterlyPaymentPreference,
    goals: input.taxOptimizationGoals ?? [],
    aiPersonalizationEnabled: input.aiPersonalizationEnabled ?? true,
  };
  const hydration = getProfileCompleteness({ profile, planning });

  return {
    version: 1,
    source,
    updatedAt: new Date().toISOString(),
    profile,
    defaults,
    planning,
    recommendations: getTaxProfileRecommendations({ profile, defaults, planning }),
    hydration,
  };
}
