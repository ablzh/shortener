import { useEffect } from "react";
import type { LinkResponse } from "@/bindings/LinkResponse";

const MAX_SET_TIMEOUT_MS = 2_147_483_000;
const EXPIRY_CLOCK_BUFFER_MS = 300;

type ExpirableLink = Pick<LinkResponse, "is_active" | "status" | "expires_at">;

/**
 * Schedules a single timer for the nearest upcoming `expires_at` timestamp among
 * currently active links so lazily-computed expirations transition live in the UI.
 */
export function useExpirationTimer(
  links: ReadonlyArray<ExpirableLink>,
  onExpire: () => void,
): void {
  const nearestExpiryMs = links.reduce<number | null>((nearest, link) => {
    if (!link.is_active || link.status !== "active" || !link.expires_at) {
      return nearest;
    }
    const ts = Date.parse(link.expires_at);
    if (Number.isNaN(ts)) return nearest;
    return nearest === null || ts < nearest ? ts : nearest;
  }, null);

  useEffect(() => {
    if (nearestExpiryMs === null) {
      return;
    }

    let timerId: number | undefined;

    const schedule = () => {
      const remaining = nearestExpiryMs - Date.now() + EXPIRY_CLOCK_BUFFER_MS;
      if (remaining <= 0) {
        onExpire();
        return;
      }
      if (remaining > MAX_SET_TIMEOUT_MS) {
        timerId = window.setTimeout(schedule, MAX_SET_TIMEOUT_MS);
      } else {
        timerId = window.setTimeout(onExpire, remaining);
      }
    };

    const handleVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() >= nearestExpiryMs
      ) {
        onExpire();
      }
    };

    schedule();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [nearestExpiryMs, onExpire]);
}
