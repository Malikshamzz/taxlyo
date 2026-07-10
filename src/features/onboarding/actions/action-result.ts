export type OnboardingActionFailure = {
  success: false;
  error: string;
  code?: string;
};

type ErrorWithCode = Error & { code?: unknown };

export function describeActionError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'object' && error && 'message' in error) {
    return String((error as { message?: unknown }).message);
  }

  return String(error);
}

export function toOnboardingActionFailure(
  error: unknown,
  fallback: string
): OnboardingActionFailure {
  const code: string | undefined = error instanceof Error && typeof (error as ErrorWithCode).code === 'string'
    ? String((error as ErrorWithCode).code)
    : undefined;

  const isValidationError = error instanceof Error && error.name === 'ZodError';
  const message = (() => {
    if (code === 'AUTH_REQUIRED') {
      return 'Your session expired. Please sign in again to continue onboarding.';
    }

    if (code === 'INVALID_STATE_TRANSITION') {
      return 'This step cannot be saved yet. Please complete the current step first.';
    }

    if (code === 'DATABASE_ERROR') {
      return 'Database unavailable. Your draft is saved locally and will retry.';
    }

    if (isValidationError) {
      return 'Validation failed. Please review the highlighted fields.';
    }

    if (code === 'ONBOARDING_ERROR' || process.env.NODE_ENV !== 'production') {
      return describeActionError(error);
    }

    return fallback;
  })();

  return code
    ? { success: false, error: message, code }
    : { success: false, error: message };
}
