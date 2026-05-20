import { Check, ShieldCheck, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata = {
  title: 'Billing Settings | TaxLayer',
  description: 'Manage your subscription and invoicing preferences',
};

export default function BillingPage() {
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold">Subscription Plan</h2>
        <p className="text-sm text-muted-foreground">
          View your current subscription tier, benefits, and billing options.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Current Plan Card */}
        <div className="rounded-xl border bg-card p-6 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-primary text-primary-foreground px-3 py-1 text-xs font-semibold rounded-bl-lg">
            Active Plan
          </div>
          <div className="space-y-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">Free Tier</span>
              <h3 className="text-2xl font-bold mt-1">Starter Pack</h3>
            </div>
            <p className="text-sm text-muted-foreground">
              Ideal for basic income tracking and simple federal deduction simulations.
            </p>
            <div className="flex items-baseline space-x-1">
              <span className="text-3xl font-bold">$0</span>
              <span className="text-sm text-muted-foreground">/month</span>
            </div>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-center">
                <Check className="mr-2 h-4 w-4 text-green-500" />
                Up to 3 active simulations
              </li>
              <li className="flex items-center">
                <Check className="mr-2 h-4 w-4 text-green-500" />
                Standard 1099 and W2 income entry
              </li>
              <li className="flex items-center">
                <Check className="mr-2 h-4 w-4 text-green-500" />
                Basic deduction category calculations
              </li>
            </ul>
          </div>
          <Button variant="outline" className="w-full mt-6" disabled>
            Current Plan
          </Button>
        </div>

        {/* Upgrade Plan Card */}
        <div className="rounded-xl border bg-primary/5 border-primary/20 p-6 flex flex-col justify-between relative overflow-hidden">
          <div className="absolute top-0 right-0 bg-gradient-to-r from-amber-500 to-orange-500 text-white px-3 py-1 text-xs font-semibold rounded-bl-lg flex items-center gap-1">
            <Zap className="h-3 w-3 fill-current" /> Premium
          </div>
          <div className="space-y-4">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-amber-600">Pro Tier</span>
              <h3 className="text-2xl font-bold mt-1">TaxLayer Pro</h3>
            </div>
            <p className="text-sm text-muted-foreground">
              Full AI-powered optimization, state tax calculations, and automated report generation.
            </p>
            <div className="flex items-baseline space-x-1">
              <span className="text-3xl font-bold">$19</span>
              <span className="text-sm text-muted-foreground">/month</span>
            </div>
            <ul className="space-y-2 text-sm text-card-foreground/90">
              <li className="flex items-center">
                <Check className="mr-2 h-4 w-4 text-primary" />
                Unlimited simulations and reports
              </li>
              <li className="flex items-center">
                <Check className="mr-2 h-4 w-4 text-primary" />
                AI Smart-Scan for audit-risk assessment
              </li>
              <li className="flex items-center">
                <Check className="mr-2 h-4 w-4 text-primary" />
                Detailed multi-state comparison models
              </li>
              <li className="flex items-center">
                <Check className="mr-2 h-4 w-4 text-primary" />
                Priority email & chat tax support
              </li>
            </ul>
          </div>
          <Button className="w-full mt-6 bg-primary hover:bg-primary/95 text-primary-foreground">
            Upgrade to Pro
          </Button>
        </div>
      </div>

      <hr className="border-muted" />

      {/* Security note */}
      <div className="rounded-lg border bg-muted/40 p-4 flex items-start space-x-3">
        <ShieldCheck className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h4 className="text-sm font-semibold">Secure Stripe Checkout</h4>
          <p className="text-xs text-muted-foreground">
            Your billing details are processed securely through Stripe. TaxLayer never stores your card credentials.
          </p>
        </div>
      </div>
    </div>
  );
}
