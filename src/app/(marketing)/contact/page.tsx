import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Mail, ShieldCheck, LifeBuoy, CreditCard, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = {
  title: "Contact",
  description: "Contact Taxlyo for support, billing, partnerships, or trust and security questions.",
};

const contactCards = [
  {
    title: "Support",
    description: "For product questions, account access, and workflow help.",
    href: `mailto:${siteConfig.supportEmail}`,
    cta: siteConfig.supportEmail,
    icon: LifeBuoy,
  },
  {
    title: "Billing",
    description: "For plan changes, subscription questions, and invoice support.",
    href: "/pricing",
    cta: "Review plans",
    icon: CreditCard,
  },
  {
    title: "Trust and security",
    description: "For privacy, security, or compliance conversations.",
    href: "/security",
    cta: "Open security page",
    icon: ShieldCheck,
  },
  {
    title: "Documentation",
    description: "For methodology, data sources, and editorial standards.",
    href: "/methodology",
    cta: "Read methodology",
    icon: BookOpen,
  },
] as const;

export default function Page() {
  return (
    <>
      <section className="border-b border-border bg-secondary/30">
        <div className="mx-auto grid w-full max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">
              Contact
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-normal text-foreground sm:text-5xl">
              Reach the right team without hunting through the app.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-8 text-muted-foreground">
              Use the fastest path for your request. Support handles product questions, billing can
              review plan changes, and the trust pages cover the core evidence we expose publicly.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild>
                <Link href={`mailto:${siteConfig.supportEmail}`}>
                  Email support
                  <Mail className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/features">
                  Explore features
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardDescription>Useful contact data</CardDescription>
              <CardTitle className="text-2xl">One support address for public requests.</CardTitle>
              <CardDescription className="mt-2">
                {siteConfig.supportEmail} is the public email shown across the site for product help
                and support routing.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <div className="flex gap-2">
                <Mail className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>Use email for account help and general product questions.</span>
              </div>
              <div className="flex gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>Use the security page for privacy and compliance topics.</span>
              </div>
              <div className="flex gap-2">
                <LifeBuoy className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                <span>Use the support queue for the fastest operational response.</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <h2 className="text-2xl font-semibold tracking-normal text-foreground">
            Pick the right path
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            We keep the public contact surface simple so users can get to the right information fast
            without bouncing between hidden forms.
          </p>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {contactCards.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.title} className="h-full">
                <CardHeader className="gap-3">
                  <div className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </div>
                  <div>
                    <CardTitle>{card.title}</CardTitle>
                    <CardDescription className="mt-2">{card.description}</CardDescription>
                  </div>
                </CardHeader>
                <CardContent>
                  <Button asChild variant="outline" className="w-full justify-start">
                    <Link href={card.href}>{card.cta}</Link>
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </>
  );
}
