import { ApiError } from '../models/api';
import type { ApiEnvelope } from '../models/api';
import {
  clearToken,
  getRefreshToken,
  getToken,
  setTokens,
} from './tokenStorage';

const BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1';

// Registered by the app so a 401 anywhere can drive a global logout/redirect without the
// client importing the Redux store (avoids a circular dependency).
let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(fn: () => void): void {
  unauthorizedHandler = fn;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  /**
   * Sent as JSON. Typed as an object so that a body which is JSON already does not compile:
   * it would be encoded twice, and the server refuses that.
   */
  body?: object;
  query?: Record<string, string | number | boolean | undefined>;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  let url = BASE_URL + path;
  if (query) {
    const qs = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') qs.append(key, String(value));
    }
    const s = qs.toString();
    if (s) url += `?${s}`;
  }
  return url;
}

function extractMessage(json: unknown, status: number): string {
  if (json && typeof json === 'object' && 'message' in json) {
    const m = (json as { message: unknown }).message;
    if (Array.isArray(m)) return m.join(', ');
    if (typeof m === 'string') return m;
  }
  return `Request failed (${status})`;
}

// Without this a server that takes a request and never answers keeps the console waiting.
const TIME_LIMIT_MS = 15_000;

interface Answer {
  ok: boolean;
  status: number;
  json: unknown;
}

/**
 * Sends a request and reads the answer. Throws an ApiError with a sentence for people when there
 * is none. That includes one that is not JSON: it comes from something in front of the server,
 * like a proxy that cannot reach it.
 *
 * An action has no time limit, because it may be going through after all, and nobody should be
 * told to just try that again. Reading, signing in and renewing the session can be repeated.
 */
async function send(
  path: string,
  { method = 'GET', body, query }: RequestOptions,
  token?: string | null,
): Promise<Answer> {
  const canRepeat = method === 'GET' || path.startsWith('/auth/');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const res = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: canRepeat ? AbortSignal.timeout(TIME_LIMIT_MS) : undefined,
    });
    return { ok: res.ok, status: res.status, json: await res.json() };
  } catch {
    throw new ApiError(
      0,
      canRepeat
        ? "Couldn't reach the server. Check your connection, or try again in a moment."
        : 'No answer from the server. Check whether this went through before you try again.',
    );
  }
}

// Single-flight refresh: a burst of concurrent 401s triggers exactly ONE /auth/refresh, and
// every caller awaits the same result.
let refreshInFlight: Promise<boolean> | null = null;

/**
 * Swaps the stored tokens for new ones. False when the session is over: the server refused it,
 * or it was signed out meanwhile. Anything else that goes wrong (no connection, 429, 5xx)
 * throws, because it says nothing about the session. The tokens stay, for the next request.
 */
async function refreshSession(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;

  // No bearer — the refresh guard reads the token from the body (RefreshTokenDto).
  const { ok, status, json } = await send('/auth/refresh', {
    method: 'POST',
    body: { refreshToken },
  });

  // Another tab was quicker to renew the session, or signed out: what is stored now counts.
  const stored = getRefreshToken();
  if (stored !== refreshToken) return stored !== null;

  if (status === 401) return false;
  const data = (
    json as ApiEnvelope<{ accessToken: string; refreshToken: string }> | null
  )?.data;
  if (!ok || !data?.accessToken || !data?.refreshToken) {
    throw new ApiError(status, extractMessage(json, status));
  }
  setTokens(data.accessToken, data.refreshToken); // rotation: store BOTH new tokens
  return true;
}

/**
 * Typed fetch against the backend. Adds the bearer token, sends/parses JSON, unwraps the
 * { success, data } success envelope, and throws an ApiError (with status + a readable
 * message) on any non-2xx, and with status 0 when there is no answer.
 *
 * On a 401 it transparently refreshes the session ONCE (via the stored refresh token) and
 * retries the request; only if the server refuses the refresh does it clear the session and fire
 * the global unauthorized handler. `retry` is internal — set on the post-refresh re-attempt so a
 * still-401 response can't loop. A 401 on an /auth/* route is about that request and not about the
 * session, such as a wrong password on login, so it is an error like any other.
 */
export async function apiFetch<T>(
  path: string,
  opts: RequestOptions = {},
  retry = false,
): Promise<T> {
  const token = getToken();
  const { ok, status, json } = await send(path, opts, token);

  if (status === 401 && !path.startsWith('/auth/')) {
    if (!retry && getRefreshToken()) {
      // Another request or another tab may have done that since this one was sent.
      const isRenewed = getToken() !== token;
      if (!isRenewed && !refreshInFlight) {
        refreshInFlight = refreshSession().finally(() => {
          refreshInFlight = null;
        });
      }
      if (isRenewed || (await refreshInFlight)) {
        return apiFetch<T>(path, opts, true);
      }
    }
    clearToken();
    unauthorizedHandler?.();
    throw new ApiError(401, 'Your session has expired — please sign in again.');
  }

  if (!ok) {
    throw new ApiError(status, extractMessage(json, status));
  }

  return (json as ApiEnvelope<T>).data;
}
