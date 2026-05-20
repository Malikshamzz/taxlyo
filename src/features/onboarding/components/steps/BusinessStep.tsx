import React from 'react';
import { useFormContext } from 'react-hook-form';
import { type OnboardingFormData } from '../../schemas';

const BUSINESS_TYPES = [
  { id: 'sole_proprietorship', label: 'Sole Proprietorship', desc: 'Single owner, not incorporated' },
  { id: 'llc', label: 'LLC', desc: 'Limited Liability Company' },
  { id: 's_corp', label: 'S Corporation', desc: 'Corporate tax election' },
  { id: 'c_corp', label: 'C Corporation', desc: 'Standard corporation' },
  { id: 'partnership', label: 'Partnership', desc: 'Multiple owners, not incorporated' },
  { id: 'other', label: 'Other / W2 Only', desc: 'I am not a business owner' },
];

export function BusinessStep() {
  const { register, watch, formState: { errors } } = useFormContext<OnboardingFormData>();
  const selectedType = watch('businessType');

  return (
    <div className="flex flex-col h-full py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mb-3">
          What is your business structure?
        </h2>
        <p className="text-slate-500 text-lg">
          This helps us identify which tax forms you&apos;ll need and what deductions you qualify for.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {BUSINESS_TYPES.map((type) => (
          <label
            key={type.id}
            className={`
              relative p-5 border rounded-2xl cursor-pointer transition-all duration-200
              ${selectedType === type.id 
                ? 'border-blue-600 bg-blue-50/50 shadow-sm ring-1 ring-blue-600' 
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}
            `}
          >
            <input
              type="radio"
              value={type.id}
              {...register('businessType')}
              className="sr-only"
            />
            <div className="flex flex-col gap-1">
              <span className="text-base font-semibold text-slate-900">{type.label}</span>
              <span className="text-sm text-slate-500">{type.desc}</span>
            </div>
            
            {/* Custom radio button visualization */}
            <div className={`absolute top-5 right-5 w-5 h-5 rounded-full border flex items-center justify-center
              ${selectedType === type.id ? 'border-blue-600' : 'border-slate-300'}
            `}>
              {selectedType === type.id && <div className="w-2.5 h-2.5 bg-blue-600 rounded-full" />}
            </div>
          </label>
        ))}
      </div>
      
      {errors.businessType && (
        <p className="text-red-500 text-sm mt-4">{errors.businessType.message}</p>
      )}
    </div>
  );
}
