"use client"

import * as React from "react"
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { cn } from "@/lib/utils"
import { defaultGridProps, defaultAxisProps, CustomTooltip, useIsClient, type ChartDatum } from "./chart-utils"

export interface FintechAreaChartProps {
  data: ChartDatum[]
  xAxisKey: string
  areas: { key: string; name: string; color?: string }[]
  height?: number
  valueFormatter?: (val: number) => string
  className?: string
}

export function FintechAreaChart({
  data,
  xAxisKey,
  areas,
  height = 300,
  valueFormatter,
  className,
}: FintechAreaChartProps) {
  const isMounted = useIsClient()

  if (!isMounted) {
    return <div className={cn("w-full min-w-0", className)} style={{ height }} />
  }

  return (
    <div className={cn("w-full min-w-0", className)} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={1} minHeight={1}>
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            {areas.map((area) => {
              const color = area.color || "hsl(var(--primary))"
              return (
                <linearGradient key={`gradient-${area.key}`} id={`fill-${area.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={color} stopOpacity={0.2} />
                  <stop offset="95%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              )
            })}
          </defs>
          <CartesianGrid {...defaultGridProps} />
          <XAxis dataKey={xAxisKey} {...defaultAxisProps} />
          <YAxis {...defaultAxisProps} tickFormatter={valueFormatter} width={60} />
          <Tooltip
            content={<CustomTooltip valueFormatter={valueFormatter} />}
            cursor={{ stroke: "hsl(var(--muted-foreground) / 0.2)", strokeWidth: 1, strokeDasharray: "4 4" }}
          />
          {areas.map((area) => (
            <Area
              key={area.key}
              type="monotone"
              dataKey={area.key}
              name={area.name}
              stroke={area.color || "hsl(var(--primary))"}
              fillOpacity={1}
              fill={`url(#fill-${area.key})`}
              strokeWidth={2}
              activeDot={{ r: 4, strokeWidth: 0 }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
