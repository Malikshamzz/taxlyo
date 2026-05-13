import type { AlertRule } from '../index';

/**
 * Alert rule definitions — wire these into your monitoring platform.
 */
export const alertRules: AlertRule[] = [
  {
    name: 'High API Latency',
    metric: 'api.latency',
    condition: 'gt',
    threshold: 3000,
    window: '5m',
    severity: 'warning',
    channels: ['slack'],
  },
  {
    name: 'Auth Failure Spike',
    metric: 'auth.failure',
    condition: 'gt',
    threshold: 50,
    window: '15m',
    severity: 'critical',
    channels: ['slack', 'pagerduty'],
  },
  {
    name: 'Payment Failure Rate',
    metric: 'payment.failure',
    condition: 'gt',
    threshold: 10,
    window: '5m',
    severity: 'critical',
    channels: ['email', 'slack', 'pagerduty'],
  },
];
