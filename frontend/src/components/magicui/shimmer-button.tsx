import type { ComponentProps } from "react";
import { cn } from "cn";

export function ShimmerButton({
  className,
  children,
  ...props
}: ComponentProps<"button">) {
  return (
    <button
      className={cn(
        "group relative inline-flex shrink-0 items-center justify-center gap-2 overflow-hidden rounded-lg bg-primary px-5 text-sm font-semibold whitespace-nowrap text-primary-foreground shadow-lg shadow-blue-500/20 transition-all duration-200 outline-none select-none hover:bg-primary/90 hover:shadow-blue-500/30 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:translate-y-px disabled:pointer-events-none disabled:opacity-55 dark:shadow-blue-500/25",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="shimmer-sheen pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(110deg,transparent_25%,rgba(255,255,255,0.28)_50%,transparent_75%)] dark:bg-[linear-gradient(110deg,transparent_25%,rgba(255,255,255,0.4)_50%,transparent_75%)]"
      />
      <span className="relative z-10 inline-flex items-center gap-2">
        {children}
      </span>
    </button>
  );
}
