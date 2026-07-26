'use client';

import { useState, useTransition } from 'react';
import { ToggleLeft, ToggleRight, Sliders, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { updateFeatureFlag } from '../actions';

interface FeatureFlagItem {
  id: string;
  key: string;
  label: string;
  enabled: boolean;
  rollout_pct: number;
  description: string | null;
  is_kill_switch: boolean;
}

interface FeatureFlagsDashboardProps {
  initialFlags: FeatureFlagItem[];
  actorRole: string;
}

export function FeatureFlagsDashboard({
  initialFlags,
  actorRole,
}: FeatureFlagsDashboardProps) {
  const [flags, setFlags] = useState<FeatureFlagItem[]>(initialFlags);
  const [selectedFlag, setSelectedFlag] = useState<FeatureFlagItem | null>(null);
  const [enabledState, setEnabledState] = useState(false);
  const [rolloutPctState, setRolloutPctState] = useState(0);
  const [reason, setReason] = useState('');
  const [isPending, startTransition] = useTransition();

  const handleOpenEdit = (flag: FeatureFlagItem) => {
    if (flag.is_kill_switch && actorRole !== 'super-admin') {
      toast.error('Only the permanently designated Super Admin can change a kill switch.');
      return;
    }
    setSelectedFlag(flag);
    setEnabledState(!flag.enabled); // Default action is toggle
    setRolloutPctState(flag.rollout_pct);
    setReason('');
  };

  const handleClose = () => {
    setSelectedFlag(null);
    setReason('');
  };

  const handleSaveFlag = () => {
    if (!selectedFlag) return;
    if (reason.trim().length < 10) {
      toast.error('Reason must be at least 10 characters.');
      return;
    }

    startTransition(async () => {
      const res = await updateFeatureFlag({
        id: selectedFlag.id,
        enabled: enabledState,
        rolloutPct: Number(rolloutPctState),
        reason,
      });

      if (res.success) {
        toast.success(`Feature flag "${selectedFlag.label}" updated successfully.`);
        setFlags((prev) =>
          prev.map((f) =>
            f.id === selectedFlag.id
              ? { ...f, enabled: enabledState, rollout_pct: Number(rolloutPctState) }
              : f
          )
        );
        handleClose();
      } else {
        toast.error(res.error);
      }
    });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Sliders className="size-3.5 text-primary" aria-hidden />
            Release Controls
          </div>
          <h1 className="text-3xl font-semibold tracking-normal">Feature Flags & Kill Switches</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Manage canary rollouts, system kill switches, and progressive feature availability.
          </p>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {flags.map((flag) => (
          <Card key={flag.id} className="relative flex flex-col justify-between">
            <CardHeader className="pb-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <CardTitle className="text-lg">{flag.label}</CardTitle>
                  {flag.is_kill_switch && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                      <ShieldAlert className="size-3" aria-hidden />
                      Super Admin only
                    </span>
                  )}
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                    flag.enabled
                      ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20'
                      : 'bg-muted text-muted-foreground border-muted'
                  }`}
                >
                  <CheckCircle2 className="size-3" />
                  {flag.enabled ? 'Enabled' : 'Disabled'}
                </span>
              </div>
              <CardDescription className="font-mono text-xs text-muted-foreground">
                key: {flag.key}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-0">
              <p className="text-sm text-muted-foreground">{flag.description || 'No description provided.'}</p>
              
              <div className="flex items-center justify-between border-t pt-3 text-xs">
                <span className="text-muted-foreground">Rollout: <strong>{flag.rollout_pct}%</strong></span>
                <Button variant="outline" size="xs" onClick={() => handleOpenEdit(flag)}>
                  Configure Flag
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Edit Flag Dialog */}
      <Dialog open={!!selectedFlag} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Configure Feature Flag</DialogTitle>
            <DialogDescription>
              Modifying flag <strong className="text-foreground">{selectedFlag?.label}</strong> ({selectedFlag?.key})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between rounded-lg border p-3">
              <div>
                <div className="text-sm font-medium">Flag State</div>
                <div className="text-xs text-muted-foreground">Enable or disable traffic to this feature</div>
              </div>
              <Button
                variant={enabledState ? 'default' : 'outline'}
                size="sm"
                onClick={() => setEnabledState(!enabledState)}
                className="gap-2"
              >
                {enabledState ? <ToggleRight className="size-5 text-emerald-400" /> : <ToggleLeft className="size-5 text-muted-foreground" />}
                {enabledState ? 'ENABLED' : 'DISABLED'}
              </Button>
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground">Rollout Percentage ({rolloutPctState}%):</label>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={rolloutPctState}
                onChange={(e) => setRolloutPctState(Number(e.target.value))}
                className="mt-2 w-full accent-primary"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-muted-foreground">Audit Reason (min 10 chars):</label>
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain why this feature flag state is being updated..."
                rows={3}
                className="mt-1 w-full rounded-md border bg-background p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={handleClose} disabled={isPending}>
              Cancel
            </Button>
            <Button onClick={handleSaveFlag} disabled={isPending || reason.trim().length < 10}>
              {isPending ? 'Saving...' : 'Apply Flag Change'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
