"use client"

import * as React from "react"
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { cn } from "@/lib/utils"
import { defaultGridProps, defaultAxisProps, CustomTooltip, useIsClient, type ChartDatum } from "./chart-utils"

export interface FintechComparisonChartProps {
  data: ChartDatum[]
  xAxisKey: string
  current: { key: string; name: string; color?: string }
  previous: { key: string; name: string; color?: string }
  height?: number
  valueFormatter?: (val: number) => string
  className?: string
}

export function FintechComparisonChart({
  data,
  xAxisKey,
  current,
  previous,
  height = 300,
  valueFormatter,
  className,
}: FintechComparisonChartProps) {
  const previousColor = previous.color || "#94a3b8" // Slate 400
  const currentColor = current.color || "hsl(var(--primary))"
  const isMounted = useIsClient()

  if (!isMounted) {
    return <div className={cn("w-full min-w-0", className)} style={{ height }} />
  }

  return (
    <div className={cn("w-full min-w-0", className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="fill-current" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={currentColor} stopOpacity={0.15} />
              <stop offset="95%" stopColor={currentColor} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid {...defaultGridProps} />
          <XAxis dataKey={xAxisKey} {...defaultAxisProps} />
          <YAxis {...defaultAxisProps} tickFormatter={valueFormatter} width={60} />
          <Tooltip
            content={<CustomTooltip valueFormatter={valueFormatter} />}
            cursor={{ stroke: "hsl(var(--muted-foreground) / 0.2)", strokeWidth: 1, strokeDasharray: "4 4" }}
          />
          <Area
            type="monotone"
            dataKey={previous.key}
            name={previous.name}
            stroke={previousColor}
            strokeDasharray="4 4"
            fill="none"
            strokeWidth={2}
            activeDot={{ r: 4, strokeWidth: 0 }}
          />
          <Area
            type="monotone"
            dataKey={current.key}
            name={current.name}
            stroke={currentColor}
            fill="url(#fill-current)"
            strokeWidth={2}
            activeDot={{ r: 4, strokeWidth: 0 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
