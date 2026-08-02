'use client';

import { useFormContext, useFieldArray } from 'react-hook-form';
import { MapPin, Plus, Trash2, Globe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OnboardingFormRawData } from '../../schemas';

const US_STATES = [
  { code: 'AL', name: 'Alabama' }, { code: 'AK', name: 'Alaska' }, { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' }, { code: 'CA', name: 'California' }, { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' }, { code: 'DE', name: 'Delaware' }, { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' }, { code: 'HI', name: 'Hawaii' }, { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' }, { code: 'IN', name: 'Indiana' }, { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' }, { code: 'KY', name: 'Kentucky' }, { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' }, { code: 'MD', name: 'Maryland' }, { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' }, { code: 'MN', name: 'Minnesota' }, { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' }, { code: 'MT', name: 'Montana' }, { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' }, { code: 'NH', name: 'New Hampshire' }, { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' }, { code: 'NY', name: 'New York' }, { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' }, { code: 'OH', name: 'Ohio' }, { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' }, { code: 'PA', name: 'Pennsylvania' }, { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' }, { code: 'SD', name: 'South Dakota' }, { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' }, { code: 'UT', name: 'Utah' }, { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' }, { code: 'WA', name: 'Washington' }, { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' }, { code: 'WY', name: 'Wyoming' }
];

export function StateResidencyStep() {
  const {
    control,
    register,
    watch,
    setValue,
  } = useFormContext<OnboardingFormRawData>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'state_residency.periods',
  });

  const periods = watch('state_residency.periods') || [];

  const handleAddPeriod = () => {
    append({
      id: crypto.randomUUID(),
      stateCode: 'CA',
      locality: null,
      residencyType: 'resident',
      startDate: '2026-01-01',
      endDate: null,
      isDomicile: true,
      isPrimary: periods.length === 0, // Primary if first one
      workedInState: true,
      incomeEarnedInStateCents: null,
      hasLocalIncomeTax: false,
      localTaxJurisdiction: null,
      hasReciprocityAgreement: false,
      reciprocityWithState: null,
      allocationPercent: 1.0,
      sortOrder: periods.length,
      metadata: {},
    } as Parameters<typeof append>[0]);
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <MapPin className="h-6 w-6 text-primary" /> State Residency
        </h2>
        <p className="text-muted-foreground mt-2">
          State taxes vary. Document where you lived and worked during the tax year. Add multiple periods if you relocated or had multi-state income.
        </p>
      </div>

      <div className="space-y-6">
        {fields.length === 0 ? (
          <div className="text-center py-10 border-2 border-dashed border-border rounded-3xl p-6 bg-card">
            <Globe className="h-10 w-10 text-muted-foreground/60 mx-auto mb-3" />
            <h3 className="font-semibold text-lg text-foreground">No residency periods added</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-xs mx-auto">
              You must add at least one residency period representing your primary residence state.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={handleAddPeriod}
              className="mt-4 rounded-full border-primary text-primary hover:bg-primary/5"
            >
              <Plus className="h-4 w-4 mr-1" /> Add State Period
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {fields.map((field, index) => {
              const residencyType = watch(`state_residency.periods.${index}.residencyType`);
              const workedInState = watch(`state_residency.periods.${index}.workedInState`);
              const isPrimary = watch(`state_residency.periods.${index}.isPrimary`);

              return (
                <div
                  key={field.id}
                  className="p-5 border border-border rounded-2xl bg-card space-y-4 shadow-sm relative transition-all hover:shadow-md"
                >
                  <div className="flex justify-between items-center border-b border-border pb-3">
                    <div className="flex items-center gap-2 text-primary font-semibold">
                      <MapPin className="h-4 w-4" />
                      <span>Period #{index + 1} {isPrimary ? '(Primary State)' : ''}</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => remove(index)}
                      className="text-destructive hover:text-destructive hover:bg-destructive/10 rounded-full h-8 w-8 p-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">State Code</label>
                      <select
                        {...register(`state_residency.periods.${index}.stateCode` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {US_STATES.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Residency Type</label>
                      <select
                        {...register(`state_residency.periods.${index}.residencyType` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        <option value="resident">Resident</option>
                        <option value="part_year_resident">Part-Year Resident</option>
                        <option value="nonresident">Non-Resident</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Start Date</label>
                      <input
                        type="date"
                        {...register(`state_residency.periods.${index}.startDate` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">End Date (Optional)</label>
                      <input
                        type="date"
                        {...register(`state_residency.periods.${index}.endDate` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  {residencyType === 'part_year_resident' && (
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-muted-foreground">Allocation Percent (0.00 - 1.00)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="1"
                          {...register(`state_residency.periods.${index}.allocationPercent` as const, { valueAsNumber: true })}
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                    </div>
                  )}

                  {workedInState && (
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Income Earned in State (Dollars - Optional)</label>
                      <input
                        type="number"
                        placeholder="e.g. 15000"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`state_residency.periods.${index}.incomeEarnedInStateCents`, isNaN(val) ? null : Math.round(val * 100));
                        }}
                        defaultValue={watch(`state_residency.periods.${index}.incomeEarnedInStateCents`) ? watch(`state_residency.periods.${index}.incomeEarnedInStateCents`)! / 100 : ''}
                      />
                    </div>
                  )}

                  {/* Residence flags */}
                  <div className="grid grid-cols-2 gap-3 pt-2 bg-muted/30 p-3 rounded-xl border border-border">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        {...register(`state_residency.periods.${index}.isPrimary` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">Primary Residence</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        {...register(`state_residency.periods.${index}.isDomicile` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">Legal Domicile</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer col-span-2">
                      <input
                        type="checkbox"
                        {...register(`state_residency.periods.${index}.workedInState` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">I performed work or earned income in this state</span>
                    </label>
                  </div>
                </div>
              );
            })}

            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={handleAddPeriod}
                className="w-full sm:w-auto rounded-full py-4 border-dashed border-2 hover:bg-muted"
              >
                <Plus className="h-4 w-4 mr-1" /> Add State Residency Period
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
