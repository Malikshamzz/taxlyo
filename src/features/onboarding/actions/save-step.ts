'use server'

import { createClient } from '@/services/supabase/server'
import { ensureUserProfile } from '@/features/auth/server/profile-bootstrap'
import { AuthenticationError, DatabaseError, StateTransitionError } from '@/lib/errors'
import type { Database, Json } from '@/types/database'
import { onboardingSchema, type OnboardingFormData, type OnboardingFormRawData } from '../schemas'
import { STEP_ORDER, type OnboardingStep } from '../types'
import { OnboardingStateMachine } from '../state-machine'

type OnboardingProgress = Database['public']['Tables']['onboarding_progress']['Row']
type OnboardingProgressInsert = Database['public']['Tables']['onboarding_progress']['Insert']
type OnboardingProgressUpdate = Database['public']['Tables']['onboarding_progress']['Update']
type JsonObject = { [key: string]: Json | undefined }
type DatabaseErrorLike = { message: string }
type ProgressUpdateQuery = {
  eq(column: 'user_id', value: string): {
    select(columns: '*'): {
      single(): Promise<{ data: OnboardingProgress | null; error: DatabaseErrorLike | null }>
    }
  }
}
type ProgressInsertQuery = {
  select(columns: '*'): {
    single(): Promise<{ data: OnboardingProgress | null; error: DatabaseErrorLike | null }>
  }
}
type ProgressWriter = {
  update(values: OnboardingProgressUpdate): ProgressUpdateQuery
  insert(values: OnboardingProgressInsert): ProgressInsertQuery
}

export type SaveStepResult = {
  success: true
  currentStep: OnboardingStep
  version: number
}

function assertOnboardingStep(step: string): asserts step is OnboardingStep {
  if (!STEP_ORDER.includes(step as OnboardingStep)) {
    throw new StateTransitionError(`Invalid onboarding step: ${step}`)
  }
}

function asJsonObject(value: Json | null | undefined): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {}
  }

  return value as JsonObject
}

function serializeMetadata(metadata: Partial<OnboardingFormData>): JsonObject {
  return Object.fromEntries(
    Object.entries(metadata).filter(([, value]) => value !== undefined)
  ) as JsonObject
}

export async function saveStepAction(
  targetStep: OnboardingStep,
  metadata: Partial<OnboardingFormRawData> | Partial<OnboardingFormData>
): Promise<SaveStepResult> {
  assertOnboardingStep(targetStep)

  const supabase = await createClient()

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    throw new AuthenticationError('Authentication required')
  }

  await ensureUserProfile(supabase, user)

  const parsedMetadata = onboardingSchema.partial().safeParse(metadata ?? {})
  if (!parsedMetadata.success) {
    throw new StateTransitionError('Invalid onboarding metadata')
  }

  const { data: existingData, error: fetchError } = await supabase
    .from('onboarding_progress')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle()

  if (fetchError) {
    throw new DatabaseError('Failed to load onboarding progress: ' + fetchError.message)
  }

  const existingProgress = existingData as OnboardingProgress | null

  if (existingProgress) {
    assertOnboardingStep(existingProgress.current_step)
    OnboardingStateMachine.validateTransition(existingProgress.current_step, targetStep)

    const update: OnboardingProgressUpdate = {
      current_step: targetStep,
      metadata: {
        ...asJsonObject(existingProgress.metadata),
        ...serializeMetadata(parsedMetadata.data),
      },
      updated_at: new Date().toISOString(),
      version: existingProgress.version + 1,
      completed_at: targetStep === 'complete'
        ? existingProgress.completed_at ?? new Date().toISOString()
        : existingProgress.completed_at,
    }

    const progressWriter = supabase.from('onboarding_progress') as unknown as ProgressWriter
    const { data: updatedData, error: updateError } = await progressWriter
      .update(update)
      .eq('user_id', user.id)
      .select('*')
      .single()

    if (updateError || !updatedData) {
      throw new DatabaseError('Failed to save onboarding progress: ' + (updateError?.message ?? 'No data returned'))
    }

    const updatedProgress = updatedData as OnboardingProgress
    assertOnboardingStep(updatedProgress.current_step)

    return {
      success: true,
      currentStep: updatedProgress.current_step,
      version: updatedProgress.version,
    }
  }

  OnboardingStateMachine.validateTransition('welcome', targetStep)

  const now = new Date().toISOString()
  const insert: OnboardingProgressInsert = {
    user_id: user.id,
    current_step: targetStep,
    metadata: serializeMetadata(parsedMetadata.data),
    completed_at: targetStep === 'complete' ? now : null,
    updated_at: now,
    version: 1,
  }

  const progressWriter = supabase.from('onboarding_progress') as unknown as ProgressWriter
  const { data: insertedData, error: insertError } = await progressWriter
    .insert(insert)
    .select('*')
    .single()

  if (insertError || !insertedData) {
    throw new DatabaseError('Failed to create onboarding progress: ' + (insertError?.message ?? 'No data returned'))
  }

  const insertedProgress = insertedData as OnboardingProgress
  assertOnboardingStep(insertedProgress.current_step)

  return {
    success: true,
    currentStep: insertedProgress.current_step,
    version: insertedProgress.version,
  }
}
