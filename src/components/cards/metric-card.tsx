"use client"

import * as React from "react"
import { ActivityIcon } from "@/config/icons"
import { FintechCardBase, type BaseFintechCardProps } from "./base-card"

export interface MetricCardProps extends BaseFintechCardProps {
  value: string | number
  subValue?: string
}

export function MetricCard({ value, subValue, icon, ...props }: MetricCardProps) {
  return (
    <FintechCardBase icon={icon ?? <ActivityIcon className="h-5 w-5" />} {...props}>
      <div className="mt-2 space-y-1">
        <div className="font-heading text-2xl md:text-3xl font-semibold tracking-tight text-foreground">
          {value}
        </div>
        {subValue && <div className="text-sm text-muted-foreground">{subValue}</div>}
      </div>
    </FintechCardBase>
  )
}

