"use client"

import * as React from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card"
import { MetricCard, SavingsCard, ComparisonCard, WarningCard, InsightCard, EmptyStateCard } from "@/components/cards"
import { RiskBadge, ConfidenceIndicator, ReadinessMeter } from "@/components/status"
import { SkeletonCard, TableSkeleton } from "@/components/loading"
import { FintechLineChart, FintechAreaChart } from "@/components/charts"

export default function DesignSystemPage() {
  return (
    <div className="min-h-screen bg-background p-8 md:p-12 lg:p-24 space-y-24">
      <div className="space-y-4">
        <h1 className="font-heading text-4xl md:text-5xl font-bold tracking-tight">Design System QA</h1>
        <p className="text-xl text-muted-foreground">Internal playground for component verification and visual testing.</p>
      </div>

      <Section title="1. Typography" description="Primary fonts, headings, and body styles.">
        <div className="space-y-8 max-w-2xl">
          <div className="space-y-2">
            <h1 className="font-heading text-5xl font-bold">Display 1 (text-5xl)</h1>
            <h2 className="font-heading text-4xl font-bold">Display 2 (text-4xl)</h2>
            <h3 className="font-heading text-3xl font-semibold">Display 3 (text-3xl)</h3>
            <h4 className="font-heading text-2xl font-semibold">Display 4 (text-2xl)</h4>
            <h5 className="font-heading text-xl font-medium">Display 5 (text-xl)</h5>
          </div>
          <div className="space-y-4">
            <p className="text-base text-foreground leading-relaxed">
              <strong>Body Base (text-base):</strong> The quick brown fox jumps over the lazy dog. TaxLayer is designed to be calm, minimal, and deeply functional. We prioritize high contrast and legible typography.
            </p>
            <p className="text-sm text-muted-foreground leading-snug">
              <strong>Body Small (text-sm):</strong> Used for secondary information, meta text, or dense data tables. Contrast must always remain accessible.
            </p>
            <p className="text-xs text-muted-foreground/80 font-medium uppercase tracking-wider">
              Micro text (text-xs uppercase)
            </p>
          </div>
        </div>
      </Section>

      <Section title="2. Colors & Spacing" description="Primitive tokens and layout gaps.">
        {/* Colors */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 mb-12">
          <ColorSwatch name="Background" className="bg-background border border-border/50" />
          <ColorSwatch name="Foreground" className="bg-foreground text-background" />
          <ColorSwatch name="Muted" className="bg-muted text-muted-foreground" />
          <ColorSwatch name="Primary" className="bg-primary text-primary-foreground" />
          <ColorSwatch name="Secondary" className="bg-secondary text-secondary-foreground" />
          <ColorSwatch name="Destructive" className="bg-destructive text-destructive-foreground" />
          <ColorSwatch name="Border" className="bg-border" />
          <ColorSwatch name="Accent" className="bg-accent text-accent-foreground" />
        </div>
        {/* Spacing */}
        <div className="flex items-end gap-4 border-b border-border/50 pb-8">
          <div className="w-4 h-4 bg-primary/20 rounded-sm" />
          <div className="w-8 h-8 bg-primary/30 rounded-md" />
          <div className="w-12 h-12 bg-primary/40 rounded-lg" />
          <div className="w-16 h-16 bg-primary/50 rounded-xl" />
          <div className="w-24 h-24 bg-primary/60 rounded-2xl" />
        </div>
      </Section>

      <Section title="3. Buttons" description="Interactive elements and calls to action.">
        <div className="flex flex-wrap items-center gap-4">
          <Button variant="default">Primary Action</Button>
          <Button variant="secondary">Secondary Action</Button>
          <Button variant="outline">Outline Button</Button>
          <Button variant="ghost">Ghost Button</Button>
          <Button variant="destructive">Destructive Action</Button>
          <Button disabled>Disabled State</Button>
        </div>
        <div className="flex flex-wrap items-center gap-4 mt-8">
          <Button size="sm">Small Size</Button>
          <Button size="default">Default Size</Button>
          <Button size="lg">Large Size</Button>
        </div>
      </Section>

      <Section title="4. Forms" description="Inputs, labels, and interaction states.">
        <div className="grid md:grid-cols-2 gap-8 max-w-3xl">
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email Address</Label>
              <Input id="email" type="email" placeholder="user@taxlayer.com" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="amount">Taxable Amount</Label>
              <Input id="amount" type="number" placeholder="$0.00" />
            </div>
          </div>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="error">Error State</Label>
              <Input id="error" defaultValue="invalid-email" className="border-destructive focus-visible:ring-destructive/20" />
              <p className="text-xs text-destructive">Please enter a valid email.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="disabled">Disabled State</Label>
              <Input id="disabled" disabled placeholder="Not editable" />
            </div>
          </div>
        </div>
      </Section>

      <Section title="5. Badges & Status" description="Indicators for risk, readiness, and confidence.">
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          <div className="space-y-6">
            <h3 className="text-sm font-medium text-muted-foreground mb-4">Risk Levels</h3>
            <div className="flex flex-wrap gap-4">
              <RiskBadge level="low" />
              <RiskBadge level="medium" />
              <RiskBadge level="high" />
              <RiskBadge level="unknown" />
            </div>
          </div>
          <div className="space-y-6">
            <h3 className="text-sm font-medium text-muted-foreground mb-4">Confidence</h3>
            <div className="flex flex-wrap gap-8">
              <ConfidenceIndicator level="high" />
              <ConfidenceIndicator level="moderate" />
              <ConfidenceIndicator level="limited" />
            </div>
          </div>
          <div className="space-y-6">
            <h3 className="text-sm font-medium text-muted-foreground mb-4">Readiness</h3>
            <div className="flex flex-col gap-4">
              <ReadinessMeter value={92} label="Tax Return" />
              <ReadinessMeter value={45} label="W-2 Processing" />
            </div>
          </div>
        </div>
      </Section>

      <Section title="6. Fintech Cards" description="Premium data display containers.">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <MetricCard 
            title="Total Revenue" 
            value="$1,240,500" 
            trend={{ value: 12.5, isPositive: true }} 
            confidenceLevel="high"
          />
          <SavingsCard 
            title="Tax Savings" 
            savedAmount="$42,000" 
            goalAmount="$55,000"
            progress={76}
            trend={{ value: 8.2 }}
          />
          <InsightCard 
            title="Optimization Found" 
            insight="You qualify for the R&D Tax Credit based on Q3 software expenditures."
            actionLabel="Apply Credit"
          />
          <ComparisonCard 
            title="Q3 vs Q2" 
            currentValue="$450,000" 
            previousValue="$420,000" 
            currentLabel="Q3 Income"
            previousLabel="Q2 Income"
          />
          <WarningCard 
            title="Missing Documentation" 
            warningText="3 contractor W-9s are missing for the current fiscal year."
            riskLevel="medium"
          />
          <EmptyStateCard 
            title="No Deductions Yet" 
            description="Connect your bank account to start automatically tracking potential deductions."
            actionLabel="Connect Bank"
          />
        </div>
      </Section>

      <Section title="7. Visualizations" description="Data charts and trending logic.">
        <div className="grid lg:grid-cols-2 gap-8">
          <Card className="p-6">
            <CardHeader className="p-0 mb-6">
              <CardTitle>Income Trend</CardTitle>
              <CardDescription>Trailing 6 months revenue</CardDescription>
            </CardHeader>
            <FintechLineChart 
              data={[{ name: "Jan", value: 400 }, { name: "Feb", value: 300 }, { name: "Mar", value: 550 }, { name: "Apr", value: 450 }, { name: "May", value: 700 }]} 
              lines={[{ key: "value", name: "Revenue" }]}
              xAxisKey="name" 
            />
          </Card>
          <Card className="p-6">
            <CardHeader className="p-0 mb-6">
              <CardTitle>Cash Flow</CardTitle>
              <CardDescription>Inflow vs Outflow</CardDescription>
            </CardHeader>
            <FintechAreaChart 
              data={[{ name: "Jan", in: 400, out: 240 }, { name: "Feb", in: 300, out: 139 }, { name: "Mar", in: 550, out: 980 }]} 
              areas={[{ key: "in", name: "Inflow", color: "hsl(var(--emerald-500))" }, { key: "out", name: "Outflow", color: "hsl(var(--destructive))" }]} 
              xAxisKey="name" 
            />
          </Card>
        </div>
      </Section>

      <Section title="8. Toasts & Notifications" description="Transient state messaging.">
        <div className="flex flex-wrap gap-4">
          <Button onClick={() => toast.success("Successfully filed return.")} variant="outline" className="border-emerald-500/50 hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">Success Toast</Button>
          <Button onClick={() => toast.info("New tax rules available.")} variant="outline" className="border-blue-500/50 hover:bg-blue-500/10 text-blue-600 dark:text-blue-400">Info Toast</Button>
          <Button onClick={() => toast.warning("Missing 2 documents.")} variant="outline" className="border-amber-500/50 hover:bg-amber-500/10 text-amber-600 dark:text-amber-400">Warning Toast</Button>
          <Button onClick={() => toast.error("Failed to connect bank.")} variant="outline" className="border-destructive/50 hover:bg-destructive/10 text-destructive">Error Toast</Button>
        </div>
      </Section>

      <Section title="9. Loading States" description="Skeleton loaders that prevent layout shifts.">
        <div className="grid md:grid-cols-2 gap-8">
          <div className="space-y-4">
            <h3 className="text-sm font-medium text-muted-foreground">Card Skeleton</h3>
            <div className="h-[200px]">
              <SkeletonCard />
            </div>
          </div>
          <div className="space-y-4">
            <h3 className="text-sm font-medium text-muted-foreground">Table Skeleton</h3>
            <Card className="p-6 h-[200px] overflow-hidden">
              <TableSkeleton rows={3} />
            </Card>
          </div>
        </div>
      </Section>
    </div>
  )
}

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="space-y-8">
      <div className="space-y-2 border-b border-border/50 pb-4">
        <h2 className="text-2xl font-bold tracking-tight">{title}</h2>
        <p className="text-muted-foreground">{description}</p>
      </div>
      <div>{children}</div>
    </section>
  )
}

function ColorSwatch({ name, className }: { name: string; className?: string }) {
  return (
    <div className="space-y-2">
      <div className={`h-16 w-full rounded-xl flex items-center justify-center text-xs font-medium shadow-sm ${className}`}>
        Aa
      </div>
      <p className="text-xs font-medium text-center text-muted-foreground">{name}</p>
    </div>
  )
}
