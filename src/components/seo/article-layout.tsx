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
  breadcrumbs
}: ArticleLayoutProps) {
  return (
    <article className="min-h-screen bg-white selection:bg-blue-100">
      {/* Hero Section */}
      <header className="w-full bg-slate-50 py-12 lg:py-20 border-b border-slate-200">
        <div className="container mx-auto px-4 max-w-5xl">
          {breadcrumbs && (
            <nav className="flex items-center gap-2 text-sm font-medium text-slate-500 mb-8 overflow-x-auto whitespace-nowrap scrollbar-hide">
              {breadcrumbs.map((crumb, i) => (
                <React.Fragment key={i}>
                  <a href={crumb.href} className="hover:text-blue-600 transition-colors">
                    {crumb.name}
                  </a>
                  {i < breadcrumbs.length - 1 && (
                    <span className="text-slate-300">/</span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          )}
          
          {hero}
          
          {author && (
            <div className="flex items-center gap-4 mt-10 pt-10 border-t border-slate-200">
              {author.image && (
                <img 
                  src={author.image} 
                  alt={author.name} 
                  className="w-14 h-14 rounded-full object-cover shadow-sm ring-4 ring-white"
                />
              )}
              <div>
                <p className="font-extrabold text-slate-900 leading-tight">{author.name}</p>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-widest mt-1">
                  {author.role} • Updated {author.updatedAt}
                </p>
              </div>
            </div>
          )}
        </div>
      </header>

      <div className="container mx-auto px-4 py-12 lg:py-24">
        <div className="flex flex-col lg:flex-row gap-16 max-w-7xl mx-auto">
          {/* Main Content Area */}
          <main className="w-full lg:w-[65%] order-2 lg:order-1">
            {toc && (
              <div className="lg:hidden mb-12 p-8 bg-slate-50 rounded-3xl border border-slate-100">
                <h3 className="font-extrabold text-slate-900 mb-4 text-xl">Quick Navigation</h3>
                {toc}
              </div>
            )}
            <div className="prose-seo">
              {children}
            </div>
          </main>

          {/* Sticky Intelligence Sidebar */}
          <aside className="w-full lg:w-[35%] order-1 lg:order-2">
            <div className="sticky top-24 space-y-10">
              {toc && (
                <div className="hidden lg:block p-8 bg-slate-50 rounded-[32px] border border-slate-100">
                  <h3 className="font-extrabold text-slate-900 mb-6 text-lg uppercase tracking-wider">Table of Contents</h3>
                  {toc}
                </div>
              )}
              
              {sidebar}
              
              {/* Trust Signal Block */}
              <div className="p-8 bg-blue-600 rounded-[32px] text-white shadow-xl shadow-blue-200/50">
                <h3 className="text-xl font-extrabold mb-4 leading-tight">Expert-Reviewed Tax Intelligence</h3>
                <p className="text-blue-100 text-sm leading-relaxed mb-6">
                  Our content is rigorously vetted by tax professionals to ensure accuracy and compliance with current IRS guidelines.
                </p>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-xs font-bold border border-blue-400">
                    TL
                  </div>
                  <span className="text-xs font-bold uppercase tracking-widest">TaxLayer Quality Guarantee</span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </article>
  );
}
