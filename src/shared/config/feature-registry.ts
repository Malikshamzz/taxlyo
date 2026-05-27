import { engineFeatureFlags } from '@/config/features';
import { featureFlags } from '@/config/feature-flags';

export const enterpriseFeatureFlags = {
  ...featureFlags,
  ...engineFeatureFlags,
  taxYearVersioning: true,
  modularRuleRegistry: true,
  enterpriseApiContracts: true,
  multiEntityProfiles: false,
  organizationAccounts: false,
  stateReciprocityEngine: false,
  downloadablePdfReports: false,
} as const;

export type EnterpriseFeatureFlag = keyof typeof enterpriseFeatureFlags;

export function isEnterpriseFeatureEnabled(flag: EnterpriseFeatureFlag): boolean {
  return enterpriseFeatureFlags[flag];
}
