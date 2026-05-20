export const engineFeatureFlags = {
  advancedProjections: true,
  aiRecommendations: true,
  premiumComparisons: false,
  betaSimulations: false,
} as const;

export type EngineFeatureFlag = keyof typeof engineFeatureFlags;

export function isEngineFeatureEnabled(flag: EngineFeatureFlag): boolean {
  return engineFeatureFlags[flag];
}
