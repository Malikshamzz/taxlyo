import { z } from "zod";

export const simulationFormSchema = z.object({
  income: z.coerce.number().min(0, "Income cannot be negative"),
  state: z.string().length(2, "Use a two-letter state code"),
  businessType: z.enum(["sole_proprietorship", "llc", "s_corp", "c_corp", "partnership", "other"]),
  deductions: z.coerce.number().min(0, "Deductions cannot be negative"),
  filingStatus: z.enum(["single", "married_jointly", "married_separately", "head_of_household"]),
});

export type SimulationFormInput = z.infer<typeof simulationFormSchema>;
export type SimulationFormRawInput = z.input<typeof simulationFormSchema>;
