'use server';

import { z } from 'zod';
import { requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';

const paginationSchema = z.object({
  page: z.number().int().min(1).max(10_000).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
});

function sanitizeSearchFilter(value: string) {
  return value.replace(/[^a-zA-Z0-9@._ -]/g, '').trim();
}

export type AdminDirectoryUser = {
  id: string;
  email: string;
  fullName: string | null;
  phone: string | null;
  onboardingStatus: string;
  onboardingCompleted: boolean;
  createdAt: string;
  lastActiveAt: string;
};

export async function getAllUsers(input: Partial<z.input<typeof paginationSchema>> = {}) {
  try {
    const { page, pageSize, search } = paginationSchema.parse(input);
    await requireAdminRole(['super-admin', 'support-admin']);
    const admin = createAdminClient();

    let query = admin
      .from('profiles')
      .select('id, email, full_name, phone, onboarding_status, onboarding_completed, created_at, last_active_at', { count: 'exact' })
      .order('created_at', { ascending: false });

    const safeSearch = search ? sanitizeSearchFilter(search) : '';
    if (safeSearch) {
      query = query.or(`email.ilike.%${safeSearch}%,full_name.ilike.%${safeSearch}%`);
    }

    const from = (page - 1) * pageSize;
    const { data, error, count } = await query.range(from, from + pageSize - 1);
    if (error) {
      console.error('[getAllUsers] Database error:', error.message);
      return { users: [], total: 0, page, pageSize };
    }

    return {
      users: (data ?? []).map<AdminDirectoryUser>((user) => ({
        id: user.id,
        email: user.email ?? 'no-email@taxlyo.internal',
        fullName: user.full_name,
        phone: user.phone,
        onboardingStatus: user.onboarding_status ?? 'pending',
        onboardingCompleted: Boolean(user.onboarding_completed),
        createdAt: user.created_at ?? new Date().toISOString(),
        lastActiveAt: user.last_active_at ?? new Date().toISOString(),
      })),
      total: count ?? 0,
      page,
      pageSize,
    };
  } catch (err) {
    console.error('[getAllUsers] Error:', err);
    return { users: [], total: 0, page: 1, pageSize: 25 };
  }
}

export async function getAuditLog(input: { page?: number; pageSize?: number; action?: string; entityType?: string } = {}) {
  try {
    const page = z.number().int().min(1).max(10_000).default(1).parse(input.page ?? 1);
    const pageSize = z.number().int().min(1).max(100).default(50).parse(input.pageSize ?? 50);
    const action = input.action ? z.string().trim().max(100).parse(input.action) : null;
    const entityType = input.entityType ? z.string().trim().max(100).parse(input.entityType) : null;
    await requireAdminRole(['super-admin']);
    const admin = createAdminClient();

    let query = admin
      .from('audit_logs')
      .select('id, user_id, action, entity_type, entity_id, old_data, new_data, created_at', { count: 'exact' })
      .order('created_at', { ascending: false });
    if (action) query = query.eq('action', action);
    if (entityType) query = query.eq('entity_type', entityType);

    const { data, error, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
    if (error) {
      console.error('[getAuditLog] Database error:', error.message);
      return { entries: [], total: 0, page, pageSize };
    }
    return { entries: data ?? [], total: count ?? 0, page, pageSize };
  } catch (err) {
    console.error('[getAuditLog] Error:', err);
    return { entries: [], total: 0, page: 1, pageSize: 50 };
  }
}

export async function getAdminStats() {
  try {
    await requireAdminRole(['super-admin', 'marketing-admin', 'developer-admin', 'support-admin']);
    const admin = createAdminClient();
    const [users, payments, reports, simulations, audits] = await Promise.all([
      admin.from('profiles').select('id', { count: 'exact', head: true }),
      admin.from('payments').select('id', { count: 'exact', head: true }),
      admin.from('reports').select('id', { count: 'exact', head: true }),
      admin.from('simulations').select('id', { count: 'exact', head: true }),
      admin.from('audit_logs').select('id', { count: 'exact', head: true }),
    ]);

    return {
      totalUsers: users.count ?? 0,
      totalPayments: payments.count ?? 0,
      totalReports: reports.count ?? 0,
      totalSimulations: simulations.count ?? 0,
      totalAuditEvents: audits.count ?? 0,
    };
  } catch (err) {
    console.error('[getAdminStats] Error:', err);
    return {
      totalUsers: 0,
      totalPayments: 0,
      totalReports: 0,
      totalSimulations: 0,
      totalAuditEvents: 0,
    };
  }
}

export async function getSystemMetrics() {
  try {
    await requireAdminRole(['super-admin', 'developer-admin']);
    const admin = createAdminClient();
    const [activeUsers, activeSimulations, failedPayments, failedReports] = await Promise.all([
      admin.from('profiles').select('id', { count: 'exact', head: true }).gte('last_active_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()),
      admin.from('simulations').select('id', { count: 'exact', head: true }).eq('status', 'active'),
      admin.from('payments').select('id', { count: 'exact', head: true }).eq('status', 'failed'),
      admin.from('reports').select('id', { count: 'exact', head: true }).eq('is_archived', false),
    ]);

    return {
      activeUsers24h: activeUsers.count ?? 0,
      activeSimulations: activeSimulations.count ?? 0,
      failedPayments: failedPayments.count ?? 0,
      activeReports: failedReports.count ?? 0,
    };
  } catch (err) {
    console.error('[getSystemMetrics] Error:', err);
    return {
      activeUsers24h: 0,
      activeSimulations: 0,
      failedPayments: 0,
      activeReports: 0,
    };
  }
}

export async function getFeatureFlags() {
  try {
    await requireAdminRole(['super-admin', 'developer-admin']);
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('admin_feature_flags')
      .select('*')
      .order('key');
    if (error) {
      console.error('[getFeatureFlags] Database error:', error.message);
      return [];
    }
    return data ?? [];
  } catch (err) {
    console.error('[getFeatureFlags] Error:', err);
    return [];
  }
}

export async function getAdminNotifications(page = 1, pageSize = 25) {
  try {
    const parsedPage = z.number().int().min(1).max(10_000).parse(page);
    const parsedPageSize = z.number().int().min(1).max(100).parse(pageSize);
    await requireAdminRole(['super-admin', 'marketing-admin']);
    const admin = createAdminClient();
    const { data, error, count } = await admin
      .from('admin_notifications')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((parsedPage - 1) * parsedPageSize, parsedPage * parsedPageSize - 1);
    if (error) {
      console.error('[getAdminNotifications] Database error:', error.message);
      return { notifications: [], total: 0, page: parsedPage, pageSize: parsedPageSize };
    }
    return { notifications: data ?? [], total: count ?? 0, page: parsedPage, pageSize: parsedPageSize };
  } catch (err) {
    console.error('[getAdminNotifications] Error:', err);
    return { notifications: [], total: 0, page: 1, pageSize: 25 };
  }
}

export async function getPayments(page = 1, pageSize = 25) {
  try {
    await requireAdminRole(['super-admin', 'support-admin']);
    const admin = createAdminClient();
    const { data, error, count } = await admin
      .from('payments')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (error) return { payments: [], total: 0, page, pageSize };
    return { payments: data ?? [], total: count ?? 0, page, pageSize };
  } catch (err) {
    return { payments: [], total: 0, page: 1, pageSize: 25 };
  }
}

export async function getDocuments(page = 1, pageSize = 25) {
  try {
    await requireAdminRole(['super-admin', 'support-admin']);
    const admin = createAdminClient();
    const { data, error, count } = await admin
      .from('documents')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (error) return { documents: [], total: 0, page, pageSize };
    return { documents: data ?? [], total: count ?? 0, page, pageSize };
  } catch (err) {
    return { documents: [], total: 0, page: 1, pageSize: 25 };
  }
}

export async function getReports(page = 1, pageSize = 25) {
  try {
    await requireAdminRole(['super-admin', 'support-admin']);
    const admin = createAdminClient();
    const { data, error, count } = await admin
      .from('reports')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (error) return { reports: [], total: 0, page, pageSize };
    return { reports: data ?? [], total: count ?? 0, page, pageSize };
  } catch (err) {
    return { reports: [], total: 0, page: 1, pageSize: 25 };
  }
}

export async function getSimulations(page = 1, pageSize = 25) {
  try {
    await requireAdminRole(['super-admin', 'support-admin']);
    const admin = createAdminClient();
    const { data, error, count } = await admin
      .from('simulations')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (error) return { simulations: [], total: 0, page, pageSize };
    return { simulations: data ?? [], total: count ?? 0, page, pageSize };
  } catch (err) {
    return { simulations: [], total: 0, page: 1, pageSize: 25 };
  }
}
