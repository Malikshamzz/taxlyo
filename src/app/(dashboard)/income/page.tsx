import { DashboardShell, PageHeader } from '@/features/dashboard';
import {
  INCOME_TYPE_LABELS,
  INCOME_TYPE_OPTIONS,
  addIncomeEntry,
  deleteIncomeEntry,
  getIncomeEntries,
  updateIncomeEntry,
} from '@/features/income';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatCurrency } from '@/features/dashboard/utils/format';
import { Phase2Form4137Workspace } from '@/features/dashboard/components/phase2-form4137-workspace';
import { Phase2Form8919Workspace } from '@/features/dashboard/components/phase2-form8919-workspace';
import { Phase2W2RecordWorkspace } from '@/features/dashboard/components/phase2-w2-record-workspace';
import { Phase2Schedule1AMagiWorkspace } from '@/features/dashboard/components/phase2-schedule1a-magi-workspace';
import { Phase2Schedule1ABusinessTipInventoryWorkspace } from '@/features/dashboard/components/phase2-schedule1a-business-tip-inventory-workspace';
import { Phase3ScheduleFReportedFactsWorkspace } from '@/features/dashboard/components/phase3-schedule-f-reported-facts-workspace';
import { Phase3FarmK1InventoryWorkspace } from '@/features/dashboard/components/phase3-farm-k1-inventory-workspace';
import { Phase3CrpPaymentTimingWorkspace } from '@/features/dashboard/components/phase3-crp-payment-timing-workspace';
import { Phase3ScheduleSEReportedFactsWorkspace } from '@/features/dashboard/components/phase3-schedule-se-reported-facts-workspace';
import { Phase3ScheduleSEOptionalMethodHistoryWorkspace } from '@/features/dashboard/components/phase3-schedule-se-optional-method-history-workspace';
import { Phase3Schedule1PartIReportedFactsWorkspace } from '@/features/dashboard/components/phase3-schedule1-part-i-reported-facts-workspace';
import { DashboardTaxYearAlert, DashboardTaxYearSelector } from '@/features/dashboard/components/dashboard-tax-year-selector';
import { resolveDashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';
import { Pencil, Plus, Receipt, Trash2 } from 'lucide-react';

export const metadata = {
  title: 'Income Sources | Taxlyo',
  description: 'Manage and categorize your income sources for tax planning.',
};

function dollars(cents: number | null | undefined) {
  return cents == null ? '' : (cents / 100).toFixed(2);
}

export default async function IncomePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ taxYear?: string | string[] }>;
}) {
  const query = await searchParams;
  const selection = resolveDashboardTaxYear(query.taxYear);
  if (selection.status === 'invalid') {
    return (
      <DashboardShell>
        <PageHeader eyebrow="Income Streams" title="Track and classify your income" description="Review tax-year-specific income sources and source-review workspaces." />
        <DashboardTaxYearSelector selectedTaxYear={null} basePath="/income" />
        <DashboardTaxYearAlert message={selection.message} />
      </DashboardShell>
    );
  }

  const taxYear = selection.taxYear;
  const entries = await getIncomeEntries(taxYear);
  const totalIncome = entries.reduce((sum, item) => sum + item.amountCents, 0);

  async function handleDelete(formData: FormData) {
    'use server';
    await deleteIncomeEntry(formData);
  }

  async function handleAdd(formData: FormData) {
    'use server';
    await addIncomeEntry(formData);
  }

  async function handleUpdate(formData: FormData) {
    'use server';
    await updateIncomeEntry(formData);
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Income Streams"
        title="Track and classify your income"
        description={`Review tax-year-specific income sources and source-review workspaces for ${taxYear}.`}
      />

      <DashboardTaxYearSelector selectedTaxYear={taxYear} basePath="/income" />

      <div className="grid gap-6 md:grid-cols-3">
        <div className="col-span-1 rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
          <div className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Gross income</span>
            <h3 className="mt-1 text-3xl font-bold text-primary">{formatCurrency(totalIncome / 100)}</h3>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">Across {entries.length} income source{entries.length === 1 ? '' : 's'} for tax year {taxYear}.</p>
        </div>

        <div className="col-span-2 flex items-start space-x-4 rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
          <div className="mt-1 rounded-lg bg-primary/10 p-2 text-primary"><Receipt className="h-5 w-5" /></div>
          <div>
            <h4 className="font-semibold">Accurate inputs, better planning</h4>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Keep gross pay, withholding, state, and recurring income current. Taxlyo uses this information when preparing planning scenarios.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="overflow-hidden rounded-xl border bg-card text-card-foreground shadow-sm">
          <div className="border-b border-border bg-muted/45 px-6 py-4"><h3 className="font-semibold">Income sources</h3></div>
          <div className="divide-y divide-border">
            {entries.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">No income sources yet. Add your first source to begin planning.</div>
            ) : entries.map((item) => (
              <div key={item.id} className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">{item.payerName || item.description || 'Income source'}</p>
                    <p className="text-xs text-muted-foreground">
                      {INCOME_TYPE_LABELS[item.incomeType]}{item.stateCode ? ` · ${item.stateCode}` : ''}{item.isRecurring ? ' · Recurring' : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-lg font-bold text-foreground">{formatCurrency(item.amountCents / 100)}</span>
                    <form action={handleDelete}>
                      <input type="hidden" name="id" value={item.id} />
                      <input type="hidden" name="tax_year" value={taxYear} />
                      <Button type="submit" variant="ghost" size="icon" aria-label={`Delete ${item.payerName || item.description || 'income source'}`} className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </form>
                  </div>
                </div>

                <details className="mt-4 rounded-lg border border-border bg-muted/20 p-4">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium text-primary">
                    <Pencil className="h-4 w-4" /> Edit source
                  </summary>
                  <form action={handleUpdate} className="mt-4 grid gap-4 sm:grid-cols-2">
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="tax_year" value={taxYear} />
                    <IncomeFields item={item} prefix={`income-${item.id}`} />
                    <div className="sm:col-span-2"><Button type="submit">Save changes</Button></div>
                  </form>
                </details>
              </div>
            ))}
          </div>
        </div>

        <div className="h-fit rounded-xl border bg-card p-6 text-card-foreground shadow-sm">
          <h3 className="mb-4 text-lg font-semibold">Add income source</h3>
          <form action={handleAdd} className="grid gap-4">
            <input type="hidden" name="tax_year" value={taxYear} />
            <IncomeFields prefix="new-income" />
            <Button type="submit" className="mt-2 w-full"><Plus className="mr-2 h-4 w-4" /> Add income source</Button>
          </form>
        </div>
      </div>

      <section className="mt-8" aria-label={`${taxYear} W-2 source facts`}>
        <Phase2W2RecordWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      {(taxYear === 2025 || taxYear === 2026) && (
        <section className="mt-6" aria-label={`${taxYear} Schedule 1-A MAGI facts`}>
          <Phase2Schedule1AMagiWorkspace key={taxYear} taxYear={taxYear} />
        </section>
      )}

      <section className="mt-6" aria-label={`${taxYear} business activity and tip-source inventory`}>
        <Phase2Schedule1ABusinessTipInventoryWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} Schedule F reported facts`}>
        <Phase3ScheduleFReportedFactsWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} farm partnership K-1 inventory`}>
        <Phase3FarmK1InventoryWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} CRP payment timing facts`}>
        <Phase3CrpPaymentTimingWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} Schedule SE reported facts`}>
        <Phase3ScheduleSEReportedFactsWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} Schedule SE optional-method history`}>
        <Phase3ScheduleSEOptionalMethodHistoryWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} Schedule 1 Part I reported facts`}>
        <Phase3Schedule1PartIReportedFactsWorkspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} tip income facts`}>
        <Phase2Form4137Workspace key={taxYear} taxYear={taxYear} />
      </section>

      <section className="mt-6" aria-label={`${taxYear} Form 8919 wage facts`}>
        <Phase2Form8919Workspace key={taxYear} taxYear={taxYear} />
      </section>
    </DashboardShell>
  );
}

function IncomeFields({
  item,
  prefix,
}: {
  item?: Awaited<ReturnType<typeof getIncomeEntries>>[number];
  prefix: string;
}) {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-type`}>Classification</Label>
        <select id={`${prefix}-type`} name="income_type" defaultValue={item?.incomeType ?? '1099_nec'} required className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
          {INCOME_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-amount`}>Gross amount ($)</Label>
        <Input id={`${prefix}-amount`} name="amount" type="number" min="0" step="0.01" defaultValue={dollars(item?.amountCents)} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-payer`}>Payer or employer</Label>
        <Input id={`${prefix}-payer`} name="payer_name" maxLength={180} defaultValue={item?.payerName ?? ''} placeholder="Acme Inc." />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-state`}>Income state</Label>
        <Input id={`${prefix}-state`} name="state_code" maxLength={2} defaultValue={item?.stateCode ?? ''} placeholder="CA" className="uppercase" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-federal`}>Federal withholding ($)</Label>
        <Input id={`${prefix}-federal`} name="federal_withheld" type="number" min="0" step="0.01" defaultValue={dollars(item?.federalTaxWithheldCents)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-state-withheld`}>State withholding ($)</Label>
        <Input id={`${prefix}-state-withheld`} name="state_withheld" type="number" min="0" step="0.01" defaultValue={dollars(item?.stateTaxWithheldCents)} />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor={`${prefix}-description`}>Description</Label>
        <Input id={`${prefix}-description`} name="description" maxLength={300} defaultValue={item?.description ?? ''} placeholder="Optional note or source detail" />
      </div>
      <div className="flex items-center gap-2 sm:col-span-2">
        <input id={`${prefix}-recurring`} name="is_recurring" type="checkbox" defaultChecked={item?.isRecurring ?? false} className="size-4 rounded border-input" />
        <Label htmlFor={`${prefix}-recurring`} className="font-normal">This income recurs</Label>
        <select aria-label="Recurring frequency" name="recurring_frequency" defaultValue={item?.recurringFrequency ?? 'monthly'} className="ml-auto h-9 rounded-md border border-input bg-background px-2 text-sm">
          <option value="weekly">Weekly</option><option value="biweekly">Every two weeks</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option>
        </select>
      </div>
    </>
  );
}
