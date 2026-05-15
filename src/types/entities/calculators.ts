import { TaxEntity } from './base';

export interface CalculatorEntity extends TaxEntity {
  type: 'calculator';
  inputParameters: string[];
  outputType: string;
  relatedFormIds: string[];
  isStateSpecific: boolean;
  accuracyVerifiedAt: string;
}
