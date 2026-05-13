/**
 * Jobs — Background task infrastructure.
 *
 * Architecture:
 *   jobs/cron/       → Scheduled tasks (daily reports, cleanup, reminders)
 *   jobs/queues/     → Async job queues (email sending, PDF generation)
 *   jobs/automation/ → Event-driven workflows (post-submission processing)
 *
 * Integration:
 *   - Vercel Cron: define in vercel.json, handlers in app/api/cron/
 *   - Inngest/Trigger.dev: define jobs here, register in app/api/inngest/
 *   - Self-hosted: BullMQ + Redis workers
 */

export interface Job<TPayload = unknown> {
  id: string;
  name: string;
  payload: TPayload;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  attempts: number;
  maxAttempts: number;
  createdAt: Date;
  processedAt?: Date;
  error?: string;
}

export interface JobHandler<TPayload = unknown> {
  name: string;
  handle: (payload: TPayload) => Promise<void>;
  maxAttempts?: number;
  retryDelay?: number;
}

export type { Job as BackgroundJob };
