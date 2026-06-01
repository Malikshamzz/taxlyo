import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { footerGroups, siteFacts } from "./site-navigation";

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-secondary/20">
      <div className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-8 xl:grid-cols-[1.1fr_1.9fr]">
          <div className="space-y-4">
            <BrandLogo imageClassName="size-8" textClassName="text-base" />
            <p className="max-w-md text-sm leading-6 text-muted-foreground">
              {siteConfig.description} Built for freelancers, creators, agencies, and solo LLCs who need
              numbers they can actually defend.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm">
                <Link href="/pricing">
                  View pricing
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/contact">Contact us</Link>
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {siteFacts.map((fact) => (
                <div key={fact.label} className="rounded-xl border border-border/70 bg-background p-3">
                  <p className="text-xs text-muted-foreground">{fact.label}</p>
                  <p className="mt-1 text-sm font-semibold text-foreground">{fact.value}</p>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck className="size-4 text-primary" aria-hidden />
              Every public number shown by Taxlyo should trace back to a tax year, rule set, and formula.
            </div>
          </div>

          <div className="grid gap-8 sm:grid-cols-2 xl:grid-cols-4">
            {footerGroups.map((group) => (
              <div key={group.title}>
                <p className="text-sm font-semibold text-foreground">{group.title}</p>
                <ul className="mt-3 space-y-2">
                  {group.links.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href}
                        className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-border pt-5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            {siteConfig.name} © 2026. Public support:{" "}
            <Link href={`mailto:${siteConfig.supportEmail}`} className="text-foreground transition-colors hover:text-primary">
              {siteConfig.supportEmail}
            </Link>
          </p>
          <p>Deterministic tax intelligence for a calmer financial workflow.</p>
        </div>
      </div>
    </footer>
  );
}
