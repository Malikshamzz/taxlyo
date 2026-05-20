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
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<OnboardingFormData>();
  const selectedType = watch('businessType');

  return (
    <div className="flex h-full flex-col py-8 sm:py-12">
      <div className="mb-10">
        <h2 className="mb-3 text-2xl font-semibold tracking-normal sm:text-3xl">
          What is your business structure?
        </h2>
        <p className="text-lg text-muted-foreground">
          This helps us identify which tax forms you&apos;ll need and what deductions you qualify for.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {BUSINESS_TYPES.map((type) => (
          <label
            key={type.id}
            className={`
              relative cursor-pointer rounded-2xl border p-5 transition-all duration-200
              ${selectedType === type.id
                ? 'border-primary bg-primary/10 shadow-sm ring-1 ring-primary'
                : 'border-border bg-background hover:border-primary/40 hover:bg-secondary'}
            `}
          >
            <input
              type="radio"
              value={type.id}
              {...register('businessType')}
              className="sr-only"
            />
            <div className="flex flex-col gap-1">
              <span className="text-base font-semibold text-foreground">{type.label}</span>
              <span className="text-sm text-muted-foreground">{type.desc}</span>
            </div>

            <div className={`absolute right-5 top-5 flex size-5 items-center justify-center rounded-full border
              ${selectedType === type.id ? 'border-primary' : 'border-border'}
            `}>
              {selectedType === type.id && <div className="size-2.5 rounded-full bg-primary" />}
            </div>
          </label>
        ))}
      </div>

      {errors.businessType && (
        <p className="mt-4 text-sm text-destructive">{errors.businessType.message}</p>
      )}
    </div>
  );
}
