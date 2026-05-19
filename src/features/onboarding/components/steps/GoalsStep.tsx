import React from 'react';
import { useFormContext } from 'react-hook-form';
import { Check } from 'lucide-react';
import { type OnboardingFormData } from '../../schemas';

const GOALS = [
  { id: 'maximize_deductions', label: 'Maximize Deductions', desc: 'Find every possible business write-off' },
  { id: 'audit_protection', label: 'Audit Protection', desc: 'Ensure records are IRS-compliant' },
  { id: 'tax_planning', label: 'Year-Round Planning', desc: 'Avoid surprises at tax time' },
  { id: 'save_time', label: 'Save Time', desc: 'Automate categorization and filing' },
];

export function GoalsStep() {
  const { register, watch, formState: { errors } } = useFormContext<OnboardingFormData>();
  const selectedGoals = watch('taxOptimizationGoals') || [];
  const aiEnabled = watch('aiPersonalizationEnabled');

  return (
    <div className="flex flex-col h-full py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mb-3">
          What are your primary goals?
        </h2>
        <p className="text-slate-500 text-lg">
          Select all that apply. We'll tailor your dashboard to focus on these areas.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-10">
        {GOALS.map((goal) => {
          const isSelected = selectedGoals.includes(goal.id);
          return (
            <label
              key={goal.id}
              className={`
                relative p-5 border rounded-2xl cursor-pointer transition-all duration-200
                ${isSelected 
                  ? 'border-blue-600 bg-blue-50/50 shadow-sm ring-1 ring-blue-600' 
                  : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'}
              `}
            >
              <input
                type="checkbox"
                value={goal.id}
                {...register('taxOptimizationGoals')}
                className="sr-only"
              />
              <div className="flex flex-col gap-1 pr-8">
                <span className="text-base font-semibold text-slate-900">{goal.label}</span>
                <span className="text-sm text-slate-500">{goal.desc}</span>
              </div>
              
              <div className={`absolute top-5 right-5 w-6 h-6 rounded border flex items-center justify-center transition-colors
                ${isSelected ? 'bg-blue-600 border-blue-600 text-white' : 'border-slate-300 text-transparent'}
              `}>
                <Check className="w-4 h-4" strokeWidth={3} />
              </div>
            </label>
          );
        })}
      </div>

      <div className="bg-slate-100 p-5 rounded-2xl flex items-start gap-4">
        <input
          type="checkbox"
          id="ai-opt-in"
          {...register('aiPersonalizationEnabled')}
          className="mt-1 w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
        />
        <div className="flex flex-col">
          <label htmlFor="ai-opt-in" className="text-base font-medium text-slate-900 cursor-pointer">
            Enable AI-Powered Personalization
          </label>
          <p className="text-sm text-slate-500 mt-1">
            Allow TaxLayer's AI to analyze your selections to proactively recommend strategies and deductions tailored specifically for your profile.
          </p>
        </div>
      </div>
      
      {errors.taxOptimizationGoals && (
        <p className="text-red-500 text-sm mt-4">{errors.taxOptimizationGoals.message}</p>
      )}
    </div>
  );
}
