import type { IncomeType } from './types';

export const INCOME_TYPE_LABELS: Record<IncomeType, string> = {
  w2: 'W-2 Salary',
  '1099_misc': '1099-MISC (Royalties/Misc)',
  '1099_nec': '1099-NEC (Non-Employee)',
  dividend: 'Dividends',
  interest: 'Interest Income',
  capital_gains: 'Capital Gains',
  rental: 'Rental Income',
  other: 'Other Revenue',
};

export const INCOME_TYPE_OPTIONS = [
  { value: '1099_nec', label: '1099-NEC Non-Employee' },
  { value: 'w2', label: 'W-2 Salary' },
  { value: '1099_misc', label: '1099-MISC Royalties' },
  { value: 'dividend', label: 'Dividends' },
  { value: 'interest', label: 'Interest Income' },
  { value: 'rental', label: 'Rental Income' },
  { value: 'other', label: 'Other Income' },
] as const satisfies readonly { value: IncomeType; label: string }[];
