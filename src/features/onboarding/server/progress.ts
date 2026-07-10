import type { SupabaseClient } from '@supabase/supabase-js';
import { DatabaseError } from '@/lib/errors';
import type { Database, Json } from '@/types/database';
import type { OnboardingStep } from '../types';

export type OnboardingEventType =
  | 'STEP_STARTED'
  | 'STEP_COMPLETED'
  | 'STEP_SKIPPED'
  | 'FIELD_UPDATED'
  | 'ONBOARDING_RESUMED'
  | 'ONBOARDING_FINISHED'
  | 'AUTO_SAVE'
  | 'VALIDATION_FAILED'
  | 'STATE_TRANSITION_BLOCKED'
  | 'ERROR';

export type OnboardingCheckpointInput = {
  step: OnboardingStep;
  completedSteps: OnboardingStep[];
  completionPercentage: number;
  draftData: Json;
  profilePatch: Json;
  eventType: OnboardingEventType;
  eventMetadata?: Json;
  sessionId?: string | null;
  isCompleted?: boolean;
};

export type OnboardingCheckpoint = {
  currentStep: OnboardingStep;
  version: number;
  sessionId: string | null;
  completed: boolean;
  lastSavedAt: string | null;
};

function asCheckpoint(value: Json): OnboardingCheckpoint {
  const record = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, Json | undefined>
    : {};

  const currentStep = typeof record.currentStep === 'string'
    ? record.currentStep as OnboardingStep
    : 'welcome';

  return {
    currentStep,
    version: typeof record.version === 'number' ? record.version : 1,
    sessionId: typeof record.sessionId === 'string' ? record.sessionId : null,
    completed: record.completed === true,
    lastSavedAt: typeof record.lastSavedAt === 'string' ? record.lastSavedAt : null,
  };
}

export async function saveOnboardingCheckpoint(
  supabase: SupabaseClient<Database>,
  input: OnboardingCheckpointInput,
): Promise<OnboardingCheckpoint> {
  const { data, error } = await supabase.rpc('save_onboarding_checkpoint', {
    p_step: input.step,
    p_completed_steps: input.completedSteps,
    p_completion_percentage: input.completionPercentage,
    p_draft_data: input.draftData,
    p_profile_patch: input.profilePatch,
    p_event_type: input.eventType,
    p_event_metadata: input.eventMetadata ?? {},
    p_session_id: input.sessionId ?? null,
    p_is_completed: input.isCompleted ?? false,
  });

  if (error) {
    throw new DatabaseError(`Failed to save onboarding checkpoint: ${error.message}`);
  }

  return asCheckpoint(data);
}
