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

  const isExpectedUserMessage =
    code === 'AUTH_REQUIRED' ||
    code === 'INVALID_STATE_TRANSITION' ||
    code === 'ONBOARDING_ERROR';

  const isValidationError = error instanceof Error && error.name === 'ZodError';
  const message = isExpectedUserMessage || process.env.NODE_ENV !== 'production'
    ? describeActionError(error)
    : isValidationError
      ? 'Some onboarding details need attention before continuing.'
      : fallback;

  return code
    ? { success: false, error: message, code }
    : { success: false, error: message };
}
