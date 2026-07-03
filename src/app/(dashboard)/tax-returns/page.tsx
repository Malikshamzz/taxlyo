import { DashboardShell, PageHeader } from '@/features/dashboard';
import {
  TAX_RETURN_FILING_STATUS_LABELS,
  TAX_RETURN_FILING_STATUS_OPTIONS,
  createTaxReturn,
  deleteTaxReturn,
  getTaxReturnsForPage,
} from '@/features/tax-returns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Trash2, Plus, Calendar, FolderHeart, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/features/dashboard/utils/format';

export const metadata = {
  title: 'Tax Returns History | Taxlyo',
  description: 'Log and review past tax returns and annual compliance filings.',
};

export const dynamic = 'force-dynamic';

export default async function TaxReturnsPage() {
  const { taxReturns: returns, error } = await getTaxReturnsForPage();

  async function handleDelete(formData: FormData) {
    'use server';
    const id = formData.get('id') as string;
    await deleteTaxReturn(id);
  }

  async function handleAdd(formData: FormData) {
    'use server';
    await createTaxReturn(formData);
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Tax Returns"
        title="Filing History & Archive"
        description="Log previous years' federal filings to verify safe-harbor targets and build historical tax profile insights."
      />

      {error && (
        <div className="mt-6 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px] mt-6">
        {/* Returns List */}
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/45">
            <h3 className="font-semibold">Recorded Filings</h3>
          </div>
          <div className="divide-y divide-border">
            {returns.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center justify-center gap-3">
                <FolderHeart className="h-10 w-10 text-muted-foreground/55" />
                <div>
                  <p className="font-semibold">No tax returns logged yet</p>
                  <p className="text-sm mt-1 text-muted-foreground">Record past year tax filings in the side form to build your timeline.</p>
                </div>
              </div>
            ) : (
              returns.map((item) => (
                <div key={item.id} className="p-6 flex items-center justify-between gap-4 hover:bg-muted/35 transition-colors">
                  <div className="flex items-center space-x-4">
                    <div className="p-2.5 rounded-lg bg-muted text-muted-foreground">
                      <Calendar className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">{item.tax_year} Federal Return</p>
                      <div className="flex items-center space-x-3 mt-1 text-xs text-muted-foreground">
                        <span>Status: {TAX_RETURN_FILING_STATUS_LABELS[item.filing_status]}</span>
                        <span>|</span>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-100 capitalize">
                          {item.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-6">
                    <div className="text-right">
                      <p className="text-sm font-semibold text-foreground">Income: {formatCurrency(item.total_income)}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">Deductions: {formatCurrency(item.total_deductions)}</p>
                    </div>
                    <form action={handleDelete}>
                      <input type="hidden" name="id" value={item.id} />
                      <Button
                        type="submit"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </form>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Add Return Form */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm h-fit">
          <h3 className="font-semibold text-lg mb-4">Record Previous Filing</h3>
          <form action={handleAdd} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="tax_year">Filing Tax Year</Label>
              <select
                id="tax_year"
                name="tax_year"
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="2025">2025</option>
                <option value="2024">2024</option>
                <option value="2023">2023</option>
                <option value="2022">2022</option>
                <option value="2021">2021</option>
                <option value="2020">2020</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="filing_status">Filing Status</Label>
              <select
                id="filing_status"
                name="filing_status"
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {TAX_RETURN_FILING_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="total_income">Gross Annual Income ($)</Label>
              <Input
                id="total_income"
                name="total_income"
                type="number"
                placeholder="95000"
                min="0"
                step="0.01"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="total_deductions">Total Deductions ($)</Label>
              <Input
                id="total_deductions"
                name="total_deductions"
                type="number"
                placeholder="12000"
                min="0"
                step="0.01"
                required
              />
            </div>

            <Button type="submit" className="w-full mt-2">
              <Plus className="mr-2 h-4 w-4" /> Record Return
            </Button>
          </form>
        </div>
      </div>
    </DashboardShell>
  );
}
