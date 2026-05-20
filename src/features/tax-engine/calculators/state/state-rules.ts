import { FilingStatus } from '../../constants/federal-brackets';

export interface StateRuleSet {
  stateCode: string;
  hasStateTax: boolean;
  standardDeduction: Record<FilingStatus, number>;
  annualFranchiseFee: number; // e.g. CA $800 LLC fee
  grossReceiptsTaxRate: number; // e.g. WA B&O tax (1.5% for service sector)
  specialRulesDescription: string[];
}

export const STATE_SPECIFIC_RULES: Record<string, StateRuleSet> = {
  CA: {
    stateCode: 'CA',
    hasStateTax: true,
    standardDeduction: {
      single: 5500,
      married_jointly: 11000,
      married_separately: 5500,
      head_of_household: 11000
    },
    annualFranchiseFee: 800, // CA LLC annual franchise tax
    grossReceiptsTaxRate: 0,
    specialRulesDescription: [
      'California imposes an annual $800 Franchise Tax on all LLCs, S-Corporations, and Limited Partnerships regardless of income.',
      'California state tax brackets go up to 13.3% for high earners (millionaires surtax).'
    ]
  },
  NY: {
    stateCode: 'NY',
    hasStateTax: true,
    standardDeduction: {
      single: 8000,
      married_jointly: 16050,
      married_separately: 8000,
      head_of_household: 11200
    },
    annualFranchiseFee: 25, // NY filing fee depends on gross receipts (min $25)
    grossReceiptsTaxRate: 0,
    specialRulesDescription: [
      'New York State standard deduction varies depending on the filing status and AGI.',
      'New York City imposes an additional local personal income tax for city residents ranging from 3.078% to 3.876%.'
    ]
  },
  TX: {
    stateCode: 'TX',
    hasStateTax: false,
    standardDeduction: {
      single: 0,
      married_jointly: 0,
      married_separately: 0,
      head_of_household: 0
    },
    annualFranchiseFee: 0,
    grossReceiptsTaxRate: 0,
    specialRulesDescription: [
      'Texas has no personal state income tax.',
      'Texas imposes a Franchise Tax on entities (LLCs, Corporations) with gross receipts exceeding $2.47 million, but has a 0% tax rate for most small businesses under this threshold.'
    ]
  },
  FL: {
    stateCode: 'FL',
    hasStateTax: false,
    standardDeduction: {
      single: 0,
      married_jointly: 0,
      married_separately: 0,
      head_of_household: 0
    },
    annualFranchiseFee: 0,
    grossReceiptsTaxRate: 0,
    specialRulesDescription: [
      'Florida has no personal state income tax.',
      'Florida LLCs must file an annual report, costing approximately $138.75.'
    ]
  },
  WA: {
    stateCode: 'WA',
    hasStateTax: false,
    standardDeduction: {
      single: 0,
      married_jointly: 0,
      married_separately: 0,
      head_of_household: 0
    },
    annualFranchiseFee: 0,
    grossReceiptsTaxRate: 0.015, // Washington B&O tax is 1.5% of gross receipts for services
    specialRulesDescription: [
      'Washington has no personal state income tax.',
      'Washington imposes a Business & Occupation (B&O) gross receipts tax of 1.5% on service-based businesses with gross income over $100,000.'
    ]
  }
};
