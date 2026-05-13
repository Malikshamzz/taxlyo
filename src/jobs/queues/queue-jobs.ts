import type { JobHandler } from '../index';
import { logger } from '@/lib/logger';

/**
 * Email sending queue.
 * Processes transactional emails asynchronously.
 */
export const emailQueueJob: JobHandler<{
  to: string;
  template: string;
  data: Record<string, unknown>;
}> = {
  name: 'email-queue',
  maxAttempts: 3,
  retryDelay: 30_000,
  handle: async (payload) => {
    logger.info('Sending email', { to: payload.to, template: payload.template });
    // TODO: call email service
  },
};

/**
 * PDF generation queue.
 * Generates tax form PDFs in the background.
 */
export const pdfGenerationJob: JobHandler<{
  taxReturnId: string;
  userId: string;
}> = {
  name: 'pdf-generation',
  maxAttempts: 2,
  retryDelay: 15_000,
  handle: async (payload) => {
    logger.info('Generating PDF', { taxReturnId: payload.taxReturnId });
    // TODO: call PDF service, upload to storage
  },
};
