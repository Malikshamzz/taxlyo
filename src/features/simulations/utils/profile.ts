import type { TaxProfile } from "@/services/tax-engine";
import type { SimulationFormInput } from "../schemas/simulation-form.schema";

/**
 * Creates a local, explicitly planning-only profile from values the user typed
 * into the simulation form.  The form does not ask for wage/1099 character or
 * Schedule A/C substantiation, so it must never invent either one.
 */
export function simulationFormToProfile(
  input: SimulationFormInput,
  taxYear = 2026,
): TaxProfile {
  const hasEnteredIncome = input.income > 0;

  return {
    id: "live-simulation",
    name: "Live simulation",
    taxYear,
    state: input.state.toUpperCase(),
    entityType: input.businessType,
    filingStatus: input.filingStatus,
    incomeSources: hasEnteredIncome
      ? [{
        id: "live-income",
        // Annual income in this form is intentionally tax-character-neutral.
        // Labeling it as Form 1099-NEC would fabricate Schedule C/SE income.
        type: "other",
        amount: input.income,
        description: "User-entered planning income; tax character is not reconciled",
      }]
      : [],
    deductions: input.deductions
      ? [
          {
            id: "live-deduction",
            // The form does not establish business, itemized, or above-the-
            // line treatment. Leave it generic rather than asserting a form
            // line merely from the amount entered.
            category: "other",
            amount: input.deductions,
            description: "User-entered planning deduction; tax treatment is not reconciled",
          },
        ]
      : [],
    quarterlyPayments: [],
    goals: [{ type: "reduce_liability" }],
    // Do not derive a prior-year liability from current-year income. That
    // would be a fabricated safe-harbor input even in a planning-only view.
    calculationInputStatus: hasEnteredIncome ? "ready_for_planning" : "needs_review",
    growthRate: input.growthRate / 100,
  };
}
