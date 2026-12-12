import { ApiErrorDetail, ApiErrorPayload } from './types';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details: ApiErrorDetail[];

  constructor(message: string, status: number, code: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let getTokenFn: () => string | null = () => null;
let onUnauthorizedFn: () => void = () => {};

/**
 * Registers token provider and 401 handler from AuthContext so every API call stays consistent.
 */
export function configureApiAuth(
  tokenProvider: () => string | null,
  onUnauthorized: () => void,
): void {
  getTokenFn = tokenProvider;
  onUnauthorizedFn = onUnauthorized;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  skipAuth?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const token = options.skipAuth ? null : getTokenFn();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (response.status === 401 && !options.skipAuth) {
    onUnauthorizedFn();
  }

  let parsedBody: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    parsedBody = await response.json();
  }

  if (!response.ok) {
    const errPayload = parsedBody as ApiErrorPayload | null;
    throw new ApiError(
      errPayload?.error?.message ?? `Request failed (${response.status})`,
      response.status,
      errPayload?.error?.code ?? 'REQUEST_FAILED',
      errPayload?.error?.details ?? [],
    );
  }

  return parsedBody as T;
}
