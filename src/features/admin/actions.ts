'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getResetPasswordUrl } from '@/lib/env/site-url';
import {
  AdminAuthorizationError,
  requireAdminRole,
} from '@/lib/auth/require-admin';
import {
  getAllowedRolesForAdminPath,
  isPermanentSuperAdmin,
  normalizeAdminPath,
  type AdminRole,
} from '@/lib/auth/admin-rbac';
import { createAdminClient } from '@/services/supabase/admin';
import { logAdminAction } from '@/lib/admin/admin-audit';

export type AdminActionResult<T = undefined> =
  | { success: true; data: T }
  | { success: false; error: string };

const userIdSchema = z.string().uuid();
const reasonSchema = z.string().trim().min(10).max(500);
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
  const admin = createAdminClient();
  const { error } = await admin.rpc('consume_admin_action_rate_limit', {
    p_actor_user_id: actorUserId,
    p_action: action,
    p_limit: limitPerHour,
  });
  if (error) throw new Error(`Administrative action was blocked: ${error.message}`);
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

function revalidateAdminPath(pathname: string) {
  const canonicalPath = normalizeAdminPath(pathname);
  revalidatePath(canonicalPath);
  if (canonicalPath !== pathname) revalidatePath(pathname);
}

function revalidateAdminUsers() {
  revalidateAdminPath('/admin/users');
  revalidateAdminPath('/admin/access');
  revalidateAdminPath('/admin/audit');
  revalidateAdminPath('/admin/audit-log');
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
  id: z.string().uuid(),
  enabled: z.boolean(),
  rolloutPct: z.number().int().min(0).max(100),
  reason: reasonSchema,
});

export async function updateFeatureFlag(input: unknown): Promise<AdminActionResult<{ id: string }>> {
  return executeAdminAction(async () => {
    const payload = featureFlagSchema.parse(input);
    const { user: actor, role } = await requireAdminRole(['super-admin', 'developer-admin']);
    const admin = createAdminClient();
    const { data: existing, error: lookupError } = await admin
      .from('admin_feature_flags')
      .select('id, enabled, rollout_pct, is_kill_switch')
      .eq('id', payload.id)
      .single();
    if (lookupError || !existing) throw new Error('Feature flag was not found.');
    if (existing.is_kill_switch && role !== 'super-admin') {
      throw new Error('Only the permanently designated Super Admin can change a kill switch.');
    }
    await consumeRateLimit(actor.id, 'FEATURE_FLAG_UPDATED', existing.is_kill_switch ? 5 : 30);
    const { error: updateError } = await admin
      .from('admin_feature_flags')
      .update({ enabled: payload.enabled, rollout_pct: payload.rolloutPct, updated_by: actor.id })
      .eq('id', payload.id);
    if (updateError) throw new Error(`Failed to update feature flag: ${updateError.message}`);

    await logAdminAction({
      actorUserId: actor.id,
      action: 'FEATURE_FLAG_UPDATED',
      entityType: 'admin_feature_flag',
      entityId: payload.id,
      before: { enabled: existing.enabled, rolloutPct: existing.rollout_pct },
      after: { enabled: payload.enabled, rolloutPct: payload.rolloutPct, reason: payload.reason },
    });
    revalidateAdminPath('/admin/feature-flags');
    revalidateAdminPath('/admin/audit');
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
    const admin = createAdminClient();
    await consumeRateLimit(actor.id, 'ADMIN_NOTIFICATION_CREATED', 20);
    const { data: notification, error: insertError } = await admin
      .from('admin_notifications')
      .insert({
        title: payload.title,
        body: payload.body,
        type: payload.type,
        audience: payload.audience,
        status: payload.publish ? 'published' : 'draft',
        published_at: payload.publish ? new Date().toISOString() : null,
        created_by: actor.id,
      })
      .select('id')
      .single();
    if (insertError || !notification) {
      throw new Error(`Failed to create notification: ${insertError?.message ?? 'no record returned'}`);
    }

    await logAdminAction({
      actorUserId: actor.id,
      action: 'ADMIN_NOTIFICATION_CREATED',
      entityType: 'admin_notification',
      entityId: notification.id,
      before: {},
      after: { title: payload.title, type: payload.type, audience: payload.audience, status: payload.publish ? 'published' : 'draft' },
    });
    revalidateAdminPath('/admin/notifications');
    return { id: notification.id };
  });
}

/** Domain specific admin mutations */
export async function refundPayment(paymentId: string, reason: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const pId = userIdSchema.parse(paymentId);
    const validatedReason = reasonSchema.parse(reason);
    const { user: actor } = await requireAdminRole(['super-admin']);
    const admin = createAdminClient();
    const { data: payment, error: paymentError } = await admin
      .from('payments')
      .select('id, status, provider, provider_payment_id, amount, currency')
      .eq('id', pId)
      .single();
    if (paymentError || !payment) throw new Error('Payment was not found.');
    if (payment.status !== 'paid') throw new Error('Only settled payments can be refunded.');
    if (payment.provider?.toLowerCase() !== 'stripe' || !payment.provider_payment_id?.startsWith('pi_')) {
      throw new Error('This payment cannot be refunded automatically because it lacks a verified Stripe PaymentIntent ID.');
    }

    const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
    if (!stripeSecretKey) throw new Error('Stripe refunds are not configured in this environment.');
    await consumeRateLimit(actor.id, 'PAYMENT_REFUNDED', 5);
    await logAdminAction({
      actorUserId: actor.id,
      action: 'PAYMENT_REFUND_REQUESTED',
      entityType: 'payment',
      entityId: payment.id,
      before: { status: payment.status, amount: payment.amount, currency: payment.currency },
      after: { requested: true, reason: validatedReason },
    });

    const body = new URLSearchParams({
      payment_intent: payment.provider_payment_id,
      'metadata[taxlyo_payment_id]': payment.id,
      'metadata[requested_by]': actor.id,
    });
    const stripeResponse = await fetch('https://api.stripe.com/v1/refunds', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeSecretKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': `taxlyo-admin-refund-${payment.id}`,
      },
      body,
      cache: 'no-store',
    });
    const stripePayload = await stripeResponse.json().catch(() => null) as {
      id?: string;
      status?: string;
      error?: { message?: string };
    } | null;
    if (!stripeResponse.ok || stripePayload?.status !== 'succeeded' || !stripePayload.id) {
      throw new Error(stripePayload?.error?.message ?? 'Stripe did not confirm the refund. No local payment record was changed.');
    }

    const { data: updatedPayment, error: updateError } = await admin
      .from('payments')
      .update({ status: 'refunded' })
      .eq('id', payment.id)
      .eq('status', 'paid')
      .select('id')
      .maybeSingle();
    if (updateError || !updatedPayment) {
      throw new Error(`Stripe confirmed the refund but the local payment record needs reconciliation: ${updateError?.message ?? 'payment status changed concurrently'}`);
    }

    await logAdminAction({
      actorUserId: actor.id,
      action: 'PAYMENT_REFUNDED',
      entityType: 'payment',
      entityId: payment.id,
      before: { status: payment.status, amount: payment.amount, currency: payment.currency },
      after: { status: 'refunded', stripeRefundId: stripePayload.id, reason: validatedReason },
    });
    revalidateAdminPath('/admin/billing');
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
    revalidateAdminPath('/admin/documents');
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
    revalidateAdminPath('/admin/reports');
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
    revalidateAdminPath('/admin/jobs');
    return undefined;
  });
}

export async function recordAdminReview(pathname: string, label: string): Promise<AdminActionResult> {
  return executeAdminAction(async () => {
    const path = z.string().regex(/^\/(?:admin|ms-admin)(?:\/[a-z-]+)?$/).parse(pathname);
    const canonicalPath = normalizeAdminPath(path);
    const actionLabel = z.string().trim().min(2).max(120).parse(label);
    const { user: actor } = await requireAdminRole(getAllowedRolesForAdminPath(canonicalPath));
    await logAdminAction({
      actorUserId: actor.id,
      action: 'ADMIN_REVIEW_RECORDED',
      entityType: 'admin_control',
      entityId: canonicalPath,
      before: {},
      after: { label: actionLabel },
    });
    revalidateAdminPath('/admin/audit');
    return undefined;
  });
}
