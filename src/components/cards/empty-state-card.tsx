"use client"

import * as React from "react"
import { AlertCircleIcon } from "@/config/icons"
import { cn } from "@/lib/utils"
import { FintechCardBase, type BaseFintechCardProps } from "./base-card"

export interface EmptyStateCardProps extends BaseFintechCardProps {
  actionLabel?: string
  onAction?: () => void
}

export function EmptyStateCard({ actionLabel, onAction, icon, ...props }: EmptyStateCardProps) {
  return (
    <FintechCardBase
      className={cn("border-dashed bg-transparent shadow-none hover:shadow-none", props.className)}
      {...props}
    >
      <div className="flex min-h-[140px] flex-col items-center justify-center space-y-3 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted/50 text-muted-foreground">
          {icon ?? <AlertCircleIcon className="h-6 w-6" />}
        </div>
        <div className="max-w-[200px] space-y-1">
          <h4 className="text-sm font-medium text-foreground">
            {props.title ?? "No data available"}
          </h4>
          <p className="text-xs text-muted-foreground">
            {props.description ?? "There is no information to display here right now."}
          </p>
        </div>
        {actionLabel && (
          <button
            onClick={onAction}
            className="mt-2 inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-1"
          >
            {actionLabel}
          </button>
        )}
      </div>
    </FintechCardBase>
  )
}

