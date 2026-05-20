import { TaxBracket, FilingStatus } from './federal-brackets';

export interface StateTaxStructure {
  stateCode: string;
  hasStateTax: boolean;
  brackets: Record<FilingStatus, TaxBracket[]> | null;
}

export const STATE_TAX_STRUCTURES: Record<string, StateTaxStructure> = {
  CA: {
    stateCode: 'CA',
    hasStateTax: true,
    brackets: {
      single: [
        { limit: 10412, rate: 0.010 },
        { limit: 24684, rate: 0.020 },
        { limit: 38959, rate: 0.040 },
        { limit: 54081, rate: 0.060 },
        { limit: 68350, rate: 0.080 },
        { limit: 349137, rate: 0.093 },
        { limit: 418961, rate: 0.103 },
        { limit: 698271, rate: 0.113 },
        { limit: null, rate: 0.123 }
      ],
      married_jointly: [
        { limit: 20824, rate: 0.010 },
        { limit: 49368, rate: 0.020 },
        { limit: 77918, rate: 0.040 },
        { limit: 108162, rate: 0.060 },
        { limit: 136700, rate: 0.080 },
        { limit: 698274, rate: 0.093 },
        { limit: 837922, rate: 0.103 },
        { limit: 1396542, rate: 0.113 },
        { limit: null, rate: 0.123 }
      ],
      married_separately: [
        { limit: 10412, rate: 0.010 },
        { limit: 24684, rate: 0.020 },
        { limit: 38959, rate: 0.040 },
        { limit: 54081, rate: 0.060 },
        { limit: 68350, rate: 0.080 },
        { limit: 349137, rate: 0.093 },
        { limit: 418961, rate: 0.103 },
        { limit: 698271, rate: 0.113 },
        { limit: null, rate: 0.123 }
      ],
      head_of_household: [
        { limit: 20835, rate: 0.010 },
        { limit: 49368, rate: 0.020 },
        { limit: 63639, rate: 0.040 },
        { limit: 78760, rate: 0.060 },
        { limit: 93026, rate: 0.080 },
        { limit: 474823, rate: 0.093 },
        { limit: 569786, rate: 0.103 },
        { limit: 949647, rate: 0.113 },
        { limit: null, rate: 0.123 }
      ]
    }
  },
  NY: {
    stateCode: 'NY',
    hasStateTax: true,
    brackets: {
      single: [
        { limit: 8500, rate: 0.0400 },
        { limit: 11700, rate: 0.0450 },
        { limit: 13900, rate: 0.0525 },
        { limit: 21400, rate: 0.0590 },
        { limit: 80650, rate: 0.0633 },
        { limit: 215400, rate: 0.0685 },
        { limit: 1077550, rate: 0.0965 },
        { limit: 5000000, rate: 0.1030 },
        { limit: null, rate: 0.1090 }
      ],
      married_jointly: [
        { limit: 17150, rate: 0.0400 },
        { limit: 23600, rate: 0.0450 },
        { limit: 27900, rate: 0.0525 },
        { limit: 43000, rate: 0.0590 },
        { limit: 161550, rate: 0.0633 },
        { limit: 323200, rate: 0.0685 },
        { limit: 2155350, rate: 0.0965 },
        { limit: 5000000, rate: 0.1030 },
        { limit: null, rate: 0.1090 }
      ],
      married_separately: [
        { limit: 8500, rate: 0.0400 },
        { limit: 11700, rate: 0.0450 },
        { limit: 13900, rate: 0.0525 },
        { limit: 21400, rate: 0.0590 },
        { limit: 80650, rate: 0.0633 },
        { limit: 215400, rate: 0.0685 },
        { limit: 1077550, rate: 0.0965 },
        { limit: 5000000, rate: 0.1030 },
        { limit: null, rate: 0.1090 }
      ],
      head_of_household: [
        { limit: 12800, rate: 0.0400 },
        { limit: 17650, rate: 0.0450 },
        { limit: 20900, rate: 0.0525 },
        { limit: 32200, rate: 0.0590 },
        { limit: 107650, rate: 0.0633 },
        { limit: 269300, rate: 0.0685 },
        { limit: 1616450, rate: 0.0965 },
        { limit: 5000000, rate: 0.1030 },
        { limit: null, rate: 0.1090 }
      ]
    }
  },
  TX: {
    stateCode: 'TX',
    hasStateTax: false,
    brackets: null
  },
  FL: {
    stateCode: 'FL',
    hasStateTax: false,
    brackets: null
  },
  WA: {
    stateCode: 'WA',
    hasStateTax: false,
    brackets: null
  }
};
