import type { SimulationInput } from "@/features/tax-engine/schemas/simulation-schema";
import type { TaxProfile } from "./profile";

export function toSimulationInput(profile: TaxProfile): SimulationInput {
  return {
    id: profile.id ?? "tax-profile-simulation",
    name: profile.name ?? "Tax Profile Simulation",
    taxYear: profile.taxYear,
    filingStatus: profile.filingStatus,
    businessType: profile.entityType,
    state: profile.state.toUpperCase(),
    incomeSources: profile.incomeSources.map((income, index) => ({
      id: income.id ?? `income-${index + 1}`,
      type: income.type,
      amount: income.amount,
      description: income.description ?? "Tax profile income source",
      metadata: income.metadata ?? {},
    })),
    deductions: profile.deductions.map((deduction, index) => ({
      id: deduction.id ?? `deduction-${index + 1}`,
      category: deduction.category,
      amount: deduction.amount,
      description: deduction.description ?? "Tax profile deduction",
      evidenceUrl: deduction.evidenceUrl ?? null,
      isAiGenerated: deduction.isAiGenerated ?? false,
      aiConfidence: deduction.aiConfidence ?? null,
    })),
    isPrimary: true,
    growthRate: profile.growthRate ?? 0,
  };
}
