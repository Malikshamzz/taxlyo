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
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<OnboardingFormData>();
  const selectedIncome = watch('estimatedIncome');

  return (
    <div className="flex h-full flex-col py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="mb-3 text-2xl font-semibold tracking-normal sm:text-3xl">
          Estimated annual income
        </h2>
        <p className="text-lg text-muted-foreground">
          We use this to estimate your tax bracket and find targeted savings strategies.
        </p>
      </div>

      <div className="space-y-3">
        {INCOME_RANGES.map((range) => (
          <label
            key={range.id}
            className={`
              relative flex cursor-pointer items-center rounded-xl border p-4 transition-all duration-200
              ${selectedIncome === range.id
                ? 'border-primary bg-primary/10 shadow-sm ring-1 ring-primary'
                : 'border-border bg-background hover:border-primary/40 hover:bg-secondary'}
            `}
          >
            <input
              type="radio"
              value={range.id}
              {...register('estimatedIncome')}
              className="sr-only"
            />
            <div className="flex flex-1 items-center gap-4">
              <div className={`flex size-5 shrink-0 items-center justify-center rounded-full border
                ${selectedIncome === range.id ? 'border-primary' : 'border-border'}
              `}>
                {selectedIncome === range.id && <div className="size-2.5 rounded-full bg-primary" />}
              </div>
              <span className={`text-lg font-medium ${selectedIncome === range.id ? 'text-primary' : 'text-foreground'}`}>
                {range.label}
              </span>
            </div>
          </label>
        ))}
      </div>

      {errors.estimatedIncome && (
        <p className="mt-4 text-sm text-destructive">{errors.estimatedIncome.message}</p>
      )}

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor="retirementPlanType" className="block text-sm font-medium text-foreground">
            Retirement Plan
          </label>
          <select
            id="retirementPlanType"
            {...register('retirementPlanType')}
            className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base text-foreground shadow-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="none">None yet</option>
            <option value="traditional_ira">Traditional IRA</option>
            <option value="sep_ira">SEP IRA</option>
            <option value="solo_401k">Solo 401(k)</option>
            <option value="employer_401k">Employer 401(k)</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div className="space-y-2">
          <label htmlFor="annualRetirementContribution" className="block text-sm font-medium text-foreground">
            Annual Retirement Contribution
          </label>
          <input
            id="annualRetirementContribution"
            type="number"
            min="0"
            {...register('annualRetirementContribution', { valueAsNumber: true })}
            className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base text-foreground shadow-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="healthcareDeductionEstimate" className="block text-sm font-medium text-foreground">
            Healthcare Deductions
          </label>
          <input
            id="healthcareDeductionEstimate"
            type="number"
            min="0"
            {...register('healthcareDeductionEstimate', { valueAsNumber: true })}
            className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base text-foreground shadow-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="quarterlyPaymentPreference" className="block text-sm font-medium text-foreground">
            Quarterly Plan
          </label>
          <select
            id="quarterlyPaymentPreference"
            {...register('quarterlyPaymentPreference')}
            className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base text-foreground shadow-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="safe_harbor">Safe harbor</option>
            <option value="current_year">Current year</option>
            <option value="manual">Manual</option>
            <option value="none">Not needed</option>
          </select>
        </div>
      </div>
    </div>
  );
}
