import { useCallback, useRef, useState } from "react";
import type { PointerEvent, ReactNode } from "react";
import { Link, useParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActivityIcon,
  ArrowLeftIcon,
  CalendarClockIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CompassIcon,
  DownloadIcon,
  ExternalLinkIcon,
  GlobeIcon,
  MonitorSmartphoneIcon,
  MousePointerClickIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import { cn } from "cn";
import { ApiClientError } from "@/api/client";
import { getLinkAnalytics } from "@/api/links";
import type { BreakdownItem } from "@/bindings/BreakdownItem";
import { LinkStatusBadge } from "@/components/LinkStatusBadge";
import { RealtimeStatusBadge } from "@/components/RealtimeStatusBadge";
import { useRealtime } from "@/realtime/RealtimeContext";
import { useExpirationTimer } from "@/realtime/useExpirationTimer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";

function BreakdownCard({
  title,
  icon,
  items,
  total,
}: {
  title: string;
  icon: ReactNode;
  items: BreakdownItem[];
  total: number;
}) {
  return (
    <Card className="shadow-sm [--card-spacing:--spacing(5)]">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground" aria-hidden="true">
            {icon}
          </span>
          <CardTitle className="text-sm font-semibold">{title}</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">
            No clicks recorded in the last 30 days.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((item) => {
              const pct =
                total > 0 ? Math.round((item.clicks / total) * 100) : 0;
              return (
                <li key={item.label} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-medium" title={item.label}>
                      {item.label}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                      {item.clicks} ({pct}%)
                    </span>
                  </div>
                  <Progress value={Math.max(pct, 2)} className="h-1.5" />
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function LinkAnalytics() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const numericId = Number(id);
  const validId = Number.isInteger(numericId) && numericId > 0;
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const chartTrackRef = useRef<HTMLDivElement>(null);
  const { status: realtimeStatus, highlightedIds } = useRealtime();

  const { data, isLoading, error } = useQuery({
    queryKey: ["link-analytics", numericId],
    queryFn: () => getLinkAnalytics(numericId),
    enabled: validId,
  });

  const handleExpirationRefetch = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: ["link-analytics", numericId],
    });
    void queryClient.invalidateQueries({ queryKey: ["links"] });
  }, [numericId, queryClient]);

  useExpirationTimer(data ? [data.link] : [], handleExpirationRefetch);

  if (!validId) {
    return (
      <Card className="mx-auto max-w-xl [--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">Invalid link ID</h1>
          </CardTitle>
          <CardDescription>
            The requested link identifier is not valid.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link to="/dashboard">
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              Back to Dashboard
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-28 rounded-xl" />
        </div>
        <Skeleton className="h-72 rounded-xl" />
        <div className="grid gap-4 md:grid-cols-3">
          <Skeleton className="h-48 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    const isNotFound = error instanceof ApiClientError && error.status === 404;
    return (
      <Card className="mx-auto max-w-xl [--card-spacing:--spacing(6)]">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">
              {isNotFound ? "Link not found" : "Unable to load analytics"}
            </h1>
          </CardTitle>
          <CardDescription>
            {isNotFound
              ? "This link does not exist or belongs to another account."
              : "Please try again in a moment."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <Link to="/dashboard">
              <ArrowLeftIcon className="size-4" aria-hidden="true" />
              Back to Dashboard
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const maxDaily = Math.max(
    1,
    ...data.daily_clicks.map((point) => point.clicks),
  );
  const firstDate = data.daily_clicks[0]?.date ?? "";
  const midDate =
    data.daily_clicks[Math.floor(data.daily_clicks.length / 2)]?.date ?? "";
  const lastDate = data.daily_clicks[data.daily_clicks.length - 1]?.date ?? "";
  const dailyClicks = data.daily_clicks;
  const inspectedIndex = selectedDate
    ? dailyClicks.findIndex((point) => point.date === selectedDate)
    : -1;
  const inspectedPoint =
    inspectedIndex >= 0 ? dailyClicks[inspectedIndex] : null;
  const isHighlighted = highlightedIds.has(data.link.id);

  function selectByPointer(e: PointerEvent<HTMLDivElement>) {
    const track = chartTrackRef.current;
    if (!track || dailyClicks.length === 0) return;
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(
      0.9999,
      Math.max(0, (e.clientX - rect.left) / rect.width),
    );
    const idx = Math.floor(ratio * dailyClicks.length);
    const point = dailyClicks[idx];
    if (point) {
      setSelectedDate(point.date);
    }
  }

  function stepSelectedDay(delta: -1 | 1) {
    if (dailyClicks.length === 0) return;
    if (inspectedIndex === -1) {
      const target =
        delta < 0 ? dailyClicks[dailyClicks.length - 1] : dailyClicks[0];
      if (target) setSelectedDate(target.date);
      return;
    }
    const nextIdx = Math.min(
      dailyClicks.length - 1,
      Math.max(0, inspectedIndex + delta),
    );
    const nextPoint = dailyClicks[nextIdx];
    if (nextPoint) setSelectedDate(nextPoint.date);
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-2">
          <Link
            to="/dashboard"
            className="inline-flex min-h-10 w-fit items-center gap-1.5 -my-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:min-h-0 sm:my-0"
          >
            <ArrowLeftIcon className="size-4" aria-hidden="true" />
            Back to Dashboard
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight break-words sm:text-3xl">
              {data.link.title || `/s/${data.link.slug}`}
            </h1>
            <LinkStatusBadge status={data.link.status} />
            <RealtimeStatusBadge status={realtimeStatus} />
          </div>

          <a
            href={`/s/${data.link.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex w-fit max-w-full items-center gap-1.5 font-mono text-sm font-medium break-all text-primary underline-offset-4 hover:underline"
          >
            <span>{data.link.short_url}</span>
            <ExternalLinkIcon
              className="size-3.5 shrink-0"
              aria-hidden="true"
            />
          </a>

          <p className="text-xs break-all text-muted-foreground">
            Destination: {data.link.original_url}
          </p>
        </div>

        <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
          <Button
            asChild
            variant="outline"
            size="default"
            className="h-10 w-full sm:h-9 sm:w-auto"
          >
            <Link to={`/preview/${data.link.slug}`}>
              <ShieldCheckIcon className="size-4" aria-hidden="true" />
              Safe preview
            </Link>
          </Button>
          {data.link.status === "active" && (
            <Button
              asChild
              variant="outline"
              size="default"
              className="h-10 w-full sm:h-9 sm:w-auto"
            >
              <a
                href={`/qr/${data.link.slug}`}
                download={`${data.link.slug}.svg`}
              >
                <DownloadIcon className="size-4" aria-hidden="true" />
                Download QR
              </a>
            </Button>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      <section
        className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4"
        aria-label="Summary metrics"
      >
        <Card
          className={cn(
            "shadow-sm transition-colors duration-700 [--card-spacing:--spacing(4)] sm:[--card-spacing:--spacing(5)]",
            isHighlighted && "ring-blue-500/40 dark:ring-blue-400/40",
          )}
        >
          <CardHeader className="pb-1">
            <CardDescription className="text-xs font-medium">
              Clicks (30d)
            </CardDescription>
            <CardAction>
              <MousePointerClickIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <div
              className={cn(
                "font-mono text-2xl font-bold tracking-tight tabular-nums transition-colors duration-500 sm:text-3xl",
                isHighlighted && "text-primary",
              )}
            >
              {data.total_clicks}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm [--card-spacing:--spacing(4)] sm:[--card-spacing:--spacing(5)]">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs font-medium">
              Unique Visitors
            </CardDescription>
            <CardAction>
              <UsersIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <div className="font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
              {data.unique_visitors}
            </div>
          </CardContent>
        </Card>

        <Card
          className={cn(
            "shadow-sm transition-colors duration-700 [--card-spacing:--spacing(4)] sm:[--card-spacing:--spacing(5)]",
            isHighlighted && "ring-blue-500/40 dark:ring-blue-400/40",
          )}
        >
          <CardHeader className="pb-1">
            <CardDescription className="text-xs font-medium">
              Lifetime Clicks
            </CardDescription>
            <CardAction>
              <ActivityIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <div
              className={cn(
                "font-mono text-2xl font-bold tracking-tight tabular-nums transition-colors duration-500 sm:text-3xl",
                isHighlighted && "text-primary",
              )}
            >
              {data.link.clicks_count}
              {data.link.max_clicks !== null ? (
                <span className="text-sm font-normal text-muted-foreground sm:text-base">
                  {" "}
                  / {data.link.max_clicks}
                </span>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card className="shadow-sm [--card-spacing:--spacing(4)] sm:[--card-spacing:--spacing(5)]">
          <CardHeader className="pb-1">
            <CardDescription className="text-xs font-medium">
              Expiration
            </CardDescription>
            <CardAction>
              <CalendarClockIcon
                className="size-4 text-muted-foreground"
                aria-hidden="true"
              />
            </CardAction>
          </CardHeader>
          <CardContent>
            <div className="pt-0.5 text-sm font-semibold leading-snug sm:pt-1 sm:text-base">
              {data.link.expires_at
                ? new Date(data.link.expires_at).toLocaleString()
                : "Never"}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 30-Day Interactive Bar Chart */}
      <Card
        className="shadow-sm [--card-spacing:--spacing(4)] sm:[--card-spacing:--spacing(6)]"
        aria-labelledby="daily-chart-heading"
      >
        <CardHeader className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle>
              <h2 id="daily-chart-heading" className="text-base font-semibold">
                Daily Clicks (30d, UTC)
              </h2>
            </CardTitle>
            <Badge
              variant="secondary"
              className="w-fit shrink-0 font-mono tabular-nums"
            >
              Peak: {maxDaily === 1 && data.total_clicks === 0 ? 0 : maxDaily}/day
            </Badge>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p
              className="min-h-5 text-xs text-muted-foreground"
              aria-live="polite"
            >
              {inspectedPoint ? (
                <>
                  <strong className="font-mono text-foreground">
                    {inspectedPoint.date}
                  </strong>
                  :{" "}
                  <strong className="font-mono text-foreground tabular-nums">
                    {inspectedPoint.clicks}
                  </strong>{" "}
                  click{inspectedPoint.clicks === 1 ? "" : "s"}
                </>
              ) : (
                "Tap, drag, or use arrows to inspect daily clicks."
              )}
            </p>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Previous day"
                disabled={inspectedIndex === 0}
                onClick={() => stepSelectedDay(-1)}
                className="size-9 sm:size-7"
              >
                <ChevronLeftIcon className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Next day"
                disabled={
                  inspectedIndex === data.daily_clicks.length - 1
                }
                onClick={() => stepSelectedDay(1)}
                className="size-9 sm:size-7"
              >
                <ChevronRightIcon className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-2">
          <div className="relative">
            {/* Subtle horizontal reference lines */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-3 bottom-1 flex flex-col justify-between"
            >
              <div className="border-t border-dashed border-border/70" />
              <div className="border-t border-dashed border-border/50" />
              <div className="border-t border-dashed border-border/50" />
              <div className="border-t border-border" />
            </div>

            <div
              ref={chartTrackRef}
              onPointerDown={(e) => {
                if (e.pointerType !== "mouse") {
                  selectByPointer(e);
                }
              }}
              onPointerMove={(e) => {
                if (e.buttons > 0 || e.pointerType === "touch") {
                  selectByPointer(e);
                }
              }}
              className="relative grid h-48 touch-pan-y grid-cols-[repeat(30,minmax(5px,1fr))] items-end gap-1 pt-3 pb-1 select-none sm:gap-1.5"
              role="group"
              aria-label={`Daily clicks over the last 30 days totaling ${data.total_clicks} clicks`}
            >
              {data.daily_clicks.map((point) => {
                const heightPct =
                  point.clicks > 0
                    ? Math.max(8, Math.round((point.clicks / maxDaily) * 100))
                    : 3;
                const isSelected = selectedDate === point.date;
                const label = `${point.date}: ${point.clicks} click${point.clicks === 1 ? "" : "s"}`;
                return (
                  <button
                    key={point.date}
                    type="button"
                    title={label}
                    aria-label={label}
                    aria-pressed={isSelected}
                    onClick={() => setSelectedDate(point.date)}
                    onMouseEnter={() => setSelectedDate(point.date)}
                    onFocus={() => setSelectedDate(point.date)}
                    className="group flex h-full w-full flex-col items-center justify-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      data-chart-bar={point.clicks > 0 ? "filled" : "empty"}
                      style={{ height: `${heightPct}%` }}
                      aria-hidden="true"
                      className={cn(
                        "block w-full min-h-[3px] rounded-t-sm transition-all",
                        point.clicks > 0
                          ? "bg-primary group-hover:bg-primary/80"
                          : "bg-border/70 group-hover:bg-muted-foreground/50",
                        isSelected &&
                          "ring-2 ring-foreground/80 ring-offset-1 ring-offset-card",
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-between font-mono text-xs text-muted-foreground">
            <span>{firstDate}</span>
            <span>{midDate}</span>
            <span>{lastDate}</span>
          </div>
        </CardContent>
      </Card>

      {/* Breakdowns */}
      <div className="grid gap-4 md:grid-cols-3">
        <BreakdownCard
          title="Top Referers"
          icon={<GlobeIcon className="size-4" />}
          items={data.top_referers}
          total={data.total_clicks}
        />
        <BreakdownCard
          title="Devices"
          icon={<MonitorSmartphoneIcon className="size-4" />}
          items={data.devices}
          total={data.total_clicks}
        />
        <BreakdownCard
          title="Browsers"
          icon={<CompassIcon className="size-4" />}
          items={data.browsers}
          total={data.total_clicks}
        />
      </div>
    </div>
  );
}
