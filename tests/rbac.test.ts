import { describe, it, expect } from 'vitest';
import {
  canAccessAdminPath,
  getAdminRole,
  getRoleDefaultPath,
  ROUTE_PERMISSIONS,
} from '@/lib/auth/require-admin';
import { isAssignableAdminRole } from '@/lib/auth/admin-rbac';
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

    const taxReviewer = createMockUser('reviewer@example.com', undefined, 'tax-reviewer');
    expect(getAdminRole(taxReviewer)).toBe('tax-reviewer');
    expect(getRoleDefaultPath('tax-reviewer')).toBe('/ms-admin/tax-reviews');
    expect(isAssignableAdminRole('tax-reviewer')).toBe(true);
  });

  it('should return null for standard users', () => {
    const standardUser = createMockUser('user@example.com', undefined, undefined);
    expect(getAdminRole(standardUser)).toBeNull();

    const standardUserWithMeta = createMockUser('user@example.com', undefined, 'user');
    expect(getAdminRole(standardUserWithMeta)).toBeNull();
  });

  it('never allows metadata to create another Super Admin', () => {
    const forgedSuperAdmin = createMockUser('attacker@example.com', undefined, 'super-admin');
    expect(getAdminRole(forgedSuperAdmin)).toBeNull();
  });

  it('should verify route permission mappings', () => {
    // Super admin should be allowed everywhere
    expect(ROUTE_PERMISSIONS['/ms-admin/access']).toContain('super-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/revenue']).toContain('super-admin');
    
    // Marketing admin should only be allowed on SEO, analytics, notifications
    expect(ROUTE_PERMISSIONS['/ms-admin/seo']).toContain('marketing-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/access']).not.toContain('marketing-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/system']).not.toContain('marketing-admin');

    // Developer admin should be allowed on tech features
    expect(ROUTE_PERMISSIONS['/ms-admin/tax-engine']).toContain('developer-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/system']).toContain('developer-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/seo']).not.toContain('developer-admin');

    // Support admin should be allowed on user-centric features
    expect(ROUTE_PERMISSIONS['/ms-admin/users']).toContain('support-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/support']).toContain('support-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/security']).not.toContain('support-admin');
    expect(ROUTE_PERMISSIONS['/ms-admin/tax-reviews']).toContain('tax-reviewer');
    expect(ROUTE_PERMISSIONS['/ms-admin/tax-reviews']).not.toContain('developer-admin');
  });

  it('enforces the least-privileged paths across nested admin routes', () => {
    expect(canAccessAdminPath('marketing-admin', '/ms-admin/seo/technical')).toBe(true);
    expect(canAccessAdminPath('marketing-admin', '/ms-admin/users')).toBe(false);
    expect(canAccessAdminPath('developer-admin', '/ms-admin/feature-flags')).toBe(true);
    expect(canAccessAdminPath('developer-admin', '/ms-admin/security')).toBe(false);
    expect(canAccessAdminPath('support-admin', '/ms-admin/billing')).toBe(true);
    expect(canAccessAdminPath('support-admin', '/ms-admin/revenue')).toBe(false);
    expect(canAccessAdminPath('tax-reviewer', '/ms-admin/tax-reviews')).toBe(true);
    expect(canAccessAdminPath('tax-reviewer', '/ms-admin/access')).toBe(false);
  });
});
