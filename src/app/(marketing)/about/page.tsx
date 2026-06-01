import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ShieldCheck, Sparkles, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "About",
  description: "Learn why Taxlyo exists, what it refuses to do, and how it keeps tax decisions explainable.",
};

const principles = [
  {
    title: "Clarity",
    description: "Each screen should answer one decision with enough context to be useful immediately.",
    icon: Sparkles,
  },
  {
    title: "Trust",
    description: "Every number should be traceable to a tax year, formula, assumption set, and dataset version.",
    icon: ShieldCheck,
  },
  {
    title: "Scale",
    description: "The product should stay clean for a freelancer and still support a large internal operations team.",
    icon: Users,
  },
  {
    title: "Practicality",
    description: "We optimize planning before filing, not generic bookkeeping or broad accounting workflows.",
    icon: Wallet,
  },
] as const;

const trustPillars = [
  "Versioned federal and state datasets",
  "Deterministic calculation pipeline",
  "Explainable AI with confidence signals",
  "Audit-friendly product and admin surfaces",
] as const;

export default function Page() {
  return (
    <>
      <section className="border-b border-border bg-secondary/30">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">
              About Taxlyo
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-normal text-foreground sm:text-5xl">
              The tax intelligence layer before filing.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              Taxlyo is designed for people who need calm, explainable tax decisions before they
              hit submit. We focus on planning, simulations, and trustable outputs instead of generic
              filing software.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild>
                <Link href="/features">
                  See the product
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/contact">Reach out</Link>
              </Button>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardDescription>What we optimize</CardDescription>
              <CardTitle className="text-2xl">A calmer financial workflow.</CardTitle>
              <CardDescription className="mt-2">
                The platform is tuned for freelancers, creators, agencies, and solo LLCs who want
                fewer unknowns and better decisions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3 text-sm text-muted-foreground">
                {trustPillars.map((item) => (
                  <li key={item} className="flex gap-2">
                    <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <h2 className="text-2xl font-semibold tracking-normal text-foreground">
            The operating principle
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Taxlyo should feel precise without feeling brittle, and serious without feeling heavy.
            That balance is what lets the product scale into a genuine financial operating system.
          </p>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {principles.map((principle) => {
            const Icon = principle.icon;
            return (
              <Card key={principle.title}>
                <CardHeader className="gap-3">
                  <div className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </div>
                  <div>
                    <CardTitle>{principle.title}</CardTitle>
                    <CardDescription className="mt-2">{principle.description}</CardDescription>
                  </div>
                </CardHeader>
              </Card>
            );
          })}
        </div>

        <div className="mt-8 rounded-2xl border border-border bg-muted/20 p-6">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Brand</p>
              <p className="mt-2 text-sm font-semibold text-foreground">{siteConfig.name}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Positioning</p>
              <p className="mt-2 text-sm font-semibold text-foreground">The tax intelligence layer before filing.</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Audience</p>
              <p className="mt-2 text-sm font-semibold text-foreground">
                Freelancers, creators, agencies, and solo business owners
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Support</p>
              <p className="mt-2 text-sm font-semibold text-foreground">{siteConfig.supportEmail}</p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
