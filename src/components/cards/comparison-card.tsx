"use client"

import * as React from "react"
import { BarChart3Icon } from "@/config/icons"
import { FintechCardBase, type BaseFintechCardProps } from "./base-card"

export interface ComparisonCardProps extends BaseFintechCardProps {
  currentValue: string | number
  previousValue: string | number
  currentLabel?: string
  previousLabel?: string
}

export function ComparisonCard({
  currentValue,
  previousValue,
  currentLabel = "Current",
  previousLabel = "Previous",
  icon,
  ...props
}: ComparisonCardProps) {
  return (
    <FintechCardBase icon={icon ?? <BarChart3Icon className="h-5 w-5" />} {...props}>
      <div className="mt-2 grid grid-cols-2 gap-4 divide-x divide-border/50">
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-muted-foreground">{currentLabel}</div>
          <div className="font-heading text-xl font-semibold tracking-tight text-foreground">
            {currentValue}
          </div>
        </div>
        <div className="space-y-1.5 pl-4">
          <div className="text-xs font-medium text-muted-foreground">{previousLabel}</div>
          <div className="font-heading text-xl font-medium tracking-tight text-muted-foreground">
            {previousValue}
          </div>
        </div>
      </div>
    </FintechCardBase>
  )
}

