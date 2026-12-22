import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { fetchEventSource } from "@microsoft/fetch-event-source";
import { clearToken, getToken, useAuthToken } from "@/auth/token";
import type { LinkAnalyticsResponse } from "@/bindings/LinkAnalyticsResponse";
import type { LinkClickedEvent } from "@/bindings/LinkClickedEvent";
import type { LinkDeletedEvent } from "@/bindings/LinkDeletedEvent";
import type { LinkResponse } from "@/bindings/LinkResponse";
import type { LinkStatus } from "@/bindings/LinkStatus";
import type { Page } from "@/bindings/Page";

export type RealtimeConnectionStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "offline";

export type RealtimeMessage =
  | { type: "link.created"; payload: LinkResponse }
  | { type: "link.updated"; payload: LinkResponse }
  | { type: "link.deleted"; payload: LinkDeletedEvent }
  | { type: "link.clicked"; payload: LinkClickedEvent }
  | { type: "resync" };

interface LinksQueryParams {
  page?: number;
  search?: string;
  statusFilter?: LinkStatus | "";
}

interface RealtimeContextValue {
  status: RealtimeConnectionStatus;
  highlightedIds: ReadonlySet<number>;
  subscribe: (listener: (msg: RealtimeMessage) => void) => () => void;
}

class FatalSseError extends Error {}

const ANALYTICS_DEBOUNCE_MS = 500;
const HIGHLIGHT_DURATION_MS = 1400;
const MAX_RETRY_DELAY_MS = 15_000;
const HIDDEN_RESYNC_THRESHOLD_MS = 5_000;
const RESYNC_JITTER_MIN_MS = 1_000;
const RESYNC_JITTER_MAX_MS = 3_000;

const RealtimeContext = createContext<RealtimeContextValue>({
  status: "connecting",
  highlightedIds: new Set<number>(),
  subscribe: () => () => {},
});

function matchesLinkQuery(
  link: LinkResponse,
  search: string,
  statusFilter: LinkStatus | "",
): boolean {
  if (statusFilter && link.status !== statusFilter) {
    return false;
  }
  const term = search.trim().toLowerCase();
  if (!term) return true;
  return (
    link.slug.toLowerCase().includes(term) ||
    link.original_url.toLowerCase().includes(term) ||
    (link.title ?? "").toLowerCase().includes(term)
  );
}

function parseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const token = useAuthToken();

  const [status, setStatus] = useState<RealtimeConnectionStatus>(() =>
    typeof navigator !== "undefined" && !navigator.onLine
      ? "offline"
      : "connecting",
  );
  const [highlightedIds, setHighlightedIds] = useState<Set<number>>(
    () => new Set(),
  );
  const [reconnectNonce, setReconnectNonce] = useState(0);

  const listenersRef = useRef<Set<(msg: RealtimeMessage) => void>>(new Set());
  const highlightTimersRef = useRef<Map<number, number>>(new Map());
  const analyticsTimersRef = useRef<Map<number, number>>(new Map());
  const resyncTimerRef = useRef<number | null>(null);
  const hasConnectedRef = useRef(false);

  const subscribe = useCallback(
    (listener: (msg: RealtimeMessage) => void) => {
      listenersRef.current.add(listener);
      return () => {
        listenersRef.current.delete(listener);
      };
    },
    [],
  );

  const emitToListeners = useCallback((msg: RealtimeMessage) => {
    for (const listener of listenersRef.current) {
      listener(msg);
    }
  }, []);

  const flashHighlight = useCallback((linkId: number) => {
    const existing = highlightTimersRef.current.get(linkId);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }
    setHighlightedIds((prev) => {
      if (prev.has(linkId)) return prev;
      const next = new Set(prev);
      next.add(linkId);
      return next;
    });
    const timer = window.setTimeout(() => {
      highlightTimersRef.current.delete(linkId);
      setHighlightedIds((prev) => {
        if (!prev.has(linkId)) return prev;
        const next = new Set(prev);
        next.delete(linkId);
        return next;
      });
    }, HIGHLIGHT_DURATION_MS);
    highlightTimersRef.current.set(linkId, timer);
  }, []);

  const scheduleAnalyticsRefresh = useCallback(
    (linkId: number) => {
      const existing = analyticsTimersRef.current.get(linkId);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }
      const timer = window.setTimeout(() => {
        analyticsTimersRef.current.delete(linkId);
        void queryClient.invalidateQueries({
          queryKey: ["link-analytics", linkId],
        });
      }, ANALYTICS_DEBOUNCE_MS);
      analyticsTimersRef.current.set(linkId, timer);
    },
    [queryClient],
  );

  const resyncAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["links"] });
    void queryClient.invalidateQueries({ queryKey: ["link-analytics"] });
  }, [queryClient]);

  const clearPendingResync = useCallback(() => {
    if (resyncTimerRef.current !== null) {
      window.clearTimeout(resyncTimerRef.current);
      resyncTimerRef.current = null;
    }
  }, []);

  const scheduleJitteredResync = useCallback(() => {
    if (resyncTimerRef.current !== null) {
      return;
    }
    const delayMs =
      RESYNC_JITTER_MIN_MS +
      Math.floor(
        Math.random() * (RESYNC_JITTER_MAX_MS - RESYNC_JITTER_MIN_MS + 1),
      );
    resyncTimerRef.current = window.setTimeout(() => {
      resyncTimerRef.current = null;
      resyncAll();
    }, delayMs);
  }, [resyncAll]);

  const applyLinkCreated = useCallback(
    (created: LinkResponse) => {
      const entries = queryClient.getQueriesData<Page<LinkResponse>>({
        queryKey: ["links"],
      });

      for (const [queryKey, data] of entries) {
        if (!data) continue;
        const params = (queryKey[1] ?? {}) as LinksQueryParams;
        const page = params.page ?? 1;
        const search = params.search ?? "";
        const statusFilter = params.statusFilter ?? "";

        if (!matchesLinkQuery(created, search, statusFilter)) {
          continue;
        }
        if (data.items.some((item) => item.id === created.id)) {
          continue;
        }

        const totalItems = data.total_items + 1;
        const totalPages = Math.max(1, Math.ceil(totalItems / data.page_size));
        if (page === 1) {
          queryClient.setQueryData<Page<LinkResponse>>(queryKey, {
            ...data,
            items: [created, ...data.items].slice(0, data.page_size),
            total_items: totalItems,
            total_pages: totalPages,
          });
        } else {
          queryClient.setQueryData<Page<LinkResponse>>(queryKey, {
            ...data,
            total_items: totalItems,
            total_pages: totalPages,
          });
        }
      }

      // Reconcile authoritative ordering/pagination in background
      void queryClient.invalidateQueries({ queryKey: ["links"] });
      flashHighlight(created.id);
      emitToListeners({ type: "link.created", payload: created });
    },
    [emitToListeners, flashHighlight, queryClient],
  );

  const applyLinkUpdated = useCallback(
    (updated: LinkResponse) => {
      let needsListRefetch = false;
      const entries = queryClient.getQueriesData<Page<LinkResponse>>({
        queryKey: ["links"],
      });

      for (const [queryKey, data] of entries) {
        if (!data) continue;
        const params = (queryKey[1] ?? {}) as LinksQueryParams;
        const search = params.search ?? "";
        const statusFilter = params.statusFilter ?? "";
        const idx = data.items.findIndex((item) => item.id === updated.id);
        const matches = matchesLinkQuery(updated, search, statusFilter);

        if (idx >= 0) {
          if (matches) {
            const nextItems = [...data.items];
            nextItems[idx] = updated;
            queryClient.setQueryData<Page<LinkResponse>>(queryKey, {
              ...data,
              items: nextItems,
            });
          } else {
            const totalItems = Math.max(0, data.total_items - 1);
            queryClient.setQueryData<Page<LinkResponse>>(queryKey, {
              ...data,
              items: data.items.filter((item) => item.id !== updated.id),
              total_items: totalItems,
              total_pages: Math.max(1, Math.ceil(totalItems / data.page_size)),
            });
            needsListRefetch = true;
          }
        } else if (matches) {
          needsListRefetch = true;
        }
      }

      if (needsListRefetch) {
        void queryClient.invalidateQueries({ queryKey: ["links"] });
      }

      const cachedAnalytics =
        queryClient.getQueryData<LinkAnalyticsResponse>([
          "link-analytics",
          updated.id,
        ]);
      if (cachedAnalytics) {
        queryClient.setQueryData<LinkAnalyticsResponse>(
          ["link-analytics", updated.id],
          {
            ...cachedAnalytics,
            link: updated,
          },
        );
        scheduleAnalyticsRefresh(updated.id);
      }

      flashHighlight(updated.id);
      emitToListeners({ type: "link.updated", payload: updated });
    },
    [emitToListeners, flashHighlight, queryClient, scheduleAnalyticsRefresh],
  );

  const applyLinkDeleted = useCallback(
    (deleted: LinkDeletedEvent) => {
      const entries = queryClient.getQueriesData<Page<LinkResponse>>({
        queryKey: ["links"],
      });

      for (const [queryKey, data] of entries) {
        if (!data) continue;
        const existed = data.items.some((item) => item.id === deleted.link_id);
        if (!existed) continue;

        const totalItems = Math.max(0, data.total_items - 1);
        queryClient.setQueryData<Page<LinkResponse>>(queryKey, {
          ...data,
          items: data.items.filter((item) => item.id !== deleted.link_id),
          total_items: totalItems,
          total_pages: Math.max(1, Math.ceil(totalItems / data.page_size)),
        });
      }

      void queryClient.invalidateQueries({ queryKey: ["links"] });
      void queryClient.invalidateQueries({
        queryKey: ["link-analytics", deleted.link_id],
      });
      emitToListeners({ type: "link.deleted", payload: deleted });
    },
    [emitToListeners, queryClient],
  );

  const applyLinkClicked = useCallback(
    (clicked: LinkClickedEvent) => {
      let needsListRefetch = false;
      const entries = queryClient.getQueriesData<Page<LinkResponse>>({
        queryKey: ["links"],
      });

      for (const [queryKey, data] of entries) {
        if (!data) continue;
        const params = (queryKey[1] ?? {}) as LinksQueryParams;
        const search = params.search ?? "";
        const statusFilter = params.statusFilter ?? "";
        const idx = data.items.findIndex((item) => item.id === clicked.link_id);

        if (idx >= 0) {
          const existing = data.items[idx];
          const updated: LinkResponse = {
            ...existing,
            clicks_count: clicked.clicks,
            status: clicked.status,
          };
          const matches = matchesLinkQuery(updated, search, statusFilter);

          if (matches) {
            const nextItems = [...data.items];
            nextItems[idx] = updated;
            queryClient.setQueryData<Page<LinkResponse>>(queryKey, {
              ...data,
              items: nextItems,
            });
          } else {
            const totalItems = Math.max(0, data.total_items - 1);
            queryClient.setQueryData<Page<LinkResponse>>(queryKey, {
              ...data,
              items: data.items.filter((item) => item.id !== clicked.link_id),
              total_items: totalItems,
              total_pages: Math.max(1, Math.ceil(totalItems / data.page_size)),
            });
            needsListRefetch = true;
          }
        } else if (statusFilter && statusFilter === clicked.status) {
          // A link outside this filtered page may now belong to this status filter (e.g., limit_reached).
          needsListRefetch = true;
        }
      }

      if (needsListRefetch) {
        void queryClient.invalidateQueries({ queryKey: ["links"] });
      }

      const cachedAnalytics =
        queryClient.getQueryData<LinkAnalyticsResponse>([
          "link-analytics",
          clicked.link_id,
        ]);
      if (cachedAnalytics) {
        queryClient.setQueryData<LinkAnalyticsResponse>(
          ["link-analytics", clicked.link_id],
          {
            ...cachedAnalytics,
            link: {
              ...cachedAnalytics.link,
              clicks_count: clicked.clicks,
              status: clicked.status,
            },
          },
        );
        scheduleAnalyticsRefresh(clicked.link_id);
      }

      flashHighlight(clicked.link_id);
      emitToListeners({ type: "link.clicked", payload: clicked });
    },
    [emitToListeners, flashHighlight, queryClient, scheduleAnalyticsRefresh],
  );

  // Listen to browser online/offline & long tab sleep to recover quickly.
  useEffect(() => {
    let hiddenAt: number | null = null;

    const handleOffline = () => {
      clearPendingResync();
      setStatus("offline");
    };
    const handleOnline = () => {
      setStatus("reconnecting");
      setReconnectNonce((n) => n + 1);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else if (
        document.visibilityState === "visible" &&
        hiddenAt !== null &&
        Date.now() - hiddenAt > HIDDEN_RESYNC_THRESHOLD_MS
      ) {
        hiddenAt = null;
        resyncAll();
      }
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [clearPendingResync, resyncAll]);

  // Clean up highlight, debounce, and resync timers on unmount.
  useEffect(() => {
    const highlightTimers = highlightTimersRef.current;
    const analyticsTimers = analyticsTimersRef.current;
    return () => {
      clearPendingResync();
      for (const id of highlightTimers.values()) {
        window.clearTimeout(id);
      }
      highlightTimers.clear();
      for (const id of analyticsTimers.values()) {
        window.clearTimeout(id);
      }
      analyticsTimers.clear();
    };
  }, [clearPendingResync]);

  // Main SSE connection lifecycle (Bearer JWT via fetch streaming).
  useEffect(() => {
    if (!token) {
      return;
    }

    const controller = new AbortController();
    let retryAttempt = 0;

    setStatus(hasConnectedRef.current ? "reconnecting" : "connecting");

    void fetchEventSource("/api/realtime/events", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "text/event-stream",
      },
      signal: controller.signal,
      openWhenHidden: true,
      async onopen(response) {
        if (response.status === 401) {
          clearPendingResync();
          if (getToken() === token) {
            clearToken();
            if (window.location.pathname !== "/login") {
              window.location.href = "/login";
            }
          }
          throw new FatalSseError("Unauthorized");
        }

        const contentType = response.headers.get("content-type") ?? "";
        if (!response.ok || !contentType.includes("text/event-stream")) {
          throw new Error(`Unexpected SSE response: ${response.status}`);
        }

        const isReconnect = hasConnectedRef.current;
        hasConnectedRef.current = true;
        retryAttempt = 0;
        setStatus("connected");

        if (isReconnect) {
          scheduleJitteredResync();
        }
      },
      onmessage(msg) {
        if (!msg.event || !msg.data) return;

        switch (msg.event) {
          case "link.created": {
            const payload = parseJson<LinkResponse>(msg.data);
            if (payload) applyLinkCreated(payload);
            break;
          }
          case "link.updated": {
            const payload = parseJson<LinkResponse>(msg.data);
            if (payload) applyLinkUpdated(payload);
            break;
          }
          case "link.deleted": {
            const payload = parseJson<LinkDeletedEvent>(msg.data);
            if (payload) applyLinkDeleted(payload);
            break;
          }
          case "link.clicked": {
            const payload = parseJson<LinkClickedEvent>(msg.data);
            if (payload) applyLinkClicked(payload);
            break;
          }
          case "resync": {
            scheduleJitteredResync();
            emitToListeners({ type: "resync" });
            break;
          }
          default:
            break;
        }
      },
      onclose() {
        clearPendingResync();
        if (!controller.signal.aborted) {
          // Force reconnection with backoff if the server restarts or closes the stream.
          throw new Error("SSE stream closed");
        }
      },
      onerror(err) {
        clearPendingResync();
        if (controller.signal.aborted || err instanceof FatalSseError) {
          throw err;
        }
        setStatus(navigator.onLine ? "reconnecting" : "offline");
        const baseDelay = Math.min(
          MAX_RETRY_DELAY_MS,
          1000 * 2 ** Math.min(retryAttempt, 5),
        );
        retryAttempt += 1;
        const jitter = Math.floor(Math.random() * 400);
        return baseDelay + jitter;
      },
    }).catch(() => {
      // Aborted or fatal errors are already handled above.
    });

    return () => {
      clearPendingResync();
      controller.abort();
    };
  }, [
    token,
    reconnectNonce,
    applyLinkClicked,
    applyLinkCreated,
    applyLinkDeleted,
    applyLinkUpdated,
    clearPendingResync,
    emitToListeners,
    scheduleJitteredResync,
  ]);

  const value = useMemo<RealtimeContextValue>(
    () => ({
      status,
      highlightedIds,
      subscribe,
    }),
    [status, highlightedIds, subscribe],
  );

  return (
    <RealtimeContext.Provider value={value}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime(): RealtimeContextValue {
  return useContext(RealtimeContext);
}
