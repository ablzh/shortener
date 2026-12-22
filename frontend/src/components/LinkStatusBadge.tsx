import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import type { LinkStatus } from "@/bindings/LinkStatus";

const STATUS_META: Record<
  LinkStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  active: {
    label: "Active",
    badgeClass:
      "border-emerald-500/25 bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    dotClass: "bg-emerald-500 dark:bg-emerald-400",
  },
  paused: {
    label: "Paused",
    badgeClass:
      "border-amber-500/25 bg-amber-500/12 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
    dotClass: "bg-amber-500 dark:bg-amber-400",
  },
  expired: {
    label: "Expired",
    badgeClass:
      "border-rose-500/25 bg-rose-500/12 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    dotClass: "bg-rose-500 dark:bg-rose-400",
  },
  limit_reached: {
    label: "Limit reached",
    badgeClass:
      "border-orange-500/25 bg-orange-500/12 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300",
    dotClass: "bg-orange-500 dark:bg-orange-400",
  },
};

export function LinkStatusBadge({
  status,
  className,
}: {
  status: LinkStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <Badge
      variant="outline"
      className={cn("gap-1.5 font-medium", meta.badgeClass, className)}
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", meta.dotClass)}
        aria-hidden="true"
      />
      {meta.label}
    </Badge>
  );
}
