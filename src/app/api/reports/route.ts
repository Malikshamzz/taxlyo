/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiSecurity } from '@/lib/api-security';
import { getReportsForSimulation, createReport } from '@/lib/supabase/queries';

// Zod validation schemas
const getReportsSchema = z.object({
  simulation_id: z.string().uuid('Invalid simulation_id format'),
});

const createReportSchema = z.object({
  simulation_id: z.string().uuid('Invalid simulation_id format'),
  report_type: z.enum(['annual_summary', 'projection', 'comparison', 'audit_risk']),
  payload: z.record(z.string(), z.any()),
  is_archived: z.boolean().default(false),
  version: z.number().nullable().optional(),
});

// GET: Fetch reports for a simulation
export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: getReportsSchema,
    checkOwnership: async (user, payload, supabase) => {
      // Check if user owns the simulation
      const { data, error } = await supabase
        .from('simulations')
        .select('id')
        .eq('id', payload.simulation_id)
        .eq('user_id', user.id)
        .single();
      return !error && !!data;
    },
  },
  async (req, { payload, supabase }) => {
    const reports = await getReportsForSimulation(supabase, payload.simulation_id);
    return NextResponse.json({ reports });
  }
);

// POST: Create a new report
export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: createReportSchema,
    checkOwnership: async (user, payload, supabase) => {
      // Check if user owns the simulation
      const { data, error } = await supabase
        .from('simulations')
        .select('id')
        .eq('id', payload.simulation_id)
        .eq('user_id', user.id)
        .single();
      return !error && !!data;
    },
  },
  async (req, { payload, supabase }) => {
    const report = await createReport(supabase, {
      simulation_id: payload.simulation_id,
      report_type: payload.report_type,
      payload: payload.payload as any,
      is_archived: payload.is_archived,
      version: payload.version ?? null,
    });
    return NextResponse.json({ report }, { status: 201 });
  }
);
