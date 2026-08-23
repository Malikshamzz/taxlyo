import { describe, expect, it } from 'vitest';
import { getSupabasePublicConfig } from '@/services/supabase/validate';

describe('Supabase public configuration', () => {
  const baseEnvironment = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://project-ref.supabase.co',
  };

  it('prefers the modern publishable key when both key formats are configured', () => {
    expect(
      getSupabasePublicConfig({
        ...baseEnvironment,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_current',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'legacy-anon-key',
      }),
    ).toEqual({
      url: 'https://project-ref.supabase.co',
      key: 'sb_publishable_current',
    });
  });

  it('keeps existing deployments working with the legacy anon-key fallback', () => {
    expect(
      getSupabasePublicConfig({
        ...baseEnvironment,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'legacy-anon-key',
      }),
    ).toEqual({
      url: 'https://project-ref.supabase.co',
      key: 'legacy-anon-key',
    });
  });

  it('fails closed when the public connection configuration is incomplete or invalid', () => {
    expect(() => getSupabasePublicConfig({ NEXT_PUBLIC_SUPABASE_ANON_KEY: 'key' })).toThrow(
      'NEXT_PUBLIC_SUPABASE_URL is missing',
    );
    expect(() => getSupabasePublicConfig({ ...baseEnvironment })).toThrow('A Supabase public key is missing');
    expect(() =>
      getSupabasePublicConfig({
        NEXT_PUBLIC_SUPABASE_URL: 'not a URL',
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_current',
      }),
    ).toThrow('must be a valid HTTP(S) URL');
  });
});
