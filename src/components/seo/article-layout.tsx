import React from 'react';
import './prose.css';

/* eslint-disable @next/next/no-img-element -- Author images may come from CMS URLs outside next/image config. */

interface ArticleLayoutProps {
  children: React.ReactNode;
  hero?: React.ReactNode;
  toc?: React.ReactNode;
  sidebar?: React.ReactNode;
  author?: {
    name: string;
    role: string;
    image?: string;
    updatedAt: string;
  };
  breadcrumbs?: { name: string; href: string }[];
}

export default function ArticleLayout({
  children,
  hero,
  toc,
  sidebar,
  author,
  breadcrumbs,
}: ArticleLayoutProps) {
  return (
    <article className="selection:bg-primary/10 bg-background min-h-screen text-foreground">
      <header className="border-b border-border/70 bg-muted/20 py-12 lg:py-20">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8">
          {breadcrumbs && (
            <nav className="mb-8 flex items-center gap-2 overflow-x-auto whitespace-nowrap text-sm font-medium text-muted-foreground scrollbar-hide">
              {breadcrumbs.map((crumb, i) => (
                <React.Fragment key={i}>
                  <a href={crumb.href} className="transition-colors hover:text-primary">
                    {crumb.name}
                  </a>
                  {i < breadcrumbs.length - 1 && <span className="text-border">/</span>}
                </React.Fragment>
              ))}
            </nav>
          )}

          {hero}

          {author && (
            <div className="mt-10 flex items-center gap-4 border-t border-border/70 pt-10">
              {author.image && (
                <img
                  src={author.image}
                  alt={author.name}
                  className="h-14 w-14 rounded-full object-cover shadow-sm ring-4 ring-muted"
                />
              )}
              <div>
                <p className="font-extrabold leading-tight text-foreground">{author.name}</p>
                <p className="mt-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                  {author.role} - Updated {author.updatedAt}
                </p>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex max-w-7xl flex-col gap-10 lg:flex-row lg:gap-12">
          <main className="order-2 w-full lg:order-1 lg:w-[65%]">
            {toc && (
              <div className="bg-muted/50 border border-border mb-12 rounded-2xl p-6 lg:hidden">
                <h3 className="mb-4 text-base font-extrabold uppercase tracking-wider text-foreground">Quick Navigation</h3>
                {toc}
              </div>
            )}
            <div className="prose-seo">{children}</div>
          </main>

          <aside className="order-1 w-full lg:order-2 lg:w-[35%]">
            <div className="sticky top-24 space-y-10">
              {toc && (
                <div className="bg-muted/40 border border-border hidden rounded-3xl p-8 lg:block">
                  <h3 className="mb-6 text-sm font-extrabold uppercase tracking-wider text-foreground">
                    Table of Contents
                  </h3>
                  {toc}
                </div>
              )}

              {sidebar}

              <div className="rounded-3xl border border-border bg-card p-8 text-foreground shadow-xl shadow-primary/5">
                <h3 className="mb-4 text-xl font-extrabold leading-tight text-foreground">
                  Expert-Reviewed Tax Intelligence
                </h3>
                <p className="mb-6 text-sm leading-relaxed text-muted-foreground">
                  Our content is rigorously vetted by tax professionals to ensure accuracy and
                  compliance with current IRS guidelines.
                </p>
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-xs font-bold text-primary">
                    TL
                  </div>
                  <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                    Taxlyo Quality Guarantee
                  </span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </article>
  );
}
