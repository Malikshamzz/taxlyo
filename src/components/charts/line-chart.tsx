"use client"

import * as React from "react"
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { cn } from "@/lib/utils"
import { defaultGridProps, defaultAxisProps, CustomTooltip, useIsClient, type ChartDatum } from "./chart-utils"

export interface FintechLineChartProps {
  data: ChartDatum[]
  xAxisKey: string
  lines: { key: string; name: string; color?: string }[]
  height?: number
  valueFormatter?: (val: number) => string
  className?: string
}

export function FintechLineChart({
  data,
  xAxisKey,
  lines,
  height = 300,
  valueFormatter,
  className,
}: FintechLineChartProps) {
  const isMounted = useIsClient()

  if (!isMounted) {
    return <div className={cn("w-full min-w-0", className)} style={{ height }} />
  }

  return (
    <div className={cn("w-full min-w-0", className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
        <LineChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid {...defaultGridProps} />
          <XAxis
            dataKey={xAxisKey}
            {...defaultAxisProps}
            tickFormatter={(value) => String(value)}
          />
          <YAxis
            {...defaultAxisProps}
            tickFormatter={valueFormatter}
            width={60}
          />
          <Tooltip
            content={<CustomTooltip valueFormatter={valueFormatter} />}
            cursor={{ stroke: "hsl(var(--muted-foreground) / 0.2)", strokeWidth: 1, strokeDasharray: "4 4" }}
          />
          {lines.map((line) => (
            <Line
              key={line.key}
              type="monotone"
              dataKey={line.key}
              name={line.name}
              stroke={line.color || "hsl(var(--primary))"}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
