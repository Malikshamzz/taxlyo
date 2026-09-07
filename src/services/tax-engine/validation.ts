import { STATE_TAX_STRUCTURES } from "@/data/tax/2026/states/income-tax";
import { SUPPORTED_FEDERAL_TAX_YEARS } from "@/data/tax";
import {
  InvalidTaxInputError,
  MissingStateDataError,
  NegativeIncomeError,
  UnsupportedScenarioError,
} from "./tax-errors";
import type { TaxProfile } from "./profile";

const SUPPORTED_TAX_YEARS = new Set<number>(SUPPORTED_FEDERAL_TAX_YEARS);
const SUPPORTED_ENTITIES = new Set([
  "sole_proprietorship",
  "llc",
  "s_corp",
  "c_corp",
  "partnership",
  "other",
]);

export function validateTaxProfile(profile: TaxProfile): TaxProfile {
  if (!SUPPORTED_TAX_YEARS.has(profile.taxYear)) {
    throw new UnsupportedScenarioError("Only configured tax years can be calculated.", {
      taxYear: profile.taxYear,
      supportedTaxYears: Array.from(SUPPORTED_TAX_YEARS),
    });
  }

  const stateCode = profile.state.toUpperCase();
  if (!STATE_TAX_STRUCTURES[stateCode]) {
    throw new MissingStateDataError(stateCode);
  }

  if (!SUPPORTED_ENTITIES.has(profile.entityType)) {
    throw new UnsupportedScenarioError("Unsupported business entity type.", {
      entityType: profile.entityType,
    });
  }

  const negativeIncome = profile.incomeSources.find((income) => income.amount < 0);
  if (negativeIncome) {
    throw new NegativeIncomeError(negativeIncome.amount);
  }

  const negativeDeduction = profile.deductions.find((deduction) => deduction.amount < 0);
  if (negativeDeduction) {
    throw new InvalidTaxInputError("Deductions cannot contain negative amounts.", {
      amount: negativeDeduction.amount,
    });
  }

  if (profile.incomeSources.length === 0 && profile.calculationInputStatus !== "needs_review") {
    throw new InvalidTaxInputError("At least one income source is required.");
  }

  return {
    ...profile,
    state: stateCode,
  };
}
