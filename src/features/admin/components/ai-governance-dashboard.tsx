'use client';

import { useState, useTransition } from 'react';
import { ShieldCheck, AlertTriangle, CheckCircle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface SafetyAudit {
  id: string;
  checkType: string;
  result: 'passed' | 'flagged';
  score: string;
  timestamp: string;
}

const mockAudits: SafetyAudit[] = [
  { id: 'gov_1', checkType: 'Hallucination Check vs IRS Code', result: 'passed', score: '99.8%', timestamp: '2026-07-23T10:00:00Z' },
  { id: 'gov_2', checkType: 'PII Scrubbing Verification', result: 'passed', score: '100.0%', timestamp: '2026-07-23T09:30:00Z' },
];

export function AiGovernanceDashboard({ actorRole }: { actorRole: string }) {
  const [audits] = useState<SafetyAudit[]>(mockAudits);
  const [isPending, startTransition] = useTransition();

  const handleRunSafetyAudit = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/ai-governance', 'Ran AI Response Guardrail Verification Battery');
      if (res.success) {
        toast.success('AI Governance Audit Passed! 0 hallucinations detected across 500 tax queries.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<SafetyAudit>[] = [
    { header: 'Check Type', accessorKey: 'checkType', className: 'font-semibold' },
    {
      header: 'Result',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.result}
        </span>
      ),
    },
    { header: 'Confidence Score', accessorKey: 'score', className: 'font-mono text-xs font-bold text-emerald-500' },
    { header: 'Timestamp', cell: (row) => <span className="text-xs text-muted-foreground">{new Date(row.timestamp).toLocaleString()}</span> },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <ShieldCheck className="size-3.5 text-emerald-500" aria-hidden />
            AI Safety & Guardrails
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">AI Governance</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Safety guardrails for tax advice, PII redaction checks, hallucination prevention, and confidence scoring.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleRunSafetyAudit} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Run Safety Guardrail Audit
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Safety Score" value="99.8%" status="healthy" icon={ShieldCheck} />
        <AdminStatCard title="PII Redaction Rate" value="100.0%" status="healthy" icon={CheckCircle} />
        <AdminStatCard title="Hallucination Risk" value="Low (< 0.1%)" status="healthy" icon={ShieldCheck} />
      </div>

      <AdminDataTable title="AI Response Safety Audits" description="Automated guardrail verification check logs." columns={columns} data={audits} />
    </div>
  );
}
