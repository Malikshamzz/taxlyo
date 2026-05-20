"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Command } from "cmdk"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Search, LayoutDashboard, FileText, Settings, Plus, Calculator, Receipt, Map } from "@/config/icons"

export function CommandMenu() {
  const [open, setOpen] = React.useState(false)
  const router = useRouter()

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((open) => !open)
      }
    }

    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  const runCommand = React.useCallback((command: () => unknown) => {
    setOpen(false)
    command()
  }, [])

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-xl border border-border/50 bg-muted/40 px-3 py-2 text-sm text-muted-foreground transition-all duration-200 hover:bg-muted/80 hover:text-foreground hover:shadow-sm w-full md:w-64 focus:outline-none focus:ring-2 focus:ring-primary/20"
        aria-label="Open command menu"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="flex-1 text-left font-medium">Search...</span>
        <kbd className="pointer-events-none hidden h-5 select-none items-center gap-1 rounded bg-background px-1.5 font-mono text-[10px] font-medium text-muted-foreground ring-1 ring-border sm:flex">
          <span className="text-xs">⌘</span>K
        </kbd>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent 
          className="overflow-hidden p-0 sm:max-w-2xl bg-background/95 backdrop-blur-xl border-border/50 shadow-2xl" 
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">Command Menu</DialogTitle>
          <Command className="flex h-[80vh] sm:h-[auto] sm:max-h-[60vh] w-full flex-col bg-transparent text-popover-foreground outline-none" label="Global Command Menu">
            <div className="flex items-center border-b border-border/50 px-4">
              <Search className="mr-3 h-5 w-5 shrink-0 text-muted-foreground" />
              <Command.Input 
                placeholder="Type a command or search..." 
                className="flex h-14 w-full rounded-md bg-transparent py-3 text-sm font-medium outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
              />
              <kbd className="pointer-events-none hidden h-5 select-none items-center gap-1 rounded bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground sm:flex">
                ESC
              </kbd>
            </div>
            
            <Command.List className="overflow-y-auto overflow-x-hidden p-2">
              <Command.Empty className="py-10 text-center text-sm text-muted-foreground">
                No results found.
              </Command.Empty>

              <Command.Group heading="Navigation" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground/60 [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:uppercase">
                <Command.Item
                  onSelect={() => runCommand(() => router.push("/dashboard"))}
                  className="relative flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium outline-none aria-selected:bg-muted aria-selected:text-foreground text-muted-foreground transition-colors"
                >
                  <LayoutDashboard className="mr-3 h-4 w-4" />
                  <span>Dashboard</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => runCommand(() => router.push("/simulations"))}
                  className="relative flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium outline-none aria-selected:bg-muted aria-selected:text-foreground text-muted-foreground transition-colors"
                >
                  <Calculator className="mr-3 h-4 w-4" />
                  <span>Run Simulation</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => runCommand(() => router.push("/deductions"))}
                  className="relative flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium outline-none aria-selected:bg-muted aria-selected:text-foreground text-muted-foreground transition-colors"
                >
                  <Receipt className="mr-3 h-4 w-4" />
                  <span>Find Deductions</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => runCommand(() => router.push("/reports"))}
                  className="relative flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium outline-none aria-selected:bg-muted aria-selected:text-foreground text-muted-foreground transition-colors"
                >
                  <FileText className="mr-3 h-4 w-4" />
                  <span>Open Reports</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => runCommand(() => router.push("/state-compare"))}
                  className="relative flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium outline-none aria-selected:bg-muted aria-selected:text-foreground text-muted-foreground transition-colors"
                >
                  <Map className="mr-3 h-4 w-4" />
                  <span>Compare States</span>
                </Command.Item>
              </Command.Group>

              <Command.Separator className="my-2 h-px bg-border/50" />

              <Command.Group heading="Quick Actions" className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-muted-foreground/60 [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:uppercase">
                <Command.Item
                  onSelect={() => runCommand(() => router.push("/simulations"))}
                  className="relative flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium outline-none aria-selected:bg-primary/10 aria-selected:text-primary text-muted-foreground transition-colors"
                >
                  <Plus className="mr-3 h-4 w-4" />
                  <span>Create Simulation</span>
                  <span className="ml-auto text-xs text-muted-foreground/60 tracking-widest font-mono">⌘N</span>
                </Command.Item>
                <Command.Item
                  onSelect={() => runCommand(() => router.push("/settings"))}
                  className="relative flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium outline-none aria-selected:bg-muted aria-selected:text-foreground text-muted-foreground transition-colors"
                >
                  <Settings className="mr-3 h-4 w-4" />
                  <span>Settings</span>
                  <span className="ml-auto text-xs text-muted-foreground/60 tracking-widest font-mono">⌘,</span>
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  )
}
