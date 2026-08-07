'use client';

import { useFormContext, useFieldArray, useWatch } from 'react-hook-form';
import { Landmark, Plus, Trash2, Home, Car, BarChart3, HelpCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OnboardingFormRawData } from '../../schemas';
import {
  getAssetFieldVariant,
  getFieldsToClearForAssetType,
} from '../../asset-variants';

const ASSET_TYPES = [
  { value: 'primary_home', label: 'Primary Home' },
  { value: 'second_home', label: 'Second Home' },
  { value: 'rental_property', label: 'Rental Property' },
  { value: 'vehicle', label: 'Vehicle (Car/Truck)' },
  { value: 'equipment', label: 'Equipment / Machinery' },
  { value: 'land', label: 'Land' },
  { value: 'other', label: 'Other Asset' },
];

const ACCOUNT_TYPES = [
  { value: 'brokerage', label: 'Taxable Brokerage' },
  { value: 'crypto_wallet', label: 'Crypto Wallet / Exchange' },
  { value: 'traditional_ira', label: 'Traditional IRA' },
  { value: 'roth_ira', label: 'Roth IRA' },
  { value: 'sep_ira', label: 'SEP IRA' },
  { value: 'solo_401k', label: 'Solo 401(k)' },
  { value: 'employer_401k', label: 'Employer 401(k)' },
  { value: 'simple_ira', label: 'SIMPLE IRA' },
  { value: 'hsa', label: 'Health Savings Account (HSA)' },
  { value: 'other', label: 'Other Account' },
];

export function AssetsInvestmentsStep() {
  const {
    control,
    register,
    watch,
    setValue,
  } = useFormContext<OnboardingFormRawData>();

  // Assets Field Array
  const {
    fields: assetFields,
    append: appendAsset,
    remove: removeAsset,
  } = useFieldArray({
    control,
    name: 'assets.assets',
  });

  // Investments Field Array
  const {
    fields: accountFields,
    append: appendAccount,
    remove: removeAccount,
  } = useFieldArray({
    control,
    name: 'investments.accounts',
  });

  const assets = watch('assets.assets') || [];
  const accounts = watch('investments.accounts') || [];

  const handleAddAsset = () => {
    appendAsset({
      assetType: 'vehicle',
      description: '',
      acquisitionDate: '2026-01-01',
      acquisitionCostCents: 0,
      currentValueCents: 0,
      addressLine1: null,
      addressLine2: null,
      city: null,
      stateCode: null,
      zipCode: null,
      vehicleYear: null,
      vehicleMake: null,
      vehicleModel: null,
      businessUsePercentage: 0,
      totalMilesDriven: null,
      businessMilesDriven: null,
      isDepreciable: false,
      depreciationMethod: 'none',
      usefulLifeYears: null,
      accumulatedDepreciationCents: 0,
      sortOrder: assets.length,
      metadata: {},
    } as Parameters<typeof appendAsset>[0]);
  };

  const handleAddAccount = () => {
    appendAccount({
      accountType: 'traditional_ira',
      institutionName: '',
      accountNickname: '',
      accountLast4: '',
      balanceCents: 0,
      costBasisCents: 0,
      annualContributionCents: 0,
      employerMatchCents: 0,
      catchUpContributionCents: 0,
      contributionType: 'employee',
      distributionAmountCents: 0,
      isEarlyDistribution: false,
      isRothConversion: false,
      realizedGainsCents: 0,
      realizedLossesCents: 0,
      hasWashSales: false,
      currency: 'USD',
      sortOrder: accounts.length,
      metadata: {},
    } as Parameters<typeof appendAccount>[0]);
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto space-y-10">
      {/* Step Info Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <Landmark className="h-6 w-6 text-primary" /> Assets & Investments
        </h2>
        <p className="text-muted-foreground mt-2">
          Provide information about physical assets (like vehicles or home offices) and investment accounts. This lets us calculate tax deductions, contribution limits, and wealth projections.
        </p>
      </div>

      {/* 1. PHYSICAL ASSETS SECTION */}
      <div className="space-y-4">
        <div className="flex justify-between items-center border-b border-border pb-2">
          <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Home className="h-5 w-5 text-primary" /> Physical Assets
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddAsset}
            className="rounded-full border-primary text-primary hover:bg-primary/5"
          >
            <Plus className="h-4 w-4 mr-1" /> Add Asset
          </Button>
        </div>

        {assetFields.length === 0 ? (
          <div className="text-center py-6 border border-dashed border-border rounded-2xl bg-card">
            <p className="text-sm text-muted-foreground">No physical assets added yet.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {assetFields.map((field, index) => {
              const assetType = watch(`assets.assets.${index}.assetType`);

              return (
                <div
                  key={field.id}
                  className="p-5 border border-border rounded-2xl bg-card space-y-4 shadow-sm relative"
                >
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <span className="font-semibold text-sm text-primary">Asset #{index + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeAsset(index)}
                      className="text-destructive hover:text-destructive hover:bg-destructive/10 rounded-full h-8 w-8 p-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Asset Type</label>
                      <select
                        {...register(`assets.assets.${index}.assetType` as const, {
                          onChange: (event) => {
                            const nextType = String(event.target.value);
                            getFieldsToClearForAssetType(nextType).forEach((fieldName) => {
                              const fieldPath = `assets.assets.${index}.${fieldName}` as never;
                              setValue(fieldPath, null as never, {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                            });

                            if (getAssetFieldVariant(nextType) !== 'equipment') {
                              setValue(`assets.assets.${index}.isDepreciable` as never, false as never, {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                            }
                          },
                        })}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {ASSET_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Description</label>
                      <input
                        type="text"
                        {...register(`assets.assets.${index}.description` as const)}
                        placeholder="e.g. Work Laptop, Business Truck"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Acquisition Date</label>
                      <input
                        type="date"
                        {...register(`assets.assets.${index}.acquisitionDate` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Cost (USD)</label>
                      <input
                        type="number"
                        placeholder="Cost"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`assets.assets.${index}.acquisitionCostCents`, isNaN(val) ? null : Math.round(val * 100));
                        }}
                        defaultValue={watch(`assets.assets.${index}.acquisitionCostCents`) ? watch(`assets.assets.${index}.acquisitionCostCents`)! / 100 : ''}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Current Value (USD)</label>
                      <input
                        type="number"
                        placeholder="Value"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`assets.assets.${index}.currentValueCents`, isNaN(val) ? null : Math.round(val * 100));
                        }}
                        defaultValue={watch(`assets.assets.${index}.currentValueCents`) ? watch(`assets.assets.${index}.currentValueCents`)! / 100 : ''}
                      />
                    </div>
                  </div>

                  {/* Vehicle Details */}
                  {assetType === 'vehicle' && (
                    <div className="border border-border/80 p-4 rounded-xl space-y-4 bg-muted/20">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                        <Car className="h-4 w-4 text-primary" /> Vehicle Mile Tracking & Details
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Year</label>
                          <input
                            type="number"
                            placeholder="2022"
                            {...register(`assets.assets.${index}.vehicleYear` as const, { valueAsNumber: true })}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Make</label>
                          <input
                            type="text"
                            placeholder="Tesla"
                            {...register(`assets.assets.${index}.vehicleMake` as const)}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Model</label>
                          <input
                            type="text"
                            placeholder="Model Y"
                            {...register(`assets.assets.${index}.vehicleModel` as const)}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Business Use %</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            placeholder="75%"
                            {...register(`assets.assets.${index}.businessUsePercentage` as const, { valueAsNumber: true })}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Total Miles</label>
                          <input
                            type="number"
                            placeholder="12000"
                            {...register(`assets.assets.${index}.totalMilesDriven` as const, { valueAsNumber: true })}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Business Miles</label>
                          <input
                            type="number"
                            placeholder="9000"
                            {...register(`assets.assets.${index}.businessMilesDriven` as const, { valueAsNumber: true })}
                            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <PropertyAssetFields index={index} />
                  <EquipmentAssetFields index={index} />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. INVESTMENT ACCOUNTS SECTION */}
      <div className="space-y-4">
        <div className="flex justify-between items-center border-b border-border pb-2">
          <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" /> Investment Accounts
          </h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleAddAccount}
            className="rounded-full border-primary text-primary hover:bg-primary/5"
          >
            <Plus className="h-4 w-4 mr-1" /> Add Account
          </Button>
        </div>

        {accountFields.length === 0 ? (
          <div className="text-center py-6 border border-dashed border-border rounded-2xl bg-card">
            <p className="text-sm text-muted-foreground">No investment accounts added yet.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {accountFields.map((field, index) => {
              return (
                <div
                  key={field.id}
                  className="p-5 border border-border rounded-2xl bg-card space-y-4 shadow-sm relative"
                >
                  <div className="flex justify-between items-center border-b border-border pb-2">
                    <span className="font-semibold text-sm text-primary">Account #{index + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeAccount(index)}
                      className="text-destructive hover:text-destructive hover:bg-destructive/10 rounded-full h-8 w-8 p-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Account Type</label>
                      <select
                        {...register(`investments.accounts.${index}.accountType` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {ACCOUNT_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Institution Name</label>
                      <input
                        type="text"
                        {...register(`investments.accounts.${index}.institutionName` as const)}
                        placeholder="e.g. Fidelity, Vanguard"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Last 4 Digits</label>
                      <input
                        type="text"
                        maxLength={4}
                        placeholder="1234"
                        {...register(`investments.accounts.${index}.accountLast4` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary text-center tracking-widest"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Balance (USD)</label>
                      <input
                        type="number"
                        placeholder="Balance"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`investments.accounts.${index}.balanceCents`, isNaN(val) ? null : Math.round(val * 100));
                        }}
                        defaultValue={watch(`investments.accounts.${index}.balanceCents`) ? watch(`investments.accounts.${index}.balanceCents`)! / 100 : ''}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Annual Contribution</label>
                      <input
                        type="number"
                        placeholder="e.g. 6000"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`investments.accounts.${index}.annualContributionCents`, isNaN(val) ? 0 : Math.round(val * 100));
                        }}
                        defaultValue={watch(`investments.accounts.${index}.annualContributionCents`) ? (watch(`investments.accounts.${index}.annualContributionCents`) ?? 0) / 100 : ''}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Employer Match (Annual)</label>
                      <input
                        type="number"
                        placeholder="Employer Match"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`investments.accounts.${index}.employerMatchCents`, isNaN(val) ? 0 : Math.round(val * 100));
                        }}
                        defaultValue={watch(`investments.accounts.${index}.employerMatchCents`) ? (watch(`investments.accounts.${index}.employerMatchCents`) ?? 0) / 100 : ''}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="p-4 bg-primary/5 rounded-2xl border border-primary/10 flex items-start gap-2">
        <HelpCircle className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground">
          Entering accurate contribution amounts helps us automatically apply tax limits (like HSA limits or IRA deduction caps) based on your income brackets.
        </p>
      </div>
    </div>
  );
}

function PropertyAssetFields({ index }: { index: number }) {
  const { control, register } = useFormContext<OnboardingFormRawData>();
  const assetType = useWatch({
    control,
    name: `assets.assets.${index}.assetType` as const,
  });

  if (getAssetFieldVariant(assetType) !== 'property') return null;

  return (
    <div className="space-y-4 rounded-xl border border-border/80 bg-muted/20 p-4">
      <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
        <Home className="size-4 text-primary" /> Property location details
      </div>
      <p className="text-xs text-muted-foreground">
        Property-specific fields are shown only for homes, rental property, and land.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Street address</label>
          <input
            type="text"
            {...register(`assets.assets.${index}.addressLine1` as const)}
            placeholder="123 Main Street"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Address line 2</label>
          <input
            type="text"
            {...register(`assets.assets.${index}.addressLine2` as const)}
            placeholder="Unit, suite, or parcel detail (optional)"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold uppercase text-muted-foreground">City</label>
          <input
            type="text"
            {...register(`assets.assets.${index}.city` as const)}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold uppercase text-muted-foreground">State</label>
          <input
            type="text"
            maxLength={2}
            {...register(`assets.assets.${index}.stateCode` as const)}
            placeholder="CA"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[10px] font-semibold uppercase text-muted-foreground">ZIP code</label>
          <input
            type="text"
            inputMode="numeric"
            {...register(`assets.assets.${index}.zipCode` as const)}
            placeholder="90210"
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>
    </div>
  );
}

function EquipmentAssetFields({ index }: { index: number }) {
  const { control, register, setValue } = useFormContext<OnboardingFormRawData>();
  const assetType = useWatch({
    control,
    name: `assets.assets.${index}.assetType` as const,
  });
  const isDepreciable = useWatch({
    control,
    name: `assets.assets.${index}.isDepreciable` as const,
  });

  if (getAssetFieldVariant(assetType) !== 'equipment') return null;

  return (
    <div className="space-y-4 rounded-xl border border-border/80 bg-muted/20 p-4">
      <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
        <Landmark className="size-4 text-primary" /> Equipment and depreciation details
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="text-[10px] font-semibold uppercase text-muted-foreground">Business use %</label>
          <input
            type="number"
            min="0"
            max="100"
            {...register(`assets.assets.${index}.businessUsePercentage` as const, { valueAsNumber: true })}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-foreground">
          <input
            type="checkbox"
            {...register(`assets.assets.${index}.isDepreciable` as const)}
            className="size-4 rounded border-input"
          />
          This equipment is depreciable
        </label>
      </div>
      {isDepreciable && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-[10px] font-semibold uppercase text-muted-foreground">Method</label>
            <select
              {...register(`assets.assets.${index}.depreciationMethod` as const)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="none">Not selected</option>
              <option value="straight_line">Straight line</option>
              <option value="macrs">MACRS</option>
              <option value="section_179">Section 179</option>
              <option value="bonus">Bonus depreciation</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-semibold uppercase text-muted-foreground">Useful life (years)</label>
            <input
              type="number"
              min="1"
              {...register(`assets.assets.${index}.usefulLifeYears` as const, { valueAsNumber: true })}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-semibold uppercase text-muted-foreground">Accumulated depreciation ($)</label>
            <input
              type="number"
              min="0"
              onChange={(event) => {
                const value = Number.parseFloat(event.target.value);
                setValue(
                  `assets.assets.${index}.accumulatedDepreciationCents`,
                  Number.isFinite(value) ? Math.round(value * 100) : null,
                  { shouldDirty: true, shouldValidate: true },
                );
              }}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>
      )}
    </div>
  );
}
