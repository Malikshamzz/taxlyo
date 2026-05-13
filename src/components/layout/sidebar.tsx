'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { dashboardNav } from '@/config/navigation';
import { siteConfig } from '@/config/site';
import { Icons } from '@/components/shared/icons';
import { motion } from 'framer-motion';

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="hidden w-64 flex-col border-r bg-card md:flex">
      <div className="flex h-16 items-center border-b px-6">
        <Link href="/dashboard" className="flex items-center gap-2 font-bold">
          <div className="h-8 w-8 rounded-lg bg-primary p-1 text-primary-foreground">
            <Icons.logo className="h-full w-full" />
          </div>
          <span className="text-xl tracking-tight">{siteConfig.name}</span>
        </Link>
      </div>
      <nav className="flex-1 space-y-1 p-4">
        {dashboardNav.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              <item.icon
                className={cn(
                  'h-5 w-5',
                  isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                )}
              />
              {item.title}
              {isActive && (
                <motion.div
                  layoutId="sidebar-active"
                  className="absolute inset-y-0 left-0 w-1 bg-primary rounded-r-full"
                  transition={{ type: 'spring', stiffness: 300, damping: 30 }}
                />
              )}
            </Link>
          );
        })}
      </nav>
      <div className="border-t p-4 text-xs text-muted-foreground">
        © 2026 {siteConfig.name}
      </div>
    </aside>
  );
}
