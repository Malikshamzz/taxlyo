export type TaxYear = 2024 | 2025 | 2026;

export type RuleDataAvailability = 'not_loaded' | 'partial' | 'loaded';

export type FilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household';

export type BusinessEntityType =
  | 'sole_proprietorship'
  | 'llc'
  | 's_corp'
  | 'c_corp'
  | 'partnership'
  | 'other';

export type IncomeClassification =
  | 'w2'
  | '1099_misc'
  | '1099_nec'
  | 'dividend'
  | 'interest'
  | 'capital_gains'
  | 'rental'
  | 'other';

export type DeductionClassification =
  | 'business'
  | 'medical'
  | 'education'
  | 'charity'
  | 'home_office'
  | 'travel'
  | 'equipment'
  | 'other';

export type ResidencyType = 'resident' | 'part_year_resident' | 'nonresident';

export interface MoneyAmount {
  amountCents: number;
  currency: 'USD';
}

export interface TaxJurisdiction {
  country: 'US';
  stateCode?: string;
  locality?: string;
}

export interface ResidencyPeriod {
  jurisdiction: TaxJurisdiction;
  residencyType: ResidencyType;
  startDate: string;
  endDate: string | null;
  allocationPercent: number;
}

export interface IncomeRecord {
  id: string;
  classification: IncomeClassification;
  grossAmount: MoneyAmount;
  jurisdiction: TaxJurisdiction;
  description: string;
}

export interface DeductionRecord {
  id: string;
  classification: DeductionClassification;
  amount: MoneyAmount;
  description: string;
  evidenceUrl?: string;
}

export interface BusinessEntityProfile {
  id: string;
  entityType: BusinessEntityType;
  legalName: string;
  homeStateCode: string;
  payrollEnabled: boolean;
}
