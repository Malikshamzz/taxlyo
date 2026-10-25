import { describe, expect, it } from 'vitest';
import { SCHEDULE_F_REPORTED_LINE_CATALOG } from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-contract';
import { SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION, SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1 } from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-versions';
import { createScheduleFReviewObservation } from '@/features/admin/components/phase3-schedule-f-independent-review';
import type { ScheduleFFacts } from '@/features/dashboard/components/phase3-schedule-f-reported-facts-workspace';

describe('Schedule F independent review observation defaults', () => {
  it('initializes the accrual inventory method as unresolved for a current v2 statement', () => {
    const statementFacts = {
      schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
      taxYear: 2025,
      accountingMethod: 'accrual',
      inventoryValuationMethod: 'cost',
    } as ScheduleFFacts;
    const record = { taxYear: 2025, farmActivityId: '00000000-0000-4000-8000-000000000001', facts: statementFacts };

    const observation = createScheduleFReviewObservation(record as never, SCHEDULE_F_REPORTED_LINE_CATALOG[2025]);

    expect(observation.schemaVersion).toBe(SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION);
    expect(observation.accountingMethod).toBe('accrual');
    expect(observation.inventoryValuationMethod).toBe('unresolved');
    expect(observation.reportedLineAmounts['1a']).toEqual({ status: 'not_applicable', amountDollars: null });
    expect(observation.reportedLineAmounts['37']).toEqual({ status: 'blank', amountDollars: null });
  });

  it('keeps legacy v1 reviewer observations on the legacy facts shape', () => {
    const record = {
      taxYear: 2024,
      farmActivityId: '00000000-0000-4000-8000-000000000002',
      facts: { schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1, taxYear: 2024, accountingMethod: 'accrual' },
    };

    const observation = createScheduleFReviewObservation(record as never, SCHEDULE_F_REPORTED_LINE_CATALOG[2024]);

    expect(observation.schemaVersion).toBe(SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1);
    expect(observation).not.toHaveProperty('inventoryValuationMethod');
  });
});
