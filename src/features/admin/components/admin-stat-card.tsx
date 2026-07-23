import { CheckCircle2, Clock3, ShieldAlert, TrendingUp, TrendingDown, Minus, type LucideIcon } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export type StatStatus = 'healthy' | 'watch' | 'blocked' | 'neutral';

interface AdminStatCardProps {
  title: string;
  value: string | number;
  description?: string;
  status?: StatStatus;
  change?: string;
  trend?: 'up' | 'down' | 'neutral';
  icon?: LucideIcon;
  className?: string;
}

const statusStyles: Record<StatStatus, string> = {
  healthy: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-500',
  watch: 'border-amber-500/25 bg-amber-500/10 text-amber-500',
  blocked: 'border-rose-500/25 bg-rose-500/10 text-rose-500',
  neutral: 'border-muted bg-muted/50 text-muted-foreground',
};

const statusLabels: Record<StatStatus, string> = {
  healthy: 'Healthy',
  watch: 'Watch',
  blocked: 'Attention',
  neutral: 'Active',
};

export function AdminStatCard({
  title,
  value,
  description,
  status = 'neutral',
  change,
  trend,
  icon: Icon,
  className,
}: AdminStatCardProps) {
  const StatusIcon = status === 'healthy' ? CheckCircle2 : status === 'watch' ? Clock3 : status === 'blocked' ? ShieldAlert : CheckCircle2;
  const TrendIcon = trend === 'up' ? TrendingUp : trend === 'down' ? TrendingDown : Minus;

  return (
    <Card className={cn('rounded-xl transition-all duration-200 hover:shadow-md', className)}>
      <CardHeader className="gap-1.5 pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardDescription className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {Icon && <Icon className="size-3.5 text-muted-foreground" aria-hidden />}
            {title}
          </CardDescription>
          <span className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold', statusStyles[status])}>
            <StatusIcon className="size-3" aria-hidden />
            {statusLabels[status]}
          </span>
        </div>
        <CardTitle className="text-3xl font-bold tracking-tight">{value}</CardTitle>
      </CardHeader>
      {(description || change) && (
        <CardContent className="pt-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            {description && <span>{description}</span>}
            {change && (
              <span className={cn('inline-flex items-center gap-0.5 font-medium', trend === 'up' ? 'text-emerald-500' : trend === 'down' ? 'text-rose-500' : 'text-muted-foreground')}>
                <TrendIcon className="size-3" />
                {change}
              </span>
            )}
          </div>
        </CardContent>
      )}
    </Card>
  );
}
