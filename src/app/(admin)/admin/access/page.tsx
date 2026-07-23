import { createAdminClient } from '@/services/supabase/admin';
import { AccessPanel } from '@/features/admin/components/access-panel';
import { getAdminRole, requireAdminPath } from '@/lib/auth/require-admin';

export const metadata = {
  title: 'Access & RBAC Center | Taxlyo',
  description: 'Manage admin accounts, roles, permissions, and session posture.',
};

export default async function Page() {
  const { user: currentUser } = await requireAdminPath('/admin/access');

  // Retrieve all users from Supabase Auth admin panel
  const supabaseAdmin = createAdminClient();
  const { data: { users }, error } = await supabaseAdmin.auth.admin.listUsers();

  if (error) {
    throw new Error(`Failed to load authorization records: ${error.message}`);
  }

  // Format users for the UI admin checklist
  const mappedUsers = (users || []).map((u) => ({
    id: u.id,
    email: u.email,
    phone: u.phone,
    role: getAdminRole(u),
    lastSignIn: u.last_sign_in_at,
    createdAt: u.created_at,
  }));

  return (
    <AccessPanel
      initialUsers={mappedUsers}
      currentUserEmail={currentUser.email}
    />
  );
}
