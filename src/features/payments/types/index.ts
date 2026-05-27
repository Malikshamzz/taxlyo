import type { BillingPlan, BillingPlanId } from "@/billing/plans";
import type { Database } from "@/types/database";

export type Payment = Database["public"]["Tables"]["payments"]["Row"];
export type PaymentStatus = Payment["status"];

export interface BillingOverview {
  currentPlan: BillingPlan;
  currentPlanId: BillingPlanId;
  billingStatus: "trialing" | "active" | "past_due" | "canceled" | "internal";
  organizationId: string | null;
  invoices: Payment[];
  checkoutConfigured: boolean;
}
