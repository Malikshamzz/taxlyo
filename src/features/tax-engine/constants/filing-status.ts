import type { FilingStatus } from './federal-brackets';

export type FilingStatusInput =
  | FilingStatus
  | "qualifying_surviving_spouse"
  | "qualifying-surviving-spouse"
  | "qualifying_widow"
  | "qualifying-widow";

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

export function normalizeFilingStatus(value: string | null | undefined): FilingStatus {
  const status = value?.trim().replace(/-/g, "_");

  if (status === "qualifying_surviving_spouse" || status === "qualifying_widow") {
    return "married_jointly";
  }

  if (
    status === "single" ||
    status === "married_jointly" ||
    status === "married_separately" ||
    status === "head_of_household"
  ) {
    return status;
  }

  return "single";
}
