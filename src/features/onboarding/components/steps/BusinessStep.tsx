'use client';

import { useFormContext, useFieldArray } from 'react-hook-form';
import { Briefcase, Plus, Trash2, Home, Settings, Landmark } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OnboardingFormRawData } from '../../schemas';

const ENTITY_TYPES = [
  { value: 'sole_proprietorship', label: 'Sole Proprietorship' },
  { value: 'llc', label: 'LLC (Limited Liability Company)' },
  { value: 's_corp', label: 'S Corporation' },
  { value: 'c_corp', label: 'C Corporation' },
  { value: 'partnership', label: 'Partnership' },
  { value: 'other', label: 'Other Structure' },
];

const TAX_CLASSIFICATIONS = [
  { value: 'sole_proprietorship', label: 'Sole Proprietor' },
  { value: 'disregarded_entity', label: 'Disregarded Entity (Single-Member LLC)' },
  { value: 'partnership', label: 'Partnership (Form 1065)' },
  { value: 's_corp', label: 'S-Corp (Form 1120-S)' },
  { value: 'c_corp', label: 'C-Corp (Form 1120)' },
  { value: 'other', label: 'Other' },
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

export function BusinessStep() {
  const {
    control,
    register,
    watch,
  } = useFormContext<OnboardingFormRawData>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'business.businesses',
  });

  const businesses = watch('business.businesses') || [];

  const handleAddBusiness = () => {
    append({
      businessEntityId: null,
      businessName: '',
      entityType: 'sole_proprietorship',
      taxClassification: 'sole_proprietorship',
      industry: '',
      occupation: '',
      naicsCode: null,
      businessActivity: '',
      isCreator: false,
      isAgency: false,
      isRealtor: false,
      isTrucker: false,
      isFarmer: false,
      isFisherman: false,
      isAirbnbHost: false,
      einLast4: null,
      stateOfFormation: 'CA',
      startDate: '2026-01-01',
      endDate: null,
      usesHomeOffice: false,
      homeOfficeSqft: null,
      homeTotalSqft: null,
      accountingMethod: 'cash',
      hasEmployees: false,
      has1099Contractors: false,
      sortOrder: businesses.length,
      metadata: {},
    } as Parameters<typeof append>[0]);
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <Briefcase className="h-6 w-6 text-primary" /> Business Profile
        </h2>
        <p className="text-muted-foreground mt-2">
          Tell us about your businesses. This determines which schedules (Schedule C/E/F, Form 1120-S) you need and opens specific self-employed deductions.
        </p>
      </div>

      <div className="space-y-6">
        {fields.length === 0 ? (
          <div className="text-center py-10 border-2 border-dashed border-border rounded-3xl p-6 bg-card">
            <Briefcase className="h-10 w-10 text-muted-foreground/60 mx-auto mb-3" />
            <h3 className="font-semibold text-lg text-foreground">No businesses added</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-xs mx-auto">
              You reported business or self-employment income. Please add details for your business entity.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={handleAddBusiness}
              className="mt-4 rounded-full border-primary text-primary hover:bg-primary/5"
            >
              <Plus className="h-4 w-4 mr-1" /> Add Business
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {fields.map((field, index) => {
              const usesHomeOffice = watch(`business.businesses.${index}.usesHomeOffice`);

              return (
                <div
                  key={field.id}
                  className="p-5 border border-border rounded-2xl bg-card space-y-4 shadow-sm relative transition-all hover:shadow-md"
                >
                  <div className="flex justify-between items-center border-b border-border pb-3">
                    <span className="font-semibold text-sm text-primary flex items-center gap-1.5">
                      <Briefcase className="h-4 w-4" /> Business #{index + 1}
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

                  {/* Basic fields */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Business / DBA Name</label>
                      <input
                        type="text"
                        {...register(`business.businesses.${index}.businessName` as const)}
                        placeholder="e.g. My Freelance DBA"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Industry / Occupation</label>
                      <input
                        type="text"
                        {...register(`business.businesses.${index}.industry` as const)}
                        placeholder="e.g. Software Development"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Entity Type</label>
                      <select
                        {...register(`business.businesses.${index}.entityType` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {ENTITY_TYPES.map((et) => (
                          <option key={et.value} value={et.value}>
                            {et.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Tax Classification</label>
                      <select
                        {...register(`business.businesses.${index}.taxClassification` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {TAX_CLASSIFICATIONS.map((tc) => (
                          <option key={tc.value} value={tc.value}>
                            {tc.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">State of Formation</label>
                      <select
                        {...register(`business.businesses.${index}.stateOfFormation` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {US_STATES.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1 col-span-2">
                      <label className="text-xs font-semibold text-muted-foreground">EIN Last 4 (Optional)</label>
                      <input
                        type="text"
                        maxLength={4}
                        placeholder="1234"
                        {...register(`business.businesses.${index}.einLast4` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary text-center tracking-widest"
                      />
                    </div>
                  </div>

                  {/* Home Office section */}
                  <div className="border border-border/80 p-4 rounded-xl space-y-3 bg-muted/20">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        {...register(`business.businesses.${index}.usesHomeOffice` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-semibold text-foreground flex items-center gap-1">
                        <Home className="h-4 w-4 text-primary" /> I use a home office for this business
                      </span>
                    </label>

                    {usesHomeOffice && (
                      <div className="grid grid-cols-2 gap-3 pl-6 pt-1">
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Office Square Footage</label>
                          <input
                            type="number"
                            placeholder="e.g. 150"
                            {...register(`business.businesses.${index}.homeOfficeSqft` as const, { valueAsNumber: true })}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Total Home Sq Footage</label>
                          <input
                            type="number"
                            placeholder="e.g. 1500"
                            {...register(`business.businesses.${index}.homeTotalSqft` as const, { valueAsNumber: true })}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Settings & Flags */}
                  <div className="border border-border/80 p-4 rounded-xl space-y-3 bg-muted/20">
                    <div className="flex items-center gap-1 text-xs font-bold text-foreground border-b border-border/60 pb-1">
                      <Settings className="h-4 w-4 text-primary" /> Business Settings
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="text-xs font-semibold text-muted-foreground">Accounting Method</label>
                        <select
                          {...register(`business.businesses.${index}.accountingMethod` as const)}
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        >
                          <option value="cash">Cash Method</option>
                          <option value="accrual">Accrual Method</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 pt-1">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          {...register(`business.businesses.${index}.hasEmployees` as const)}
                          className="h-4 w-4 rounded border-gray-300 text-primary"
                        />
                        <span className="text-xs text-muted-foreground">I run payroll / hire employees for this business</span>
                      </label>

                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          {...register(`business.businesses.${index}.has1099Contractors` as const)}
                          className="h-4 w-4 rounded border-gray-300 text-primary"
                        />
                        <span className="text-xs text-muted-foreground">I contracted 1099 freelancers or independent contractors</span>
                      </label>
                    </div>
                  </div>
                </div>
              );
            })}

            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={handleAddBusiness}
                className="w-full sm:w-auto rounded-full py-4 border-dashed border-2 hover:bg-muted"
              >
                <Plus className="h-4 w-4 mr-1" /> Add Another Business
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="p-4 bg-primary/5 rounded-2xl border border-primary/10 flex items-start gap-2">
        <Landmark className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground">
          Single-member LLCs are classified as disregarded entities for tax purposes, meaning business activity flows directly onto your Schedule C (Form 1040). Partnerships and Corporations require separate informational returns (Form 1065 / 1120-S).
        </p>
      </div>
    </div>
  );
}
