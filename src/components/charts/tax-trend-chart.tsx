"use client"

import * as React from "react"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { cn } from "@/lib/utils"
import { defaultGridProps, defaultAxisProps, CustomTooltip, useIsClient, type ChartDatum } from "./chart-utils"

export interface TaxTrendChartProps {
  data: ChartDatum[]
  xAxisKey: string
  bars: { key: string; name: string; color?: string }[]
  height?: number
  valueFormatter?: (val: number) => string
  className?: string
}

export function TaxTrendChart({
  data,
  xAxisKey,
  bars,
  height = 300,
  valueFormatter,
  className,
}: TaxTrendChartProps) {
  const isMounted = useIsClient()

  if (!isMounted) {
    return <div className={cn("w-full min-w-0", className)} style={{ height }} />
  }

  return (
    <div className={cn("w-full min-w-0", className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
        <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }} barSize={32}>
          <CartesianGrid {...defaultGridProps} />
          <XAxis dataKey={xAxisKey} {...defaultAxisProps} />
          <YAxis {...defaultAxisProps} tickFormatter={valueFormatter} width={60} />
          <Tooltip
            content={<CustomTooltip valueFormatter={valueFormatter} />}
            cursor={{ fill: "color-mix(in srgb, var(--chart-1) 8%, transparent)" }}
          />
          {bars.map((bar, index) => (
            <Bar
              key={bar.key}
              dataKey={bar.key}
              name={bar.name}
              fill={bar.color || (index === 0 ? "var(--chart-1)" : "var(--chart-4)")}
              radius={[4, 4, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
