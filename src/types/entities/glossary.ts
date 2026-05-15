import { TaxEntity } from './base';

export interface GlossaryTerm extends TaxEntity {
  type: 'term';
  term: string;
  definition: string;
  shortAnswer: string;
  relatedGuides?: string[];
  relatedStates?: string[];
}
