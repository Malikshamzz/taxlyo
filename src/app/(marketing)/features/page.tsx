import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Calculator,
  FileText,
  MapPinned,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Features",
  description: "Explore Taxlyo's tax engine, simulations, reports, documents, state intelligence, and trust systems.",
};

const featureCards = [
  {
    title: "Tax engine",
    icon: Calculator,
    description: "Deterministic federal, self-employment, and state calculations with versioned rules.",
    bullets: ["Bracket-aware federal math", "Self-employment tax tracing", "State datasets by jurisdiction"],
  },
  {
    title: "Simulations",
    icon: Sparkles,
    description: "Compare LLC, S-Corp, relocation, and income growth scenarios before you act.",
    bullets: ["Inputs and assumptions", "Formula-level outputs", "Confidence and risk signals"],
  },
  {
    title: "Reports",
    icon: FileText,
    description: "Export repeatable reports that carry the tax year, formulas, and dataset versions.",
    bullets: ["PDF and printable output", "Calculation provenance", "Source-linked summaries"],
  },
  {
    title: "State intelligence",
    icon: MapPinned,
    description: "Understand tax differences across all 50 states plus Washington DC.",
    bullets: ["State deductions and credits", "No-tax state handling", "Relocation comparisons"],
  },
  {
    title: "Trust layer",
    icon: ShieldCheck,
    description: "See where numbers come from, which rules were used, and whether they can be reproduced.",
    bullets: ["Audit-ready outputs", "Dataset versioning", "Explainable assumptions"],
  },
  {
    title: "Team workflows",
    icon: Users,
    description: "Support, finance, and product teams can operate in parallel without losing traceability.",
    bullets: ["Role-aware admin views", "Public support routing", "Usage and health signals"],
  },
] as const;

const trustMetrics = [
  { label: "Tax year", value: "2026" },
  { label: "Jurisdictions", value: "51" },
  { label: "Deterministic engine", value: "Yes" },
  { label: "Public support", value: siteConfig.supportEmail },
] as const;

export default function Page() {
  return (
    <>
      <section className="border-b border-border bg-secondary/30">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">
              Product surface
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-normal text-foreground sm:text-5xl">
              Features built for numbers you can defend.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              Taxlyo gives self-employed operators a clean path from raw income to repeatable tax
              decisions, with source-linked calculations, state-aware planning, and audit-ready outputs.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild>
                <Link href="/pricing">
                  See pricing
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/contact">Talk to us</Link>
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {trustMetrics.map((metric) => (
              <Card key={metric.label} size="sm">
                <CardHeader>
                  <CardDescription>{metric.label}</CardDescription>
                  <CardTitle className="text-2xl">{metric.value}</CardTitle>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <h2 className="text-2xl font-semibold tracking-normal text-foreground">
            The product surface
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Everything is organized around the decisions users actually make: what they owe, what
            they can save, and what evidence supports the result.
          </p>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {featureCards.map((feature) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.title} className="h-full">
                <CardHeader className="gap-3">
                  <div className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </div>
                  <div>
                    <CardTitle>{feature.title}</CardTitle>
                    <CardDescription className="mt-2">{feature.description}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm text-muted-foreground">
                    {feature.bullets.map((bullet) => (
                      <li key={bullet} className="flex gap-2">
                        <BarChart3 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </>
  );
}
