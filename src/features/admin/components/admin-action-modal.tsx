'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface AdminActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description: string;
  confirmLabel?: string;
  variant?: 'default' | 'destructive' | 'warning';
  requireReason?: boolean;
  requireConfirmationText?: string;
  onConfirm: (reason: string) => Promise<void>;
}

export function AdminActionModal({
  isOpen,
  onClose,
  title,
  description,
  confirmLabel = 'Confirm Action',
  variant = 'default',
  requireReason = false,
  requireConfirmationText,
  onConfirm,
}: AdminActionModalProps) {
  const [reason, setReason] = useState('');
  const [confirmationInput, setConfirmationInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isConfirmationValid = !requireConfirmationText || confirmationInput === requireConfirmationText;
  const isReasonValid = !requireReason || reason.trim().length >= 5;
  const canSubmit = isConfirmationValid && isReasonValid && !isSubmitting;

  const handleConfirm = async () => {
    if (!canSubmit) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      setReason('');
      setConfirmationInput('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred during execution.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {variant === 'destructive' && <AlertTriangle className="size-5 text-rose-500" aria-hidden />}
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {requireReason && (
            <div className="space-y-1.5">
              <Label htmlFor="admin-action-reason" className="text-xs font-semibold">
                Reason / Audit Note <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="admin-action-reason"
                placeholder="Provide justification for the audit log..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                disabled={isSubmitting}
              />
              {requireReason && reason.length > 0 && reason.trim().length < 5 && (
                <p className="text-[11px] text-muted-foreground">Reason must be at least 5 characters.</p>
              )}
            </div>
          )}

          {requireConfirmationText && (
            <div className="space-y-1.5">
              <Label htmlFor="admin-action-confirm" className="text-xs font-semibold">
                Type <span className="font-mono text-rose-500">{requireConfirmationText}</span> to confirm
              </Label>
              <Input
                id="admin-action-confirm"
                placeholder={`Type "${requireConfirmationText}"`}
                value={confirmationInput}
                onChange={(e) => setConfirmationInput(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
          )}

          {error && (
            <div className="rounded-md border border-rose-500/20 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            size="sm"
            onClick={handleConfirm}
            disabled={!canSubmit}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" />
                Executing...
              </>
            ) : (
              confirmLabel
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
