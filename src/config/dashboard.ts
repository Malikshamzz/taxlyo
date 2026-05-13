export const dashboardConfig = {
  /** Max tax returns per user on free plan */
  freeReturnLimit: 3,
  /** Supported tax years */
  taxYears: [2026, 2025, 2024, 2023] as const,
  /** Filing statuses */
  filingStatuses: [
    'single',
    'married-jointly',
    'married-separately',
    'head-of-household',
    'qualifying-surviving-spouse',
  ] as const,
  /** Max file upload size in bytes (10 MB) */
  maxUploadSize: 10 * 1024 * 1024,
  /** Allowed document types */
  allowedFileTypes: ['application/pdf', 'image/png', 'image/jpeg'] as const,
} as const;

export type FilingStatus = (typeof dashboardConfig.filingStatuses)[number];
export type TaxYear = (typeof dashboardConfig.taxYears)[number];
