import { cache } from "react";
import { runTaxCalculationPipeline } from "../pipeline";
import type { TaxProfile } from "../profile";

export const cachedTaxCalculationPipeline = cache((profile: TaxProfile) =>
  runTaxCalculationPipeline(profile)
);
