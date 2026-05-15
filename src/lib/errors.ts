/**
 * Custom error classes for structured error handling across the app.
 */

export class AppError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 500,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 'AUTH_REQUIRED', 401);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(message, 'FORBIDDEN', 403);
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super(`${resource} not found`, 'NOT_FOUND', 404);
    this.name = 'NotFoundError';
  }
}

export class ValidationError extends AppError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 'VALIDATION_ERROR', 422, details);
    this.name = 'ValidationError';
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests') {
    super(message, 'RATE_LIMITED', 429);
    this.name = 'RateLimitError';
  }
}

export class DatabaseError extends AppError {
  constructor(message: string) {
    super(message, 'DATABASE_ERROR', 500);
    this.name = 'DatabaseError';
  }
}

export class OnboardingError extends AppError {
  constructor(message: string, code: string = 'ONBOARDING_ERROR') {
    super(message, code, 400);
    this.name = 'OnboardingError';
  }
}

export class ConcurrencyError extends OnboardingError {
  constructor(message: string = 'Concurrency conflict. Please refresh and try again.') {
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
