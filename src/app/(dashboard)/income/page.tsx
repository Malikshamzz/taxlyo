import { DashboardShell, PageHeader } from '@/features/dashboard';
import { getIncomeEntries, deleteIncomeEntry, addIncomeEntry } from '@/features/income';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { revalidatePath } from 'next/cache';
import { formatCurrency } from '@/features/dashboard/utils/format';
import { Trash2, Plus, Receipt } from 'lucide-react';

export const metadata = {
  title: 'Income Sources | TaxLayer',
  description: 'Manage and categorize your self-employment and W2 income streams.',
};

export default async function IncomePage() {
  const entries = await getIncomeEntries();
  const totalIncome = entries.reduce((sum, item) => sum + item.amount, 0);

  const INCOME_LABELS: Record<string, string> = {
    w2: 'W-2 Salary',
    '1099_misc': '1099-MISC (Royalties/Misc)',
    '1099_nec': '1099-NEC (Non-Employee)',
    dividend: 'Dividends',
    interest: 'Interest Income',
    capital_gains: 'Capital Gains',
    rental: 'Rental Income',
    other: 'Other Revenue',
  };

  async function handleDelete(formData: FormData) {
    'use server';
    const id = formData.get('id') as string;
    await deleteIncomeEntry(id);
  }

  async function handleAdd(formData: FormData) {
    'use server';
    await addIncomeEntry(formData);
  }

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Income Streams"
        title="Track and classify your revenue"
        description="Review W-2, 1099-NEC, and other income sources dynamically linked to your tax simulations."
      />

      <div className="grid gap-6 md:grid-cols-3">
        {/* Metric Card */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm col-span-1">
          <div className="space-y-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Gross Revenue</span>
            <h3 className="text-3xl font-bold mt-1 text-primary">{formatCurrency(totalIncome)}</h3>
          </div>
          <p className="text-xs text-muted-foreground mt-3">
            Aggregated across all active simulation income sources.
          </p>
        </div>

        {/* Info Card */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm col-span-2 flex items-start space-x-4">
          <div className="p-2 rounded-lg bg-primary/10 text-primary mt-1">
            <Receipt className="h-5 w-5" />
          </div>
          <div>
            <h4 className="font-semibold">Income Optimization Note</h4>
            <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
              Your self-employment tax (FICA) is computed directly on 1099 income streams after deductions. W-2 salary streams are taxed differently. Classifying sources correctly ensures accurate simulations.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px] mt-6">
        {/* Income List */}
        <div className="rounded-xl border bg-card text-card-foreground shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-slate-50/50">
            <h3 className="font-semibold">Active Income Entries</h3>
          </div>
          <div className="divide-y divide-border">
            {entries.length === 0 ? (
              <div className="p-8 text-center text-muted-foreground">
                No active income entries. Add your first revenue stream below.
              </div>
            ) : (
              entries.map((item) => (
                <div key={item.id} className="p-6 flex items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">{item.description || 'Revenue Source'}</p>
                    <p className="text-xs text-muted-foreground">
                      {INCOME_LABELS[item.income_type] || item.income_type}
                    </p>
                  </div>
                  <div className="flex items-center space-x-6">
                    <span className="text-lg font-bold text-slate-900">{formatCurrency(item.amount)}</span>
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

        {/* Add Entry Card */}
        <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm h-fit">
          <h3 className="font-semibold text-lg mb-4">Add Revenue Source</h3>
          <form action={handleAdd} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="income_type">Income Classification</Label>
              <select
                id="income_type"
                name="income_type"
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="1099_nec">1099-NEC Non-Employee</option>
                <option value="w2">W-2 Salary</option>
                <option value="1099_misc">1099-MISC Royalties</option>
                <option value="dividend">Dividends</option>
                <option value="interest">Interest Income</option>
                <option value="rental">Rental Income</option>
                <option value="other">Other Income</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">Gross Amount ($)</Label>
              <Input
                id="amount"
                name="amount"
                type="number"
                placeholder="50000"
                min="0"
                step="0.01"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="description">Source Description</Label>
              <Input
                id="description"
                name="description"
                type="text"
                placeholder="Freelance Consulting Retainer"
                required
              />
            </div>

            <Button type="submit" className="w-full mt-2">
              <Plus className="mr-2 h-4 w-4" /> Add Income Source
            </Button>
          </form>
        </div>
      </div>
    </DashboardShell>
  );
}
