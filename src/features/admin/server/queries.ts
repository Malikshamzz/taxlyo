'use server';

import { createClient } from '@/services/supabase/server';

export async function getAllUsers(page = 1, pageSize = 20) {
  const supabase = await createClient();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, error, count } = await supabase
    .from('profiles')
    .select('*', { count: 'exact' })
    .range(from, to)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return { users: data, total: count ?? 0 };
}

export async function getAuditLog(page = 1, pageSize = 50) {
  void page;
  void pageSize;
  // TODO: query audit_log table when created
  return { entries: [], total: 0 };
}

export async function getSystemMetrics() {
  // TODO: aggregate system health metrics
  return { activeUsers: 0, totalReturns: 0, storageUsedBytes: 0 };
}
