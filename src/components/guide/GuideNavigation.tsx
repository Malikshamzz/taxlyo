import React from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface NavPage {
  title: string;
  href: string;
  description?: string;
}

interface GuideNavigationProps {
  previous?: NavPage;
  next?: NavPage;
}

export function GuideNavigation({ previous, next }: GuideNavigationProps) {
  if (!previous && !next) return null;

  return (
    <nav
      className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 border-t border-border pt-8 print:hidden"
      aria-label="Guide navigation"
    >
      {/* Previous guide */}
      {previous ? (
        <Link
          href={previous.href}
          className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-5 text-left transition-all hover:border-primary/40 hover:shadow-md"
          aria-label={`Previous guide: ${previous.title}`}
        >
          <ChevronLeft className="h-6 w-6 shrink-0 text-muted-foreground group-hover:text-primary transition-colors" />
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
              Previous
            </p>
            <p className="font-bold text-foreground group-hover:text-primary transition-colors truncate">
              {previous.title}
            </p>
            {previous.description && (
              <p className="text-xs text-muted-foreground mt-1 line-clamp-1">
                {previous.description}
              </p>
            )}
          </div>
        </Link>
      ) : (
        <div aria-hidden="true" />
      )}

      {/* Next guide */}
      {next ? (
        <Link
          href={next.href}
          className="group flex items-center justify-end gap-4 rounded-2xl border border-border bg-card p-5 text-right transition-all hover:border-primary/40 hover:shadow-md"
          aria-label={`Next guide: ${next.title}`}
        >
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
              Next
            </p>
            <p className="font-bold text-foreground group-hover:text-primary transition-colors truncate">
              {next.title}
            </p>
            {next.description && (
              <p className="text-xs text-muted-foreground mt-1 line-clamp-1">
                {next.description}
              </p>
            )}
          </div>
          <ChevronRight className="h-6 w-6 shrink-0 text-muted-foreground group-hover:text-primary transition-colors" />
        </Link>
      ) : (
        <div aria-hidden="true" />
      )}
    </nav>
  );
}
