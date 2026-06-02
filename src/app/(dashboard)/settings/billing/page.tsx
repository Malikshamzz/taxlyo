import { billingPlanIdSchema } from "@/billing/plans";
import { BillingPlanGrid, getBillingOverview } from "@/features/payments";
import { formatCurrency } from "@/features/dashboard/utils/format";

export const metadata = {
  title: "Billing Settings | Taxlyo",
  description: "Manage your Taxlyo subscription plan and invoicing preferences",
};

interface BillingPageProps {
  searchParams?: Promise<{ plan?: string | string[] }>;
}

export default async function BillingPage({ searchParams }: BillingPageProps) {
  const overview = await getBillingOverview();
  const selectedPlanParam = (await searchParams)?.plan;
  const selectedPlanId = billingPlanIdSchema.safeParse(
    Array.isArray(selectedPlanParam) ? selectedPlanParam[0] : selectedPlanParam
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="text-xl font-semibold">Subscription Plan</h2>
          <p className="text-sm text-muted-foreground">
            Choose the plan that matches your reporting, simulation, and team workflow.
          </p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs uppercase text-muted-foreground">Current plan</p>
          <p className="text-lg font-semibold">{overview.currentPlan.name}</p>
          <p className="text-xs capitalize text-muted-foreground">{overview.billingStatus.replaceAll("_", " ")}</p>
        </div>
      </div>

      <BillingPlanGrid overview={overview} selectedPlanId={selectedPlanId.success ? selectedPlanId.data : null} />

      <section className="rounded-lg border bg-card p-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold">Invoice history</h3>
            <p className="text-sm text-muted-foreground">Recent subscription payments recorded by the billing webhook.</p>
          </div>
          <span className="text-xs text-muted-foreground">{overview.invoices.length} invoices</span>
        </div>

        <div className="mt-4 divide-y">
          {overview.invoices.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No subscription invoices have been recorded yet.</p>
          ) : (
            overview.invoices.slice(0, 5).map((invoice) => (
              <div key={invoice.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{invoice.provider ?? "Stripe"} invoice</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(invoice.created_at).toLocaleDateString()} - {invoice.status}
                  </p>
                </div>
                <span className="font-semibold">{formatCurrency(invoice.amount)}</span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
