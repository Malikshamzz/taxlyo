"use client";

import { useEffect } from "react";
import { Laptop, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useThemeStore, type AppTheme } from "@/store/themeStore";

const themeOptions = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Laptop },
] as const;

export function ThemeSwitcher({
  className,
  variant = "ghost",
}: {
  className?: string;
  variant?: "ghost" | "outline";
}) {
  const { theme, setTheme } = useTheme();
  const { appTheme, setAppTheme } = useThemeStore();

  // On mount, sync next-themes to match whatever the Zustand store has
  // (e.g. after a navigation that would have remounted next-themes previously)
  useEffect(() => {
    if (appTheme && appTheme !== theme) {
      setTheme(appTheme);
    }
    // Run only on mount — `theme` and `appTheme` are intentionally excluded
    // to avoid an update loop between the two sources.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeTheme = themeOptions.find((option) => option.value === theme)?.value ?? "system";

  const ActiveIcon =
    themeOptions.find((option) => option.value === activeTheme)?.icon ?? Laptop;

  const handleValueChange = (value: string) => {
    const nextTheme = value as AppTheme;
    // Write to Zustand store first (persists to localStorage immediately)
    setAppTheme(nextTheme);
    // Then apply the class via next-themes so the DOM updates
    setTheme(nextTheme);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={variant}
          size="icon-sm"
          className={cn("shrink-0", className)}
          aria-label="Change theme"
        >
          <ActiveIcon className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={activeTheme} onValueChange={handleValueChange}>
          {themeOptions.map((option) => {
            const Icon = option.icon;
            return (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                <Icon className="mr-2 size-4" aria-hidden />
                {option.label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
