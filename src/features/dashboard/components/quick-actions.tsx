import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Calculator, FileText, Map, Receipt, ShieldCheck } from "@/config/icons";

const actions = [
  { label: "Run Simulation", href: "/simulations", icon: Calculator },
  { label: "Compare States", href: "/state-compare", icon: Map },
  { label: "Explore Deductions", href: "/deductions", icon: Receipt },
  { label: "Generate Report", href: "/reports", icon: FileText },
  { label: "Update Tax Profile", href: "/onboarding?edit=1&step=personal", icon: ShieldCheck },
];

export function QuickActions() {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold tracking-tight">What should I do next?</h2>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {actions.map((action) => (
          <Button key={action.href} asChild variant="outline" className="h-12 justify-start">
            <Link href={action.href}>
              <action.icon className="mr-2 h-4 w-4" />
              {action.label}
            </Link>
          </Button>
        ))}
      </div>
    </section>
  );
}
