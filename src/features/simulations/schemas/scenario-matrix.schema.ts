import { z } from "zod";

const businessEntitySchema = z.enum([
  "sole_proprietorship",
  "llc",
  "s_corp",
  "c_corp",
  "partnership",
  "other",
]);

const incomeSourceSchema = z.object({
  id: z.string().optional(),
  type: z.enum(["w2", "1099_misc", "1099_nec", "dividend", "interest", "capital_gains", "rental", "other"]),
  amount: z.number().nonnegative(),
  description: z.string().optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
});

const deductionSchema = z.object({
  id: z.string().optional(),
  category: z.enum(["business", "medical", "education", "charity", "home_office", "travel", "equipment", "other"]),
  amount: z.number().nonnegative(),
  description: z.string().optional(),
  evidenceUrl: z.string().url().nullable().optional(),
  isAiGenerated: z.boolean().optional(),
  aiConfidence: z.number().min(0).max(1).nullable().optional(),
});

export const scenarioTaxProfileSchema = z.object({
  id: z.string().optional(),
  name: z.string().optional(),
  taxYear: z.number().int().min(2024).max(2026),
  state: z.string().length(2).transform((value) => value.toUpperCase()),
  entityType: businessEntitySchema,
  filingStatus: z.enum(["single", "married_jointly", "married_separately", "head_of_household"]),
  incomeSources: z.array(incomeSourceSchema).min(1),
  deductions: z.array(deductionSchema),
  quarterlyPayments: z.array(z.number().nonnegative()),
  goals: z.array(z.object({
    id: z.string().optional(),
    type: z.enum([
      "reduce_liability",
      "increase_savings",
      "entity_optimization",
      "state_comparison",
      "quarterly_planning",
      "other",
    ]),
    targetAmount: z.number().optional(),
    description: z.string().optional(),
  })),
  lastYearTaxLiability: z.number().nonnegative().optional(),
  growthRate: z.number().min(-1).max(10).optional(),
});

export const scenarioMatrixOptionsSchema = z.object({
  incomeGrowthRates: z.array(z.number().min(-0.9).max(10)).default([0.1]),
  relocationStates: z.array(z.string().length(2).transform((value) => value.toUpperCase())).default(["TX", "FL"]),
  deductionIncreaseRates: z.array(z.number().min(0).max(1)).default([0.05]),
  retirementContributions: z.array(z.number().nonnegative()).default([]),
  businessStructures: z.array(businessEntitySchema).default([
    "sole_proprietorship",
    "llc",
    "s_corp",
    "c_corp",
  ]),
  includeQuarterlyForecast: z.boolean().default(true),
  includeContractorVsEmployee: z.boolean().default(true),
  quarterlyPaymentPreference: z.enum(["safe_harbor", "current_year", "manual", "none"]).optional(),
});

export const scenarioMatrixRequestSchema = z.object({
  baseProfile: scenarioTaxProfileSchema,
  options: scenarioMatrixOptionsSchema.partial().optional(),
});

export type ScenarioMatrixRequestInput = z.infer<typeof scenarioMatrixRequestSchema>;
