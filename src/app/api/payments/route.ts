import { NextResponse } from "next/server";
import { z } from "zod";
import { billingPlanIdSchema, getBillingPlan, getStripePriceId } from "@/billing/plans";
import { getBillingOverview } from "@/features/payments";
import { withApiSecurity } from "@/lib/api-security";
import { ValidationError } from "@/lib/errors";
import type { Json } from "@/types/database";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const selectPlanSchema = z.object({
  plan_id: billingPlanIdSchema,
});

function asJsonRecord(value: Json | null | undefined): Record<string, Json> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, Json>;
}

export const GET = withApiSecurity(
  {
    requireAuth: true,
    rateLimit: {
      max: 40,
      windowMs: 60_000,
    },
  },
  async () => {
    const overview = await getBillingOverview();
    return NextResponse.json({ billing: overview }, { headers: { "Cache-Control": "private, no-store" } });
  }
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: selectPlanSchema,
    rateLimit: {
      max: 10,
      windowMs: 60_000,
    },
  },
  async (_req, { payload, supabase }) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      throw new ValidationError("Authenticated user context was not available.");
    }

    const plan = getBillingPlan(payload.plan_id);

    if (plan.id === "starter") {
      const { data: profile } = await supabase
        .from("profiles")
        .select("preferences")
        .eq("id", user.id)
        .maybeSingle();
      const preferences = asJsonRecord(profile?.preferences ?? {});

      await supabase
        .from("profiles")
        .update({
          preferences: {
            ...preferences,
            billing: {
              ...asJsonRecord(preferences.billing),
              plan_id: "starter",
              updated_at: new Date().toISOString(),
            },
          },
        })
        .eq("id", user.id);

      return NextResponse.json({
        plan,
        message: "Starter plan is active.",
      });
    }

    const stripePriceId = getStripePriceId(plan);

    if (!stripePriceId) {
      return NextResponse.json(
        {
          plan,
          message: `${plan.stripePriceEnvKey ?? "Stripe price"} is not configured. Add the Stripe price id before enabling checkout.`,
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        plan,
        stripePriceId,
        message: "Stripe price is configured. Connect the Stripe Checkout session creator to complete paid plan upgrades.",
      },
      { status: 202 }
    );
  }
);
