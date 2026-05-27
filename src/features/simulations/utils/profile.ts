import type { TaxProfile } from "@/services/tax-engine";
import type { SimulationFormInput } from "../schemas/simulation-form.schema";

export function simulationFormToProfile(input: SimulationFormInput): TaxProfile {
  return {
    id: "live-simulation",
    name: "Live simulation",
    taxYear: 2026,
    state: input.state.toUpperCase(),
    entityType: input.businessType,
    filingStatus: input.filingStatus,
    incomeSources: [
      {
        id: "live-income",
        type: "1099_nec",
        amount: input.income,
        description: "Live simulation income",
      },
    ],
    deductions: input.deductions
      ? [
          {
            id: "live-deduction",
            category: "business",
            amount: input.deductions,
            description: "Live simulation deductions",
          },
        ]
      : [],
    quarterlyPayments: [],
    goals: [{ type: "reduce_liability" }],
    lastYearTaxLiability: Math.round(input.income * 0.18),
    growthRate: input.growthRate / 100,
  };
}
