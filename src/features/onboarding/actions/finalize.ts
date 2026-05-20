'use server'

import { createClient } from '@/services/supabase/server'
import {
  AuthenticationError,
  DatabaseError,
  StateTransitionError,
} from '@/lib/errors'
import type { Database, Json } from '@/types/database'
import { onboardingSchema, type OnboardingFormData } from '../schemas'

type OnboardingProgress = Database['public']['Tables']['onboarding_progress']['Row']
type Profile = Database['public']['Tables']['profiles']['Row']
type ProfileUpdate = Database['public']['Tables']['profiles']['Update']
type OnboardingProgressUpdate = Database['public']['Tables']['onboarding_progress']['Update']
type BusinessType = NonNullable<Profile['business_type']>
type JsonObject = { [key: string]: Json | undefined }
type DatabaseErrorLike = { message: string }
type ProfileUpdateQuery = {
  eq(column: 'id', value: string): Promise<{ error: DatabaseErrorLike | null }>
}
type ProfileWriter = {
  update(values: ProfileUpdate): ProfileUpdateQuery
}
type ProgressUpdateQuery = {
  eq(column: 'user_id', value: string): Promise<{ error: DatabaseErrorLike | null }>
}
type ProgressWriter = {
  update(values: OnboardingProgressUpdate): ProgressUpdateQuery
}

const BUSINESS_TYPES = new Set<BusinessType>([
  'sole_proprietorship',
  'llc',
  's_corp',
  'c_corp',
  'partnership',
  'other',
])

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

function isBusinessType(value: string | undefined): value is BusinessType {
  return !!value && BUSINESS_TYPES.has(value as BusinessType)
}

export async function finalizeOnboardingAction(metadata: Partial<OnboardingFormData>) {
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
    .maybeSingle()

  if (fetchError || !data) {
    throw new DatabaseError('Failed to load onboarding state' + (fetchError ? ': ' + fetchError.message : ''))
  }

  const progress = data as unknown as OnboardingProgress

  if (!['goals', 'complete'].includes(progress.current_step)) {
    throw new StateTransitionError('Cannot finalize onboarding before completing all steps.')
  }

  const parsedMetadata = onboardingSchema.partial().safeParse({
    ...asJsonObject(progress.metadata),
    ...metadata,
  })

  if (!parsedMetadata.success) {
    throw new StateTransitionError('Invalid onboarding metadata')
  }

  const finalMetadata = serializeMetadata(parsedMetadata.data)

  const { data: profileData, error: profileFetchError } = await supabase
    .from('profiles')
    .select('preferences')
    .eq('id', user.id)
    .maybeSingle()

  if (profileFetchError) {
    throw new DatabaseError('Failed to load profile: ' + profileFetchError.message)
  }

  const profile = profileData as Pick<Profile, 'preferences'> | null
  const profileUpdate: ProfileUpdate = {
    onboarding_status: 'completed',
    preferences: {
      ...asJsonObject(profile?.preferences),
      onboarding: {
        taxOptimizationGoals: parsedMetadata.data.taxOptimizationGoals ?? [],
        aiPersonalizationEnabled: parsedMetadata.data.aiPersonalizationEnabled ?? true,
      },
    },
  }

  if (parsedMetadata.data.state) {
    profileUpdate.state = parsedMetadata.data.state
  }

  if (isBusinessType(parsedMetadata.data.businessType)) {
    profileUpdate.business_type = parsedMetadata.data.businessType
  }

  if (parsedMetadata.data.estimatedIncome) {
    profileUpdate.income_range = parsedMetadata.data.estimatedIncome
  }

  const now = new Date().toISOString()
  const progressUpdate: OnboardingProgressUpdate = {
    current_step: 'complete',
    metadata: finalMetadata,
    completed_at: progress.completed_at ?? now,
    updated_at: now,
    version: progress.version + 1,
  }

  const progressWriter = supabase.from('onboarding_progress') as unknown as ProgressWriter
  const { error: progressError } = await progressWriter
    .update(progressUpdate)
    .eq('user_id', user.id)

  if (progressError) {
    throw new DatabaseError('Failed to mark onboarding as complete: ' + progressError.message)
  }

  const profileWriter = supabase.from('profiles') as unknown as ProfileWriter
  const { error: profileError } = await profileWriter
    .update(profileUpdate)
    .eq('id', user.id)

  if (profileError) {
    throw new DatabaseError('Profile update failed: ' + profileError.message)
  }

  return {
    success: true,
    redirectUrl: '/dashboard',
  }
}
