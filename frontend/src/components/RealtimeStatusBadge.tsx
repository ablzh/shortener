import { cn } from "cn";
import type { RealtimeConnectionStatus } from "@/realtime/RealtimeContext";

const STATUS_CONFIG: Record<
  RealtimeConnectionStatus,
  { label: string; dotClass: string; pingClass?: string; title: string }
> = {
  connected: {
    label: "Live",
    dotClass: "bg-emerald-500 dark:bg-emerald-400",
    pingClass: "bg-emerald-400/75",
    title: "Real-time updates connected",
  },
  connecting: {
    label: "Connecting",
    dotClass: "bg-muted-foreground/60",
    title: "Connecting to real-time updates",
  },
  reconnecting: {
    label: "Reconnecting",
    dotClass: "bg-amber-500 dark:bg-amber-400",
    title: "Reconnecting to real-time updates",
  },
  offline: {
    label: "Offline",
    dotClass: "bg-muted-foreground/50",
    title: "Offline — updates will resync when back online",
  },
};

export function RealtimeStatusBadge({
  status,
  className,
}: {
  status: RealtimeConnectionStatus;
  className?: string;
}) {
  const cfg = STATUS_CONFIG[status];

  return (
    <span
      role="status"
      aria-live="polite"
      title={cfg.title}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <span className="relative flex size-2" aria-hidden="true">
        {cfg.pingClass && (
          <span
            className={cn(
              "absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping",
              cfg.pingClass,
            )}
          />
        )}
        <span
          className={cn("relative inline-flex size-2 rounded-full", cfg.dotClass)}
        />
      </span>
      <span>{cfg.label}</span>
    </span>
  );
}
