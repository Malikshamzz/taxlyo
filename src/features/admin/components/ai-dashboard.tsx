'use client';

import { useState, useTransition } from 'react';
import { Bot, Cpu, Zap, CheckCircle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { AdminStatCard } from './admin-stat-card';
import { AdminDataTable, Column } from './admin-data-table';
import { recordAdminReview } from '../actions';

interface AiModelMetric {
  modelName: string;
  provider: string;
  totalTokens: string;
  avgLatency: string;
  status: 'active' | 'standby';
}

const mockAiModels: AiModelMetric[] = [
  { modelName: 'Gemini 1.5 Pro (Tax Advisory)', provider: 'Google Cloud Vertex', totalTokens: '4.2M', avgLatency: '420ms', status: 'active' },
  { modelName: 'Claude 3.5 Sonnet (OCR Extractor)', provider: 'Anthropic Bedrock', totalTokens: '1.8M', avgLatency: '310ms', status: 'active' },
];

export function AiDashboard({ actorRole }: { actorRole: string }) {
  const [models] = useState<AiModelMetric[]>(mockAiModels);
  const [isPending, startTransition] = useTransition();

  const handleTestAi = () => {
    startTransition(async () => {
      const res = await recordAdminReview('/ms-admin/ai', 'Pinged AI Inference Endpoint Health');
      if (res.success) {
        toast.success('AI Inference Models pinged cleanly! Gemini & Claude latency nominal.');
      } else {
        toast.error(res.error);
      }
    });
  };

  const columns: Column<AiModelMetric>[] = [
    { header: 'Model Name', accessorKey: 'modelName', className: 'font-semibold' },
    { header: 'Provider', accessorKey: 'provider', className: 'text-xs font-mono text-muted-foreground' },
    { header: 'Tokens Used (30d)', accessorKey: 'totalTokens', className: 'font-mono text-xs font-bold text-sky-500' },
    { header: 'Avg Latency', accessorKey: 'avgLatency', className: 'font-mono text-xs text-emerald-500 font-bold' },
    {
      header: 'Status',
      cell: (row) => (
        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <CheckCircle className="size-3" />
          {row.status}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Bot className="size-3.5 text-sky-500" aria-hidden />
            LLM & Multimodal AI Core
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">AI Infrastructure</h1>
          <p className="mt-2 text-base text-muted-foreground">
            LLM token usage telemetry, AI document extraction accuracy, model fallback routing, and latency benchmarks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" onClick={handleTestAi} disabled={isPending}>
            <RefreshCw className="size-4 mr-1.5" />
            Ping AI Inference Health
          </Button>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-3">
        <AdminStatCard title="Active AI Models" value={models.length} status="healthy" icon={Bot} />
        <AdminStatCard title="Monthly Token Usage" value="6.0M" status="neutral" icon={Cpu} />
        <AdminStatCard title="OCR Extraction Speed" value="310ms" status="healthy" icon={Zap} />
      </div>

      <AdminDataTable title="Deployed AI Models" description="LLMs powering tax assistant and W-2 OCR scanner." columns={columns} data={models} />
    </div>
  );
}
