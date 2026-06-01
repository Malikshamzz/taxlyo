import Link from "next/link";
import { CheckCircle2, Clock3, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { adminNav } from "@/config/navigation";
import {
  adminOverviewMetrics,
  adminOverviewSections,
  adminOverviewOperations,
  adminRoles,
  launchGateMetrics,
} from "../control-center-data";
import { AdminMetricGrid, AdminOperationsTable } from "./admin-page";

export function AdminOverview() {
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-4xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden />
            Executive Overview
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Admin Control Center</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Internal operations cockpit for users, revenue, datasets, tax engine health, AI systems, support, security, jobs, and audit readiness.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm">
            <Clock3 className="size-4" aria-hidden />
            Review Alerts
          </Button>
          <Button size="sm">
            <CheckCircle2 className="size-4" aria-hidden />
            Run Launch Gate
          </Button>
        </div>
      </header>

      <AdminMetricGrid metrics={adminOverviewMetrics} />

      <div className="space-y-6">
        {adminOverviewSections.map((section) => (
          <section key={section.title} className="space-y-3">
            <div className="max-w-4xl">
              <h2 className="text-xl font-semibold tracking-normal">{section.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{section.description}</p>
            </div>
            <AdminMetricGrid metrics={section.metrics} />
          </section>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_0.9fr]">
        <AdminOperationsTable operations={adminOverviewOperations} />

        <Card className="rounded-lg">
          <CardHeader>
            <CardTitle>Control Center Map</CardTitle>
            <CardDescription>Every admin domain requested in the enterprise prompt is represented as an App Router page.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {adminNav.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="flex items-center gap-2 rounded-lg border bg-background p-3 text-sm font-medium transition-colors hover:bg-muted"
                >
                  <Icon className="size-4 text-primary" aria-hidden />
                  {item.title}
                </Link>
              );
            })}
          </CardContent>
        </Card>
      </div>

      <section className="space-y-3">
        <div className="max-w-4xl">
          <h2 className="text-xl font-semibold tracking-normal">Launch Gate Evidence</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Local automation verifies code and calculation gates; external operational gates remain marked for live audit evidence.
          </p>
        </div>
        <AdminMetricGrid metrics={launchGateMetrics} />
      </section>

      <Card className="rounded-lg">
        <CardHeader>
          <CardTitle>Role Based Access Control</CardTitle>
          <CardDescription>Privileges are organized by role and domain so Supabase RLS and server actions can enforce least privilege.</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b text-xs uppercase text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Scope</th>
                <th className="py-2 font-medium">Approval Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {adminRoles.map((role) => (
                <tr key={role.role}>
                  <td className="py-3 pr-4 font-medium">{role.role}</td>
                  <td className="py-3 pr-4 text-muted-foreground">{role.scope}</td>
                  <td className="py-3 text-muted-foreground">{role.approval}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
