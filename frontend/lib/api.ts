import { useAuthStore } from '@/store/auth';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

/** An error answer from the API: HTTP status, the backend's error code and message, and any details. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

type Body = Record<string, unknown> | FormData | undefined;

/** One fetch wrapper: adds the token, unwraps `{ data }`, and turns error bodies into ApiError. */
async function request<T>(method: string, path: string, body?: Body, withMeta = false): Promise<T> {
  const token = useAuthStore.getState().token;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const response = await fetch(`${API_URL}/api/v1${path}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? (isForm ? (body as FormData) : JSON.stringify(body)) : undefined,
  }).catch(() => {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the LaneOS server. Check that the backend is running.');
  });

  if (response.status === 204) return undefined as T;
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) useAuthStore.getState().logout();
    throw new ApiError(response.status, json?.error?.code ?? 'ERROR', json?.error?.message ?? 'Something went wrong', json?.error?.details);
  }
  return (withMeta ? json : json.data) as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  /** For list endpoints: returns `{ data, meta }`. */
  getPaged: <T>(path: string) => request<T>('GET', path, undefined, true),
  post: <T>(path: string, body?: Body) => request<T>('POST', path, body),
  patch: <T>(path: string, body?: Body) => request<T>('PATCH', path, body),
  put: <T>(path: string, body?: Body) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
};

/** Uploaded files are served by the backend, so relative `/uploads/...` URLs need the API origin. */
export const fileUrl = (path: string): string => (path.startsWith('http') ? path : `${API_URL}${path}`);
