import type { ApiError } from "../bindings/ApiError";
import { clearToken, getToken } from "../auth/token";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export class ApiClientError extends Error {
  readonly status: number;
  readonly body: ApiError | null;

  constructor(status: number, body: ApiError | null) {
    super(body?.message ?? `Request failed with status ${status}`);
    this.name = "ApiClientError";
    this.status = status;
    this.body = body;
  }
}

async function parseErrorBody(res: Response): Promise<ApiError | null> {
  try {
    const data: unknown = await res.json();
    if (typeof data === "object" && data !== null) {
      if ("code" in data && "message" in data) {
        return data as ApiError;
      }
      if ("error" in data && "description" in data) {
        const locoErr = data as { error?: unknown; description?: unknown };
        return {
          code: String(locoErr.error ?? "error"),
          message: String(locoErr.description ?? "Request failed"),
          details: data,
        };
      }
      if (
        "errors" in data &&
        typeof data.errors === "object" &&
        data.errors !== null
      ) {
        const messages: string[] = [];
        for (const entries of Object.values(
          data.errors as Record<string, unknown>,
        )) {
          if (!Array.isArray(entries)) continue;
          for (const entry of entries) {
            if (typeof entry === "object" && entry !== null) {
              const e = entry as { message?: unknown; code?: unknown };
              if (typeof e.message === "string" && e.message.trim()) {
                messages.push(e.message.trim());
              } else if (typeof e.code === "string" && e.code.trim()) {
                messages.push(e.code.trim());
              }
            } else if (typeof entry === "string" && entry.trim()) {
              messages.push(entry.trim());
            }
          }
        }
        if (messages.length > 0) {
          return {
            code: "validation_error",
            message: messages.join(" "),
            details: data,
          };
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function request<T>(
  method: HttpMethod,
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const token = getToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.ok) {
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  const errorBody = await parseErrorBody(res);

  if (
    res.status === 401 &&
    !path.startsWith("/api/auth/login") &&
    token !== null &&
    getToken() === token
  ) {
    clearToken();
    if (window.location.pathname !== "/login") {
      window.location.href = "/login";
    }
  }

  throw new ApiClientError(res.status, errorBody);
}

export function get<T>(path: string): Promise<T> {
  return request<T>("GET", path);
}

export function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>("POST", path, body);
}

export function put<T>(path: string, body: unknown): Promise<T> {
  return request<T>("PUT", path, body);
}

export function patch<T>(path: string, body: unknown): Promise<T> {
  return request<T>("PATCH", path, body);
}

export function del(path: string): Promise<void> {
  return request<void>("DELETE", path);
}
