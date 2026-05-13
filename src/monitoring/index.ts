/**
 * Monitoring — Production observability infrastructure.
 *
 * Architecture:
 *   monitoring/metrics/  → Custom metric collectors
 *   monitoring/alerts/   → Alert rule definitions
 *
 * Integrations:
 *   - PostHog: product analytics (already in services/analytics)
 *   - Sentry: error tracking
 *   - OpenTelemetry: distributed tracing (via instrumentation.ts)
 *   - Custom: business metrics, SLA tracking
 */

export interface Metric {
  name: string;
  value: number;
  unit: 'count' | 'ms' | 'bytes' | 'percent';
  tags: Record<string, string>;
  timestamp: Date;
}

export interface AlertRule {
  name: string;
  metric: string;
  condition: 'gt' | 'lt' | 'eq';
  threshold: number;
  window: '1m' | '5m' | '15m' | '1h';
  severity: 'info' | 'warning' | 'critical';
  channels: ('email' | 'slack' | 'pagerduty')[];
}
