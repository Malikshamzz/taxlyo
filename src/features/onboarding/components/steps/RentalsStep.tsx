'use client';

import { useFormContext, useFieldArray } from 'react-hook-form';
import { Building2, Plus, Trash2, Home, ShieldCheck, DollarSign } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OnboardingFormRawData } from '../../schemas';

const PROPERTY_TYPES = [
  { value: 'residential', label: 'Residential (Single/Multi-family)' },
  { value: 'commercial', label: 'Commercial Building' },
  { value: 'vacation', label: 'Vacation Home' },
  { value: 'airbnb', label: 'Short-term Rental (Airbnb/VRBO)' },
  { value: 'other', label: 'Other Property' },
];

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

export function RentalsStep() {
  const {
    control,
    register,
    watch,
    setValue,
  } = useFormContext<OnboardingFormRawData>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'rentals.properties',
  });

  const properties = watch('rentals.properties') || [];

  const handleAddProperty = () => {
    append({
      id: crypto.randomUUID(),
      assetRecordId: null,
      propertyType: 'residential',
      addressLine1: '',
      addressLine2: null,
      city: '',
      stateCode: 'CA',
      zipCode: '',
      grossRentalIncomeCents: 0,
      mortgageInterestCents: 0,
      propertyTaxCents: 0,
      insuranceCents: 0,
      repairsMaintenanceCents: 0,
      hoaFeesCents: 0,
      managementFeesCents: 0,
      utilitiesCents: 0,
      otherExpensesCents: 0,
      acquisitionDate: '2026-01-01',
      acquisitionCostCents: null,
      landValueCents: null,
      depreciationStartDate: null,
      accumulatedDepreciationCents: 0,
      personalUseDays: 0,
      rentalDays: 365,
      isActive: true,
      sortOrder: properties.length,
      metadata: {},
    } as Parameters<typeof append>[0]);
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <Building2 className="h-6 w-6 text-primary" /> Rental Properties
        </h2>
        <p className="text-muted-foreground mt-2">
          Tell us about your rental properties. We use this to track passive income, calculate depreciation, and optimize expense write-offs (Schedule E).
        </p>
      </div>

      <div className="space-y-6">
        {fields.length === 0 ? (
          <div className="text-center py-10 border-2 border-dashed border-border rounded-3xl p-6 bg-card">
            <Building2 className="h-10 w-10 text-muted-foreground/60 mx-auto mb-3" />
            <h3 className="font-semibold text-lg text-foreground">No rental properties added</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-xs mx-auto">
              You reported rental income. Please add details for each property.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={handleAddProperty}
              className="mt-4 rounded-full border-primary text-primary hover:bg-primary/5"
            >
              <Plus className="h-4 w-4 mr-1" /> Add Rental Property
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {fields.map((field, index) => {
              return (
                <div
                  key={field.id}
                  className="p-5 border border-border rounded-2xl bg-card space-y-4 shadow-sm relative"
                >
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <span className="font-semibold text-sm text-primary flex items-center gap-1.5">
                      <Home className="h-4 w-4" /> Property #{index + 1}
                    </span>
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

                  {/* Property Details */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Property Type</label>
                      <select
                        {...register(`rentals.properties.${index}.propertyType` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {PROPERTY_TYPES.map((pt) => (
                          <option key={pt.value} value={pt.value}>
                            {pt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Street Address</label>
                      <input
                        type="text"
                        {...register(`rentals.properties.${index}.addressLine1` as const)}
                        placeholder="123 Main St"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">City</label>
                      <input
                        type="text"
                        {...register(`rentals.properties.${index}.city` as const)}
                        placeholder="Los Angeles"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">State</label>
                      <select
                        {...register(`rentals.properties.${index}.stateCode` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {US_STATES.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">ZIP Code</label>
                      <input
                        type="text"
                        {...register(`rentals.properties.${index}.zipCode` as const)}
                        placeholder="90001"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  {/* Financials section */}
                  <div className="border border-border/80 p-4 rounded-xl space-y-4 bg-muted/20">
                    <div className="flex items-center gap-1 text-xs font-bold text-foreground border-b border-border/60 pb-1">
                      <DollarSign className="h-4 w-4 text-primary" /> Rental Financials (Annual)
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase text-muted-foreground">Gross Rental Income</label>
                        <input
                          type="number"
                          placeholder="Gross Income"
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setValue(`rentals.properties.${index}.grossRentalIncomeCents`, isNaN(val) ? 0 : Math.round(val * 100));
                          }}
                          defaultValue={watch(`rentals.properties.${index}.grossRentalIncomeCents`) ? (watch(`rentals.properties.${index}.grossRentalIncomeCents`) ?? 0) / 100 : ''}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase text-muted-foreground">Mortgage Interest</label>
                        <input
                          type="number"
                          placeholder="Interest"
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setValue(`rentals.properties.${index}.mortgageInterestCents`, isNaN(val) ? 0 : Math.round(val * 100));
                          }}
                          defaultValue={watch(`rentals.properties.${index}.mortgageInterestCents`) ? (watch(`rentals.properties.${index}.mortgageInterestCents`) ?? 0) / 100 : ''}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase text-muted-foreground">Property Tax</label>
                        <input
                          type="number"
                          placeholder="Tax"
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setValue(`rentals.properties.${index}.propertyTaxCents`, isNaN(val) ? 0 : Math.round(val * 100));
                          }}
                          defaultValue={watch(`rentals.properties.${index}.propertyTaxCents`) ? (watch(`rentals.properties.${index}.propertyTaxCents`) ?? 0) / 100 : ''}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase text-muted-foreground">Insurance</label>
                        <input
                          type="number"
                          placeholder="Insurance"
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setValue(`rentals.properties.${index}.insuranceCents`, isNaN(val) ? 0 : Math.round(val * 100));
                          }}
                          defaultValue={watch(`rentals.properties.${index}.insuranceCents`) ? (watch(`rentals.properties.${index}.insuranceCents`) ?? 0) / 100 : ''}
                        />
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold uppercase text-muted-foreground">Repairs / Maint.</label>
                        <input
                          type="number"
                          placeholder="Repairs"
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setValue(`rentals.properties.${index}.repairsMaintenanceCents`, isNaN(val) ? 0 : Math.round(val * 100));
                          }}
                          defaultValue={watch(`rentals.properties.${index}.repairsMaintenanceCents`) ? (watch(`rentals.properties.${index}.repairsMaintenanceCents`) ?? 0) / 100 : ''}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Usage section */}
                  <div className="grid grid-cols-2 gap-4 pt-2">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Rental Days (in tax year)</label>
                      <input
                        type="number"
                        min="0"
                        max="366"
                        placeholder="365"
                        {...register(`rentals.properties.${index}.rentalDays` as const, { valueAsNumber: true })}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Personal Use Days (Optional)</label>
                      <input
                        type="number"
                        min="0"
                        max="366"
                        placeholder="0"
                        {...register(`rentals.properties.${index}.personalUseDays` as const, { valueAsNumber: true })}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={handleAddProperty}
                className="w-full sm:w-auto rounded-full py-4 border-dashed border-2 hover:bg-muted"
              >
                <Plus className="h-4 w-4 mr-1" /> Add Another Rental Property
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="p-4 bg-primary/5 rounded-2xl border border-primary/10 flex items-start gap-2">
        <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground">
          Passive loss limitation rules (PAL) depend heavily on your personal use days vs. rental days and your active participation status. Make sure these values match your tracking records.
        </p>
      </div>
    </div>
  );
}
