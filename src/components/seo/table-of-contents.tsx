'use client';

import React, { useEffect, useState, useRef } from 'react';

export interface TocItem {
  id: string;
  label: string;
  depth?: number; // 2 for h2, 3 for h3
}

interface TableOfContentsProps {
  items?: TocItem[];
  // If selector is provided, dynamically find headings in the target container
  contentSelector?: string;
}

export function TableOfContents({ items: initialItems, contentSelector }: TableOfContentsProps) {
  const [items, setItems] = useState<TocItem[]>(initialItems || []);
  const [activeId, setActiveId] = useState<string>('');
  const observerRef = useRef<IntersectionObserver | null>(null);

  // Fallback: If no explicit items are passed, but a selector is provided, scan the DOM for headings
  useEffect(() => {
    if (initialItems) {
      setItems(initialItems);
      return;
    }

    if (contentSelector) {
      const container = document.querySelector(contentSelector);
      if (!container) return;

      const headings = container.querySelectorAll('h2, h3');
      const foundItems: TocItem[] = Array.from(headings)
        .map((heading) => {
          const id = heading.id || heading.textContent?.toLowerCase().replace(/[^\w]+/g, '-') || '';
          if (!heading.id && id) {
            heading.id = id; // Ensure heading has an ID to target
          }
          return {
            id,
            label: heading.textContent || '',
            depth: heading.tagName.toLowerCase() === 'h3' ? 3 : 2,
          };
        })
        .filter((item) => item.id);

      setItems(foundItems);
    }
  }, [initialItems, contentSelector]);

  // Scroll Spy: Use IntersectionObserver to track which heading is in viewport
  useEffect(() => {
    if (items.length === 0) return;

    // Clean up previous observer
    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    // Callback when intersecting status changes
    const handleIntersection = (entries: IntersectionObserverEntry[]) => {
      // Find the first heading that is in the top portion of the viewport
      const visibleHeading = entries.find((entry) => entry.isIntersecting);
      if (visibleHeading) {
        setActiveId(visibleHeading.target.id);
      }
    };

    // Configure the observer with a top-heavy offset to activate TOC items
    // just before they reach the top margin (e.g. scroll-margin-top is ~100px)
    observerRef.current = new IntersectionObserver(handleIntersection, {
      rootMargin: '-100px 0px -70% 0px',
      threshold: 0.1,
    });

    // Observe each section element
    items.forEach((item) => {
      const el = document.getElementById(item.id);
      if (el) {
        observerRef.current?.observe(el);
      }
    });

    return () => {
      observerRef.current?.disconnect();
    };
  }, [items]);

  // Smooth scroll handler with offset for sticky header
  const handleScroll = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    const element = document.getElementById(id);
    if (element) {
      // Direct smooth scroll relying on scroll-margin-top / scroll-mt-24
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      
      // Update browser URL hash cleanly without jumping
      window.history.pushState(null, '', `#${id}`);
      setActiveId(id);
    }
  };

  if (items.length === 0) return null;

  return (
    <nav aria-label="Table of contents" className="relative">
      <ul className="space-y-3 font-sans text-sm">
        {items.map((item) => {
          const isActive = activeId === item.id;
          const isH3 = item.depth === 3;

          return (
            <li
              key={item.id}
              className={`transition-all duration-200 border-l ${
                isActive
                  ? 'border-indigo-600 dark:border-indigo-400'
                  : 'border-slate-200 dark:border-slate-800'
              } ${isH3 ? 'pl-6' : 'pl-4'}`}
              style={{ marginLeft: '-1px' }} // Align overlapping borders neatly
            >
              <a
                href={`#${item.id}`}
                onClick={(e) => handleScroll(e, item.id)}
                className={`block py-1 leading-normal transition-all duration-150 ${
                  isActive
                    ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
