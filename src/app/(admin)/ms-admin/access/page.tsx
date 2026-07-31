import { createAdminClient } from '@/services/supabase/admin';
import { AccessPanel } from '@/features/admin/components/access-panel';
import { getAdminRole, requireAdminPath } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Access & RBAC Center | Taxlyo',
  description: 'Manage admin accounts, roles, permissions, and session posture.',
};

export default async function Page() {
  const { user: currentUser } = await requireAdminPath('/ms-admin/access');

  let mappedUsers: Array<{
    id: string;
    email?: string;
    phone?: string;
    role: string | null;
    lastSignIn?: string;
    createdAt: string;
  }> = [];

  try {
    const supabaseAdmin = createAdminClient();
    const { data, error } = await supabaseAdmin.auth.admin.listUsers();

    if (!error && data?.users) {
      mappedUsers = data.users.map((u) => ({
        id: u.id,
        email: u.email,
        phone: u.phone,
        role: getAdminRole(u),
        lastSignIn: u.last_sign_in_at,
        createdAt: u.created_at,
      }));
    }
  } catch (err) {
    console.error('[Access Page] Error listing users:', err);
  }

  // Fallback if listUsers failed or returned empty
  if (mappedUsers.length === 0 && currentUser) {
    mappedUsers = [
      {
        id: currentUser.id,
        email: currentUser.email,
        phone: currentUser.phone,
        role: getAdminRole(currentUser),
        lastSignIn: currentUser.last_sign_in_at,
        createdAt: currentUser.created_at,
      },
    ];
  }

  return (
    <AccessPanel
      initialUsers={mappedUsers}
      currentUserEmail={currentUser.email}
    />
  );
}
