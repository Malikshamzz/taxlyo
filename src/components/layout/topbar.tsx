'use client';

import { UserNav } from './user-nav';
import { MobileNav } from './mobile-nav';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/shared/icons';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { cn } from '@/lib/utils';

export function Topbar() {
  const isOnline = useOnlineStatus();

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center border-b bg-background/95 px-6 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="md:hidden">
        <MobileNav />
      </div>
      <div className="flex flex-1 items-center justify-end gap-4">
        {!isOnline && (
          <div className="flex items-center gap-1.5 rounded-full bg-yellow-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-yellow-600 dark:text-yellow-500">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-yellow-400 opacity-75"></span>
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-yellow-500"></span>
            </span>
            Offline Mode
          </div>
        )}
        <Button variant="ghost" size="icon" className="h-9 w-9">
          <Icons.search className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-9 w-9">
          <Icons.bell className="h-4 w-4" />
        </Button>
        <UserNav />
      </div>
    </header>
  );
}
