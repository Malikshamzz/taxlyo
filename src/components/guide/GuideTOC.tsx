'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { CheckCheck, ArrowRight, ChevronDown, X, List } from 'lucide-react';

export interface TocItem {
  id: string;
  label: string;
  depth: 2 | 3 | 4;
}

interface GuideTOCProps {
  items?: TocItem[];
  contentSelector?: string;
}

function useTocItems(initialItems?: TocItem[], contentSelector?: string) {
  const [discoveredItems, setDiscoveredItems] = useState<TocItem[]>([]);

  useEffect(() => {
    if (initialItems && initialItems.length > 0) return;

    const container = contentSelector
      ? document.querySelector(contentSelector)
      : document.querySelector('.guide-body');

    if (!container) return;

    const headings = Array.from(container.querySelectorAll('h2, h3, h4'));
    const found: TocItem[] = headings
      .map((el) => {
        let id = el.id;
        if (!id) {
          id = (el.textContent ?? '')
            .toLowerCase()
            .replace(/[^\w\s-]/g, '')
            .trim()
            .replace(/\s+/g, '-');
          el.id = id;
        }
        const tag = el.tagName.toLowerCase();
        const depth: 2 | 3 | 4 = tag === 'h2' ? 2 : tag === 'h3' ? 3 : 4;
        return { id, label: el.textContent ?? '', depth };
      })
      .filter((item) => item.id);

    const timer = window.setTimeout(() => setDiscoveredItems(found), 0);
    return () => window.clearTimeout(timer);
  }, [initialItems, contentSelector]);

  return initialItems && initialItems.length > 0 ? initialItems : discoveredItems;
}

function useActiveSection(items: TocItem[]) {
  const [activeId, setActiveId] = useState('');
  const intersectingRef = useRef<{ id: string; top: number }[]>([]);
  const observerRef = useRef<IntersectionObserver | null>(null);

  useEffect(() => {
    if (items.length === 0) return;

    const elements = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => el !== null);

    if (observerRef.current) observerRef.current.disconnect();
    intersectingRef.current = [];

    const determineActive = () => {
      const isAtBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 30;
      if (isAtBottom && items.length > 0) {
        setActiveId(items[items.length - 1].id);
        return;
      }
      const scrollPos = window.scrollY + 120;
      let active = items[0]?.id ?? '';
      for (const el of elements) {
        if (scrollPos >= el.offsetTop) active = el.id;
        else break;
      }
      setActiveId(active);
    };

    observerRef.current = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.id;
          const top = entry.target.getBoundingClientRect().top;
          const list = intersectingRef.current;
          const idx = list.findIndex((h) => h.id === id);
          if (entry.isIntersecting) {
            if (idx === -1) list.push({ id, top });
            else list[idx].top = top;
          } else {
            if (idx !== -1) list.splice(idx, 1);
          }
        });

        intersectingRef.current.sort((a, b) => a.top - b.top);

        if (intersectingRef.current.length > 0) {
          const atBottom =
            window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 30;
          if (atBottom && items.length > 0) {
            setActiveId(items[items.length - 1].id);
          } else {
            setActiveId(intersectingRef.current[0].id);
          }
        } else {
          determineActive();
        }
      },
      { rootMargin: '-80px 0px -60% 0px', threshold: [0, 1] }
    );

    elements.forEach((el) => observerRef.current?.observe(el));

    const onScroll = () => {
      if (intersectingRef.current.length > 0) {
        const atBottom =
          window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 30;
        if (atBottom && items.length > 0) setActiveId(items[items.length - 1].id);
        return;
      }
      determineActive();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    determineActive();

    // Handle initial hash on mount
    const hash = window.location.hash.slice(1);
    if (hash) {
      const el = document.getElementById(hash);
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          setActiveId(hash);
        }, 150);
      }
    }

    return () => {
      observerRef.current?.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, [items]);

  return activeId;
}

function TOCList({
  items,
  activeId,
  visitedIds,
  onItemClick,
}: {
  items: TocItem[];
  activeId: string;
  visitedIds: Set<string>;
  onItemClick: (id: string) => void;
}) {
  const indentClass = (depth: 2 | 3 | 4) => {
    if (depth === 2) return 'pl-4';
    if (depth === 3) return 'pl-7';
    return 'pl-10';
  };

  return (
    <nav aria-label="Table of contents">
      <ul className="space-y-0.5 text-sm border-l border-border ml-1">
        {items.map((item) => {
          const isActive = activeId === item.id;
          const isVisited = visitedIds.has(item.id) && !isActive;

          return (
            <li
              key={item.id}
              className={`relative border-l-2 transition-all duration-200 ${
                isActive ? 'border-primary' : 'border-transparent'
              } -ml-px`}
            >
              <a
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  onItemClick(item.id);
                }}
                className={`flex items-center gap-2 py-1.5 leading-snug transition-all duration-150 ${indentClass(item.depth)} ${
                  isActive
                    ? 'text-primary font-semibold'
                    : isVisited
                    ? 'text-foreground/60 hover:text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                aria-current={isActive ? 'location' : undefined}
              >
                {/* Status indicators */}
                {isVisited && !isActive && (
                  <CheckCheck className="shrink-0 h-3 w-3 text-success" aria-label="Read" />
                )}
                {isActive && (
                  <ArrowRight className="shrink-0 h-3 w-3 text-primary animate-pulse" aria-label="Current" />
                )}
                <span className={isVisited && !isActive ? 'line-through decoration-muted-foreground/40' : ''}>
                  {item.label}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function GuideTOC({ items: initialItems, contentSelector }: GuideTOCProps) {
  const items = useTocItems(initialItems, contentSelector);
  const activeId = useActiveSection(items);
  const [visitedIds, setVisitedIds] = useState<Set<string>>(new Set());
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!activeId) return;
    const timer = window.setTimeout(() => {
      setVisitedIds((previous) => new Set(previous).add(activeId));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeId]);

  const handleItemClick = useCallback(
    (id: string) => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.history.pushState(null, '', `#${id}`);
      }
      setMobileOpen(false);
    },
    []
  );

  if (items.length === 0) return null;

  const activeLabel = items.find((item) => item.id === activeId)?.label ?? 'Table of Contents';

  return (
    <>
      {/* ─── Desktop / Tablet TOC ─── */}
      <div className="hidden lg:block">
        <TOCList
          items={items}
          activeId={activeId}
          visitedIds={visitedIds}
          onItemClick={handleItemClick}
        />
      </div>

      {/* ─── Tablet: Collapsible <details> ─── */}
      <details className="hidden md:block lg:hidden group border border-border rounded-2xl overflow-hidden">
        <summary className="flex cursor-pointer items-center justify-between gap-2 p-4 font-semibold text-foreground select-none hover:bg-muted/50 transition-colors list-none">
          <span className="text-sm uppercase tracking-wider text-muted-foreground font-bold">
            Table of Contents
          </span>
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-4 pb-4 pt-2">
          <TOCList
            items={items}
            activeId={activeId}
            visitedIds={visitedIds}
            onItemClick={handleItemClick}
          />
        </div>
      </details>

      {/* ─── Mobile: Floating button + Bottom Sheet ─── */}
      <div className="md:hidden">
        {/* Floating trigger button */}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="fixed bottom-6 right-4 z-40 flex items-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-lg shadow-primary/25 hover:shadow-primary/40 transition-shadow focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          aria-label="Open table of contents"
        >
          <List className="h-4 w-4" />
          <span className="max-w-[120px] truncate">{activeLabel}</span>
        </button>

        {/* Overlay */}
        {mobileOpen && (
          <div
            className="fixed inset-0 z-40 bg-foreground/20 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
        )}

        {/* Bottom Sheet */}
        <div
          className={`fixed bottom-0 left-0 right-0 z-50 rounded-t-3xl border-t border-border bg-card shadow-2xl transition-transform duration-300 ${
            mobileOpen ? 'translate-y-0' : 'translate-y-full'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Table of contents"
        >
          <div className="flex items-center justify-between border-b border-border px-6 py-4">
            <h2 className="text-base font-extrabold uppercase tracking-wider text-foreground">
              Table of Contents
            </h2>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
              aria-label="Close table of contents"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="max-h-[60vh] overflow-y-auto px-6 py-4">
            <TOCList
              items={items}
              activeId={activeId}
              visitedIds={visitedIds}
              onItemClick={handleItemClick}
            />
          </div>
        </div>
      </div>
    </>
  );
}
