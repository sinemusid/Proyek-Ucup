import type { SheetsApiConfig } from '../types/finance';

export interface AuthUser {
  id: string;
  username: string;
  spreadsheetConfig: SheetsApiConfig;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export interface RestoreSessionsResponse {
  activeUserId: string | null;
  sessions: AuthSession[];
}

export class AuthApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
  }
}

// Keep the active Bearer session token strictly in memory (never in localStorage or sessionStorage).
let memorySessionToken: string | null = null;

export function getAuthToken(): string | null {
  return memorySessionToken;
}

export function setAuthToken(token: string | null): void {
  memorySessionToken = token;
}

async function requestAuthApi<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    requireAuth?: boolean;
    tokenOverride?: string;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const headers: Record<string, string> = {};
  if (method !== 'GET') {
    headers['X-Requested-With'] = 'FMT-Web';
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.requireAuth || options.tokenOverride) {
    const token = options.tokenOverride ?? getAuthToken();
    if (!token) {
      throw new AuthApiError('Sesi berakhir. Silakan masuk kembali.', 401);
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const payload = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new AuthApiError(
      payload.error || `Permintaan gagal (HTTP ${res.status}).`,
      res.status
    );
  }
  return payload;
}

export async function registerUserApi(username: string, password: string): Promise<AuthResponse> {
  return requestAuthApi<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: { username, password },
  });
}

export async function loginUserApi(username: string, password: string): Promise<AuthResponse> {
  return requestAuthApi<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: { username, password },
  });
}

export async function restoreSessionsApi(): Promise<RestoreSessionsResponse> {
  return requestAuthApi<RestoreSessionsResponse>('/api/auth/sessions', {
    method: 'GET',
  });
}

export async function setActiveSessionApi(token: string): Promise<{ user: AuthUser }> {
  return requestAuthApi<{ user: AuthUser }>('/api/auth/sessions/active', {
    method: 'POST',
    tokenOverride: token,
    body: {},
  });
}

export async function logoutAccountApi(options: {
  userId?: string;
  all?: boolean;
}): Promise<{ ok: boolean; activeUserId: string | null }> {
  return requestAuthApi<{ ok: boolean; activeUserId: string | null }>('/api/auth/logout', {
    method: 'POST',
    body: options,
  });
}

export async function fetchCurrentUserApi(): Promise<{ user: AuthUser }> {
  return requestAuthApi<{ user: AuthUser }>('/api/auth/me', {
    method: 'GET',
    requireAuth: true,
  });
}

export async function saveUserSpreadsheetApi(
  config: SheetsApiConfig
): Promise<{ user: AuthUser }> {
  return requestAuthApi<{ user: AuthUser }>('/api/auth/spreadsheet', {
    method: 'PUT',
    requireAuth: true,
    body: {
      appsScriptUrl: config.appsScriptUrl,
      apiToken: config.apiToken,
      spreadsheetName: config.spreadsheetName ?? '',
    },
  });
}

export async function changeUserPasswordApi(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; message: string }> {
  return requestAuthApi<{ ok: boolean; message: string }>('/api/auth/password', {
    method: 'PUT',
    requireAuth: true,
    body: { currentPassword, newPassword },
  });
}
