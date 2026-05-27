/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/services/supabase/server';
import { AuthenticationError, AuthorizationError, RateLimitError, ValidationError } from '@/lib/errors';

// ----------------------------------------------------
// Memory-based Rate Limiter (Token Bucket Algorithm)
// ----------------------------------------------------
interface RateLimitBucket {
  tokens: number;
  lastRefill: number;
}

const rateLimitCache = new Map<string, RateLimitBucket>();

const LIMIT_WINDOW_MS = 60000; // 1 minute
const MAX_REQUESTS = 60; // 60 requests per minute

function checkRateLimit(key: string, maxRequests = MAX_REQUESTS, windowMs = LIMIT_WINDOW_MS): boolean {
  const now = Date.now();
  let bucket = rateLimitCache.get(key);
  const refillRate = maxRequests / windowMs;

  if (!bucket) {
    bucket = { tokens: maxRequests, lastRefill: now };
  } else {
    const elapsed = now - bucket.lastRefill;
    bucket.tokens = Math.min(maxRequests, bucket.tokens + elapsed * refillRate);
    bucket.lastRefill = now;
  }

  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    rateLimitCache.set(key, bucket);
    return true;
  }

  return false;
}

// ----------------------------------------------------
// Security Wrapper Options
// ----------------------------------------------------
export interface SecurityOptions<TSchema extends z.ZodTypeAny = z.ZodTypeAny> {
  // If true, validates user is authenticated
  requireAuth?: boolean;
  // If provided, parses and validates the payload (body or query params)
  schema?: TSchema;
  // Optional function to verify resource ownership
  checkOwnership?: (
    user: { id: string },
    payload: z.infer<TSchema>,
    supabase: any
  ) => Promise<boolean> | boolean;
  // Custom rate limit configuration
  rateLimit?: {
    max?: number;
    windowMs?: number;
  };
}

export type AuthenticatedRequest = NextRequest & {
  user: {
    id: string;
    email?: string;
  };
};

export function withApiSecurity<TSchema extends z.ZodTypeAny = z.ZodTypeAny>(
  options: SecurityOptions<TSchema>,
  handler: (
    req: SecurityOptions<TSchema>['requireAuth'] extends true ? AuthenticatedRequest : NextRequest,
    context: {
      payload: z.infer<TSchema>;
      supabase: any;
      params?: any;
    }
  ) => Promise<NextResponse>
) {
  return async (req: NextRequest, routeContext?: any) => {
    const requestId =
      req.headers.get('x-request-id') ??
      (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}`);

    try {
      // 1. Rate Limiting
      const ip = req.headers.get('x-forwarded-for') || (req as any).ip || 'anonymous';
      const routeKey = `${req.method}:${req.nextUrl.pathname}`;
      const rateLimitKey = `rl:${routeKey}:${ip}`;
      if (!checkRateLimit(rateLimitKey, options.rateLimit?.max, options.rateLimit?.windowMs)) {
        throw new RateLimitError('Too many requests. Please try again later.');
      }

      // Initialize Supabase Server Client
      const supabase = await createClient();

      // 2. Authentication check
      let user: { id: string; email?: string } | null = null;
      if (options.requireAuth !== false) {
        const { data: { user: authUser }, error: authError } = await supabase.auth.getUser();
        if (authError || !authUser) {
          throw new AuthenticationError('Authentication required to access this resource.');
        }
        user = { id: authUser.id, email: authUser.email };
      }

      // 3. Payload Validation
      let payload: z.infer<TSchema> = undefined as any;
      if (options.schema) {
        let body: any;
        if (req.method === 'GET') {
          // Parse search parameters for GET request
          const searchParams = Object.fromEntries(req.nextUrl.searchParams.entries());
          body = searchParams;
        } else {
          // Parse request body
          body = await req.json().catch(() => ({}));
        }

        const parseResult = options.schema.safeParse(body);
        if (!parseResult.success) {
          throw new ValidationError(
            'Validation failed',
            parseResult.error.flatten().fieldErrors as any
          );
        }
        payload = parseResult.data;
      }

      // 4. Ownership verification
      if (options.checkOwnership && user) {
        const hasOwnership = await options.checkOwnership(user, payload, supabase);
        if (!hasOwnership) {
          throw new AuthorizationError('You do not have permission to access this resource.');
        }
      }

      // Put the user on req if requireAuth is active
      if (options.requireAuth !== false && user) {
        (req as any).user = user;
      }

      // Extract params if they exist in routeContext
      const params = routeContext?.params ? await routeContext.params : undefined;

      // Execute actual handler
      const response = await handler(req as any, { payload, supabase, params });
      response.headers.set('x-request-id', requestId);
      response.headers.set('x-content-type-options', 'nosniff');
      return response;
    } catch (error: any) {
      console.error('[API Security Error]:', { requestId, error });

      const status = error.statusCode || 500;
      const code = error.code || 'INTERNAL_SERVER_ERROR';

      const response = NextResponse.json(
        {
          error: {
            message: error.message || 'An unexpected error occurred.',
            code,
            details: error.details || undefined,
            requestId,
          },
        },
        { status }
      );
      response.headers.set('x-request-id', requestId);
      response.headers.set('x-content-type-options', 'nosniff');
      return response;
    }
  };
}
