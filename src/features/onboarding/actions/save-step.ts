'use server'

import { createClient } from '@/services/supabase/server'
import { AuthenticationError, DatabaseError } from '@/lib/errors'
import crypto from 'crypto'
import type { Json } from '@/types/database'

type UpsertOnboardingProgress = (
  fn: 'upsert_onboarding_progress',
  args: {
    p_step: string
    p_metadata: Json
    p_expected_version: number
    p_idempotency_key: string
  }
) => Promise<{ error: { message: string } | null }>

export async function saveStepAction(
  targetStep: string,
  metadata: Json,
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

  const upsertProgress = supabase.rpc as unknown as UpsertOnboardingProgress
  const { error: rpcError } = await upsertProgress('upsert_onboarding_progress', {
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
