import { ReadinessMeter } from "@/components/status";
import { MetricCard } from "@/components/cards";
import { ActivityIcon, WalletIcon, ShieldCheck, BarChart3Icon } from "@/config/icons";
import type { DashboardViewModel } from "../types";

const icons = [ActivityIcon, WalletIcon, ShieldCheck, BarChart3Icon];

export function DashboardSummary({ data }: { data: DashboardViewModel }) {
  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {data.summary.map((metric, index) => {
        const Icon = icons[index] ?? ActivityIcon;

        return (
          <MetricCard
            key={metric.title}
            title={metric.title}
            description={metric.subValue}
            value={metric.value}
            icon={<Icon className="h-5 w-5" />}
            confidenceLevel={metric.confidence === "moderate" ? "medium" : metric.confidence === "limited" ? "low" : "high"}
          />
        );
      })}
      <div className="sm:col-span-2 xl:col-span-4">
        <ReadinessMeter value={data.readinessScore} label="Tax readiness" />
      </div>
    </section>
  );
}
