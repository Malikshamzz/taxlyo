'use client';

import { useTransition, useState } from 'react';
import { updateProfile } from '../server/mutations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Check } from 'lucide-react';
import { toast } from 'sonner';

interface ProfileFormProps {
  initialProfile: {
    email: string;
    full_name: string | null;
    avatar_url: string | null;
  };
}

export function ProfileForm({ initialProfile }: ProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);
  const [fullName, setFullName] = useState(initialProfile.full_name || '');

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(false);

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('full_name', fullName);
        formData.append('avatar_url', initialProfile.avatar_url || '');

        await updateProfile(formData);
        setSuccess(true);
        toast.success('Profile updated successfully');
        setTimeout(() => setSuccess(false), 3000);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to update profile');
      }
    });
  };

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email Address</Label>
          <Input
            id="email"
            type="email"
            value={initialProfile.email}
            disabled
            className="bg-muted text-muted-foreground cursor-not-allowed"
          />
          <p className="text-xs text-muted-foreground">
            Contact support to change your registered email address.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="full_name">Full Name</Label>
          <Input
            id="full_name"
            type="text"
            placeholder="John Doe"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="flex items-center space-x-4 pt-2">
        <Button type="submit" disabled={isPending} className="px-6">
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Save Profile
        </Button>
        {success && (
          <span className="text-sm text-green-600 animate-fade-in flex items-center">
            <Check className="mr-1 h-4 w-4" /> Profile saved!
          </span>
        )}
      </div>
    </form>
  );
}
