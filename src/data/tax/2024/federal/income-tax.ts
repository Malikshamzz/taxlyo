import { getFederalTaxRules } from "../../federal-rules";
import type { FilingStatus, TaxBracket } from "../../types";

export const TAX_YEAR = 2024;

export const FEDERAL_INCOME_TAX_BRACKETS: Record<FilingStatus, TaxBracket[]> =
  getFederalTaxRules(TAX_YEAR).ordinaryIncomeBrackets;
