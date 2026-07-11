import React from 'react';

interface GuideContentProps {
  children: React.ReactNode;
}

/**
 * GuideContent wraps the main body of a guide article.
 *
 * The `.guide-body` class is used by GuideTOC to auto-detect headings when no
 * explicit `tocItems` prop is provided.
 *
 * Typography here is intentionally minimal — all visual prose styles live in
 * `prose.css` (the `.prose-seo` class) which uses the global design tokens.
 */
export function GuideContent({ children }: GuideContentProps) {
  return (
    <main id="guide-content" className="min-w-0 flex-1">
      <div className="guide-body prose-seo">{children}</div>
    </main>
  );
}
