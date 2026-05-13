import type { JobHandler } from '../index';
import { logger } from '@/lib/logger';

/**
 * Daily report generation job.
 * Scheduled via Vercel Cron or equivalent.
 */
export const dailyReportJob: JobHandler<{ date: string }> = {
  name: 'daily-report',
  maxAttempts: 3,
  retryDelay: 60_000,
  handle: async (payload) => {
    logger.info('Generating daily report', { date: payload.date });
    // TODO: aggregate metrics, generate PDF, email admins
  },
};

/**
 * Stale draft cleanup job.
 * Removes tax return drafts older than 90 days.
 */
export const staleDraftCleanupJob: JobHandler<{ daysThreshold: number }> = {
  name: 'stale-draft-cleanup',
  maxAttempts: 1,
  handle: async (payload) => {
    logger.info('Cleaning stale drafts', { threshold: payload.daysThreshold });
    // TODO: query drafts older than threshold, soft-delete
  },
};
