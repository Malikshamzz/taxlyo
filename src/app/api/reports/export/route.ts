import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiSecurity } from "@/lib/api-security";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const exportReportSchema = z.object({
  format: z.enum(["pdf", "json"]).default("pdf"),
  report_type: z
    .enum(["annual_summary", "quarterly", "deduction", "business_health", "audit_risk", "comparison"])
    .default("annual_summary"),
});

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: exportReportSchema,
    rateLimit: {
      max: 20,
      windowMs: 60_000,
    },
  },
  async (_req, { payload }) => {
    // The legacy report builder consumes a demo-style tax profile. Rejecting
    // exports is safer than producing a tax-looking PDF from invented facts.
    // This endpoint will be re-enabled only after the canonical calculation
    // trace, evidence status, and report renderer share one contract.
    return NextResponse.json(
      {
        error: "Canonical report generation is not available yet.",
        code: "CANONICAL_REPORT_REQUIRED",
        requestedFormat: payload.format,
        requestedReportType: payload.report_type,
        nextAction: "Review your dashboard readiness and canonical profile before requesting a tax report.",
      },
      {
        status: 409,
        headers: { "Cache-Control": "private, no-store" },
      },
    );
  }
);
