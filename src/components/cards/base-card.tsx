"use client"

import * as React from "react"
import { motion } from "framer-motion"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { ArrowDownIcon, ArrowUpIcon, Loader2Icon } from "@/config/icons"

const badgeVariants = cva(
  "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "bg-primary/10 text-primary hover:bg-primary/20",
        secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive: "bg-destructive/10 text-destructive hover:bg-destructive/20",
        warning: "bg-amber-500/10 text-amber-600 hover:bg-amber-500/20",
        success: "bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20",
        outline: "text-foreground border border-border",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof badgeVariants>) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />
}

export interface BaseFintechCardProps extends React.ComponentProps<typeof Card> {
  className?: string
  children?: React.ReactNode
  title?: string
  description?: React.ReactNode
  icon?: React.ReactNode
  loading?: boolean
  trend?: {
    value: number
    label?: string
    isPositive?: boolean
  }
  confidenceLevel?: "low" | "medium" | "high"
  riskLevel?: "low" | "medium" | "high"
  delay?: number
}

export const FintechCardBase = React.forwardRef<HTMLDivElement, BaseFintechCardProps>(
  (
    {
      className,
      title,
      description,
      icon,
      loading,
      trend,
      confidenceLevel,
      riskLevel,
      delay = 0,
      children,
      ...props
    },
    ref
  ) => {
    const isTrendPositive = trend?.isPositive ?? (trend?.value ? trend.value > 0 : true)

    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -4, transition: { duration: 0.2 } }}
        transition={{ duration: 0.4, delay, ease: [0.23, 1, 0.32, 1] }}
        className="h-full"
      >
        <Card
          ref={ref}
          className={cn(
            "relative h-full overflow-hidden border-border/50 bg-background/50 shadow-sm backdrop-blur-xl transition-all duration-500 hover:shadow-xl hover:border-border dark:bg-background/20",
            "rounded-xl md:rounded-2xl p-4 md:p-6",
            className
          )}
          {...props}
        >
          {loading ? (
            <div className="flex h-full min-h-[120px] flex-col items-center justify-center space-y-3">
              <Loader2Icon className="h-6 w-6 animate-spin text-muted-foreground/50" />
              <div className="h-2 w-24 animate-pulse rounded-full bg-muted" />
            </div>
          ) : (
            <>
              <div className="mb-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  {icon && (
                    <div className="mt-0.5 flex h-9 w-9 md:h-10 md:w-10 shrink-0 items-center justify-center rounded-lg md:rounded-xl bg-muted/50 text-muted-foreground ring-1 ring-inset ring-border/50">
                      {icon}
                    </div>
                  )}
                  <div className="space-y-1">
                    {title && (
                      <h3 className="font-heading text-base font-semibold leading-none tracking-tight text-foreground">
                        {title}
                      </h3>
                    )}
                    {description && (
                      <p className="text-sm text-muted-foreground leading-snug">
                        {description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  {confidenceLevel && (
                    <Badge
                      variant={
                        confidenceLevel === "high"
                          ? "success"
                          : confidenceLevel === "medium"
                          ? "warning"
                          : "destructive"
                      }
                      className="px-2 py-0 font-medium tracking-wide capitalize"
                    >
                      {confidenceLevel} Confidence
                    </Badge>
                  )}
                  {riskLevel && (
                    <Badge
                      variant={
                        riskLevel === "low"
                          ? "success"
                          : riskLevel === "medium"
                          ? "warning"
                          : "destructive"
                      }
                      className="px-2 py-0 font-medium tracking-wide capitalize"
                    >
                      {riskLevel} Risk
                    </Badge>
                  )}
                </div>
              </div>

              <div className="flex-1">{children}</div>

              {trend && (
                <div className="mt-4 flex items-center gap-2 text-sm">
                  <span
                    className={cn(
                      "flex items-center font-medium",
                      isTrendPositive ? "text-emerald-600 dark:text-emerald-500" : "text-destructive"
                    )}
                  >
                    {isTrendPositive ? (
                      <ArrowUpIcon className="mr-1 h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownIcon className="mr-1 h-3.5 w-3.5" />
                    )}
                    {Math.abs(trend.value)}%
                  </span>
                  {trend.label && (
                    <span className="text-muted-foreground">{trend.label}</span>
                  )}
                </div>
              )}
            </>
          )}
        </Card>
      </motion.div>
    )
  }
)
FintechCardBase.displayName = "FintechCardBase"

