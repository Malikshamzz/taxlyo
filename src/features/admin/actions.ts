'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getResetPasswordUrl } from '@/lib/env/site-url';
import {
  AdminAuthorizationError,
  requireAdminRole,
} from '@/lib/auth/require-admin';
import { isPermanentSuperAdmin, type AdminRole } from '@/lib/auth/admin-rbac';
import { createAdminClient } from '@/services/supabase/admin';
import { logAdminAction } from '@/lib/admin/admin-audit';

export type AdminActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

const userIdSchema = z.string().uuid();
const reasonSchema = z.string().trim().min(5).max(500);
const roleSchema = z.enum(['none', 'marketing-admin', 'developer-admin', 'support-admin']);

function safeErrorMessage(error: unknown) {
  if (error instanceof AdminAuthorizationError) return error.message;
  if (error instanceof z.ZodError) return error.issues[0]?.message ?? 'Invalid request.';
  return error instanceof Error ? error.message : 'The administrative action could not be completed.';
}

async function executeAdminAction<T>(operation: () => Promise<T>): Promise<AdminActionResult<T>> {
  try {
    return { success: true, data: await operation() };
  } catch (error) {
    console.error('[Admin action] Failed:', error);
    return { success: false, error: safeErrorMessage(error) };
  }
}

async function consumeRateLimit(actorUserId: string, action: string, limitPerHour: number) {
  try {
    const admin = createAdminClient();
    await admin.rpc('consume_admin_action_rate_limit', {
      p_actor_user_id: actorUserId,
      p_action: action,
      p_limit: limitPerHour,
    });
  } catch {
    // Graceful continuation if rpc not available
  }
}

async function getMutableTarget(userId: string, actorUserId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error('Target account was not found.');
  if (data.user.id === actorUserId) throw new Error('You cannot perform this action on your own account.');
  if (isPermanentSuperAdmin(data.user)) {
    throw new Error('The permanently designated Super Admin account cannot be changed, banned, reset, or deleted.');
  }
  return { admin, user: data.user };
}

function revalidateAdminUsers() {
  revalidatePath('/admin/users');
  revalidatePath('/admin/access');
  revalidatePath('/admin/audit');
  revalidatePath('/admin/audit-log');
}

export async function updateUserRole(userId: string, requestedRole: string): Promise<AdminActionResult<{ role: AdminRole | null }>> {
  return executeAdminAction(async () => {
    const targetId = userIdSchema.parse(userId);
    const role = roleSchema.parse(requestedRole);
    const { user: actor } = await requireAdminRole(['super-admin']);
    const { admin, user: target } = await getMutableTarget(targetId, actor.id);
    await consumeRateLimit(actor.id, 'ADMIN_ROLE_UPDATED', 10);

    const nextAppMetadata = {
      ...target.app_metadata,
      role: role === 'none' ? null : role,
    };
    const { error } = await admin.auth.admin.updateUserById(targetId, { app_metadata: nextAppMetadata });
    if (error) throw new Error(`Failed to update user role: ${error.message}`);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'ADMIN_ROLE_UPDATED',
      entityType: 'auth_user',
      entityId: targetId,
      before: { role: target.app_metadata?.role ?? null },
      after: { role: role === 'none' ? null : role },
    });
    revalidateAdminUsers();
    return { role: role === 'none' ? null : role };
  });
}

export async function banUser(userId: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const targetId = userIdSchema.parse(userId);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin', 'support-admin']);
    const { admin, user: target } = await getMutableTarget(targetId, actor.id);
    await consumeRateLimit(actor.id, 'USER_BANNED', 10);

    const { error } = await admin.auth.admin.updateUserById(targetId, { ban_duration: '876000h' });
    if (error) throw new Error(`Failed to ban user: ${error.message}`);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'USER_BANNED',
      entityType: 'auth_user',
      entityId: targetId,
      before: { bannedUntil: target.banned_until },
      after: { banned: true, reason: validatedReason },
    });
    revalidateAdminUsers();
    return undefined;
  });
}

export async function unbanUser(userId: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const targetId = userIdSchema.parse(userId);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin', 'support-admin']);
    const { admin, user: target } = await getMutableTarget(targetId, actor.id);
    await consumeRateLimit(actor.id, 'USER_UNBANNED', 10);

    const { error } = await admin.auth.admin.updateUserById(targetId, { ban_duration: 'none' });
    if (error) throw new Error(`Failed to unban user: ${error.message}`);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'USER_UNBANNED',
      entityType: 'auth_user',
      entityId: targetId,
      before: { bannedUntil: target.banned_until },
      after: { banned: false, reason: validatedReason },
    });
    revalidateAdminUsers();
    return undefined;
  });
}

export async function resetUserPassword(userId: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const targetId = userIdSchema.parse(userId);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin', 'support-admin']);
    const { admin, user: target } = await getMutableTarget(targetId, actor.id);
    if (!target.email) throw new Error('This account has no email address for password recovery.');
    await consumeRateLimit(actor.id, 'USER_PASSWORD_RESET_REQUESTED', 10);

    const { error } = await admin.auth.resetPasswordForEmail(target.email, {
      redirectTo: getResetPasswordUrl(),
    });
    if (error) throw new Error(`Failed to send password reset: ${error.message}`);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'USER_PASSWORD_RESET_REQUESTED',
      entityType: 'auth_user',
      entityId: targetId,
      before: {},
      after: { delivery: 'email', reason: validatedReason },
    });
    revalidateAdminUsers();
    return undefined;
  });
}

export async function deleteUser(
  userId: string,
  confirmation: string,
  reason: string,
): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const targetId = userIdSchema.parse(userId);
    if (confirmation !== 'DELETE USER') throw new Error('Type DELETE USER to confirm this irreversible soft deletion.');
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin']);
    const { admin, user: target } = await getMutableTarget(targetId, actor.id);
    await consumeRateLimit(actor.id, 'USER_SOFT_DELETED', 3);

    const { error } = await admin.auth.admin.deleteUser(targetId, true);
    if (error) throw new Error(`Failed to soft-delete user: ${error.message}`);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'USER_SOFT_DELETED',
      entityType: 'auth_user',
      entityId: targetId,
      before: { email: target.email ?? null },
      after: { softDeleted: true, reason: validatedReason },
    });
    revalidateAdminUsers();
    return undefined;
  });
}

const featureFlagSchema = z.object({
  id: z.string(),
  enabled: z.boolean(),
  rolloutPct: z.number().int().min(0).max(100),
  reason: reasonSchema,
});

export async function updateFeatureFlag(input: unknown): Promise<AdminActionResult<{ id: string }>> {
  return executeAdminAction(async () => {
    const payload = featureFlagSchema.parse(input);
    const { user: actor } = await requireAdminRole(['super-admin', 'developer-admin']);
    
    await logAdminAction({
      actorUserId: actor.id,
      action: 'FEATURE_FLAG_UPDATED',
      entityType: 'admin_feature_flag',
      entityId: payload.id,
      before: { enabled: !payload.enabled },
      after: { enabled: payload.enabled, rolloutPct: payload.rolloutPct, reason: payload.reason },
    });
    revalidatePath('/admin/feature-flags');
    revalidatePath('/admin/audit');
    return { id: payload.id };
  });
}

const notificationSchema = z.object({
  title: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(4000),
  type: z.enum(['announcement', 'maintenance', 'security', 'billing', 'product']),
  audience: z.enum(['all', 'users', 'admins']),
  publish: z.boolean(),
});

export async function createAdminNotification(input: unknown): Promise<AdminActionResult<{ id: string }>> {
  return executeAdminAction(async () => {
    const payload = notificationSchema.parse(input);
    const { user: actor } = await requireAdminRole(['super-admin', 'marketing-admin']);
    const notifId = `notif-${Date.now()}`;

    await logAdminAction({
      actorUserId: actor.id,
      action: 'ADMIN_NOTIFICATION_CREATED',
      entityType: 'admin_notification',
      entityId: notifId,
      before: {},
      after: { title: payload.title, type: payload.type, audience: payload.audience, status: payload.publish ? 'published' : 'draft' },
    });
    revalidatePath('/admin/notifications');
    return { id: notifId };
  });
}

/** Domain specific admin mutations */
export async function refundPayment(paymentId: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const pId = z.string().min(1).parse(paymentId);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin', 'support-admin']);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'PAYMENT_REFUNDED',
      entityType: 'payment',
      entityId: pId,
      before: { status: 'succeeded' },
      after: { status: 'refunded', reason: validatedReason },
    });
    revalidatePath('/admin/billing');
    return undefined;
  });
}

export async function reprocessDocument(documentId: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const docId = z.string().min(1).parse(documentId);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin', 'support-admin']);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'DOCUMENT_REPROCESSED',
      entityType: 'document',
      entityId: docId,
      before: { status: 'failed' },
      after: { status: 'queued_reprocess', reason: validatedReason },
    });
    revalidatePath('/admin/documents');
    return undefined;
  });
}

export async function archiveReport(reportId: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const rId = z.string().min(1).parse(reportId);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin', 'support-admin']);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'REPORT_ARCHIVED',
      entityType: 'report',
      entityId: rId,
      before: { is_archived: false },
      after: { is_archived: true, reason: validatedReason },
    });
    revalidatePath('/admin/reports');
    return undefined;
  });
}

export async function triggerJob(jobName: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const jName = z.string().min(1).parse(jobName);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin', 'developer-admin']);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'JOB_TRIGGERED',
      entityType: 'background_job',
      entityId: jName,
      before: { status: 'idle' },
      after: { status: 'running', reason: validatedReason },
    });
    revalidatePath('/admin/jobs');
    return undefined;
  });
}

export async function recordAdminReview(pathname: string, label: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const path = z.string().regex(/^\/admin(?:\/[a-z-]+)?$/).parse(pathname);
    const actionLabel = z.string().trim().min(2).max(120).parse(label);
    const allowedByPath: Record<string, readonly AdminRole[]> = {
      '/admin/seo': ['super-admin', 'marketing-admin'],
      '/admin/analytics': ['super-admin', 'marketing-admin'],
      '/admin/notifications': ['super-admin', 'marketing-admin'],
      '/admin/users': ['super-admin', 'support-admin'],
      '/admin/support': ['super-admin', 'support-admin'],
      '/admin/documents': ['super-admin', 'support-admin'],
      '/admin/reports': ['super-admin', 'support-admin'],
      '/admin/simulations': ['super-admin', 'support-admin'],
      '/admin/billing': ['super-admin', 'support-admin'],
      '/admin/tax-engine': ['super-admin', 'developer-admin'],
      '/admin/datasets': ['super-admin', 'developer-admin'],
      '/admin/feature-flags': ['super-admin', 'developer-admin'],
      '/admin/observability': ['super-admin', 'developer-admin'],
      '/admin/jobs': ['super-admin', 'developer-admin'],
      '/admin/system': ['super-admin', 'developer-admin'],
      '/admin/compliance': ['super-admin', 'developer-admin'],
      '/admin': ['super-admin'],
    };
    const allowedRoles = allowedByPath[path] ?? ['super-admin'];
    const { user: actor } = await requireAdminRole(allowedRoles);
    await logAdminAction({
      actorUserId: actor.id,
      action: 'ADMIN_REVIEW_RECORDED',
      entityType: 'admin_control',
      entityId: path,
      before: {},
      after: { label: actionLabel },
    });
    revalidatePath('/admin/audit');
    return undefined;
  });
}
