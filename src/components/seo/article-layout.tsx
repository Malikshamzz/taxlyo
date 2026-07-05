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
    <article className="selection:bg-indigo-500/10 bg-white dark:bg-slate-950 min-h-screen text-slate-800 dark:text-slate-300">
      <header className="border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-900/10 py-12 lg:py-20">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8">
          {breadcrumbs && (
            <nav className="mb-8 flex items-center gap-2 overflow-x-auto whitespace-nowrap text-sm font-medium text-slate-500 dark:text-slate-400 scrollbar-hide">
              {breadcrumbs.map((crumb, i) => (
                <React.Fragment key={i}>
                  <a href={crumb.href} className="transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                    {crumb.name}
                  </a>
                  {i < breadcrumbs.length - 1 && <span className="text-slate-300 dark:text-slate-700">/</span>}
                </React.Fragment>
              ))}
            </nav>
          )}

          {hero}

          {author && (
            <div className="mt-10 flex items-center gap-4 border-t border-slate-200/80 dark:border-slate-800/80 pt-10">
              {author.image && (
                <img
                  src={author.image}
                  alt={author.name}
                  className="h-14 w-14 rounded-full object-cover shadow-sm ring-4 ring-slate-100 dark:ring-slate-900"
                />
              )}
              <div>
                <p className="font-extrabold leading-tight text-slate-900 dark:text-slate-50">{author.name}</p>
                <p className="mt-1 text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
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
              <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 mb-12 rounded-2xl p-6 lg:hidden">
                <h3 className="mb-4 text-base font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-50">Quick Navigation</h3>
                {toc}
              </div>
            )}
            <div className="prose-seo">{children}</div>
          </main>

          <aside className="order-1 w-full lg:order-2 lg:w-[35%]">
            <div className="sticky top-24 space-y-10">
              {toc && (
                <div className="bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800 hidden rounded-3xl p-8 lg:block">
                  <h3 className="mb-6 text-sm font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-50">
                    Table of Contents
                  </h3>
                  {toc}
                </div>
              )}

              {sidebar}

              <div className="rounded-3xl border border-indigo-100 dark:border-indigo-900/50 bg-gradient-to-br from-indigo-600 to-indigo-700 dark:from-indigo-950 dark:to-slate-900 p-8 text-white shadow-xl shadow-indigo-500/10">
                <h3 className="mb-4 text-xl font-extrabold leading-tight text-white dark:text-indigo-200">
                  Expert-Reviewed Tax Intelligence
                </h3>
                <p className="mb-6 text-sm leading-relaxed text-indigo-100/90 dark:text-slate-300">
                  Our content is rigorously vetted by tax professionals to ensure accuracy and
                  compliance with current IRS guidelines.
                </p>
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-xs font-bold text-white">
                    TL
                  </div>
                  <span className="text-xs font-bold uppercase tracking-widest text-indigo-100 dark:text-indigo-300">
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
