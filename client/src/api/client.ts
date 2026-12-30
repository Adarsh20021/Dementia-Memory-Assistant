/**
 * Fetch wrapper for the Express API.
 *  - Access token lives only in memory (never localStorage).
 *  - The refresh token is an httpOnly cookie; on a 401 we refresh once
 *    (single-flight) and retry.
 *  - Errors become ApiError with the server's friendly message.
 */
import { androidApp } from '../native';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[],
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let onSessionLost: (() => void) | null = null;

export const setAccessToken = (t: string | null) => {
  accessToken = t;
};
export const setOnSessionLost = (fn: () => void) => {
  onSessionLost = fn;
};

type RefreshResult = {
  accessToken: string;
  user: { id: string; name: string; role: 'caregiver' | 'patient' };
};
type SessionRole = 'caregiver' | 'patient';
let currentRole: SessionRole | null = null;
/** Which role this tab is signed in as (each role has its own refresh cookie). */
export const setSessionRole = (r: SessionRole | null) => {
  currentRole = r;
};
export const getSessionRole = () => currentRole;

const REFRESH_RETRY_MS = [1500, 4000, 8000];
let unreachable = false;
/** True when the last refresh got no real answer (no internet, server down). */
export const serverUnreachable = () => unreachable;
const refreshing = new Map<string, Promise<RefreshResult | null>>();

/**
 * Only a 4xx answer means "not signed in". When the server is waking up, busy
 * or briefly offline, try again instead of signing the person out.
 */
async function postRefresh(role: SessionRole | null): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const last = attempt === REFRESH_RETRY_MS.length;
    try {
      const r = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(role ? { role } : {}),
      });
      if (last || (r.status < 500 && r.status !== 429)) return r;
    } catch (err) {
      if (last) throw err;
    }
    await new Promise((done) => setTimeout(done, REFRESH_RETRY_MS[attempt]));
  }
}

/**
 * Single-flight refresh for one role (or the current role). Resolves null
 * when there is no valid session for it.
 */
export function refreshSession(role: SessionRole | null = currentRole): Promise<RefreshResult | null> {
  const key = role ?? 'any';
  let p = refreshing.get(key);
  if (!p) {
    p = postRefresh(role)
      .then(async (r) => {
        unreachable = r.status >= 500 || r.status === 429;
        if (!r.ok) return null;
        const data = (await r.json()) as RefreshResult;
        accessToken = data.accessToken;
        currentRole = data.user.role;
        return data;
      })
      .catch(() => {
        unreachable = true;
        return null;
      })
      .finally(() => {
        refreshing.delete(key);
      });
    refreshing.set(key, p);
  }
  return p;
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  form?: FormData;
  signal?: AbortSignal;
}

async function rawFetch(path: string, opts: Options): Promise<Response> {
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  return fetch(path, {
    method: opts.method ?? (body ? 'POST' : 'GET'),
    headers,
    body,
    credentials: 'include',
    signal: opts.signal,
  });
}

/** Reading is safe to repeat, so ride out a short network drop or a server that is just waking. */
async function fetchPatiently(path: string, opts: Options): Promise<Response> {
  const isRead = !opts.form && opts.body === undefined && (opts.method ?? 'GET') === 'GET';
  const waits = isRead ? [1000, 3000] : [];
  for (const wait of waits) {
    try {
      const res = await rawFetch(path, opts);
      if (![429, 502, 503, 504].includes(res.status)) return res;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') throw err;
    }
    await new Promise((done) => setTimeout(done, wait));
  }
  return rawFetch(path, opts);
}

async function withAuth(path: string, opts: Options): Promise<Response> {
  let res: Response;
  try {
    res = await fetchPatiently(path, opts);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Please check the connection.');
  }
  if (res.status === 401 && !path.startsWith('/api/auth/')) {
    const ok = await refreshSession();
    if (ok) res = await rawFetch(path, opts);
    else onSessionLost?.();
  }
  return res;
}

async function toError(res: Response): Promise<ApiError> {
  try {
    const data = await res.json();
    return new ApiError(
      res.status,
      data?.error?.code ?? 'ERROR',
      data?.error?.message ?? 'Something went wrong.',
      data?.error?.details,
    );
  } catch {
    return new ApiError(res.status, 'ERROR', 'Something went wrong. Please try again.');
  }
}

export async function api<T = unknown>(path: string, opts: Options = {}): Promise<T> {
  const res = await withAuth(path, opts);
  // 422 from photo enrollment still carries a useful body.
  if (!res.ok && res.status !== 422) throw await toError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Authenticated binary download (photos, exports). */
export async function apiBlob(path: string): Promise<Blob> {
  const res = await withAuth(path, {});
  if (!res.ok) throw await toError(res);
  return res.blob();
}

/** Saves a Blob as a file download. */
export function saveBlob(blob: Blob, filename: string) {
  const app = androidApp();
  if (app) {
    const reader = new FileReader();
    reader.onload = () =>
      app.saveFile(
        filename,
        blob.type || 'application/octet-stream',
        String(reader.result).split(',')[1] ?? '',
      );
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Free hosting puts the face service to sleep and waking takes about a minute.
 * Keep trying quietly instead of making the person press the button again.
 */
export async function whenFaceServiceReady<T>(
  call: () => Promise<T>,
  onWaiting?: () => void,
  maxWaitMs = 100_000,
): Promise<T> {
  const until = Date.now() + maxWaitMs;
  for (;;) {
    try {
      return await call();
    } catch (err) {
      const waking = err instanceof ApiError && err.code === 'FACE_SERVICE_UNAVAILABLE';
      if (!waking || Date.now() + 5000 > until) throw err;
      onWaiting?.();
      await new Promise((done) => setTimeout(done, 5000));
    }
  }
}
