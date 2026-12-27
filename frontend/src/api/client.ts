const TOKEN_KEY = "krikbuzz_token";
const RAW_API_URL =
  import.meta.env.VITE_API_URL || "https://krikbuzz-live-piwp.onrender.com";
const API_BASE = RAW_API_URL.replace(/\/+$/, "");

export class ApiError extends Error {
  status: number;
  retryAfterSec?: number;

  constructor(message: string, status: number, retryAfterSec?: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const res = await fetch(`${API_BASE}/api${normalizedPath}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const headerRetry = Number(res.headers.get("Retry-After") || "");
    const retryAfterSec =
      typeof data.retryAfterSec === "number"
        ? data.retryAfterSec
        : Number.isFinite(headerRetry) && headerRetry > 0
          ? headerRetry
          : undefined;
    throw new ApiError(data.error || "Request failed", res.status, retryAfterSec);
  }
  return data as T;
}