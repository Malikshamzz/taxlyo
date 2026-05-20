export type FilingStatus =
  | "single"
  | "married_jointly"
  | "married_separately"
  | "head_of_household";

export interface TaxBracket {
  limit: number | null;
  rate: number;
}

export interface StateTaxStructure {
  stateCode: string;
  hasStateTax: boolean;
  brackets: Record<FilingStatus, TaxBracket[]> | null;
}
