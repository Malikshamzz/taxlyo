import type { ReactNode } from "react";
import { OfflineBanner } from "@/features/offline/components/offline-banner";
import { ServiceWorkerRegister } from "@/features/offline/components/service-worker-register";
import { SyncStatus } from "@/features/offline/components/sync-status";

export function DashboardShell({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-6 pb-20 md:pb-8">
      <ServiceWorkerRegister />
      <OfflineBanner />
      <SyncStatus />
      {children}
    </div>
  );
}
