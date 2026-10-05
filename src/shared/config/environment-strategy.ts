export type RuntimeEnvironment = 'development' | 'test' | 'preview' | 'production';

export const ENVIRONMENT_STRATEGY = {
  requiredPublic: ['NEXT_PUBLIC_SUPABASE_URL'],
  requiredAnyPublic: [
    ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'],
  ],
  optionalPublic: ['NEXT_PUBLIC_APP_URL', 'NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_POSTHOG_KEY'],
  optionalServer: ['SUPABASE_SERVICE_ROLE_KEY', 'PAYMENTS_WEBHOOK_SECRET'],
  runtimeEnvironments: ['development', 'test', 'preview', 'production'],
} as const;

export function resolveRuntimeEnvironment(nodeEnv = process.env.NODE_ENV): RuntimeEnvironment {
  if (nodeEnv === 'production') return process.env.VERCEL_ENV === 'preview' ? 'preview' : 'production';
  if (nodeEnv === 'test') return 'test';
  return 'development';
}
