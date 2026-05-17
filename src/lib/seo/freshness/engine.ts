/**
 * Content Freshness Engine
 * Manages the lifecycle of authority content and detects stale tax data.
 */

interface FreshnessReport {
  isStale: boolean;
  daysSinceUpdate: number;
  priority: 'low' | 'medium' | 'high';
  reason?: string;
}

const TAX_YEAR_CYCLE = 365;
const CRITICAL_REFRESH_DAYS = 90;

export function calculateFreshness(lastUpdated: Date, cycleDays: number = TAX_YEAR_CYCLE): FreshnessReport {
  const now = new Date();
  const diffTime = Math.abs(now.getTime() - lastUpdated.getTime());
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  const isStale = diffDays > cycleDays;
  let priority: 'low' | 'medium' | 'high' = 'low';

  if (diffDays > cycleDays + CRITICAL_REFRESH_DAYS) {
    priority = 'high';
  } else if (diffDays > cycleDays) {
    priority = 'medium';
  }

  return {
    isStale,
    daysSinceUpdate: diffDays,
    priority,
    reason: isStale ? `Content exceeds the ${cycleDays}-day tax cycle.` : undefined
  };
}

export function generateFreshnessSignals(lastUpdated: Date) {
  const report = calculateFreshness(lastUpdated);
  return {
    lastVerified: lastUpdated.toISOString(),
    status: report.isStale ? 'needs_review' : 'current',
    refreshPriority: report.priority
  };
}
