import { TaxEntity } from './base';

export interface StateEntity extends TaxEntity {
  type: 'state';
  name: string;
  taxRate: string;
  deadline: string;
  summary: string;
  filingStatus?: string;
  topDeductions?: string[];
}
