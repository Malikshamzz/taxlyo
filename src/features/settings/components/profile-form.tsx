"use client";

import { useTransition, useState } from 'react';
import { updateProfile } from '../server/mutations';
import { useProfileStore } from '@/store/profileStore';
import { useRouter } from 'next/navigation';
import { HouseholdRepeater } from '@/features/settings/components/household-repeater';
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
    state?: string | null;
    business_type?: string | null;
    income_range?: string | null;
  };
}

const US_STATES = [
  'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia', 'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'
];

const BUSINESS_TYPES = [
  { id: 'sole_proprietorship', label: 'Sole Proprietorship' },
  { id: 'llc', label: 'LLC' },
  { id: 's_corp', label: 'S Corporation' },
  { id: 'c_corp', label: 'C Corporation' },
  { id: 'partnership', label: 'Partnership' },
  { id: 'other', label: 'Other / W2 Only' },
];

const INCOME_RANGES = [
  { id: 'under_50k', label: 'Under $50,000' },
  { id: '50k_100k', label: '$50,000 - $100,000' },
  { id: '100k_250k', label: '$100,000 - $250,000' },
  { id: '250k_500k', label: '$250,000 - $500,000' },
  { id: 'over_500k', label: 'Over $500,000' },
];

export function ProfileForm({ initialProfile }: ProfileFormProps) {
  const [isPending, startTransition] = useTransition();
  const [success, setSuccess] = useState(false);
  const [fullName, setFullName] = useState(initialProfile.full_name || '');
  const [state, setState] = useState(initialProfile.state || '');
  const [businessType, setBusinessType] = useState(initialProfile.business_type || '');
  const [incomeRange, setIncomeRange] = useState(initialProfile.income_range || '');
  const [household, setHousehold] = useState<string>('[]');
  const handleHouseholdChange = (value: string) => setHousehold(value);
  const router = useRouter();

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuccess(false);

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('full_name', fullName);
        formData.append('avatar_url', initialProfile.avatar_url || '');
        formData.append('state', state);
        formData.append('business_type', businessType);
        formData.append('income_range', incomeRange);
        formData.append('household_metadata', household);

        await updateProfile(formData);
        setSuccess(true);
        toast.success('Profile updated successfully');
        // Trigger global refresh for downstream components
        const { loadProfile } = useProfileStore.getState();
        loadProfile().catch(() => {}); // non-blocking refresh
        router.refresh();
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

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="state">State of Residence</Label>
            <select
              id="state"
              value={state}
              onChange={(e) => setState(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">Select a state...</option>
              {US_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="business_type">Business Structure</Label>
            <select
              id="business_type"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">Select structure...</option>
              {BUSINESS_TYPES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="income_range">Estimated Income</Label>
            <select
              id="income_range"
              value={incomeRange}
              onChange={(e) => setIncomeRange(e.target.value)}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="">Select range...</option>
              {INCOME_RANGES.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <HouseholdRepeater onChange={handleHouseholdChange} />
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
