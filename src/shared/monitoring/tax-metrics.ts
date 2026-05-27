import { recordMetric } from '@/monitoring/metrics/collector';

export const taxMetrics = {
  calculationRequested: (taxYear: number, entityType: string) =>
    recordMetric('tax.calculation.requested', 1, 'count', {
      taxYear: String(taxYear),
      entityType,
    }),
  calculationCompleted: (taxYear: number, durationMs: number) =>
    recordMetric('tax.calculation.completed', durationMs, 'ms', {
      taxYear: String(taxYear),
    }),
  simulationCompared: (taxYear: number, scenarioCount: number) =>
    recordMetric('tax.simulation.compared', scenarioCount, 'count', {
      taxYear: String(taxYear),
    }),
  reportGenerated: (reportType: string) =>
    recordMetric('tax.report.generated', 1, 'count', { reportType }),
} as const;
