import type {
  BusinessEntityProfile,
  DeductionRecord,
  FilingStatus,
  IncomeRecord,
  ResidencyPeriod,
  TaxYear,
} from '@/shared/types/domain';

export interface RetirementAccountProfile {
  accountType: 'traditional_ira' | 'roth_ira' | 'sep_ira' | 'solo_401k' | 'employer_401k' | 'other';
  annualContributionCents: number;
}

export interface DependentProfile {
  id: string;
  relationship: string;
  birthYear: number;
}

export interface TaxProfileEntity {
  id: string;
  userId: string;
  taxYear: TaxYear;
  filingStatus: FilingStatus;
  primaryStateCode: string;
  residencies: ResidencyPeriod[];
  incomeRecords: IncomeRecord[];
  deductionRecords: DeductionRecord[];
  businesses: BusinessEntityProfile[];
  retirementAccounts: RetirementAccountProfile[];
  dependents: DependentProfile[];
  createdAt: string;
  updatedAt: string;
}
