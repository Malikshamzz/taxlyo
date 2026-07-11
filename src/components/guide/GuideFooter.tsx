import React from 'react';
import { ShieldCheck, User } from 'lucide-react';
import Link from 'next/link';

interface GuideFooterProps {
  author?: {
    name: string;
    role: string;
    bio?: string;
    image?: string;
  };
  updatedAt: string;
  ctaHref?: string;
  ctaLabel?: string;
}

/* eslint-disable @next/next/no-img-element -- Author images may come from CMS URLs outside next/image config. */

export function GuideFooter({
  author,
  updatedAt,
  ctaHref = '/calculators',
  ctaLabel = 'Try Our Free Tax Calculators',
}: GuideFooterProps) {
  return (
    <footer className="mt-16 space-y-8 border-t border-border pt-10 print:hidden">
      {/* Author card */}
      {author && (
        <div className="flex flex-col sm:flex-row gap-5 rounded-2xl border border-border bg-card p-6">
          {author.image ? (
            <img
              src={author.image}
              alt={author.name}
              className="h-16 w-16 rounded-full object-cover ring-2 ring-primary/10 shrink-0"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground border border-border">
              <User className="h-7 w-7" />
            </div>
          )}
          <div>
            <p className="font-extrabold text-foreground">{author.name}</p>
            <p className="text-xs font-bold uppercase tracking-wider text-primary mt-0.5 mb-2">
              {author.role}
            </p>
            {author.bio && (
              <p className="text-sm text-muted-foreground leading-relaxed">{author.bio}</p>
            )}
            <p className="mt-3 text-xs text-muted-foreground/70">
              Content last reviewed: <span className="font-semibold text-muted-foreground">{updatedAt}</span>
            </p>
          </div>
        </div>
      )}

      {/* Quality certification */}
      <div className="flex items-start gap-3 rounded-2xl border border-border bg-muted/30 p-5">
        <ShieldCheck className="h-6 w-6 shrink-0 text-primary mt-0.5" />
        <div>
          <p className="text-sm font-bold text-foreground">Taxlyo Editorial Standards</p>
          <p className="text-sm text-muted-foreground leading-relaxed mt-1">
            Our content team follows strict editorial guidelines. All tax information is reviewed for
            accuracy against current IRS publications and updated whenever regulations change.
          </p>
        </div>
      </div>

      {/* CTA */}
      <div className="rounded-2xl border border-primary/20 bg-secondary/40 p-6 text-center">
        <h3 className="text-xl font-extrabold text-foreground mb-2">Ready to get started?</h3>
        <p className="text-muted-foreground text-sm mb-4 max-w-sm mx-auto">
          Put your knowledge to work with Taxlyo&apos;s free tools, calculators, and expert
          guidance.
        </p>
        <Link
          href={ctaHref}
          className="inline-flex items-center justify-center rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {ctaLabel}
        </Link>
      </div>
    </footer>
  );
}
