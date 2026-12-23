import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import {
  AlertCircleIcon,
  BarChart3Icon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  DownloadIcon,
  InfoIcon,
  Link2Icon,
  Loader2Icon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  QrCodeIcon,
  SearchIcon,
  ShieldCheckIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { ApiClientError } from "@/api/client";
import {
  createLink,
  deleteLink,
  listLinks,
  updateLink,
} from "@/api/links";
import type { LinkResponse } from "@/bindings/LinkResponse";
import type { LinkStatus } from "@/bindings/LinkStatus";
import { LinkFormNotice, NoticeLink } from "@/components/FormNotice";
import { LinkStatusBadge } from "@/components/LinkStatusBadge";
import { RealtimeStatusBadge } from "@/components/RealtimeStatusBadge";
import { useRealtime } from "@/realtime/RealtimeContext";
import { useExpirationTimer } from "@/realtime/useExpirationTimer";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toUtcIsoOrNull(localValue: string): string | null {
  if (!localValue.trim()) return null;
  const d = new Date(localValue);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatStatus(status: LinkStatus): string {
  return status.replace("_", " ");
}

export function Dashboard() {
  const queryClient = useQueryClient();
  const { status: realtimeStatus, highlightedIds, subscribe } = useRealtime();

  // Create form state
  const [originalUrl, setOriginalUrl] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [title, setTitle] = useState("");
  const [maxClicks, setMaxClicks] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  // List filter & pagination state
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<LinkStatus | "">("");
  const [page, setPage] = useState(1);

  // Active modals & feedback
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [qrLink, setQrLink] = useState<LinkResponse | null>(null);
  const [editingLink, setEditingLink] = useState<LinkResponse | null>(null);
  const [deletingLink, setDeletingLink] = useState<LinkResponse | null>(null);

  // Edit modal fields
  const [editUrl, setEditUrl] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editMaxClicks, setEditMaxClicks] = useState("");
  const [editExpiresAt, setEditExpiresAt] = useState("");
  const [editIsActive, setEditIsActive] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (!search.trim()) {
      setDebouncedSearch("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedSearch(search), 200);
    return () => window.clearTimeout(timer);
  }, [search]);

  const linksQuery = useQuery({
    queryKey: ["links", { page, search: debouncedSearch, statusFilter }],
    queryFn: () =>
      listLinks({
        page,
        pageSize: 15,
        search: debouncedSearch,
        status: statusFilter,
      }),
  });

  const createMutation = useMutation({
    mutationFn: createLink,
    onSuccess: () => {
      setOriginalUrl("");
      setCustomSlug("");
      setTitle("");
      setMaxClicks("");
      setExpiresAt("");
      setCreateError(null);
      setPage(1);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setCreateError(
        err instanceof ApiClientError
          ? err.status === 409
            ? "That custom slug is already taken or reserved. Please choose another."
            : err.message
          : "Failed to create link.",
      );
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      updateLink(id, { is_active: isActive }),
    onSuccess: (updated) => {
      setActionError(null);
      if (qrLink && qrLink.id === updated.id) {
        setQrLink(updated);
      }
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Failed to update link status.",
      );
    },
  });

  const editMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: number;
      payload: Parameters<typeof updateLink>[1];
    }) => updateLink(id, payload),
    onSuccess: () => {
      setEditingLink(null);
      setEditError(null);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setEditError(
        err instanceof ApiClientError ? err.message : "Failed to save changes.",
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteLink,
    onSuccess: () => {
      setDeletingLink(null);
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ["links"] });
    },
    onError: (err) => {
      setDeletingLink(null);
      setActionError(
        err instanceof ApiClientError ? err.message : "Failed to delete link.",
      );
    },
  });

  function handleCreateSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCreateError(null);

    const parsedMax = maxClicks.trim() ? Number(maxClicks.trim()) : null;
    if (
      parsedMax !== null &&
      (!Number.isInteger(parsedMax) || parsedMax <= 0)
    ) {
      setCreateError("Max clicks must be a positive whole number.");
      return;
    }

    createMutation.mutate({
      original_url: originalUrl.trim(),
      custom_slug: customSlug.trim() || null,
      title: title.trim() || null,
      max_clicks: parsedMax,
      expires_at: toUtcIsoOrNull(expiresAt),
    });
  }

  function openEditModal(link: LinkResponse) {
    setEditingLink(link);
    setEditUrl(link.original_url);
    setEditTitle(link.title ?? "");
    setEditMaxClicks(link.max_clicks !== null ? String(link.max_clicks) : "");
    setEditExpiresAt(toDatetimeLocalValue(link.expires_at));
    setEditIsActive(link.is_active);
    setEditError(null);
  }

  function handleEditSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingLink) return;
    setEditError(null);

    const parsedMax = editMaxClicks.trim()
      ? Number(editMaxClicks.trim())
      : null;
    if (
      parsedMax !== null &&
      (!Number.isInteger(parsedMax) || parsedMax <= 0)
    ) {
      setEditError("Max clicks must be a positive whole number.");
      return;
    }

    editMutation.mutate({
      id: editingLink.id,
      payload: {
        original_url: editUrl.trim(),
        title: editTitle.trim() || null,
        is_active: editIsActive,
        max_clicks: parsedMax,
        expires_at: toUtcIsoOrNull(editExpiresAt),
      },
    });
  }

  async function handleCopy(link: LinkResponse) {
    try {
      await navigator.clipboard.writeText(link.short_url);
      setCopiedId(link.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  }

  const pageData = linksQuery.data;

  const handleExpirationRefetch = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["links"] });
    void queryClient.invalidateQueries({ queryKey: ["link-analytics"] });
  }, [queryClient]);

  useExpirationTimer(pageData?.items ?? [], handleExpirationRefetch);

  // Keep open modals synchronized with real-time events from other tabs or click bursts.
  useEffect(() => {
    return subscribe((msg) => {
      if (msg.type === "link.updated") {
        setQrLink((prev) =>
          prev && prev.id === msg.payload.id ? msg.payload : prev,
        );
      } else if (msg.type === "link.clicked") {
        setQrLink((prev) =>
          prev && prev.id === msg.payload.link_id
            ? {
                ...prev,
                clicks_count: msg.payload.clicks,
                status: msg.payload.status,
              }
            : prev,
        );
      } else if (msg.type === "link.deleted") {
        setQrLink((prev) =>
          prev && prev.id === msg.payload.link_id ? null : prev,
        );
        setEditingLink((prev) =>
          prev && prev.id === msg.payload.link_id ? null : prev,
        );
        setDeletingLink((prev) =>
          prev && prev.id === msg.payload.link_id ? null : prev,
        );
      }
    });
  }, [subscribe]);

  // Also sync open QR modal if a link's status changed via expiry timer refetch.
  useEffect(() => {
    if (!qrLink || !pageData) return;
    const latest = pageData.items.find((item) => item.id === qrLink.id);
    if (
      latest &&
      (latest.status !== qrLink.status ||
        latest.updated_at !== qrLink.updated_at ||
        latest.clicks_count !== qrLink.clicks_count)
    ) {
      setQrLink(latest);
    }
  }, [pageData, qrLink]);

  return (
    <div className="flex flex-col gap-6">
      {/* Create Short Link Card */}
      <Card
        className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]"
        aria-labelledby="create-link-heading"
      >
        <CardHeader>
          <CardTitle>
            <h1
              id="create-link-heading"
              className="text-xl font-semibold tracking-tight sm:text-2xl"
            >
              Create Short Link
            </h1>
          </CardTitle>
          <CardDescription>
            Configure a custom slug, optional click limit, and expiration time.
          </CardDescription>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          <form
            onSubmit={handleCreateSubmit}
            className="flex flex-col gap-4"
            method="post"
          >
            <div className="flex flex-col gap-2">
              <Label htmlFor="dash-url">Destination URL</Label>
              <div className="relative">
                <Link2Icon
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="dash-url"
                  aria-describedby="create-link-notice"
                  name="original_url"
                  type="url"
                  placeholder="https://example.com/campaign"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={originalUrl}
                  onChange={(e) => {
                    setOriginalUrl(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  className="h-10 pl-9"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="dash-slug">Custom slug (optional)</Label>
                <Input
                  id="dash-slug"
                  name="custom_slug"
                  type="text"
                  placeholder="spring-launch"
                  minLength={3}
                  maxLength={32}
                  pattern={"[A-Za-z0-9_\\-]{3,32}"}
                  title="3–32 characters: letters, numbers, hyphens (-), or underscores (_)"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby="dash-slug-hint"
                  value={customSlug}
                  onChange={(e) => {
                    setCustomSlug(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  className="h-10 font-mono text-sm"
                />
                <span
                  id="dash-slug-hint"
                  className="text-xs leading-snug text-muted-foreground"
                >
                  3–32 chars (letters, numbers, - or _). Lowercased and
                  immutable.
                </span>
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="dash-title">Title (optional)</Label>
                <Input
                  id="dash-title"
                  name="title"
                  type="text"
                  placeholder="Spring Campaign"
                  maxLength={200}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  className="h-10"
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="dash-max-clicks">Max clicks (optional)</Label>
                <Input
                  id="dash-max-clicks"
                  name="max_clicks"
                  type="number"
                  min={1}
                  step={1}
                  placeholder="Unlimited"
                  value={maxClicks}
                  onChange={(e) => {
                    setMaxClicks(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  className="h-10"
                />
              </div>

              <div className="flex flex-col gap-2">
                <Label htmlFor="dash-expires">Expires at (optional)</Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    id="dash-expires"
                    name="expires_at"
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => {
                      setExpiresAt(e.target.value);
                      if (createError) setCreateError(null);
                    }}
                    className="h-10 flex-1"
                  />
                  {expiresAt && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setExpiresAt("")}
                      aria-label="Clear expiration date"
                      className="h-10 px-2.5"
                    >
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <LinkFormNotice id="create-link-notice" action="Create link" />
            <div className="flex items-center gap-3 pt-1">
              <Button
                type="submit"
                size="lg"
                disabled={createMutation.isPending}
                className="h-10 px-5"
              >
                {createMutation.isPending ? (
                  <>
                    <Loader2Icon
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Creating…
                  </>
                ) : (
                  <>
                    <PlusIcon className="size-4" aria-hidden="true" />
                    Create link
                  </>
                )}
              </Button>
            </div>
          </form>

          {createError && (
            <Alert variant="destructive">
              <AlertCircleIcon className="size-4" aria-hidden="true" />
              <AlertDescription>{createError}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Links List Card */}
      <Card
        className="shadow-sm [--card-spacing:--spacing(5)] sm:[--card-spacing:--spacing(6)]"
        aria-labelledby="links-heading"
      >
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <CardTitle>
              <h2 id="links-heading" className="text-lg font-semibold">
                Your Links
              </h2>
            </CardTitle>
            {pageData && (
              <Badge variant="secondary" className="font-mono tabular-nums">
                {pageData.total_items}
              </Badge>
            )}
            <RealtimeStatusBadge status={realtimeStatus} />
          </div>

          <search className="w-full sm:w-auto">
            <form
              className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
              onSubmit={(e) => e.preventDefault()}
              aria-label="Filter links"
            >
              <div className="relative w-full sm:w-60">
                <Label htmlFor="filter-search" className="sr-only">
                  Search links
                </Label>
                <SearchIcon
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="filter-search"
                  name="search"
                  type="search"
                  placeholder="Search slug, title, or URL…"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  className="h-10 pl-9 sm:h-9"
                />
              </div>

              <div className="w-full sm:w-44">
                <Label htmlFor="filter-status" className="sr-only">
                  Filter by status
                </Label>
                <Select
                  value={statusFilter || "all"}
                  onValueChange={(val) => {
                    setStatusFilter(val === "all" ? "" : (val as LinkStatus));
                    setPage(1);
                  }}
                >
                  <SelectTrigger
                    id="filter-status"
                    aria-label="Status"
                    className="w-full data-[size=default]:h-10 sm:data-[size=default]:h-9"
                  >
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent position="popper">
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="paused">Paused</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                    <SelectItem value="limit_reached">Limit reached</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </form>
          </search>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {actionError && (
            <Alert variant="destructive">
              <AlertCircleIcon className="size-4" aria-hidden="true" />
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          )}

          {linksQuery.isLoading ? (
            <div className="flex flex-col gap-3">
              <Skeleton className="h-11 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
            </div>
          ) : linksQuery.isError ? (
            <Alert variant="destructive">
              <AlertCircleIcon className="size-4" aria-hidden="true" />
              <AlertDescription>Failed to load your links.</AlertDescription>
            </Alert>
          ) : pageData && pageData.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed py-12 text-center">
              <div className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Link2Icon className="size-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium">No links found</p>
              <p className="max-w-sm text-xs text-muted-foreground">
                {search || statusFilter
                  ? "Try adjusting your search or status filter."
                  : "Create your first short link above to see it here."}
              </p>
            </div>
          ) : pageData ? (
            <>
              {/* Desktop Data Table */}
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="links-heading"
                className="hidden rounded-lg border lg:block"
              >
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="pl-3">Short Link</TableHead>
                      <TableHead>Destination</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Clicks</TableHead>
                      <TableHead className="pr-3 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageData.items.map((link) => {
                      const isHighlighted = highlightedIds.has(link.id);
                      return (
                      <TableRow
                        key={link.id}
                        className={cn(
                          "transition-colors duration-700",
                          isHighlighted && "bg-blue-500/8 dark:bg-blue-400/12",
                        )}
                      >
                        <TableCell className="pl-3 font-medium">
                          <div className="flex max-w-[145px] flex-col gap-0.5 xl:max-w-[180px]">
                            <a
                              href={`/s/${link.slug}`}
                              target="_blank"
                              rel="noreferrer"
                              title={`/s/${link.slug}`}
                              className="truncate font-mono text-sm font-medium text-primary underline-offset-4 hover:underline"
                            >
                              /s/{link.slug}
                            </a>
                            {link.title && (
                              <span
                                className="truncate text-xs text-muted-foreground"
                                title={link.title}
                              >
                                {link.title}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span
                            className="block max-w-[155px] truncate text-sm text-muted-foreground xl:max-w-[195px]"
                            title={link.original_url}
                          >
                            {link.original_url}
                          </span>
                        </TableCell>
                        <TableCell>
                          <LinkStatusBadge status={link.status} />
                        </TableCell>
                        <TableCell
                          className={cn(
                            "font-mono text-sm tabular-nums transition-colors duration-500",
                            isHighlighted && "font-semibold text-primary",
                          )}
                        >
                          {link.clicks_count}
                          {link.max_clicks !== null ? (
                            <span className="text-muted-foreground">
                              {" "}
                              / {link.max_clicks}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="pr-3 text-right">
                          <div className="inline-flex flex-nowrap items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopy(link)}
                              className="h-7 px-2 text-xs"
                            >
                              {copiedId === link.id ? (
                                <>
                                  <CheckIcon
                                    className="hidden size-3.5 text-emerald-600 xl:inline-block dark:text-emerald-400"
                                    aria-hidden="true"
                                  />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <CopyIcon
                                    className="hidden size-3.5 xl:inline-block"
                                    aria-hidden="true"
                                  />
                                  Copy
                                </>
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setQrLink(link)}
                              className="h-7 px-2 text-xs"
                            >
                              <QrCodeIcon
                                className="hidden size-3.5 xl:inline-block"
                                aria-hidden="true"
                              />
                              QR
                            </Button>
                            <Button
                              asChild
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                            >
                              <Link to={`/links/${link.id}`}>
                                <BarChart3Icon
                                  className="hidden size-3.5 xl:inline-block"
                                  aria-hidden="true"
                                />
                                Analytics
                              </Link>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={toggleMutation.isPending}
                              onClick={() =>
                                toggleMutation.mutate({
                                  id: link.id,
                                  isActive: !link.is_active,
                                })
                              }
                              className="h-7 px-2 text-xs"
                            >
                              {link.is_active ? (
                                <>
                                  <PauseIcon
                                    className="hidden size-3.5 xl:inline-block"
                                    aria-hidden="true"
                                  />
                                  Pause
                                </>
                              ) : (
                                <>
                                  <PlayIcon
                                    className="hidden size-3.5 xl:inline-block"
                                    aria-hidden="true"
                                  />
                                  Activate
                                </>
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openEditModal(link)}
                              className="h-7 px-2 text-xs"
                            >
                              <PencilIcon
                                className="hidden size-3.5 xl:inline-block"
                                aria-hidden="true"
                              />
                              Edit
                            </Button>
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              onClick={() => setDeletingLink(link)}
                              className="h-7 px-2 text-xs"
                            >
                              <Trash2Icon
                                className="hidden size-3.5 xl:inline-block"
                                aria-hidden="true"
                              />
                              Delete
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile & Tablet Stacked Cards */}
              <ul
                className="flex flex-col gap-3 lg:hidden"
                aria-label="Your short links"
              >
                {pageData.items.map((link) => {
                  const isHighlighted = highlightedIds.has(link.id);
                  return (
                  <li
                    key={link.id}
                    className={cn(
                      "flex min-w-0 flex-col gap-3 overflow-hidden rounded-xl border bg-card p-3.5 shadow-xs transition-colors duration-700",
                      isHighlighted &&
                        "border-blue-500/40 bg-blue-500/6 dark:border-blue-400/40 dark:bg-blue-400/10",
                    )}
                  >
                    <div className="flex min-w-0 items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <a
                          href={`/s/${link.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          title={`/s/${link.slug}`}
                          className="block truncate font-mono text-sm font-semibold text-primary underline-offset-4 hover:underline"
                        >
                          /s/{link.slug}
                        </a>
                        {link.title && (
                          <p
                            className="mt-0.5 truncate text-xs text-muted-foreground"
                            title={link.title}
                          >
                            {link.title}
                          </p>
                        )}
                      </div>
                      <LinkStatusBadge status={link.status} className="shrink-0" />
                    </div>

                    <div className="flex min-w-0 flex-col gap-1 text-xs">
                      <span className="font-medium text-muted-foreground">
                        Destination
                      </span>
                      <span
                        className="block min-w-0 truncate text-foreground"
                        title={link.original_url}
                      >
                        {link.original_url}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Clicks</span>
                      <span
                        className={cn(
                          "font-mono font-medium text-foreground tabular-nums transition-colors duration-500",
                          isHighlighted && "font-semibold text-primary",
                        )}
                      >
                        {link.clicks_count}
                        {link.max_clicks !== null ? ` / ${link.max_clicks}` : ""}
                      </span>
                    </div>

                    <Separator />

                    <div className="grid grid-cols-3 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleCopy(link)}
                        className="h-10 w-full px-2 text-xs"
                      >
                        {copiedId === link.id ? (
                          <>
                            <CheckIcon
                              className="size-3.5 text-emerald-600 dark:text-emerald-400"
                              aria-hidden="true"
                            />
                            Copied
                          </>
                        ) : (
                          <>
                            <CopyIcon
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            Copy
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setQrLink(link)}
                        className="h-10 w-full px-2 text-xs"
                      >
                        <QrCodeIcon className="size-3.5" aria-hidden="true" />
                        QR
                      </Button>
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="h-10 w-full px-2 text-xs"
                      >
                        <Link to={`/links/${link.id}`}>
                          <BarChart3Icon
                            className="size-3.5"
                            aria-hidden="true"
                          />
                          Analytics
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={toggleMutation.isPending}
                        onClick={() =>
                          toggleMutation.mutate({
                            id: link.id,
                            isActive: !link.is_active,
                          })
                        }
                        className="h-10 w-full px-2 text-xs"
                      >
                        {link.is_active ? (
                          <>
                            <PauseIcon
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            Pause
                          </>
                        ) : (
                          <>
                            <PlayIcon className="size-3.5" aria-hidden="true" />
                            Activate
                          </>
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(link)}
                        className="h-10 w-full px-2 text-xs"
                      >
                        <PencilIcon className="size-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => setDeletingLink(link)}
                        className="h-10 w-full px-2 text-xs"
                      >
                        <Trash2Icon className="size-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </li>
                  );
                })}
              </ul>

              {/* Pagination */}
              {pageData.total_pages > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">
                    Page {pageData.page} of {pageData.total_pages} (
                    {pageData.total_items} links)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pageData.page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeftIcon className="size-4" aria-hidden="true" />
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={pageData.page >= pageData.total_pages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      Next
                      <ChevronRightIcon className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </CardContent>
      </Card>

      {/* Dynamic QR Dialog */}
      <Dialog
        open={qrLink !== null}
        onOpenChange={(open) => {
          if (!open) setQrLink(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {qrLink && (
            <>
              <DialogHeader>
                <DialogTitle className="break-all">
                  QR Code — /s/{qrLink.slug}
                </DialogTitle>
                <DialogDescription className="font-mono text-xs break-all">
                  {qrLink.short_url}
                </DialogDescription>
              </DialogHeader>

              {qrLink.status === "active" ? (
                <div className="flex flex-col items-center gap-4 py-2">
                  <div className="inline-flex items-center justify-center rounded-xl border bg-white p-4 shadow-xs">
                    <img
                      src={`/qr/${qrLink.slug}?v=${encodeURIComponent(qrLink.updated_at)}`}
                      alt={`QR code for ${qrLink.short_url}`}
                      width={240}
                      height={240}
                      className="block size-60"
                    />
                  </div>
                  <p className="text-center text-xs leading-5 text-muted-foreground">
                    Opening this link counts as a visit. Share the{" "}
                    <NoticeLink to="/privacy">Privacy Notice</NoticeLink> with the QR code.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3 py-1">
                  <Alert role="status">
                    <InfoIcon className="size-4" aria-hidden="true" />
                    <AlertDescription>
                      This link is currently{" "}
                      <strong className="font-medium text-foreground">
                        {formatStatus(qrLink.status)}
                      </strong>
                      , so{" "}
                      <code className="font-mono text-xs">
                        /qr/{qrLink.slug}
                      </code>{" "}
                      returns{" "}
                      <strong className="font-medium text-foreground">
                        410 Gone
                      </strong>
                      .
                    </AlertDescription>
                  </Alert>
                </div>
              )}

              <DialogFooter>
                {qrLink.status === "active" ? (
                  <>
                    <Button asChild variant="outline" className="h-10 sm:h-9">
                      <Link
                        to={`/preview/${qrLink.slug}`}
                        onClick={() => setQrLink(null)}
                      >
                        <ShieldCheckIcon
                          className="size-4"
                          aria-hidden="true"
                        />
                        Open preview
                      </Link>
                    </Button>
                    <Button asChild className="h-10 sm:h-9">
                      <a
                        href={`/qr/${qrLink.slug}`}
                        download={`${qrLink.slug}.svg`}
                      >
                        <DownloadIcon className="size-4" aria-hidden="true" />
                        Download SVG
                      </a>
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 sm:h-9"
                      onClick={() => setQrLink(null)}
                    >
                      Close
                    </Button>
                    {!qrLink.is_active && (
                      <Button
                        type="button"
                        className="h-10 sm:h-9"
                        disabled={toggleMutation.isPending}
                        onClick={() =>
                          toggleMutation.mutate({
                            id: qrLink.id,
                            isActive: true,
                          })
                        }
                      >
                        {toggleMutation.isPending ? (
                          <Loader2Icon
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <PlayIcon className="size-4" aria-hidden="true" />
                        )}
                        Activate link to view QR
                      </Button>
                    )}
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Link Dialog */}
      <Dialog
        open={editingLink !== null}
        onOpenChange={(open) => {
          if (!open) setEditingLink(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          {editingLink && (
            <>
              <DialogHeader>
                <DialogTitle className="break-all">
                  Edit /s/{editingLink.slug}
                </DialogTitle>
                <DialogDescription>
                  Update destination, title, click cap, or expiration date. The
                  slug itself is immutable.
                </DialogDescription>
              </DialogHeader>

              <form
                id="edit-link-form"
                onSubmit={handleEditSubmit}
                className="flex flex-col gap-4"
                method="post"
              >
                <div className="flex flex-col gap-2">
                  <Label htmlFor="edit-slug">Slug (immutable)</Label>
                  <Input
                    id="edit-slug"
                    type="text"
                    value={editingLink.slug}
                    readOnly
                    disabled
                    className="h-10 font-mono"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="edit-url">Destination URL</Label>
                  <Input
                    id="edit-url"
                    aria-describedby="edit-link-notice"
                    name="original_url"
                    type="url"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                    value={editUrl}
                    onChange={(e) => {
                      setEditUrl(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    className="h-10"
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <Label htmlFor="edit-title">Title</Label>
                  <Input
                    id="edit-title"
                    name="title"
                    type="text"
                    maxLength={200}
                    placeholder="Optional label"
                    value={editTitle}
                    onChange={(e) => {
                      setEditTitle(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    className="h-10"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="edit-max-clicks">Max clicks</Label>
                    <Input
                      id="edit-max-clicks"
                      name="max_clicks"
                      type="number"
                      min={1}
                      step={1}
                      placeholder="Unlimited"
                      value={editMaxClicks}
                      onChange={(e) => {
                        setEditMaxClicks(e.target.value);
                        if (editError) setEditError(null);
                      }}
                      className="h-10"
                    />
                  </div>

                  <div className="flex flex-col gap-2">
                    <Label htmlFor="edit-expires">Expires at</Label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        id="edit-expires"
                        name="expires_at"
                        type="datetime-local"
                        value={editExpiresAt}
                        onChange={(e) => {
                          setEditExpiresAt(e.target.value);
                          if (editError) setEditError(null);
                        }}
                        className="h-10 flex-1"
                      />
                      {editExpiresAt && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setEditExpiresAt("")}
                          aria-label="Clear expiration date"
                          className="h-10 px-2.5"
                        >
                          <XIcon className="size-3.5" aria-hidden="true" />
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-lg border bg-muted/30 px-3.5 py-2.5">
                  <div className="flex flex-col gap-0.5">
                    <Label htmlFor="edit-active" className="cursor-pointer">
                      Link is active
                    </Label>
                    <span className="text-xs text-muted-foreground">
                      Paused links return 410 Gone on redirect and QR endpoints.
                    </span>
                  </div>
                  <Switch
                    id="edit-active"
                    checked={editIsActive}
                    onCheckedChange={setEditIsActive}
                  />
                </div>

                <LinkFormNotice id="edit-link-notice" action="Save changes" />

                {editError && (
                  <Alert variant="destructive">
                    <AlertCircleIcon className="size-4" aria-hidden="true" />
                    <AlertDescription>{editError}</AlertDescription>
                  </Alert>
                )}
              </form>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10 sm:h-9"
                  onClick={() => setEditingLink(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="edit-link-form"
                  className="h-10 sm:h-9"
                  disabled={editMutation.isPending}
                >
                  {editMutation.isPending ? (
                    <>
                      <Loader2Icon
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      Saving…
                    </>
                  ) : (
                    "Save changes"
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog
        open={deletingLink !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingLink(null);
        }}
      >
        <AlertDialogContent>
          {deletingLink && (
            <>
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-destructive/12 text-destructive">
                  <Trash2Icon className="size-5" aria-hidden="true" />
                </AlertDialogMedia>
                <AlertDialogTitle>Delete link?</AlertDialogTitle>
                <AlertDialogDescription>
                  Permanently delete{" "}
                  <strong className="font-mono text-foreground">
                    /s/{deletingLink.slug}
                  </strong>{" "}
                  and all of its recorded click analytics? Printed QR codes
                  pointing to this slug will stop working.
                </AlertDialogDescription>
              </AlertDialogHeader>

              <AlertDialogFooter>
                <AlertDialogCancel autoFocus className="h-10 sm:h-9">
                  Cancel
                </AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  className="h-10 sm:h-9"
                  disabled={deleteMutation.isPending}
                  onClick={(e) => {
                    e.preventDefault();
                    deleteMutation.mutate(deletingLink.id);
                  }}
                >
                  {deleteMutation.isPending ? (
                    <>
                      <Loader2Icon
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                      Deleting…
                    </>
                  ) : (
                    "Delete link"
                  )}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
