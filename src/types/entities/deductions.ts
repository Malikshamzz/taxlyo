import { TaxEntity } from './base';

export interface DeductionEntity extends TaxEntity {
  type: 'deduction';
  amount?: string;
  eligibility: string[];
  limitations: string;
  formIds: string[];
  stateSpecific?: string[];
}
