import { describe, it, expect } from 'vitest';
import { getAdminRole, ROUTE_PERMISSIONS } from '@/lib/auth/require-admin';
import type { User } from '@supabase/supabase-js';

describe('RBAC Authorization Rules', () => {
  const createMockUser = (email?: string, phone?: string, role?: string): User => {
    return {
      id: 'test-user-id',
      email: email || '',
      phone: phone || '',
      app_metadata: {
        role: role || null,
      },
      user_metadata: {},
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    } as User;
  };

  it('should identify Malik\'s email as super-admin', () => {
    const user = createMockUser('malik.shamzz@gmail.com', undefined, undefined);
    expect(getAdminRole(user)).toBe('super-admin');
  });

  it('should identify Malik\'s phone number (local format) as super-admin', () => {
    const user = createMockUser(undefined, '03068498004', undefined);
    expect(getAdminRole(user)).toBe('super-admin');
  });

  it('should identify Malik\'s phone number (international format) as super-admin', () => {
    const user = createMockUser(undefined, '+923068498004', undefined);
    expect(getAdminRole(user)).toBe('super-admin');
  });

  it('should identify other admin roles from app_metadata', () => {
    const marketingUser = createMockUser('test@example.com', undefined, 'marketing-admin');
    expect(getAdminRole(marketingUser)).toBe('marketing-admin');

    const developerUser = createMockUser('test@example.com', undefined, 'developer-admin');
    expect(getAdminRole(developerUser)).toBe('developer-admin');

    const supportUser = createMockUser('test@example.com', undefined, 'support-admin');
    expect(getAdminRole(supportUser)).toBe('support-admin');
  });

  it('should return null for standard users', () => {
    const standardUser = createMockUser('user@example.com', undefined, undefined);
    expect(getAdminRole(standardUser)).toBeNull();

    const standardUserWithMeta = createMockUser('user@example.com', undefined, 'user');
    expect(getAdminRole(standardUserWithMeta)).toBeNull();
  });

  it('should verify route permission mappings', () => {
    // Super admin should be allowed everywhere
    expect(ROUTE_PERMISSIONS['/admin/access']).toContain('super-admin');
    expect(ROUTE_PERMISSIONS['/admin/revenue']).toContain('super-admin');
    
    // Marketing admin should only be allowed on SEO, analytics, notifications
    expect(ROUTE_PERMISSIONS['/admin/seo']).toContain('marketing-admin');
    expect(ROUTE_PERMISSIONS['/admin/access']).not.toContain('marketing-admin');
    expect(ROUTE_PERMISSIONS['/admin/system']).not.toContain('marketing-admin');

    // Developer admin should be allowed on tech features
    expect(ROUTE_PERMISSIONS['/admin/tax-engine']).toContain('developer-admin');
    expect(ROUTE_PERMISSIONS['/admin/system']).toContain('developer-admin');
    expect(ROUTE_PERMISSIONS['/admin/seo']).not.toContain('developer-admin');

    // Support admin should be allowed on user-centric features
    expect(ROUTE_PERMISSIONS['/admin/users']).toContain('support-admin');
    expect(ROUTE_PERMISSIONS['/admin/support']).toContain('support-admin');
    expect(ROUTE_PERMISSIONS['/admin/security']).not.toContain('support-admin');
  });
});
