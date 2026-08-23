import { describe, expect, it } from 'vitest';
import {
  hasAuthenticatedSupabaseClaims,
  isProtectedPath,
  matchesRoute,
} from '@/proxy';

describe('authentication route policy', () => {
  it('protects every private route prefix and its descendants without matching lookalikes', () => {
    expect(isProtectedPath('/dashboard')).toBe(true);
    expect(isProtectedPath('/dashboard/summary')).toBe(true);
    expect(isProtectedPath('/tax-returns/return-123/edit')).toBe(true);
    expect(isProtectedPath('/ms-admin/security')).toBe(true);
    expect(isProtectedPath('/onboarding')).toBe(true);

    expect(isProtectedPath('/dashboard-preview')).toBe(false);
    expect(isProtectedPath('/public')).toBe(false);
    expect(matchesRoute('/settings/billing', '/settings')).toBe(true);
    expect(matchesRoute('/settings-preview', '/settings')).toBe(false);
  });

  it('admits only a verified non-anonymous Supabase user to protected routes', () => {
    expect(
      hasAuthenticatedSupabaseClaims({
        sub: 'user-123',
        role: 'authenticated',
      }),
    ).toBe(true);
    expect(hasAuthenticatedSupabaseClaims(null)).toBe(false);
    expect(hasAuthenticatedSupabaseClaims({ sub: 'user-123', role: 'anon' })).toBe(false);
    expect(
      hasAuthenticatedSupabaseClaims({
        sub: 'anonymous-user',
        role: 'authenticated',
        is_anonymous: true,
      }),
    ).toBe(false);
  });
});
