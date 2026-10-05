import type { Phase345PersistedFactReview } from '@/services/tax-engine/persisted-phase345-review-service';

type CountGroup = {
  title: string;
  counts: Readonly<Record<string, number | null>>;
  labels: Readonly<Record<string, string>>;
};

export function PersistedFactReview({ review }: { review: Phase345PersistedFactReview }) {
  const groups: CountGroup[] = [
    {
      title: 'Schedule C business records',
      counts: review.recordCounts.phase3,
      labels: {
        businesses: 'Businesses',
        forms1099: 'Forms 1099',
        receiptReconciliations: 'Receipt reconciliations',
        expenses: 'Expenses',
        vehicles: 'Vehicles',
        homeOffices: 'Home offices',
        capitalAssets: 'Capital assets',
      },
    },
    {
      title: 'Schedule 1 adjustment records',
      counts: review.recordCounts.phase4,
      labels: {
        iraContributions: 'IRA contributions',
        hsaContributions: 'HSA contributions',
        studentLoanInterest: 'Student loan interest',
        selfEmployedInsurance: 'Self-employed insurance',
        selfEmployedRetirement: 'Self-employed retirement',
        educatorExpenses: 'Educator expenses',
        otherAdjustments: 'Other adjustments',
      },
    },
    {
      title: 'Schedule A itemized records',
      counts: review.recordCounts.phase5,
      labels: {
        medicalExpenses: 'Medical expenses',
        saltFacts: 'State and local taxes',
        mortgageInterest: 'Mortgage interest',
        charitableContributions: 'Charitable contributions',
        casualtyLosses: 'Casualty losses',
        investmentInterest: 'Investment interest',
        otherItemizedDeductions: 'Other itemized entries',
        returnFacts: 'Return eligibility facts',
      },
    },
  ];

  return (
    <section
      aria-labelledby="persisted-fact-review-title"
      className="rounded-xl border border-border bg-card p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="persisted-fact-review-title" className="text-lg font-semibold">
            Persisted tax facts under review
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tax year {review.taxYear} · Phase 3–5 records are read from your secured profile.
          </p>
        </div>
        <span className="rounded-full border px-3 py-1 text-xs font-medium text-muted-foreground">
          {review.loadStatus === 'loaded' ? 'Records loaded' : 'Records unavailable'}
        </span>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {groups.map((group) => (
          <div key={group.title} className="rounded-lg bg-muted/40 p-4">
            <h3 className="text-sm font-semibold">{group.title}</h3>
            <dl className="mt-3 space-y-2 text-sm">
              {Object.entries(group.labels).map(([key, label]) => (
                <div key={key} className="flex justify-between gap-3">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="font-medium tabular-nums">
                    {group.counts[key] === null ? 'Unavailable' : group.counts[key]}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        Counts are not income or deduction totals. A missing record is treated as unknown, not zero;
        no Phase 3–5 amount enters the displayed calculation while source and release review is pending.
      </p>
      {review.dataQualityBlockers.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-amber-800">
          {review.dataQualityBlockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
        </ul>
      )}
    </section>
  );
}
