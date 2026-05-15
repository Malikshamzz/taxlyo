'use server'

import { createClient } from '@/services/supabase/server'
import { AuthenticationError, DatabaseError } from '@/lib/errors'
import crypto from 'crypto'

export async function saveStepAction(
  targetStep: string,
  metadata: any,
  expectedVersion: number,
  idempotencyKey?: string
) {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new AuthenticationError('Authentication required')
  }

  // Explicitly cast the rpc call to any if the generic is failing to resolve correctly
  const { error: rpcError } = await (supabase.rpc as any)('upsert_onboarding_progress', {
    p_step: targetStep,
    p_metadata: metadata ?? {},
    p_expected_version: expectedVersion,
    p_idempotency_key: idempotencyKey ?? crypto.randomUUID(),
  })

  if (rpcError) {
    throw new DatabaseError(rpcError.message)
  }

  return { success: true }
}