import { DashboardShell, PageHeader } from '@/features/dashboard';
import { getTaxReturns, createTaxReturn, deleteTaxReturn } from '@/features/tax-returns';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Trash2, Plus, Calendar, FolderHeart } from 'lucide-react';
import { formatCurrency } from '@/features/dashboard/utils/format';

export const metadata = {
  title: 'Tax Returns History | TaxLayer',
  description: 'Log and review past tax returns and annual compliance filings.',
};

export default async function TaxReturnsPage() {
  const returns = await getTaxReturns();

  const FILING_STATUS_LABELS: Record<string, string> = {
    'single': 'Single',
    'married-jointly': 'Married Jointly',
    'married-separately': 'Married Separately',
    'head-of-household': 'Head of Household',
    'qualifying-surviving-spouse': 'Qualifying Surviving Spouse',
  };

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

      <div className="grid gap-6 lg:grid-cols-[1fr_360px] mt-6">
        {/* Returns List */}
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-slate-50/50">
            <h3 className="font-semibold">Recorded Filings</h3>
          </div>
          <div className="divide-y divide-border">
            {returns.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center justify-center gap-3">
                <FolderHeart className="h-10 w-10 text-slate-300" />
                <div>
                  <p className="font-semibold">No tax returns logged yet</p>
                  <p className="text-sm mt-1 text-slate-400">Record past year tax filings in the side form to build your timeline.</p>
                </div>
              </div>
            ) : (
              returns.map((item) => (
                <div key={item.id} className="p-6 flex items-center justify-between gap-4 hover:bg-slate-50/30 transition-colors">
                  <div className="flex items-center space-x-4">
                    <div className="p-2.5 rounded-lg bg-slate-100 text-slate-500">
                      <Calendar className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-semibold text-slate-900">{item.tax_year} Federal Return</p>
                      <div className="flex items-center space-x-3 mt-1 text-xs text-muted-foreground">
                        <span>Status: {FILING_STATUS_LABELS[item.filing_status] || item.filing_status}</span>
                        <span>•</span>
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-100 capitalize">
                          {item.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-6">
                    <div className="text-right">
                      <p className="text-sm font-semibold text-slate-900">Income: {formatCurrency(item.total_income)}</p>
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
                <option value="single">Single</option>
                <option value="married-jointly">Married Jointly</option>
                <option value="married-separately">Married Separately</option>
                <option value="head-of-household">Head of Household</option>
                <option value="qualifying-surviving-spouse">Qualifying Surviving Spouse</option>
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
