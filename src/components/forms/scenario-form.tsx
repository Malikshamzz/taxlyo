"use client"

import * as React from "react"
import { useForm, FormProvider } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import * as z from "zod"
import { IncomeInput } from "./income-input"
import { PercentageInput } from "./percentage-input"
import { StateSelect } from "./state-select"
import { CurrencyInput } from "./currency-input"
import { Button } from "@/components/ui/button"

const scenarioSchema = z.object({
  income: z.number({ message: "Income must be a valid number" })
    .min(0, "Income must be a positive number"),
  additionalIncome: z.number({ message: "Must be a valid number" }).optional(),
  state: z.string().min(2, "State is required"),
  savingsRate: z.number({ message: "Savings rate must be a valid number" })
    .min(0, "Rate must be positive")
    .max(100, "Rate cannot exceed 100"),
})

export type ScenarioFormValues = z.infer<typeof scenarioSchema>

export function ScenarioForm() {
  const methods = useForm<ScenarioFormValues>({
    resolver: zodResolver(scenarioSchema),
    defaultValues: {
      state: "",
    },
    mode: "onTouched",
  })

  const onSubmit = (data: ScenarioFormValues) => {
    console.log("Form Submitted:", data)
    // Handle form submission logic here
  }

  return (
    <FormProvider {...methods}>
      <form 
        onSubmit={methods.handleSubmit(onSubmit)} 
        className="w-full max-w-xl mx-auto space-y-10 p-8 sm:p-12 bg-card rounded-2xl border border-border/50 shadow-sm backdrop-blur-xl"
        noValidate
      >
        <div className="space-y-2">
          <h2 className="text-2xl font-bold tracking-tight">Scenario Planning</h2>
          <p className="text-sm text-muted-foreground">Adjust the values below to see how different financial scenarios impact your tax liability.</p>
        </div>

        <div className="space-y-6">
          <IncomeInput 
            name="income" 
            label="Annual Income" 
            placeholder="75000" 
          />
          
          <CurrencyInput
            name="additionalIncome"
            label="Additional Income (Optional)"
            placeholder="5000"
          />
          
          <StateSelect 
            name="state" 
            label="Resident State" 
          />
          
          <PercentageInput 
            name="savingsRate" 
            label="Target Savings Rate" 
            placeholder="15" 
          />
        </div>
        
        <Button type="submit" className="w-full h-12 text-base font-medium">
          Calculate Scenario
        </Button>
      </form>
    </FormProvider>
  )
}
