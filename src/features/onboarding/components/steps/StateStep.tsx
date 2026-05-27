import { useFormContext } from 'react-hook-form';
import { ChevronDown } from 'lucide-react';
import { type OnboardingFormData } from '../../schemas';

const US_STATES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'District of Columbia',
  'Florida',
  'Georgia',
  'Hawaii',
  'Idaho',
  'Illinois',
  'Indiana',
  'Iowa',
  'Kansas',
  'Kentucky',
  'Louisiana',
  'Maine',
  'Maryland',
  'Massachusetts',
  'Michigan',
  'Minnesota',
  'Mississippi',
  'Missouri',
  'Montana',
  'Nebraska',
  'Nevada',
  'New Hampshire',
  'New Jersey',
  'New Mexico',
  'New York',
  'North Carolina',
  'North Dakota',
  'Ohio',
  'Oklahoma',
  'Oregon',
  'Pennsylvania',
  'Rhode Island',
  'South Carolina',
  'South Dakota',
  'Tennessee',
  'Texas',
  'Utah',
  'Vermont',
  'Virginia',
  'Washington',
  'West Virginia',
  'Wisconsin',
  'Wyoming',
];

export function StateStep() {
  const {
    register,
    formState: { errors },
  } = useFormContext<OnboardingFormData>();

  return (
    <div className="flex h-full flex-col py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="mb-3 text-2xl font-semibold tracking-normal sm:text-3xl">
          Where do you live?
        </h2>
        <p className="text-lg text-muted-foreground">
          State taxes vary widely. We need this to apply the correct local tax rules to your profile.
        </p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <label className="block text-sm font-medium text-foreground">
            Primary State of Residence
          </label>
          <div className="relative">
            <select
              {...register('state')}
              className="w-full cursor-pointer appearance-none rounded-xl border border-input bg-background px-4 py-4 text-lg text-foreground shadow-sm transition-all focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">Select a state...</option>
              {US_STATES.map((state) => (
                <option key={state} value={state}>
                  {state}
                </option>
              ))}
            </select>
            <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-muted-foreground">
              <ChevronDown className="size-5" />
            </div>
          </div>
          {errors.state && (
            <p className="mt-2 text-sm text-destructive">{errors.state.message}</p>
          )}
        </div>
        <div className="space-y-2">
          <label htmlFor="city" className="block text-sm font-medium text-foreground">
            City or Locality
          </label>
          <input
            id="city"
            type="text"
            {...register('city')}
            className="w-full rounded-xl border border-input bg-background px-4 py-4 text-lg text-foreground shadow-sm transition-all focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="filingStatus" className="block text-sm font-medium text-foreground">
            Filing Status
          </label>
          <select
            id="filingStatus"
            {...register('filingStatus')}
            className="w-full cursor-pointer appearance-none rounded-xl border border-input bg-background px-4 py-4 text-lg text-foreground shadow-sm transition-all focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="single">Single</option>
            <option value="married_jointly">Married filing jointly</option>
            <option value="married_separately">Married filing separately</option>
            <option value="head_of_household">Head of household</option>
          </select>
        </div>
      </div>
    </div>
  );
}
