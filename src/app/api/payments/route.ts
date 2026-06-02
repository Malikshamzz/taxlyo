import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { billingPlanIdSchema, getBillingPlan, getStripePriceId } from "@/billing/plans";
import { getBillingOverview } from "@/features/payments";
import { withApiSecurity } from "@/lib/api-security";
import { getBaseUrl } from "@/lib/env/site-url";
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

async function persistPlanSelection({
  supabase,
  userId,
  planId,
  status,
  source,
}: {
  supabase: SupabaseClient;
  userId: string;
  planId: string;
  status: "trialing" | "active" | "internal";
  source: string;
}) {
  const selectedAt = new Date().toISOString();
  const billingMetadata = {
    plan_id: planId,
    status,
    source,
    updated_at: selectedAt,
  };

  const { data: organization } = await supabase
    .from("organizations")
    .select("id, metadata")
    .eq("created_by", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (organization?.id) {
    const metadata = asJsonRecord(organization.metadata ?? {});
    const { error } = await supabase
      .from("organizations")
      .update({
        billing_status: status,
        metadata: {
          ...metadata,
          billing: {
            ...asJsonRecord(metadata.billing),
            ...billingMetadata,
          },
        },
      })
      .eq("id", organization.id);

    if (error) {
      throw new ValidationError("Unable to update organization billing plan.");
    }
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("preferences")
    .eq("id", userId)
    .maybeSingle();
  const preferences = asJsonRecord(profile?.preferences ?? {});

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      preferences: {
        ...preferences,
        billing: {
          ...asJsonRecord(preferences.billing),
          ...billingMetadata,
        },
      },
    })
    .eq("id", userId);

  if (profileError) {
    throw new ValidationError("Unable to update billing plan.");
  }

  return organization?.id ?? null;
}

async function createStripeCheckoutSession({
  req,
  user,
  planId,
  stripePriceId,
}: {
  req: Request;
  user: { id: string; email?: string };
  planId: string;
  stripePriceId: string;
}) {
  const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
  if (!stripeSecretKey) return null;

  const baseUrl = getBaseUrl(req.url);
  const successUrl = new URL("/settings/billing", baseUrl);
  successUrl.searchParams.set("checkout", "success");
  successUrl.searchParams.set("plan", planId);

  const cancelUrl = new URL("/settings/billing", baseUrl);
  cancelUrl.searchParams.set("checkout", "canceled");
  cancelUrl.searchParams.set("plan", planId);

  const body = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": stripePriceId,
    "line_items[0][quantity]": "1",
    success_url: successUrl.toString(),
    cancel_url: cancelUrl.toString(),
    client_reference_id: user.id,
    "metadata[user_id]": user.id,
    "metadata[plan_id]": planId,
    "subscription_data[metadata][user_id]": user.id,
    "subscription_data[metadata][plan_id]": planId,
  });

  if (user.email) {
    body.set("customer_email", user.email);
  }

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const payload = (await response.json()) as { url?: string; error?: { message?: string } };

  if (!response.ok || !payload.url) {
    throw new ValidationError(payload.error?.message ?? "Unable to create Stripe Checkout session.");
  }

  return payload.url;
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
    const planStatus = plan.id === "starter" ? "trialing" : "internal";

    if (plan.id === "starter") {
      await persistPlanSelection({
        supabase,
        userId: user.id,
        planId: plan.id,
        status: "trialing",
        source: "self_serve",
      });

      return NextResponse.json({
        plan,
        message: "Starter plan is active.",
      });
    }

    const stripePriceId = getStripePriceId(plan);
    const checkoutUrl = stripePriceId
      ? await createStripeCheckoutSession({
          req: _req,
          user,
          planId: plan.id,
          stripePriceId,
        })
      : null;

    if (checkoutUrl) {
      return NextResponse.json({
        plan,
        checkoutUrl,
        message: "Redirecting to secure checkout.",
      });
    }

    await persistPlanSelection({
      supabase,
      userId: user.id,
      planId: plan.id,
      status: planStatus,
      source: "internal_billing",
    });

    return NextResponse.json({
      plan,
      message: `${plan.name} is active in internal billing mode. Add Stripe price and secret keys to route future upgrades through checkout.`,
    });
  }
);
