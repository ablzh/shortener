import { useSyncExternalStore } from "react";

export type ResolvedTheme = "light" | "dark";
type StoredTheme = ResolvedTheme | null;

const STORAGE_KEY = "color-scheme";
const listeners = new Set<() => void>();

function getSystemTheme(): ResolvedTheme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function readStoredTheme(): StoredTheme {
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    return val === "dark" || val === "light" ? val : null;
  } catch {
    return null;
  }
}

export function getResolvedTheme(): ResolvedTheme {
  return readStoredTheme() ?? getSystemTheme();
}

export function syncDocumentTheme(): void {
  const stored = readStoredTheme();
  const resolved = stored ?? getSystemTheme();
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", stored ?? "light dark");
  }
  document.documentElement.classList.toggle("dark", resolved === "dark");
  document.documentElement.classList.toggle("light", stored === "light");
}

function notify(): void {
  syncDocumentTheme();
  for (const listener of listeners) {
    listener();
  }
}

export function toggleTheme(): void {
  const current = getResolvedTheme();
  const target: ResolvedTheme = current === "dark" ? "light" : "dark";
  const system = getSystemTheme();

  try {
    if (target === system) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, target);
    }
  } catch {
    // Still apply visually even if storage is blocked
  }

  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", target === system ? "light dark" : target);
  }
  document.documentElement.classList.toggle("dark", target === "dark");
  document.documentElement.classList.toggle(
    "light",
    target === "light" && target !== system,
  );

  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);

  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  const handleMediaChange = () => {
    // Never remove a stored override on OS change; only re-sync resolved theme
    syncDocumentTheme();
    listener();
  };
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      notify();
    }
  };

  mq.addEventListener("change", handleMediaChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    mq.removeEventListener("change", handleMediaChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribe, getResolvedTheme, () => "light");
}
