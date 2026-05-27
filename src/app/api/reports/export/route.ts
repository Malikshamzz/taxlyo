import { NextResponse } from "next/server";
import { z } from "zod";
import { getTaxProfileFromDbProfile } from "@/features/dashboard";
import { buildEnterpriseReportBundle } from "@/features/reports";
import { createReportPdf } from "@/features/reports/server/pdf";
import { withApiSecurity } from "@/lib/api-security";
import { ValidationError } from "@/lib/errors";
import { recordMetric } from "@/monitoring/metrics/collector";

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
  async (_req, { payload, supabase }) => {
    const { data: userResponse } = await supabase.auth.getUser();
    const user = userResponse.user;

    if (!user) {
      throw new ValidationError("Authenticated user context was not available.");
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .single();

    if (error || !profile) {
      throw new ValidationError("Complete onboarding before exporting reports.");
    }

    const taxProfile = getTaxProfileFromDbProfile(profile);
    const bundle = buildEnterpriseReportBundle(taxProfile, payload.report_type);
    const fileBase = `taxlayer-${bundle.reportType}-${bundle.compliance.taxYear}`;

    recordMetric("report.export.requested", 1, "count", {
      reportType: bundle.reportType,
      format: payload.format,
    });

    if (payload.format === "json") {
      return NextResponse.json(
        { report: bundle },
        {
          headers: {
            "Cache-Control": "private, no-store",
            "Content-Disposition": `attachment; filename="${fileBase}.json"`,
          },
        }
      );
    }

    const pdf = createReportPdf(bundle);
    const pdfBody = pdf.buffer.slice(pdf.byteOffset, pdf.byteOffset + pdf.byteLength) as ArrayBuffer;
    return new NextResponse(pdfBody, {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileBase}.pdf"`,
      },
    });
  }
);
