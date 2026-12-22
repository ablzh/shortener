import { useSyncExternalStore } from "react";

const TOKEN_KEY = "auth_token";
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === TOKEN_KEY) {
      listener();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

export function getToken(): string | null {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(t: string): void {
  window.localStorage.setItem(TOKEN_KEY, t);
  notifyListeners();
}

export function clearToken(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  notifyListeners();
}

export function useAuthToken(): string | null {
  return useSyncExternalStore(subscribe, getToken, () => null);
}

export function useIsAuthenticated(): boolean {
  return useAuthToken() !== null;
}
