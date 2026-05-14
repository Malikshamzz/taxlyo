"use client"

import * as React from "react"
import { InfoIcon } from "@/config/icons"
import { cn } from "@/lib/utils"
import { FintechCardBase, type BaseFintechCardProps } from "./base-card"

export interface InsightCardProps extends BaseFintechCardProps {
  insight: string
  actionLabel?: string
  onAction?: () => void
}

export function InsightCard({ insight, actionLabel, onAction, icon, ...props }: InsightCardProps) {
  return (
    <FintechCardBase
      icon={icon ?? <InfoIcon className="h-5 w-5 text-blue-500" />}
      className={cn("bg-blue-50/30 dark:bg-blue-950/10", props.className)}
      {...props}
    >
      <div className="mt-2">
        <p className="text-sm font-medium leading-relaxed text-foreground/90">
          {insight}
        </p>
        {actionLabel && (
          <button
            onClick={onAction}
            className="mt-3 text-sm font-medium text-primary hover:underline underline-offset-4 focus:outline-none"
          >
            {actionLabel} &rarr;
          </button>
        )}
      </div>
    </FintechCardBase>
  )
}

