import { logger } from '@/lib/logger';
import type { Metric } from '../index';

const metricsBuffer: Metric[] = [];

/**
 * Record a metric. Buffers locally and flushes periodically.
 */
export function recordMetric(
  name: string,
  value: number,
  unit: Metric['unit'] = 'count',
  tags: Record<string, string> = {},
) {
  metricsBuffer.push({ name, value, unit, tags, timestamp: new Date() });

  if (metricsBuffer.length >= 50) {
    flushMetrics();
  }
}

/**
 * Flush buffered metrics to the monitoring backend.
 */
export function flushMetrics() {
  if (metricsBuffer.length === 0) return;

  const batch = metricsBuffer.splice(0, metricsBuffer.length);
  logger.info('Flushing metrics', { count: batch.length });

  // TODO: Send to Datadog / CloudWatch / custom endpoint
}

/** Pre-defined metric helpers */
export const metrics = {
  apiLatency: (route: string, ms: number) =>
    recordMetric('api.latency', ms, 'ms', { route }),
  taxReturnCreated: (userId: string) =>
    recordMetric('tax_return.created', 1, 'count', { userId }),
  documentUploaded: (bytes: number) =>
    recordMetric('document.uploaded', bytes, 'bytes'),
  authFailure: (reason: string) =>
    recordMetric('auth.failure', 1, 'count', { reason }),
  paymentProcessed: (amount: number, currency: string) =>
    recordMetric('payment.processed', amount, 'count', { currency }),
} as const;
