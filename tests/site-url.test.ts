import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getAuthCallbackUrl,
  getBaseUrl,
  getResetPasswordUrl,
  sanitizeRedirectPath,
} from '@/lib/env/site-url';

describe('site URL helpers', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('uses the configured app URL for production callbacks', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.taxlyo.com');

    expect(getBaseUrl()).toBe('https://app.taxlyo.com');
    expect(getAuthCallbackUrl('/dashboard')).toBe(
      'https://app.taxlyo.com/auth/callback?next=%2Fdashboard',
    );
  });

  it('prefers the Vercel deployment URL for preview deployments', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.taxlyo.com');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('VERCEL_URL', 'taxlyo-git-auth-preview.vercel.app');

    expect(getBaseUrl()).toBe('https://taxlyo-git-auth-preview.vercel.app');
  });

  it('routes password reset links through the callback exchanger', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.taxlyo.com');

    expect(getResetPasswordUrl()).toBe(
      'https://app.taxlyo.com/auth/callback?next=%2Fauth%2Freset-password',
    );
  });

  it('keeps password reset email links on the main public URL instead of localhost', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://localhost:3000');
    vi.stubEnv('VERCEL_PROJECT_PRODUCTION_URL', 'app.taxlyo.com');

    expect(getResetPasswordUrl()).toBe(
      'https://app.taxlyo.com/auth/callback?next=%2Fauth%2Freset-password',
    );
  });

  it('uses the main app URL for password reset links during preview deployments', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://app.taxlyo.com');
    vi.stubEnv('VERCEL_ENV', 'preview');
    vi.stubEnv('VERCEL_URL', 'taxlyo-git-auth-preview.vercel.app');

    expect(getBaseUrl()).toBe('https://taxlyo-git-auth-preview.vercel.app');
    expect(getResetPasswordUrl()).toBe(
      'https://app.taxlyo.com/auth/callback?next=%2Fauth%2Freset-password',
    );
  });

  it('rejects open redirects and callback loops', () => {
    expect(sanitizeRedirectPath('https://evil.example/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectPath('//evil.example/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/auth/callback?next=/dashboard')).toBe('/dashboard');
    expect(sanitizeRedirectPath('/reports?year=2026')).toBe('/reports?year=2026');
  });
});
