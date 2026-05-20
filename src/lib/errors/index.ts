export * from './base';
export * from './auth-errors';
export * from './db-errors';
export * from './validation-errors';

// Include the onboarding specific errors from original errors file
export class OnboardingError extends Error {
  constructor(message: string, public readonly code: string = 'ONBOARDING_ERROR') {
    super(message);
    this.name = 'OnboardingError';
  }
}

export class ConcurrencyError extends OnboardingError {
  constructor(message = 'Concurrency conflict. Please refresh and try again.') {
    super(message, 'CONCURRENCY_CONFLICT');
    this.name = 'ConcurrencyError';
  }
}

export class StateTransitionError extends OnboardingError {
  constructor(message: string) {
    super(message, 'INVALID_STATE_TRANSITION');
    this.name = 'StateTransitionError';
  }
}
