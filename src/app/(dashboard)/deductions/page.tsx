import { DashboardShell, PageHeader } from "@/features/dashboard";
import { DeductionsOverview } from "@/features/deductions/components/deductions-overview";

export default function DeductionsPage() {
  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Deductions"
        title="What deductions am I missing?"
        description="Review eligible write-offs, documentation risk, and high-confidence savings opportunities."
      />
      <DeductionsOverview />
    </DashboardShell>
  );
}
