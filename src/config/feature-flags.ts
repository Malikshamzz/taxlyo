/**
 * Feature flags — can be replaced with PostHog feature flags
 * or a remote config service in production.
 */
export const featureFlags = {
  /** Enable PWA offline mode */
  pwaOffline: true,
  /** Enable real-time collaboration on tax returns */
  realtimeCollab: false,
  /** Enable AI-powered deduction suggestions */
  aiDeductions: false,
  /** Enable multi-state filing */
  multiStateFiling: false,
  /** Enable dark mode toggle */
  darkMode: true,
} as const;

export type FeatureFlag = keyof typeof featureFlags;
