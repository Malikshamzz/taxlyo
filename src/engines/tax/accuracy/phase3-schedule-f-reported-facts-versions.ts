export const SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1 = 'schedule-f-reported-facts-v1' as const;
export const SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION = 'schedule-f-reported-facts-v2' as const;

export const SCHEDULE_F_INVENTORY_VALUATION_METHODS = [
  'cost',
  'lower_of_cost_or_market',
  'farm_price',
  'unit_livestock_price',
  'other',
  'unresolved',
  'not_applicable',
] as const;

export type ScheduleFInventoryValuationMethod = typeof SCHEDULE_F_INVENTORY_VALUATION_METHODS[number];
