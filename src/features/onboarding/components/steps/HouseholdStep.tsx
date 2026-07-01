'use client';

import { useFormContext, useFieldArray } from 'react-hook-form';
import { Users, Plus, Trash2, UserPlus, Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OnboardingFormRawData } from '../../schemas';

const RELATIONSHIPS = [
  { value: 'spouse', label: 'Spouse' },
  { value: 'son', label: 'Son' },
  { value: 'daughter', label: 'Daughter' },
  { value: 'stepson', label: 'Stepson' },
  { value: 'stepdaughter', label: 'Stepdaughter' },
  { value: 'foster_child', label: 'Foster Child' },
  { value: 'sibling', label: 'Sibling (Brother/Sister)' },
  { value: 'parent', label: 'Parent (Father/Mother)' },
  { value: 'grandparent', label: 'Grandparent' },
  { value: 'grandchild', label: 'Grandchild' },
  { value: 'niece', label: 'Niece' },
  { value: 'nephew', label: 'Nephew' },
  { value: 'uncle', label: 'Uncle' },
  { value: 'aunt', label: 'Aunt' },
  { value: 'other_relative', label: 'Other Relative' },
];

export function HouseholdStep() {
  const {
    control,
    register,
    watch,
  } = useFormContext<OnboardingFormRawData>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'household.members',
  });

  const members = watch('household.members') || [];

  const handleAddMember = () => {
    append({
      relationship: 'son',
      firstName: '',
      middleName: null,
      lastName: '',
      suffix: null,
      dateOfBirth: '',
      ssnLast4: '',
      isDependent: true,
      isQualifyingChild: true,
      isQualifyingRelative: false,
      isDisabled: false,
      isBlind: false,
      isStudent: false,
      monthsLivedInHome: 12,
      grossIncomeCents: 0,
      livesWithTaxpayer: true,
      citizenship: 'us_citizen',
      sortOrder: members.length,
      metadata: {},
    } as Parameters<typeof append>[0]);
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <Users className="h-6 w-6 text-primary" /> Household & Dependents
        </h2>
        <p className="text-muted-foreground mt-2">
          Add members of your household (spouse, children, relatives) to apply dependent credits, child tax credits, or filing status benefits.
        </p>
      </div>

      <div className="space-y-6">
        {fields.length === 0 ? (
          <div className="text-center py-10 border-2 border-dashed border-border rounded-3xl p-6 bg-card">
            <UserPlus className="h-10 w-10 text-muted-foreground/60 mx-auto mb-3" />
            <h3 className="font-semibold text-lg text-foreground">No household members added</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-xs mx-auto">
              If you have a spouse, children, or dependents living with you, add them here.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={handleAddMember}
              className="mt-4 rounded-full border-primary text-primary hover:bg-primary/5"
            >
              <Plus className="h-4 w-4 mr-1" /> Add Member
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {fields.map((field, index) => {
              const relationship = watch(`household.members.${index}.relationship`);
              return (
                <div
                  key={field.id}
                  className="p-5 border border-border rounded-2xl bg-card space-y-4 shadow-sm relative transition-all hover:shadow-md"
                >
                  <div className="flex justify-between items-center border-b border-border pb-3">
                    <div className="flex items-center gap-2 text-primary font-semibold">
                      <Heart className="h-4 w-4" />
                      <span>Member #{index + 1} ({relationship ? RELATIONSHIPS.find(r => r.value === relationship)?.label : 'Dependent'})</span>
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
                      <label className="text-xs font-semibold text-muted-foreground">First Name</label>
                      <input
                        type="text"
                        {...register(`household.members.${index}.firstName` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        placeholder="First Name"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Last Name</label>
                      <input
                        type="text"
                        {...register(`household.members.${index}.lastName` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        placeholder="Last Name"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-1 col-span-2">
                      <label className="text-xs font-semibold text-muted-foreground">Relationship</label>
                      <select
                        {...register(`household.members.${index}.relationship` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {RELATIONSHIPS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">SSN (Last 4)</label>
                      <input
                        type="text"
                        maxLength={4}
                        {...register(`household.members.${index}.ssnLast4` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary text-center tracking-wider"
                        placeholder="e.g. 5678"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Date of Birth</label>
                      <input
                        type="date"
                        {...register(`household.members.${index}.dateOfBirth` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Months in Home (0-12)</label>
                      <input
                        type="number"
                        min={0}
                        max={12}
                        {...register(`household.members.${index}.monthsLivedInHome` as const, { valueAsNumber: true })}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  {/* Dependent Flags */}
                  <div className="grid grid-cols-2 gap-3 pt-2 bg-muted/30 p-3 rounded-xl border border-border">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        {...register(`household.members.${index}.isDependent` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">Is Dependent</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        {...register(`household.members.${index}.isStudent` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">Full-time Student</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        {...register(`household.members.${index}.isDisabled` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">Disabled</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        {...register(`household.members.${index}.isBlind` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">Blind</span>
                    </label>
                  </div>
                </div>
              );
            })}

            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={handleAddMember}
                className="w-full sm:w-auto rounded-full py-4 border-dashed border-2 hover:bg-muted"
              >
                <Plus className="h-4 w-4 mr-1" /> Add Another Household Member
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
