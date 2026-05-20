import React from 'react';
import { useFormContext } from 'react-hook-form';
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
  const { register, formState: { errors } } = useFormContext<OnboardingFormData>();

  return (
    <div className="flex flex-col h-full py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mb-3">
          Where do you live?
        </h2>
        <p className="text-slate-500 text-lg">
          State taxes vary widely. We need this to apply the correct local tax rules to your profile.
        </p>
      </div>

      <div className="space-y-4">
        <label className="block text-sm font-medium text-slate-700">Primary State of Residence</label>
        <div className="relative">
          <select
            {...register('state')}
            className="w-full appearance-none bg-white border border-slate-200 text-slate-900 text-lg rounded-xl px-4 py-4 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all shadow-sm cursor-pointer"
          >
            <option value="">Select a state...</option>
            {US_STATES.map((state) => (
              <option key={state} value={state}>{state}</option>
            ))}
          </select>
          <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-slate-400">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
        {errors.state && (
          <p className="text-red-500 text-sm mt-2">{errors.state.message}</p>
        )}
      </div>
    </div>
  );
}
