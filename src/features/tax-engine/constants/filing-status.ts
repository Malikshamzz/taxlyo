import { FilingStatus } from './federal-brackets';

export interface FilingStatusMetadata {
  id: FilingStatus;
  label: string;
  description: string;
}

export const FILING_STATUSES: Record<FilingStatus, FilingStatusMetadata> = {
  single: {
    id: 'single',
    label: 'Single',
    description: 'Unmarried individuals, or those legally separated or divorced under state law.'
  },
  married_jointly: {
    id: 'married_jointly',
    label: 'Married Filing Jointly',
    description: 'Married couples filing a combined tax return together.'
  },
  married_separately: {
    id: 'married_separately',
    label: 'Married Filing Separately',
    description: 'Married couples choosing to file individual tax returns separately.'
  },
  head_of_household: {
    id: 'head_of_household',
    label: 'Head of Household',
    description: 'Unmarried individuals who pay more than half the cost of keeping up a home for a qualifying dependent.'
  }
};
