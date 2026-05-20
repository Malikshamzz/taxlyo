"use client";

import { useOnlineStatus } from "@/hooks/use-online-status";

export function SyncStatus() {
  const isOnline = useOnlineStatus();

  return (
    <div className="sr-only" aria-live="polite">
      {isOnline ? "Online and synced" : "Offline using cached data"}
    </div>
  );
}
