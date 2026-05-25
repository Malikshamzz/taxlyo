import { DashboardShell, PageHeader } from '@/features/dashboard';
import { getProfile } from '@/features/settings';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { HelpCircle, Mail, MessageSquare, BookOpen, ShieldAlert } from 'lucide-react';
import Link from 'next/link';

export const metadata = {
  title: 'Support Center | TaxLayer',
  description: 'Submit support requests, ask about tax logic calculations, or browse help categories.',
};

export default async function SupportPage() {
  let profile;
  try {
    profile = await getProfile();
  } catch (e) {
    profile = null;
  }

  const defaultEmail = profile?.email || '';
  const defaultName = profile?.full_name || '';

  const HELP_CATEGORIES = [
    {
      title: 'Tax Simulation Logic',
      desc: 'Understand state comparison math, LLC optimizations, and S-Corp projections.',
      icon: HelpCircle,
    },
    {
      title: 'Deductions & Scanning',
      desc: 'Learn about write-off categories, audit risk scoring, and receipt OCR.',
      icon: BookOpen,
    },
    {
      title: 'Account & Security',
      desc: 'Manage your login details, database row-level security, or billing preferences.',
      icon: ShieldAlert,
    },
  ];

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Support"
        title="Help & Support Center"
        description="Have questions about calculation rules or dashboard setup? Our tax intelligence experts are ready to assist."
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_380px] mt-6">
        {/* Support Request Form */}
        <div className="rounded-xl border bg-card text-card-foreground p-8 shadow-sm space-y-6">
          <div>
            <h3 className="text-lg font-semibold">Submit a Request</h3>
            <p className="text-sm text-muted-foreground mt-1">
              Briefly describe your query and our customer response desk will reach out within 24 hours.
            </p>
          </div>

          <form className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input
                  id="name"
                  type="text"
                  defaultValue={defaultName}
                  placeholder="John Doe"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  defaultValue={defaultEmail}
                  placeholder="john@example.com"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="topic">Request Category</Label>
              <select
                id="topic"
                name="topic"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                required
              >
                <option value="billing">Subscription & Billing</option>
                <option value="tax_logic">Tax Simulation Logic / Discrepancy</option>
                <option value="onboarding">Onboarding / Profile Setup</option>
                <option value="bug">Technical Issue / Bug Report</option>
                <option value="other">General Query</option>
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="message">Message / Description</Label>
              <textarea
                id="message"
                name="message"
                rows={5}
                placeholder="Explain your query in detail..."
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                required
              />
            </div>

            <Button
              type="button"
              className="px-6"
              onClick={() => {
                // Since this is a support mock, we display a nice toast notification
                // client-side inside standard onClick helper
                alert('Support request submitted! We will reach out to you within 24 hours.');
              }}
            >
              Submit Ticket
            </Button>
          </form>
        </div>

        {/* Categories / Help Sidebar */}
        <div className="space-y-6">
          {/* Help categories list */}
          <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm space-y-4">
            <h3 className="font-semibold text-lg border-b border-border pb-3">Help Categories</h3>
            <div className="space-y-4">
              {HELP_CATEGORIES.map((cat) => (
                <div key={cat.title} className="flex gap-3">
                  <div className="p-2 rounded-lg bg-primary/10 text-primary h-fit mt-0.5">
                    <cat.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold">{cat.title}</h4>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{cat.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Direct channels card */}
          <div className="rounded-xl border bg-card text-card-foreground p-6 shadow-sm space-y-4">
            <h3 className="font-semibold text-lg border-b border-border pb-3">Direct Channels</h3>
            <div className="space-y-3 text-sm">
              <div className="flex items-center space-x-2.5 text-slate-600">
                <Mail className="h-4 w-4 text-primary" />
                <span>support@gettaxlayer.com</span>
              </div>
              <div className="flex items-center space-x-2.5 text-slate-600">
                <MessageSquare className="h-4 w-4 text-primary" />
                <span>Priority Pro Member Chat</span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Pro tier subscribers get priority chat support and direct calculation reviews from our CPA review team.
            </p>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
