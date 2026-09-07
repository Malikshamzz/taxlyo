import type { FilingStatus } from "@/data/tax";
import type { Json } from "@/types/database";

export type StateCode = string;

export type BusinessEntity =
  | "sole_proprietorship"
  | "llc"
  | "s_corp"
  | "c_corp"
  | "partnership"
  | "other";

export type IncomeSourceType =
  | "w2"
  | "1099_misc"
  | "1099_nec"
  | "dividend"
  | "interest"
  | "capital_gains"
  | "rental"
  | "other";

export type DeductionCategory =
  | "business"
  | "medical"
  | "education"
  | "charity"
  | "home_office"
  | "travel"
  | "equipment"
  | "other";

export interface TaxProfileIncomeSource {
  id?: string;
  type: IncomeSourceType;
  amount: number;
  description?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface TaxProfileDeduction {
  id?: string;
  category: DeductionCategory;
  amount: number;
  description?: string;
  evidenceUrl?: string | null;
  isAiGenerated?: boolean;
  aiConfidence?: number | null;
}

export interface FinancialGoal {
  id?: string;
  type:
    | "reduce_liability"
    | "increase_savings"
    | "entity_optimization"
    | "state_comparison"
    | "quarterly_planning"
    | "other";
  targetAmount?: number;
  description?: string;
}

export interface TaxProfile {
  id?: string;
  name?: string;
  taxYear: number;
  state: StateCode;
  entityType: BusinessEntity;
  filingStatus: FilingStatus;
  incomeSources: TaxProfileIncomeSource[];
  deductions: TaxProfileDeduction[];
  quarterlyPayments: number[];
  goals: FinancialGoal[];
  lastYearTaxLiability?: number;
  growthRate?: number;
  /**
   * The legacy planning calculators can only show numeric output when the
   * caller has supplied a complete set of planning inputs.  A value of
   * `needs_review` deliberately permits an otherwise incomplete profile to
   * travel through the UI boundary without inventing a zero-dollar income
   * source or a default taxpayer.
   */
  calculationInputStatus?: "ready_for_planning" | "needs_review";
  /**
   * Facts that were deliberately not coerced into legacy calculator inputs.
   * These are user-visible blockers, not silent omissions.
   */
  unreconciledTaxFacts?: readonly string[];
  // New field for household assets metadata (JSON string)
  household_metadata?: Json;
}

export function getProfileCompleteness(profile: TaxProfile): number {
  const checks = [
    Boolean(profile.taxYear),
    Boolean(profile.state),
    Boolean(profile.entityType),
    Boolean(profile.filingStatus),
    profile.incomeSources.length > 0,
    profile.deductions.length > 0,
    profile.quarterlyPayments.length > 0,
    profile.goals.length > 0,
      // Include household metadata in completeness check
    profile.household_metadata !== undefined,
    ];

  const completed = checks.filter(Boolean).length;
  return Number((completed / checks.length).toFixed(2));
}

export function getProfileGrossIncome(profile: TaxProfile): number {
  return profile.incomeSources.reduce((sum, income) => sum + income.amount, 0);
}

export function getProfileDeductionTotal(profile: TaxProfile): number {
  return profile.deductions.reduce((sum, deduction) => sum + deduction.amount, 0);
}
