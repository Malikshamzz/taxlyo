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
  const [scannedItems, setScannedItems] = useState<TocItem[]>([]);
  const items = initialItems ?? scannedItems;
  const [activeId, setActiveId] = useState<string>('');
  const observerRef = useRef<IntersectionObserver | null>(null);
  // Keep track of currently intersecting headings to determine the active one
  const intersectingHeadingsRef = useRef<{ id: string; top: number }[]>([]);

  // Fallback: If no explicit items are passed, but a selector is provided, scan the DOM for headings
  useEffect(() => {
    let scanTimer: number | null = null;

    if (initialItems) return;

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

      scanTimer = window.setTimeout(() => {
        setScannedItems(foundItems);
      }, 0);
    }

    return () => {
      if (scanTimer !== null) {
        window.clearTimeout(scanTimer);
      }
    };
  }, [initialItems, contentSelector]);

  // Scroll Spy: Tracks elements and falls back to offset measurements when needed
  useEffect(() => {
    if (items.length === 0) return;

    const headingElements = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);

    if (observerRef.current) {
      observerRef.current.disconnect();
    }

    intersectingHeadingsRef.current = [];

    // Scroll Observer: Detects entering/leaving of headings
    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.id;
          const rect = entry.target.getBoundingClientRect();
          const list = intersectingHeadingsRef.current;
          const index = list.findIndex((h) => h.id === id);

          if (entry.isIntersecting) {
            if (index === -1) {
              list.push({ id, top: rect.top });
            } else {
              list[index].top = rect.top;
            }
          } else {
            if (index !== -1) {
              list.splice(index, 1);
            }
          }
        });

        // Sort by how close they are to the top of the viewport
        intersectingHeadingsRef.current.sort((a, b) => a.top - b.top);

        if (intersectingHeadingsRef.current.length > 0) {
          setActiveId(intersectingHeadingsRef.current[0].id);
        } else {
          // Fall back to scroll position calculation if no heading is intersecting
          determineActiveSection();
        }
      },
      {
        rootMargin: '-80px 0px -65% 0px',
        threshold: [0, 1],
      }
    );

    headingElements.forEach((el) => observerRef.current?.observe(el));

    // Determiner: Check active section using document scroll position
    const determineActiveSection = () => {
      // 1. Scroll-to-Bottom check: If at the very bottom, always select the last item
      const isAtBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 25;
      if (isAtBottom && items.length > 0) {
        setActiveId(items[items.length - 1].id);
        return;
      }

      // 2. Find the heading that is above or closest to the activation trigger line (scrollY + 120px)
      const scrollPosition = window.scrollY + 120;
      let currentActive = items[0].id;

      for (const heading of headingElements) {
        if (scrollPosition >= heading.offsetTop) {
          currentActive = heading.id;
        } else {
          break;
        }
      }
      setActiveId(currentActive);
    };

    // Listen to scroll events to handle large text segments and bottom boundary checks
    const handleScroll = () => {
      // If we have intersecting headings in view, let the observer callbacks handle state
      if (intersectingHeadingsRef.current.length > 0) {
        // Still apply bottom check even if headings are visible
        const isAtBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 25;
        if (isAtBottom && items.length > 0) {
          setActiveId(items[items.length - 1].id);
        }
        return;
      }
      determineActiveSection();
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    // Run an initial check to set the correct active element immediately
    determineActiveSection();

    return () => {
      observerRef.current?.disconnect();
      window.removeEventListener('scroll', handleScroll);
    };
  }, [items]);

  // Smooth scroll handler with offset for sticky header
  const handleScroll = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
    e.preventDefault();
    const element = document.getElementById(id);
    if (element) {
      // Smooth scroll target to viewport start
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      
      // Update hash in history cleanly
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
                  ? 'border-blue-600 dark:border-blue-400'
                  : 'border-slate-200 dark:border-slate-800'
              } ${isH3 ? 'pl-6' : 'pl-4'}`}
              style={{ marginLeft: '-1px' }} // Align overlapping borders neatly
            >
              <a
                href={`#${item.id}`}
                onClick={(e) => handleScroll(e, item.id)}
                className={`block py-1 leading-normal transition-all duration-150 ${
                  isActive
                    ? 'text-blue-600 dark:text-blue-400 font-semibold'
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
