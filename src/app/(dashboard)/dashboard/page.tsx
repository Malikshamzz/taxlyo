import { Icons } from '@/components/shared/icons';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function DashboardPage() {
  const stats = [
    {
      title: 'Active Returns',
      value: '2',
      description: '2025 Tax Year',
      icon: Icons.taxReturns,
    },
    {
      title: 'Total Income',
      value: '$84,250',
      description: '+12.5% from last year',
      icon: Icons.income,
    },
    {
      title: 'Estimated Deductions',
      value: '$14,200',
      description: 'Based on uploaded receipts',
      icon: Icons.deductions,
    },
    {
      title: 'Refund Status',
      value: 'Processing',
      description: 'Est. completion in 4 days',
      icon: Icons.reports,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">
            Welcome back. Here is what is happening with your taxes today.
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Button>
            <Icons.add className="mr-2 h-4 w-4" />
            New Tax Return
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.title}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">{stat.title}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
              <p className="text-xs text-muted-foreground">{stat.description}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Income Overview</CardTitle>
            <CardDescription>Monthly income tracking for the current fiscal year.</CardDescription>
          </CardHeader>
          <CardContent className="h-[300px] flex items-center justify-center border-t">
            <div className="flex flex-col items-center gap-2 text-muted-foreground">
              <Icons.reports className="h-12 w-12 opacity-20" />
              <p className="text-sm font-medium">Chart Visualization Placeholder</p>
            </div>
          </CardContent>
        </Card>
        <Card className="col-span-3">
          <CardHeader>
            <CardTitle>Recent Documents</CardTitle>
            <CardDescription>Latest uploads and extracted data.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-4 rounded-lg border p-3">
                  <div className="rounded-md bg-primary/10 p-2 text-primary">
                    <Icons.taxReturns className="h-4 w-4" />
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <p className="truncate text-sm font-medium">W2_Employer_{i}.pdf</p>
                    <p className="text-xs text-muted-foreground">Uploaded 2 hours ago</p>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8">
                    <Icons.settings className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
            <Button variant="outline" className="mt-4 w-full">
              View All Documents
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
