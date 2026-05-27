import { logger } from '@/lib/logger';

export type EnterpriseLogDomain =
  | 'architecture'
  | 'api'
  | 'auth'
  | 'billing'
  | 'onboarding'
  | 'reports'
  | 'simulations'
  | 'tax-engine'
  | 'tax-rules'
  | 'state-rules'
  | 'ai';

export interface EnterpriseLogContext {
  domain: EnterpriseLogDomain;
  operation: string;
  requestId?: string;
  userId?: string;
  taxYear?: number;
  metadata?: Record<string, unknown>;
}

export function logEnterpriseEvent(message: string, context: EnterpriseLogContext) {
  logger.info(message, { ...context, metadata: context.metadata ?? {} });
}

export function logEnterpriseError(message: string, context: EnterpriseLogContext) {
  logger.error(message, { ...context, metadata: context.metadata ?? {} });
}

export { logger };
