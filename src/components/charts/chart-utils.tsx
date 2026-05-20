"use client"

import * as React from "react"

export type ChartValue = string | number | null | undefined
export type ChartDatum = Record<string, ChartValue>

const subscribeNoop = () => () => {}

export function useIsClient() {
  return React.useSyncExternalStore(subscribeNoop, () => true, () => false)
}

interface TooltipPayload {
  color?: string
  fill?: string
  name?: string | number
  stroke?: string
  value?: string | number
}

export const defaultGridProps = {
  strokeDasharray: "3 3",
  vertical: false,
  stroke: "hsl(var(--border) / 0.5)",
}

export const defaultAxisProps = {
  tickLine: false,
  axisLine: false,
  tickMargin: 12,
  style: {
    fontSize: "12px",
    fontFamily: "inherit",
    fill: "hsl(var(--muted-foreground))",
  },
}

export interface CustomTooltipProps {
  active?: boolean
  payload?: TooltipPayload[]
  label?: string
  valueFormatter?: (value: number) => string
}

export function CustomTooltip({ active, payload, label, valueFormatter }: CustomTooltipProps) {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-xl border border-border/50 bg-background/80 p-3 shadow-md backdrop-blur-xl">
        <p className="mb-2 text-xs font-medium text-muted-foreground">{label}</p>
        <div className="space-y-1.5">
          {payload.map((entry, index) => {
            const displayValue =
              typeof entry.value === "number" && valueFormatter
                ? valueFormatter(entry.value)
                : entry.value

            return (
            <div key={index} className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.color || entry.stroke || entry.fill || "currentColor" }}
                />
                <span className="text-xs text-muted-foreground capitalize">
                  {entry.name}
                </span>
              </div>
              <span className="font-heading text-sm font-semibold text-foreground">
                {displayValue}
              </span>
            </div>
            )
          })}
        </div>
      </div>
    )
  }
  return null
}
