import type { TaxReturnFilingStatus } from './types';

export const TAX_RETURN_FILING_STATUS_LABELS: Record<TaxReturnFilingStatus, string> = {
  single: 'Single',
  'married-jointly': 'Married Jointly',
  'married-separately': 'Married Separately',
  'head-of-household': 'Head of Household',
  'qualifying-surviving-spouse': 'Qualifying Surviving Spouse',
};

export const TAX_RETURN_FILING_STATUS_OPTIONS = [
  { value: 'single', label: 'Single' },
  { value: 'married-jointly', label: 'Married Jointly' },
  { value: 'married-separately', label: 'Married Separately' },
  { value: 'head-of-household', label: 'Head of Household' },
  { value: 'qualifying-surviving-spouse', label: 'Qualifying Surviving Spouse' },
] as const satisfies readonly { value: TaxReturnFilingStatus; label: string }[];
