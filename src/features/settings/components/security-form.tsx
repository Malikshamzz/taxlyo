'use client';

import { useTransition, useState } from 'react';
import { updatePassword } from '../server/mutations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';

export function SecurityForm() {
  const [isPending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(false);

    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    if (password.length < 6) {
      toast.error('Password must be at least 6 characters long');
      return;
    }

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('new_password', password);
        formData.append('confirm_password', confirmPassword);

        await updatePassword(formData);
        setSuccess(true);
        setPassword('');
        setConfirmPassword('');
        toast.success('Password updated successfully');
        setTimeout(() => setSuccess(false), 3000);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to update password');
      }
    });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="new_password">New Password</Label>
          <Input
            id="new_password"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="confirm_password">Confirm New Password</Label>
          <Input
            id="confirm_password"
            type="password"
            placeholder="••••••••"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            autoComplete="new-password"
          />
        </div>
      </div>

      <div className="flex items-center space-x-4 pt-2">
        <Button type="submit" disabled={isPending} className="px-6">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Update Password
        </Button>
        {success && (
          <span className="text-sm text-green-600 animate-fade-in flex items-center">
            <Check className="mr-1 h-4 w-4" /> Password updated!
          </span>
        )}
      </div>
    </form>
  );
}
