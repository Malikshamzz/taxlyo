"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Menu, Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { MarketingAuthNav } from "@/components/layout/marketing-auth-nav";
import { marketingMegaMenuSections, primaryMarketingLinks, siteFacts } from "./site-navigation";

export function SiteHeader() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  function clearCloseTimer() {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }

  function openMenu() {
    clearCloseTimer();
    setMenuOpen(true);
  }

  function closeMenu(delay = 0) {
    clearCloseTimer();

    if (delay === 0) {
      setMenuOpen(false);
      return;
    }

    closeTimerRef.current = window.setTimeout(() => {
      setMenuOpen(false);
      closeTimerRef.current = null;
    }, delay);
  }

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        clearCloseTimer();
        setMenuOpen(false);
      }
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);

    return () => {
      clearCloseTimer();
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  useEffect(() => {
    clearCloseTimer();

    const frame = window.requestAnimationFrame(() => {
      setMenuOpen(false);
    });

    return () => {
      window.cancelAnimationFrame(frame);
    };
  }, [pathname]);

  return (
    <header
      ref={headerRef}
      className="relative sticky top-0 z-40 border-b border-border/80 bg-background/95 backdrop-blur"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center gap-3">
          <Link href="/" aria-label="Taxlyo home" className="shrink-0">
            <BrandLogo priority imageClassName="size-9" />
          </Link>

          <nav
            className="relative ml-auto hidden flex-1 items-center justify-end gap-1 lg:flex"
            aria-label="Primary"
            onPointerEnter={openMenu}
            onPointerLeave={() => closeMenu(160)}
          >
            {primaryMarketingLinks.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-muted hover:text-foreground",
                    active ? "bg-muted text-foreground" : "text-muted-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}

            <div className="relative">
              <Button
                type="button"
                variant="ghost"
                className="gap-1.5 px-3"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-controls="marketing-mega-menu"
                onClick={() => (menuOpen ? closeMenu() : openMenu())}
                onFocus={openMenu}
              >
                Explore
                <ChevronDown className={cn("size-4 transition-transform", menuOpen && "rotate-180")} aria-hidden />
              </Button>
            </div>

            <div
              id="marketing-mega-menu"
              role="menu"
              aria-hidden={!menuOpen}
              className={cn(
                "absolute right-0 top-full mt-3 w-[min(90vw,62rem)] transition duration-150",
                menuOpen
                  ? "visible translate-y-0 opacity-100"
                  : "invisible -translate-y-2 opacity-0 pointer-events-none",
              )}
            >
              <MegaMenuPanel mode="desktop" onNavigate={() => closeMenu()} />
            </div>
          </nav>

          <div className="ml-2 hidden items-center gap-2 lg:flex">
            <MarketingAuthNav />
          </div>

          <div className="hidden items-center gap-2 md:flex lg:hidden">
            <MarketingAuthNav />
          </div>

          <div className="ml-auto flex items-center gap-2 md:hidden">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon-sm" aria-label="Open site navigation">
                  <Menu className="size-4" aria-hidden />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[min(88vw,26rem)]">
                <SheetHeader>
                  <SheetTitle>Taxlyo navigation</SheetTitle>
                  <SheetDescription>
                    Public pages, trust content, and a quick path to sign in or get started.
                  </SheetDescription>
                </SheetHeader>

                <div className="space-y-5 px-4">
                  {marketingMegaMenuSections.map((section) => (
                    <div key={section.title} className="space-y-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">{section.title}</p>
                        <p className="text-xs text-muted-foreground">{section.description}</p>
                      </div>
                      <div className="space-y-1">
                        {section.links.map((link) => {
                          const Icon = link.icon;
                          return (
                            <SheetClose asChild key={link.href}>
                              <Link
                                href={link.href}
                                className="flex items-start gap-3 rounded-xl border border-border/70 bg-background px-3 py-2 text-sm transition-colors hover:bg-muted"
                              >
                                <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-primary">
                                  <Icon className="size-4" aria-hidden />
                                </span>
                                <span className="min-w-0">
                                  <span className="block font-medium text-foreground">{link.label}</span>
                                  <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                                    {link.description}
                                  </span>
                                </span>
                              </Link>
                            </SheetClose>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                <SheetFooter>
                  <div className="grid grid-cols-2 gap-3">
                    {siteFacts.map((fact) => (
                      <div key={fact.label} className="rounded-xl border border-border/70 bg-muted/20 p-3">
                        <p className="text-xs text-muted-foreground">{fact.label}</p>
                        <p className="mt-1 text-sm font-semibold text-foreground">{fact.value}</p>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2">
                    <MarketingAuthNav />
                  </div>
                </SheetFooter>
              </SheetContent>
            </Sheet>
          </div>
        </div>

        <div className="hidden md:block lg:hidden">
          <div className="flex items-center gap-3 border-t border-border/60 py-3">
            <div className="min-w-0 flex-1 overflow-x-auto">
              <div className="flex min-w-max items-center gap-2">
                {primaryMarketingLinks.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "rounded-full border px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "border-primary/30 bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                <Link
                  href="/features"
                  className="rounded-full border border-border bg-background px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  Resources
                </Link>
                <Link
                  href="/trust"
                  className="rounded-full border border-border bg-background px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  Trust
                </Link>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              aria-expanded={menuOpen}
              aria-controls="marketing-mega-menu-tablet"
              onClick={() => (menuOpen ? closeMenu() : openMenu())}
            >
              Explore
              <ChevronDown className={cn("size-4 transition-transform", menuOpen && "rotate-180")} aria-hidden />
            </Button>
          </div>

          <div
            id="marketing-mega-menu-tablet"
            role="menu"
            aria-hidden={!menuOpen}
            className={cn(
              "absolute left-0 top-full z-50 w-full px-4 sm:px-6 lg:px-8 transition duration-150",
              menuOpen
                ? "visible translate-y-0 opacity-100"
                : "invisible -translate-y-2 opacity-0 pointer-events-none",
            )}
          >
            <MegaMenuPanel mode="tablet" onNavigate={() => closeMenu()} />
          </div>
        </div>
      </div>
    </header>
  );
}

function MegaMenuPanel({
  mode,
  onNavigate,
}: {
  mode: "desktop" | "tablet";
  onNavigate: () => void;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-border/80 bg-background shadow-2xl ring-1 ring-border/60",
        mode === "tablet" && "max-h-[calc(100vh-7rem)] overflow-auto",
      )}
    >
      <div
        className={cn(
          "grid gap-6 p-5 sm:p-6",
          mode === "desktop" ? "lg:grid-cols-[1.6fr_0.9fr]" : "md:grid-cols-2",
        )}
      >
        <div>
          <div className="mb-4 flex items-center gap-2">
            <span className="inline-flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Sparkles className="size-4" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">Explore Taxlyo</p>
              <p className="text-sm text-muted-foreground">
                Start with the public pages, then dig into the trust and resource layer.
              </p>
            </div>
          </div>

          <div className={cn("grid gap-4", mode === "desktop" ? "md:grid-cols-3" : "md:grid-cols-2")}>
            {marketingMegaMenuSections.map((section) => (
              <div key={section.title} className="space-y-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">{section.title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{section.description}</p>
                </div>
                <div className="space-y-1.5">
                  {section.links.map((link) => {
                    const Icon = link.icon;
                    return (
                      <Link
                        key={link.href}
                        href={link.href}
                        onClick={onNavigate}
                        className="group flex items-start gap-3 rounded-xl border border-border/70 bg-muted/15 px-3 py-2 text-sm transition-colors hover:border-primary/30 hover:bg-primary/5"
                      >
                        <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-background text-primary ring-1 ring-border/60">
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-medium text-foreground">{link.label}</span>
                          <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                            {link.description}
                          </span>
                        </span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-border/70 bg-muted/25 p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Trust snapshot
          </p>
          <h3 className="mt-2 text-lg font-semibold text-foreground">
            Versioned tax intelligence, not a black box.
          </h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Taxlyo is built around defendable numbers: current-year data, deterministic formulas,
            and source-linked outputs.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            {siteFacts.map((fact) => (
              <div key={fact.label} className="rounded-xl border border-border/70 bg-background p-3">
                <p className="text-xs text-muted-foreground">{fact.label}</p>
                <p className="mt-1 text-sm font-semibold text-foreground">{fact.value}</p>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href="/trust" onClick={onNavigate}>
                Trust
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href="/methodology" onClick={onNavigate}>
                Methodology
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
