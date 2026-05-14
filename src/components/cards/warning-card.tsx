"use client"

import * as React from "react"
import { AlertTriangleIcon } from "@/config/icons"
import { cn } from "@/lib/utils"
import { FintechCardBase, type BaseFintechCardProps } from "./base-card"

export interface WarningCardProps extends BaseFintechCardProps {
  warningText: string
  actionLabel?: string
  onAction?: () => void
}

export function WarningCard({ warningText, actionLabel, onAction, icon, ...props }: WarningCardProps) {
  return (
    <FintechCardBase
      icon={icon ?? <AlertTriangleIcon className="h-5 w-5 text-amber-500" />}
      className={cn(
        "border-amber-200/50 bg-amber-50/50 dark:border-amber-900/30 dark:bg-amber-950/10",
        props.className
      )}
      {...props}
    >
      <div className="mt-2">
        <p className="text-sm font-medium leading-relaxed text-amber-900 dark:text-amber-200">
          {warningText}
        </p>
        {actionLabel && (
          <button
            onClick={onAction}
            className="mt-3 inline-flex items-center justify-center rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-200 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-1 dark:bg-amber-900/50 dark:text-amber-100 dark:hover:bg-amber-900/80"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </FintechCardBase>
  )
}

