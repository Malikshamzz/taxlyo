import { headers } from "next/headers";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { billingPlanIdSchema } from "@/billing/plans";
import { createAdminClient } from "@/services/supabase/admin";
import type { Database, Json } from "@/types/database";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const paymentWebhookSchema = z.object({
  user_id: z.string().uuid(),
  amount: z.coerce.number().nonnegative(),
  currency: z.string().length(3).transform((value) => value.toUpperCase()),
  status: z.enum(["pending", "paid", "failed", "refunded"]),
  provider: z.string().min(1).max(40).default("stripe"),
  provider_payment_id: z.string().min(1).max(160).nullable().optional(),
  organization_id: z.string().uuid().nullable().optional(),
  plan_id: billingPlanIdSchema.nullable().optional(),
  billing_status: z.enum(["trialing", "active", "past_due", "canceled", "internal"]).optional(),
});

function asJsonRecord(value: Json | null | undefined): Record<string, Json> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, Json>;
}

function hasValidWebhookSecret(received: string | null, expected: string | undefined) {
  if (!received || !expected) return false;
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}

export async function POST(req: Request) {
  const secretHeader = (await headers()).get("x-webhook-secret");
  const expectedSecret = process.env.PAYMENTS_WEBHOOK_SECRET;

  if (!hasValidWebhookSecret(secretHeader, expectedSecret)) {
    return NextResponse.json({ error: "Invalid webhook secret" }, { status: 403 });
  }

  const rawPayload = await req.json().catch(() => null);
  const parsed = paymentWebhookSchema.safeParse(rawPayload);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload structure", details: parsed.error.flatten().fieldErrors },
      { status: 422 }
    );
  }

  const payload = parsed.data;
  const supabase = createAdminClient();
  const paymentInsert: Database["public"]["Tables"]["payments"]["Insert"] = {
    user_id: payload.user_id,
    amount: payload.amount,
    currency: payload.currency,
    status: payload.status,
    provider: payload.provider,
    provider_payment_id: payload.provider_payment_id ?? null,
  };

  const { data, error } = await supabase.from("payments").insert(paymentInsert).select().single();

  if (error) {
    console.error("Failed to store payment webhook:", error);
    return NextResponse.json({ error: "Database error" }, { status: 500 });
  }

  if (payload.organization_id && payload.plan_id) {
    const { data: organization } = await supabase
      .from("organizations")
      .select("metadata")
      .eq("id", payload.organization_id)
      .maybeSingle();
    const metadata = asJsonRecord(organization?.metadata ?? {});

    await supabase
      .from("organizations")
      .update({
        billing_status: payload.billing_status ?? (payload.status === "paid" ? "active" : "past_due"),
        metadata: {
          ...metadata,
          billing: {
            ...asJsonRecord(metadata.billing),
            plan_id: payload.plan_id,
            provider: payload.provider,
            provider_payment_id: payload.provider_payment_id ?? null,
            updated_at: new Date().toISOString(),
          },
        },
      })
      .eq("id", payload.organization_id);
  }

  return NextResponse.json({ success: true, record: data }, { status: 201 });
}
