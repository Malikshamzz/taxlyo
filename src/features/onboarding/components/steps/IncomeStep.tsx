import React from 'react';
import { useFormContext } from 'react-hook-form';
import { type OnboardingFormData } from '../../schemas';

const INCOME_RANGES = [
  { id: 'under_50k', label: 'Under $50,000' },
  { id: '50k_100k', label: '$50,000 - $100,000' },
  { id: '100k_250k', label: '$100,000 - $250,000' },
  { id: '250k_500k', label: '$250,000 - $500,000' },
  { id: 'over_500k', label: 'Over $500,000' },
];

export function IncomeStep() {
  const { register, watch, formState: { errors } } = useFormContext<OnboardingFormData>();
  const selectedIncome = watch('estimatedIncome');

  return (
    <div className="flex flex-col h-full py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mb-3">
          Estimated annual income
        </h2>
        <p className="text-slate-500 text-lg">
          We use this to estimate your tax bracket and find targeted savings strategies.
        </p>
      </div>

      <div className="space-y-3">
        {INCOME_RANGES.map((range) => (
          <label
            key={range.id}
            className={`
              relative flex items-center p-4 border rounded-xl cursor-pointer transition-all duration-200
              ${selectedIncome === range.id 
                ? 'border-blue-600 bg-blue-50/50 shadow-sm ring-1 ring-blue-600' 
                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}
            `}
          >
            <input
              type="radio"
              value={range.id}
              {...register('estimatedIncome')}
              className="sr-only"
            />
            <div className="flex-1 flex items-center gap-4">
              <div className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0
                ${selectedIncome === range.id ? 'border-blue-600' : 'border-slate-300'}
              `}>
                {selectedIncome === range.id && <div className="w-2.5 h-2.5 bg-blue-600 rounded-full" />}
              </div>
              <span className={`text-lg font-medium ${selectedIncome === range.id ? 'text-blue-900' : 'text-slate-700'}`}>
                {range.label}
              </span>
            </div>
          </label>
        ))}
      </div>
      
      {errors.estimatedIncome && (
        <p className="text-red-500 text-sm mt-4">{errors.estimatedIncome.message}</p>
      )}
    </div>
  );
}
