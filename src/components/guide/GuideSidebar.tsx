import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { GuideTOC } from './GuideTOC';
import type { TocItem } from './GuideTOC';

interface GuideSidebarProps {
  tocItems?: TocItem[];
  contentSelector?: string;
  children?: React.ReactNode;
}

export function GuideSidebar({ tocItems, contentSelector, children }: GuideSidebarProps) {
  return (
    <aside className="hidden lg:block w-full">
      <div className="sticky top-24 space-y-6">
        {/* Table of Contents Panel */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-5 text-xs font-extrabold uppercase tracking-[0.15em] text-muted-foreground">
            Table of Contents
          </h3>
          <GuideTOC items={tocItems} contentSelector={contentSelector} />
        </div>

        {/* Quality Guarantee Card */}
        <div className="rounded-2xl border border-border bg-muted/30 p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-extrabold text-foreground text-sm leading-snug mb-1">
                Expert-Reviewed Content
              </h4>
              <p className="text-xs leading-relaxed text-muted-foreground">
                All Taxlyo guides are reviewed by tax professionals to ensure accuracy with current
                IRS guidelines.
              </p>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 border-t border-border pt-4">
            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground">
              TL
            </div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              Taxlyo Quality Guarantee
            </span>
          </div>
        </div>

        {/* Extra sidebar slot */}
        {children}
      </div>
    </aside>
  );
}
