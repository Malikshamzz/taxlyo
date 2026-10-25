import { redirect } from 'next/navigation';
import { Landmark, Pencil, Plus, Trash2 } from 'lucide-react';
import { DashboardShell, PageHeader } from '@/features/dashboard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createClient } from '@/services/supabase/server';
import { loadFullProfile } from '@/services/profile/profile.service';
import {
  addAsset,
  addInvestmentAccount,
  deleteAsset,
  deleteInvestmentAccount,
  updateAsset,
  updateInvestmentAccount,
} from '@/features/assets';
import { formatCurrency } from '@/features/dashboard/utils/format';
import type { AssetRecord, InvestmentAccount } from '@/types/profile.types';
import { DashboardTaxYearAlert, DashboardTaxYearSelector } from '@/features/dashboard/components/dashboard-tax-year-selector';
import { resolveDashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';

export const metadata = {
  title: 'Assets & Investments | Taxlyo',
  description: 'Maintain assets and investment accounts used for tax planning.',
};

const ASSET_TYPES = [
  ['primary_home', 'Primary home'], ['second_home', 'Second home'], ['rental_property', 'Rental property'],
  ['vehicle', 'Vehicle'], ['equipment', 'Equipment'], ['land', 'Land'], ['other', 'Other asset'],
] as const;
const INVESTMENT_TYPES = [
  ['brokerage', 'Brokerage'], ['traditional_ira', 'Traditional IRA'], ['roth_ira', 'Roth IRA'], ['employer_401k', 'Employer 401(k)'],
  ['solo_401k', 'Solo 401(k)'], ['hsa', 'Health savings account'], ['crypto_wallet', 'Crypto wallet'], ['crypto_exchange', 'Crypto exchange'], ['other', 'Other account'],
] as const;

function dollars(cents: number | null | undefined) {
  return cents == null ? '' : (cents / 100).toFixed(2);
}

export default async function AssetsPage({ searchParams }: {
  readonly searchParams: Promise<{ readonly taxYear?: string | string[] }>;
}) {
  const selection = resolveDashboardTaxYear((await searchParams).taxYear);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/auth/login');

  if (selection.status === 'invalid') {
    return (
      <DashboardShell>
        <PageHeader eyebrow="Assets & Investments" title="Keep your property and accounts current" description="Maintain tax-year-specific property and account facts." />
        <DashboardTaxYearSelector selectedTaxYear={null} basePath="/assets" />
        <DashboardTaxYearAlert message={selection.message} />
      </DashboardShell>
    );
  }

  const taxYear = selection.taxYear;
  const profile = await loadFullProfile(supabase, user.id, taxYear);
  const assetValue = profile.assets.assets.reduce((total, asset) => total + (asset.currentValueCents ?? 0), 0);
  const investmentValue = profile.investments.accounts.reduce((total, account) => total + (account.balanceCents ?? 0), 0);

  async function handleAssetAdd(formData: FormData) {
    'use server';
    await addAsset(formData);
  }
  async function handleAssetUpdate(formData: FormData) {
    'use server';
    await updateAsset(formData);
  }
  async function handleAssetDelete(formData: FormData) {
    'use server';
    await deleteAsset(formData);
  }
  async function handleInvestmentAdd(formData: FormData) {
    'use server';
    await addInvestmentAccount(formData);
  }
  async function handleInvestmentUpdate(formData: FormData) {
    'use server';
    await updateInvestmentAccount(formData);
  }
  async function handleInvestmentDelete(formData: FormData) {
    'use server';
    await deleteInvestmentAccount(formData);
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Assets & Investments"
        title="Keep your property and accounts current"
        description="These records are editable year-round and are kept separately from planning scenarios."
      />
      <DashboardTaxYearSelector selectedTaxYear={taxYear} basePath="/assets" />

      <div className="grid gap-6 md:grid-cols-3">
        <Metric label="Asset value" value={formatCurrency(assetValue / 100)} detail={`${profile.assets.assets.length} recorded asset${profile.assets.assets.length === 1 ? '' : 's'}`} />
        <Metric label="Investment balance" value={formatCurrency(investmentValue / 100)} detail={`${profile.investments.accounts.length} account${profile.investments.accounts.length === 1 ? '' : 's'}`} />
        <div className="rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
          <div className="flex items-start gap-3"><div className="rounded-lg bg-primary/10 p-2 text-primary"><Landmark className="h-5 w-5" /></div><div><h3 className="font-semibold">Tax-sensitive details</h3><p className="mt-1 text-sm text-muted-foreground">Cost basis, depreciation, contributions, and distributions support more accurate planning.</p></div></div>
        </div>
      </div>

      <section className="mt-8">
        <div className="mb-4 flex items-baseline justify-between"><div><h2 className="text-xl font-semibold">Assets</h2><p className="text-sm text-muted-foreground">Property, vehicles, equipment, land, and other owned assets.</p></div></div>
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
            {profile.assets.assets.length === 0 ? <EmptyState label="No assets recorded yet." /> : <div className="divide-y divide-border">
              {profile.assets.assets.map((asset) => (
                <div key={asset.id} className="p-6">
                  <RecordHeader title={asset.description} subtitle={asset.assetType.replaceAll('_', ' ')} value={asset.currentValueCents} onDelete={handleAssetDelete} id={asset.id} taxYear={taxYear} />
                  <details className="mt-4 rounded-lg border border-border bg-muted/20 p-4"><summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-primary"><Pencil className="h-4 w-4" /> Edit asset</summary><form action={handleAssetUpdate} className="mt-4 grid gap-4 md:grid-cols-2"><input type="hidden" name="id" value={asset.id} /><input type="hidden" name="tax_year" value={taxYear} /><AssetFields asset={asset} prefix={`asset-${asset.id}`} /><div className="md:col-span-2"><Button type="submit">Save asset</Button></div></form></details>
                </div>
              ))}
            </div>}
          </div>
          <div className="h-fit rounded-xl border bg-card p-6 shadow-sm"><h3 className="mb-4 text-lg font-semibold">Add an asset</h3><form action={handleAssetAdd} className="grid gap-4"><input type="hidden" name="tax_year" value={taxYear} /><AssetFields prefix="new-asset" /><Button type="submit" className="mt-2 w-full"><Plus className="mr-2 h-4 w-4" /> Add asset</Button></form></div>
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-4"><h2 className="text-xl font-semibold">Investment accounts</h2><p className="text-sm text-muted-foreground">Brokerage, retirement, HSA, and digital-asset accounts.</p></div>
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
            {profile.investments.accounts.length === 0 ? <EmptyState label="No investment accounts recorded yet." /> : <div className="divide-y divide-border">
              {profile.investments.accounts.map((account) => (
                <div key={account.id} className="p-6">
                  <RecordHeader title={account.accountNickname || account.institutionName || 'Investment account'} subtitle={`${account.accountType.replaceAll('_', ' ')}${account.accountLast4 ? ` · ••••${account.accountLast4}` : ''}`} value={account.balanceCents} onDelete={handleInvestmentDelete} id={account.id} taxYear={taxYear} />
                  <details className="mt-4 rounded-lg border border-border bg-muted/20 p-4"><summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-primary"><Pencil className="h-4 w-4" /> Edit account</summary><form action={handleInvestmentUpdate} className="mt-4 grid gap-4 md:grid-cols-2"><input type="hidden" name="id" value={account.id} /><input type="hidden" name="tax_year" value={taxYear} /><InvestmentFields account={account} prefix={`investment-${account.id}`} /><div className="md:col-span-2"><Button type="submit">Save account</Button></div></form></details>
                </div>
              ))}
            </div>}
          </div>
          <div className="h-fit rounded-xl border bg-card p-6 shadow-sm"><h3 className="mb-4 text-lg font-semibold">Add an account</h3><form action={handleInvestmentAdd} className="grid gap-4"><input type="hidden" name="tax_year" value={taxYear} /><InvestmentFields prefix="new-investment" /><Button type="submit" className="mt-2 w-full"><Plus className="mr-2 h-4 w-4" /> Add account</Button></form></div>
        </div>
      </section>
    </DashboardShell>
  );
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return <div className="rounded-xl border bg-card p-6 text-card-foreground shadow-sm"><span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</span><p className="mt-1 text-3xl font-bold text-primary">{value}</p><p className="mt-3 text-xs text-muted-foreground">{detail}</p></div>;
}

function EmptyState({ label }: { label: string }) {
  return <div className="p-8 text-center text-sm text-muted-foreground">{label}</div>;
}

function RecordHeader({ title, subtitle, value, onDelete, id, taxYear }: { title: string; subtitle: string; value: number | null; onDelete: (formData: FormData) => Promise<void>; id: string; taxYear: number }) {
  return <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="font-semibold capitalize">{title}</p><p className="mt-1 text-xs capitalize text-muted-foreground">{subtitle}</p></div><div className="flex items-center gap-3"><p className="text-lg font-bold">{value == null ? '—' : formatCurrency(value / 100)}</p><form action={onDelete}><input type="hidden" name="id" value={id} /><input type="hidden" name="tax_year" value={taxYear} /><Button type="submit" variant="ghost" size="icon" aria-label={`Delete ${title}`} className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" /></Button></form></div></div>;
}

function AssetFields({ asset, prefix }: { asset?: AssetRecord; prefix: string }) {
  return <>
    <Field label="Asset type" htmlFor={`${prefix}-type`}><select id={`${prefix}-type`} name="asset_type" defaultValue={asset?.assetType ?? 'other'} required className="field-select">{ASSET_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
    <Field label="Description" htmlFor={`${prefix}-description`}><Input id={`${prefix}-description`} name="description" maxLength={300} defaultValue={asset?.description ?? ''} required placeholder="e.g., 2023 work vehicle" /></Field>
    <Field label="Acquisition date" htmlFor={`${prefix}-date`}><Input id={`${prefix}-date`} name="acquisition_date" type="date" defaultValue={asset?.acquisitionDate ?? ''} /></Field>
    <Field label="Acquisition cost ($)" htmlFor={`${prefix}-cost`}><Input id={`${prefix}-cost`} name="acquisition_cost" type="number" min="0" step="0.01" defaultValue={dollars(asset?.acquisitionCostCents)} /></Field>
    <Field label="Current value ($)" htmlFor={`${prefix}-value`}><Input id={`${prefix}-value`} name="current_value" type="number" min="0" step="0.01" defaultValue={dollars(asset?.currentValueCents)} /></Field>
    <Field label="Business use (%)" htmlFor={`${prefix}-business-use`}><Input id={`${prefix}-business-use`} name="business_use_percentage" type="number" min="0" max="100" step="0.01" defaultValue={asset?.businessUsePercentage ?? ''} /></Field>
    <Field label="Address line 1" htmlFor={`${prefix}-address1`}><Input id={`${prefix}-address1`} name="address_line1" defaultValue={asset?.addressLine1 ?? ''} /></Field>
    <Field label="Address line 2" htmlFor={`${prefix}-address2`}><Input id={`${prefix}-address2`} name="address_line2" defaultValue={asset?.addressLine2 ?? ''} /></Field>
    <Field label="City" htmlFor={`${prefix}-city`}><Input id={`${prefix}-city`} name="city" defaultValue={asset?.city ?? ''} /></Field>
    <Field label="State" htmlFor={`${prefix}-state`}><Input id={`${prefix}-state`} name="state_code" maxLength={2} defaultValue={asset?.stateCode ?? ''} className="uppercase" placeholder="CA" /></Field>
    <Field label="ZIP code" htmlFor={`${prefix}-zip`}><Input id={`${prefix}-zip`} name="zip_code" defaultValue={asset?.zipCode ?? ''} /></Field>
    <Field label="Vehicle year" htmlFor={`${prefix}-year`}><Input id={`${prefix}-year`} name="vehicle_year" type="number" min="1900" max="2100" defaultValue={asset?.vehicleYear ?? ''} /></Field>
    <Field label="Vehicle make" htmlFor={`${prefix}-make`}><Input id={`${prefix}-make`} name="vehicle_make" defaultValue={asset?.vehicleMake ?? ''} /></Field>
    <Field label="Vehicle model" htmlFor={`${prefix}-model`}><Input id={`${prefix}-model`} name="vehicle_model" defaultValue={asset?.vehicleModel ?? ''} /></Field>
    <Field label="Total miles" htmlFor={`${prefix}-total-miles`}><Input id={`${prefix}-total-miles`} name="total_miles_driven" type="number" min="0" defaultValue={asset?.totalMilesDriven ?? ''} /></Field>
    <Field label="Business miles" htmlFor={`${prefix}-business-miles`}><Input id={`${prefix}-business-miles`} name="business_miles_driven" type="number" min="0" defaultValue={asset?.businessMilesDriven ?? ''} /></Field>
    <div className="flex items-center gap-2 md:col-span-2"><input id={`${prefix}-depreciable`} name="is_depreciable" type="checkbox" defaultChecked={asset?.isDepreciable ?? false} className="size-4 rounded border-input" /><Label htmlFor={`${prefix}-depreciable`} className="font-normal">This asset is depreciable</Label></div>
    <Field label="Depreciation method" htmlFor={`${prefix}-method`}><select id={`${prefix}-method`} name="depreciation_method" defaultValue={asset?.depreciationMethod ?? 'macrs'} className="field-select"><option value="macrs">MACRS</option><option value="straight_line">Straight line</option><option value="section_179">Section 179</option><option value="bonus">Bonus depreciation</option><option value="none">None</option></select></Field>
    <Field label="Useful life (years)" htmlFor={`${prefix}-life`}><Input id={`${prefix}-life`} name="useful_life_years" type="number" min="1" defaultValue={asset?.usefulLifeYears ?? ''} /></Field>
    <Field label="Accumulated depreciation ($)" htmlFor={`${prefix}-depreciation`}><Input id={`${prefix}-depreciation`} name="accumulated_depreciation" type="number" min="0" step="0.01" defaultValue={dollars(asset?.accumulatedDepreciationCents)} /></Field>
  </>;
}

function InvestmentFields({ account, prefix }: { account?: InvestmentAccount; prefix: string }) {
  return <>
    <Field label="Account type" htmlFor={`${prefix}-type`}><select id={`${prefix}-type`} name="account_type" defaultValue={account?.accountType ?? 'brokerage'} required className="field-select">{INVESTMENT_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
    <Field label="Institution" htmlFor={`${prefix}-institution`}><Input id={`${prefix}-institution`} name="institution_name" maxLength={180} defaultValue={account?.institutionName ?? ''} placeholder="Fidelity" /></Field>
    <Field label="Account nickname" htmlFor={`${prefix}-nickname`}><Input id={`${prefix}-nickname`} name="account_nickname" maxLength={120} defaultValue={account?.accountNickname ?? ''} /></Field>
    <Field label="Last 4 digits" htmlFor={`${prefix}-last4`}><Input id={`${prefix}-last4`} name="account_last4" inputMode="numeric" maxLength={4} defaultValue={account?.accountLast4 ?? ''} /></Field>
    <Field label="Balance ($)" htmlFor={`${prefix}-balance`}><Input id={`${prefix}-balance`} name="balance" type="number" min="0" step="0.01" defaultValue={dollars(account?.balanceCents)} /></Field>
    <Field label="Cost basis ($)" htmlFor={`${prefix}-basis`}><Input id={`${prefix}-basis`} name="cost_basis" type="number" min="0" step="0.01" defaultValue={dollars(account?.costBasisCents)} /></Field>
    <Field label="Annual contribution ($)" htmlFor={`${prefix}-contribution`}><Input id={`${prefix}-contribution`} name="annual_contribution" type="number" min="0" step="0.01" defaultValue={dollars(account?.annualContributionCents)} /></Field>
    <Field label="Employer match ($)" htmlFor={`${prefix}-match`}><Input id={`${prefix}-match`} name="employer_match" type="number" min="0" step="0.01" defaultValue={dollars(account?.employerMatchCents)} /></Field>
    <Field label="Catch-up contribution ($)" htmlFor={`${prefix}-catchup`}><Input id={`${prefix}-catchup`} name="catch_up_contribution" type="number" min="0" step="0.01" defaultValue={dollars(account?.catchUpContributionCents)} /></Field>
    <Field label="Contribution type" htmlFor={`${prefix}-contribution-type`}><select id={`${prefix}-contribution-type`} name="contribution_type" defaultValue={account?.contributionType ?? ''} className="field-select"><option value="">Not specified</option><option value="employee">Employee</option><option value="employer">Employer</option><option value="owner">Owner</option><option value="rollover">Rollover</option><option value="other">Other</option></select></Field>
    <Field label="Distributions ($)" htmlFor={`${prefix}-distribution`}><Input id={`${prefix}-distribution`} name="distribution_amount" type="number" min="0" step="0.01" defaultValue={dollars(account?.distributionAmountCents)} /></Field>
    <Field label="Realized gains ($)" htmlFor={`${prefix}-gains`}><Input id={`${prefix}-gains`} name="realized_gains" type="number" min="0" step="0.01" defaultValue={dollars(account?.realizedGainsCents)} /></Field>
    <Field label="Realized losses ($)" htmlFor={`${prefix}-losses`}><Input id={`${prefix}-losses`} name="realized_losses" type="number" min="0" step="0.01" defaultValue={dollars(account?.realizedLossesCents)} /></Field>
    <div className="flex flex-wrap gap-x-5 gap-y-2 md:col-span-2"><Check label="Early distribution" name="is_early_distribution" prefix={prefix} checked={account?.isEarlyDistribution ?? false} /><Check label="Roth conversion" name="is_roth_conversion" prefix={prefix} checked={account?.isRothConversion ?? false} /><Check label="Wash sales" name="has_wash_sales" prefix={prefix} checked={account?.hasWashSales ?? false} /></div>
  </>;
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={htmlFor}>{label}</Label>{children}</div>;
}

function Check({ label, name, prefix, checked }: { label: string; name: string; prefix: string; checked: boolean }) {
  const id = `${prefix}-${name}`;
  return <div className="flex items-center gap-2"><input id={id} name={name} type="checkbox" defaultChecked={checked} className="size-4 rounded border-input" /><Label htmlFor={id} className="font-normal">{label}</Label></div>;
}
