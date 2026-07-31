'use client';

import { useTransition } from "react";
import { CheckCircle2, Clock3, ShieldAlert, Play, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { AdminAction, AdminMetric, AdminOperation, AdminStatus } from "../control-center-data";
import { recordAdminReview } from "../actions";

const statusStyles: Record<AdminStatus, string> = {
  healthy: "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  watch: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  blocked: "border-destructive/25 bg-destructive/10 text-destructive",
};

const statusLabels: Record<AdminStatus, string> = {
  healthy: "Healthy",
  watch: "Watch",
  blocked: "Blocked",
};

function StatusPill({ status = "healthy" }: { status?: AdminStatus }) {
  const Icon = status === "healthy" ? CheckCircle2 : status === "watch" ? Clock3 : ShieldAlert;

  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium", statusStyles[status])}>
      <Icon className="size-3" aria-hidden />
      {statusLabels[status]}
    </span>
  );
}

export function AdminMetricGrid({ metrics }: { metrics: AdminMetric[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map((metric) => (
        <Card key={metric.label} size="sm" className="rounded-lg">
          <CardHeader className="gap-2">
            <div className="flex items-start justify-between gap-3">
              <CardDescription>{metric.label}</CardDescription>
              <StatusPill status={metric.status} />
            </div>
            <CardTitle className="text-2xl">{metric.value}</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{metric.detail}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function AdminOperationsTable({ operations }: { operations: AdminOperation[] }) {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>Operational Control Plane</CardTitle>
        <CardDescription>Ownership, posture, and current operating detail.</CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="border-b text-xs uppercase text-muted-foreground">
            <tr>
              <th className="py-2 pr-4 font-medium">Domain</th>
              <th className="py-2 pr-4 font-medium">Owner</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 font-medium">Detail</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {operations.map((operation) => (
              <tr key={operation.name}>
                <td className="py-3 pr-4 font-medium">{operation.name}</td>
                <td className="py-3 pr-4 text-muted-foreground">{operation.owner}</td>
                <td className="py-3 pr-4"><StatusPill status={operation.status} /></td>
                <td className="py-3 text-muted-foreground">{operation.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

export function AdminActionPanel({
  actions,
  auditTrail,
  pathname,
}: {
  actions: AdminAction[];
  auditTrail: string[];
  pathname?: string;
}) {
  const [isPending, startTransition] = useTransition();

  const handleTriggerAction = (label: string) => {
    startTransition(async () => {
      const currentPath = pathname || window.location.pathname;
      const res = await recordAdminReview(currentPath, label);
      if (res.success) {
        toast.success(`Action "${label}" executed and logged to Audit Vault.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Admin Functional Actions</CardTitle>
          <CardDescription>Actions run RBAC checks and emit immutable audit events.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {actions.map((act) => (
            <div key={act.label} className="rounded-lg border bg-background p-3 flex flex-col justify-between">
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isPending}
                  onClick={() => handleTriggerAction(act.label)}
                  className="mb-2 w-full justify-start gap-2 hover:border-primary hover:text-primary"
                >
                  <Play className="size-3.5 fill-current text-primary" aria-hidden />
                  {act.label}
                </Button>
                <p className="text-xs text-muted-foreground">{act.detail}</p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Audit Events</CardTitle>
          <CardDescription>Privileged actions emit immutable event classes.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {auditTrail.map((eventName) => (
            <span key={eventName} className="rounded-full border bg-muted px-2.5 py-1 text-xs font-mono font-medium text-muted-foreground">
              {eventName}
            </span>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export function AdminPage({
  title,
  eyebrow,
  description,
  icon: Icon,
  metrics,
  operations,
  actions,
  auditTrail,
  pathname,
}: {
  title: string;
  eyebrow: string;
  description: string;
  icon: LucideIcon;
  metrics: AdminMetric[];
  operations: AdminOperation[];
  actions: AdminAction[];
  auditTrail: string[];
  pathname?: string;
}) {
  const [isPending, startTransition] = useTransition();

  const handleHeaderAction = (label: string) => {
    startTransition(async () => {
      const path = pathname || (typeof window !== 'undefined' ? window.location.pathname : '/ms-admin');
      const res = await recordAdminReview(path, label);
      if (res.success) {
        toast.success(`Diagnostic "${label}" completed.`);
      } else {
        toast.error(res.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-4xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Icon className="size-3.5 text-primary" aria-hidden />
            {eyebrow}
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">{title}</h1>
          <p className="mt-2 text-base text-muted-foreground">{description}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => handleHeaderAction(`${title} - Review Queue`)}
          >
            <Clock3 className="size-4" aria-hidden />
            Review Queue
          </Button>
          <Button
            size="sm"
            disabled={isPending}
            onClick={() => handleHeaderAction(`${title} - Diagnostic Check`)}
          >
            <CheckCircle2 className="size-4" aria-hidden />
            Run Check
          </Button>
        </div>
      </header>

      <AdminMetricGrid metrics={metrics} />
      <AdminOperationsTable operations={operations} />
      <AdminActionPanel actions={actions} auditTrail={auditTrail} pathname={pathname} />
    </div>
  );
}
