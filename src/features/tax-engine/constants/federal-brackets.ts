export interface TaxBracket {
  limit: number | null; // null means no upper limit (infinity)
  rate: number; // as a decimal, e.g., 0.10
}

export type FilingStatus = 'single' | 'married_jointly' | 'married_separately' | 'head_of_household';

export const FEDERAL_INCOME_TAX_BRACKETS: Record<FilingStatus, TaxBracket[]> = {
  single: [
    { limit: 11925, rate: 0.10 },
    { limit: 48475, rate: 0.12 },
    { limit: 103350, rate: 0.22 },
    { limit: 197300, rate: 0.24 },
    { limit: 250525, rate: 0.32 },
    { limit: 626050, rate: 0.35 },
    { limit: null, rate: 0.37 }
  ],
  married_jointly: [
    { limit: 23850, rate: 0.10 },
    { limit: 96950, rate: 0.12 },
    { limit: 206700, rate: 0.22 },
    { limit: 394600, rate: 0.24 },
    { limit: 501050, rate: 0.32 },
    { limit: 751250, rate: 0.35 },
    { limit: null, rate: 0.37 }
  ],
  married_separately: [
    { limit: 11925, rate: 0.10 },
    { limit: 48475, rate: 0.12 },
    { limit: 103350, rate: 0.22 },
    { limit: 197300, rate: 0.24 },
    { limit: 250525, rate: 0.32 },
    { limit: 375625, rate: 0.35 },
    { limit: null, rate: 0.37 }
  ],
  head_of_household: [
    { limit: 17000, rate: 0.10 },
    { limit: 64850, rate: 0.12 },
    { limit: 103350, rate: 0.22 },
    { limit: 197300, rate: 0.24 },
    { limit: 250500, rate: 0.32 },
    { limit: 626000, rate: 0.35 },
    { limit: null, rate: 0.37 }
  ]
};
