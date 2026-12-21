import { z } from "zod";

const configuredUrl = process.env.EXPO_PUBLIC_API_URL || "https://petroz-backend.onrender.com";
export const API_URL = configuredUrl.replace(/\/$/, "");
let currentToken: string | null = null;
let onUnauthorized: (() => void) | undefined;

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}
export function configureAuth(token: string | null, expire?: () => void) {
  currentToken = token;
  onUnauthorized = expire;
}
export interface ApiOptions { method?: string; body?: unknown; signal?: AbortSignal; public?: boolean }
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const token = currentToken;
  // Tells the server this is the mobile app, so the session does not expire like a web one.
  const headers: Record<string, string> = { Accept: "application/json", "X-Client": "mobile" };
  if (token && !options.public) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const controller = new AbortController();
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort);
  if (options.signal?.aborted) controller.abort();
  const timeout = setTimeout(abort, 30_000);
  try {
    const response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? "GET", headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      signal: controller.signal,
    });
    if (response.status === 401 && token && token === currentToken && !options.public) onUnauthorized?.();
    const text = await response.text();
    let data: unknown;
    try { data = text ? JSON.parse(text) : null; }
    catch { throw new ApiError(`The server returned an unreadable response (${response.status}).`, response.status); }
    if (!response.ok) {
      const error = z.object({ error: z.string() }).safeParse(data);
      throw new ApiError(error.success ? error.data.error : `Request failed (${response.status}).`, response.status);
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const write = !options.public && !["GET", "HEAD", "OPTIONS"].includes((options.method ?? "GET").toUpperCase());
    if (write) throw new ApiError("The connection was interrupted. The server may have saved this change. Check the records before saving again.", 0);
    if (controller.signal.aborted) throw new ApiError(options.signal?.aborted ? "Request cancelled." : "The request timed out. Check your connection and try again.", 0);
    throw new ApiError(error instanceof Error ? error.message : "Unable to connect to Petroz.", 0);
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}
export function scoped(path: string, outletId: string): string {
  return `${path}${path.includes("?") ? "&" : "?"}outletId=${encodeURIComponent(outletId)}`;
}
export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
