import React from 'react';
import type { TocItem } from './GuideTOC';
import { GuideBreadcrumb } from './GuideBreadcrumb';
import { GuideProgress } from './GuideProgress';
import { GuideHero } from './GuideHero';
import { GuideTOC } from './GuideTOC';
import { GuideSidebar } from './GuideSidebar';
import { GuideContent } from './GuideContent';
import { GuideFooter } from './GuideFooter';
import { GuideNavigation } from './GuideNavigation';

interface BreadcrumbItem {
  name: string;
  href: string;
}

interface NavPage {
  title: string;
  href: string;
  description?: string;
}

interface Author {
  name: string;
  role: string;
  bio?: string;
  image?: string;
}

export interface GuideLayoutProps {
  /** Article heading */
  title: string;
  /** Lead paragraph shown in the hero */
  description: string;
  /** Breadcrumb trail */
  breadcrumbs?: BreadcrumbItem[];
  /** Author metadata */
  author?: Author;
  /** ISO date string or formatted string */
  updatedAt: string;
  /** Estimated reading time, e.g. "8 min read" */
  readingTime?: string;
  /** Explicit TOC items — if omitted, auto-detected from headings */
  tocItems?: TocItem[];
  /** Previous guide link */
  previous?: NavPage;
  /** Next guide link */
  next?: NavPage;
  /** Extra content to inject into the sidebar below the quality card */
  sidebarExtra?: React.ReactNode;
  /** Article body */
  children: React.ReactNode;
}

/**
 * GuideLayout — the universal content template.
 *
 * Layout:
 *   - Full-width header: breadcrumbs + hero (title, author, actions)
 *   - Desktop: 65/35 two-column grid (content | sticky sidebar with TOC)
 *   - Tablet:  single column with collapsible TOC above content
 *   - Mobile:  single column with floating TOC button → bottom sheet
 */
export function GuideLayout({
  title,
  description,
  breadcrumbs,
  author,
  updatedAt,
  readingTime,
  tocItems,
  previous,
  next,
  sidebarExtra,
  children,
}: GuideLayoutProps) {
  return (
    <>
      {/* Reading progress bar (client component) */}
      <GuideProgress />

      <article
        className="min-h-screen bg-background text-foreground selection:bg-primary/10"
        itemScope
        itemType="https://schema.org/Article"
      >
        {/* ─── Article Header ─── */}
        <header className="border-b border-border bg-card/60 backdrop-blur-sm py-10 lg:py-14">
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
            {breadcrumbs && <GuideBreadcrumb items={breadcrumbs} />}
            <GuideHero
              title={title}
              description={description}
              author={author}
              updatedAt={updatedAt}
              readingTime={readingTime}
            />
          </div>
        </header>

        {/* ─── Tablet TOC (collapsible) ─── */}
        <div className="hidden md:block lg:hidden border-b border-border bg-background">
          <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 py-4">
            <GuideTOC items={tocItems} contentSelector=".guide-body" />
          </div>
        </div>

        {/* ─── Main body ─── */}
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
          <div className="flex gap-12 lg:gap-16">
            {/* Article content column */}
            <div className="min-w-0 flex-1">
              <GuideContent>{children}</GuideContent>

              {/* Footer & navigation */}
              <GuideFooter
                author={author}
                updatedAt={updatedAt}
              />
              <GuideNavigation previous={previous} next={next} />
            </div>

            {/* Desktop sticky sidebar */}
            <div className="hidden lg:block w-72 xl:w-80 shrink-0">
              <GuideSidebar tocItems={tocItems} contentSelector=".guide-body">
                {sidebarExtra}
              </GuideSidebar>
            </div>
          </div>
        </div>

        {/* Mobile floating TOC (rendered inside GuideTOC) */}
        <div className="md:hidden">
          <GuideTOC items={tocItems} contentSelector=".guide-body" />
        </div>
      </article>
    </>
  );
}
