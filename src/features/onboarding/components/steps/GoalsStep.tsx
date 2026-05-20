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
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<OnboardingFormData>();
  const selectedGoals = watch('taxOptimizationGoals') || [];

  return (
    <div className="flex h-full flex-col py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="mb-3 text-2xl font-semibold tracking-normal sm:text-3xl">
          What are your primary goals?
        </h2>
        <p className="text-lg text-muted-foreground">
          Select all that apply. We&apos;ll tailor your dashboard to focus on these areas.
        </p>
      </div>

      <div className="mb-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {GOALS.map((goal) => {
          const isSelected = selectedGoals.includes(goal.id);
          return (
            <label
              key={goal.id}
              className={`
                relative cursor-pointer rounded-2xl border p-5 transition-all duration-200
                ${isSelected
                  ? 'border-primary bg-primary/10 shadow-sm ring-1 ring-primary'
                  : 'border-border bg-background hover:border-primary/40 hover:bg-secondary'}
              `}
            >
              <input
                type="checkbox"
                value={goal.id}
                {...register('taxOptimizationGoals')}
                className="sr-only"
              />
              <div className="flex flex-col gap-1 pr-8">
                <span className="text-base font-semibold text-foreground">{goal.label}</span>
                <span className="text-sm text-muted-foreground">{goal.desc}</span>
              </div>

              <div className={`absolute right-5 top-5 flex size-6 items-center justify-center rounded border transition-colors
                ${isSelected ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-transparent'}
              `}>
                <Check className="size-4" strokeWidth={3} />
              </div>
            </label>
          );
        })}
      </div>

      <div className="flex items-start gap-4 rounded-2xl bg-secondary p-5">
        <input
          type="checkbox"
          id="ai-opt-in"
          {...register('aiPersonalizationEnabled')}
          className="mt-1 size-5 rounded border-border text-primary focus:ring-primary"
        />
        <div className="flex flex-col">
          <label htmlFor="ai-opt-in" className="cursor-pointer text-base font-medium text-foreground">
            Enable AI-Powered Personalization
          </label>
          <p className="mt-1 text-sm text-muted-foreground">
            Allow TaxLayer&apos;s AI to analyze your selections to proactively recommend strategies and deductions tailored specifically for your profile.
          </p>
        </div>
      </div>

      {errors.taxOptimizationGoals && (
        <p className="mt-4 text-sm text-destructive">{errors.taxOptimizationGoals.message}</p>
      )}
    </div>
  );
}
