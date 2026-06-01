"use client"

import * as React from "react"
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts"
import { cn } from "@/lib/utils"
import { defaultGridProps, defaultAxisProps, CustomTooltip, useIsClient, type ChartDatum } from "./chart-utils"

export interface SavingsProjectionChartProps {
  data: ChartDatum[]
  xAxisKey: string
  projectedKey: string
  projectedName?: string
  targetValue: number
  targetLabel?: string
  height?: number
  valueFormatter?: (val: number) => string
  className?: string
}

export function SavingsProjectionChart({
  data,
  xAxisKey,
  projectedKey,
  projectedName = "Projected Savings",
  targetValue,
  targetLabel = "Goal",
  height = 300,
  valueFormatter,
  className,
}: SavingsProjectionChartProps) {
  const isMounted = useIsClient()

  if (!isMounted) {
    return <div className={cn("w-full min-w-0", className)} style={{ height }} />
  }

  return (
    <div className={cn("w-full min-w-0", className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="fill-projection" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--chart-5)" stopOpacity={0.2} />
              <stop offset="95%" stopColor="var(--chart-5)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid {...defaultGridProps} />
          <XAxis dataKey={xAxisKey} {...defaultAxisProps} />
          <YAxis {...defaultAxisProps} tickFormatter={valueFormatter} width={60} />
          <Tooltip
            content={<CustomTooltip valueFormatter={valueFormatter} />}
            cursor={{ stroke: "var(--chart-grid)", strokeWidth: 1, strokeDasharray: "4 4" }}
          />
          
          <ReferenceLine
            y={targetValue}
            stroke="var(--chart-axis)"
            strokeDasharray="4 4"
            label={{
              position: "insideTopLeft",
              value: targetLabel,
              fill: "var(--chart-axis)",
              fontSize: 12,
              fontWeight: 500,
            }}
          />

          <Area
            type="monotone"
            dataKey={projectedKey}
            name={projectedName}
            stroke="var(--chart-5)"
            fill="url(#fill-projection)"
            strokeWidth={2}
            activeDot={{ r: 4, strokeWidth: 0, fill: "var(--chart-5)" }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
