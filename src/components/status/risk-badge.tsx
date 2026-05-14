"use client"

import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { ShieldCheck, AlertTriangle, ShieldAlert, HelpCircle } from "@/config/icons"
import { cn } from "@/lib/utils"

const riskBadgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-all duration-300",
  {
    variants: {
      level: {
        low: "bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 ring-1 ring-inset ring-emerald-500/20",
        medium: "bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400 ring-1 ring-inset ring-amber-500/20",
        high: "bg-destructive/10 text-destructive dark:bg-destructive/20 dark:text-red-400 ring-1 ring-inset ring-destructive/20",
        unknown: "bg-muted text-muted-foreground ring-1 ring-inset ring-border/50",
      },
    },
    defaultVariants: {
      level: "unknown",
    },
  }
)

const riskIcons = {
  low: ShieldCheck,
  medium: AlertTriangle,
  high: ShieldAlert,
  unknown: HelpCircle,
}

export interface RiskBadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof riskBadgeVariants> {
  level: "low" | "medium" | "high" | "unknown"
  showIcon?: boolean
}

export function RiskBadge({ className, level, showIcon = true, ...props }: RiskBadgeProps) {
  const Icon = riskIcons[level] || HelpCircle

  return (
    <div className={cn(riskBadgeVariants({ level }), className)} {...props}>
      {showIcon && <Icon className="h-3.5 w-3.5" />}
      <span className="capitalize">{level} Risk</span>
    </div>
  )
}

