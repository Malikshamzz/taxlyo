'use server'

import { createClient } from '@/services/supabase/server'
import {
  AuthenticationError,
  DatabaseError,
  StateTransitionError,
} from '@/lib/errors'
import crypto from 'crypto'
import type { Database, Json } from '@/types/database'

type OnboardingProgress = Database['public']['Tables']['onboarding_progress']['Row']
type ProfileUpdater = {
  update(values: { onboarding_status: 'completed' }): {
    eq(column: 'id', value: string): Promise<{ error: { message: string } | null }>
  }
}
type UpsertOnboardingProgress = (
  fn: 'upsert_onboarding_progress',
  args: {
    p_step: string
    p_metadata: Json
    p_expected_version: number
    p_idempotency_key: string
  }
) => Promise<{ error: { message: string } | null }>

export async function finalizeOnboardingAction(expectedVersion: number) {
  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new AuthenticationError('Authentication required')
  }

  const { data, error: fetchError } = await supabase
    .from('onboarding_progress')
    .select('*')
    .eq('user_id', user.id)
    .single()

  if (fetchError || !data) {
    throw new DatabaseError('Failed to load onboarding state')
  }

  // Explicit cast to bypass "never" inference if the generic is failing
  const progress = data as unknown as OnboardingProgress

  if (progress.version !== expectedVersion) {
    throw new DatabaseError('Concurrency conflict detected. Please refresh.')
  }

  if (!['goals', 'complete'].includes(progress.current_step)) {
    throw new StateTransitionError('Cannot finalize onboarding before completing all steps.')
  }

  const profiles = supabase.from('profiles') as unknown as ProfileUpdater
  const { error: profileError } = await profiles
    .update({
      onboarding_status: 'completed',
    })
    .eq('id', user.id)

  if (profileError) {
    throw new DatabaseError('Profile update failed: ' + profileError.message)
  }

  const upsertProgress = supabase.rpc as unknown as UpsertOnboardingProgress
  const { error: rpcError } = await upsertProgress('upsert_onboarding_progress', {
    p_step: 'complete',
    p_metadata: {},
    p_expected_version: progress.version,
    p_idempotency_key: crypto.randomUUID(),
  })

  if (rpcError) {
    throw new DatabaseError('Failed to mark onboarding as complete: ' + rpcError.message)
  }

  return {
    success: true,
    redirectUrl: '/dashboard',
  }
}
