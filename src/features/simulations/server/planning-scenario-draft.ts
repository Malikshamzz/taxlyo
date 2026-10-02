import { ValidationError } from "@/lib/errors";
import type { Json } from "@/types/database";
import { z } from "zod";

const planningScenarioDraftSchema = z.object({
  taxYear: z.number().int().min(2024).max(2026),
  state: z.string().trim().regex(/^[A-Za-z]{2}$/, "Use a two-letter state code.").transform((value) => value.toUpperCase()),
  targetState: z.string().trim().regex(/^[A-Za-z]{2}$/, "Use a two-letter state code.").transform((value) => value.toUpperCase()),
  businessType: z.enum(["sole_proprietorship", "llc", "s_corp", "c_corp", "partnership", "other"]),
  filingStatus: z.enum(["single", "married_jointly", "married_separately", "head_of_household"]),
  annualIncomeDollars: z.number().finite().min(0).max(100_000_000),
  knownDeductionsDollars: z.number().finite().min(0).max(100_000_000),
  growthRatePercent: z.number().finite().min(-90).max(1_000),
  deductionBoostPercent: z.number().finite().min(0).max(100),
  retirementContributionDollars: z.number().finite().min(0).max(100_000_000),
  comparisonMode: z.enum(["full_matrix", "relocation", "entity", "retirement", "quarterly"]),
}).strict();

export type PlanningScenarioDraftInput = z.input<typeof planningScenarioDraftSchema>;

export function parsePlanningScenarioDraft(input: unknown): z.output<typeof planningScenarioDraftSchema> {
  const parsedInput = planningScenarioDraftSchema.safeParse(input);
  if (!parsedInput.success) {
    throw new ValidationError("Planning draft contains invalid or out-of-range values.");
  }
  return parsedInput.data;
}

/**
 * The only browser-derived payload that may cross the planning-draft database
 * boundary. The database function independently validates it, rechecks the
 * acting user, and pins draft-only fields such as status, sharing, and
 * result_snapshot.
 */
export function buildPlanningScenarioDraftPayload(input: unknown): Json {
  return JSON.parse(JSON.stringify(parsePlanningScenarioDraft(input))) as Json;
}
