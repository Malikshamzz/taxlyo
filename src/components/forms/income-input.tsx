"use client"

import * as React from "react"
import { useFormContext, Controller } from "react-hook-form"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

interface IncomeInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  name: string
  label?: string
}

export function IncomeInput({ name, label = "Annual Income", className, ...props }: IncomeInputProps) {
  const { control, formState: { errors } } = useFormContext()
  const error = errors[name]?.message as string | undefined

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={name} className={cn("text-sm font-medium", error && "text-destructive")}>
        {label}
      </Label>
      <Controller
        name={name}
        control={control}
        render={({ field: { onChange, onBlur, value, ref } }) => {
          return (
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                $
              </span>
              <Input
                id={name}
                ref={ref}
                type="text"
                inputMode="decimal"
                className={cn("pl-7", error && "border-destructive focus-visible:ring-destructive")}
                placeholder="0.00"
                value={value ?? ""}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9.]/g, '')
                  onChange(val ? Number(val) : "")
                }}
                onBlur={onBlur}
                aria-invalid={!!error}
                aria-describedby={error ? `${name}-error` : undefined}
                {...props}
              />
            </div>
          )
        }}
      />
      {error && (
        <p id={`${name}-error`} className="text-[0.8rem] font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
