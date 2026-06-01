import Image from "next/image";
import { cn } from "@/lib/utils";
import { siteConfig } from "@/config/site";

type BrandLogoProps = {
  className?: string;
  imageClassName?: string;
  priority?: boolean;
  showText?: boolean;
  textClassName?: string;
};

export function BrandLogo({
  className,
  imageClassName,
  priority = false,
  showText = true,
  textClassName,
}: BrandLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Image
        src={siteConfig.logo}
        alt={`${siteConfig.name} logo`}
        width={40}
        height={40}
        priority={priority}
        className={cn("size-9 rounded-lg object-cover shadow-sm dark:hidden", imageClassName)}
      />
      <Image
        src={siteConfig.logoDark}
        alt={`${siteConfig.name} logo`}
        width={40}
        height={40}
        priority={priority}
        className={cn("hidden size-9 rounded-lg object-cover shadow-sm dark:block", imageClassName)}
      />
      {showText && (
        <span
          className={cn(
            "font-heading text-xl font-semibold tracking-normal text-primary",
            textClassName
          )}
        >
          {siteConfig.name}
        </span>
      )}
    </span>
  );
}
