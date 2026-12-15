import {
  ACCOUNT_BACKUP_COOKIE_NAME,
  addSessionToVaultCookie,
  buildAccountBackupSetCookieHeader,
  buildVaultSetCookieHeader,
  changeAccountPassword,
  checkAuthRateLimit,
  decryptAccountRecordsFromCookie,
  encryptAccountRecordsForCookie,
  extractBearerToken,
  extractCookieValue,
  extractUserIdsFromVaultCookie,
  getAccountById,
  getStoredRecordsForIds,
  hydrateStoreFromBackupCookie,
  loginAccount,
  MULTI_SESSION_COOKIE_NAME,
  persistStoreToKvIfConfigured,
  registerAccount,
  removeSessionFromVaultCookie,
  restoreMultiSessionsFromVault,
  switchActiveInVaultCookie,
  syncStoreFromKvIfConfigured,
  updateAccountSpreadsheet,
  verifySessionToken,
  type AuthServiceOptions,
  type PublicUserProfile,
  type SessionTokenPayload,
  type StoredUserRecord,
} from './authService.js';

export interface AuthHttpRequest {
  method?: string;
  url?: string;
  ip?: string;
  query?: Record<string, string | string[] | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface AuthHttpResponse {
  status: (code: number) => AuthHttpResponse;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string | string[]) => void;
  end: () => void;
}

function getHeaderString(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | undefined {
  const raw = headers[name.toLowerCase()];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === 'string' ? raw : undefined;
}

function getClientIp(req: AuthHttpRequest): string {
  const xff = getHeaderString(req.headers, 'x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  return req.ip || 'unknown';
}

export function resolveAuthSubRoute(req: AuthHttpRequest): string {
  const queryRoute = req.query?.__route;
  if (typeof queryRoute === 'string' && queryRoute.trim()) {
    return queryRoute.trim().replace(/^\/+|\/+$/g, '');
  }
  if (Array.isArray(queryRoute) && queryRoute.length > 0) {
    return queryRoute.join('/').trim().replace(/^\/+|\/+$/g, '');
  }

  if (req.url) {
    try {
      const parsed = new URL(req.url, 'http://localhost');
      const qParam = parsed.searchParams.get('__route');
      if (qParam && qParam.trim()) {
        return qParam.trim().replace(/^\/+|\/+$/g, '');
      }
      const pathname = parsed.pathname.replace(/^\/+|\/+$/g, '');
      if (pathname.startsWith('api/auth/')) {
        return pathname.slice('api/auth/'.length);
      }
      if (pathname === 'api/auth') {
        return '';
      }
      return pathname;
    } catch {
      // Fallback below
    }
  }
  return '';
}

export function parseObjectBody(
  raw: unknown
): { ok: true; data: Record<string, unknown> } | { ok: false } {
  if (raw === undefined || raw === null) {
    return { ok: true, data: {} };
  }
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(raw)) {
    return parseObjectBody(raw.toString('utf8'));
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ok: true, data: raw as Record<string, unknown> };
  }
  if (typeof raw === 'string') {
    if (!raw.trim()) {
      return { ok: true, data: {} };
    }
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ok: true, data: parsed as Record<string, unknown> };
      }
      return { ok: false };
    } catch {
      return { ok: false };
    }
  }
  return { ok: false };
}

export function verifyCsrfHeader(req: AuthHttpRequest, res: AuthHttpResponse): boolean {
  const requestedWith = getHeaderString(req.headers, 'x-requested-with');
  if (requestedWith !== 'FMT-Web') {
    res.status(403).json({ error: 'Permintaan tidak diizinkan.' });
    return false;
  }
  const origin = getHeaderString(req.headers, 'origin');
  if (origin && origin.length > 0) {
    const expectedHost = (
      getHeaderString(req.headers, 'x-forwarded-host') ||
      getHeaderString(req.headers, 'host') ||
      ''
    ).toLowerCase();
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (expectedHost && originHost !== expectedHost) {
        res.status(403).json({ error: 'Asal permintaan tidak sesuai.' });
        return false;
      }
    } catch {
      res.status(403).json({ error: 'Header Origin tidak valid.' });
      return false;
    }
  }
  return true;
}

export function requireAuthSession(
  req: AuthHttpRequest,
  res: AuthHttpResponse,
  options: AuthServiceOptions = {}
): SessionTokenPayload | null {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
    return null;
  }
  const payload = verifySessionToken(token, options.sessionSecret);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir atau tidak valid. Silakan masuk kembali.' });
    return null;
  }
  return payload;
}

function buildUpdatedBackupCookie(
  existingBackupCookie: string | null,
  sessionVaultCookie: string | null,
  extraUserIds: string[],
  options: AuthServiceOptions = {}
): string | null {
  const sessionIds = extractUserIdsFromVaultCookie(sessionVaultCookie, options.sessionSecret);
  const existingBackupRecords = decryptAccountRecordsFromCookie(
    existingBackupCookie,
    options.sessionSecret
  );
  const targetIds = Array.from(
    new Set([
      ...existingBackupRecords.map((r) => r.id),
      ...sessionIds,
      ...extraUserIds,
    ])
  );
  if (targetIds.length === 0) return null;

  const storeRecords = getStoredRecordsForIds(targetIds, options);
  const mergedMap = new Map<string, StoredUserRecord>();
  for (const r of existingBackupRecords) {
    mergedMap.set(r.id, r);
  }
  for (const r of storeRecords) {
    mergedMap.set(r.id, r);
  }
  const records = Array.from(mergedMap.values());
  if (records.length === 0) return null;
  return encryptAccountRecordsForCookie(records, options.sessionSecret);
}

export async function handleAuthHttpRequest(
  req: AuthHttpRequest,
  res: AuthHttpResponse,
  options: AuthServiceOptions = {}
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.setHeader('Allow', 'GET, POST, PUT, OPTIONS');
    res.status(204).end();
    return;
  }

  const route = resolveAuthSubRoute(req);
  const cookieHeader = getHeaderString(req.headers, 'cookie');
  const existingVault = extractCookieValue(cookieHeader, MULTI_SESSION_COOKIE_NAME);
  const existingBackup = extractCookieValue(cookieHeader, ACCOUNT_BACKUP_COOKIE_NAME);

  // Hydrate store from optional KV/Redis and from encrypted HttpOnly backup cookie
  await syncStoreFromKvIfConfigured(options);
  hydrateStoreFromBackupCookie(existingBackup, options);

  if (route === 'register' && method === 'POST') {
    if (!checkAuthRateLimit(`reg:${getClientIp(req)}`)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan pendaftaran. Coba lagi beberapa menit lagi.',
      });
      return;
    }
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await registerAccount(parsedBody.data, options);
    if (result.status === 201 && typeof result.body.token === 'string' && result.body.user) {
      await persistStoreToKvIfConfigured(options);
      const userObj = result.body.user as PublicUserProfile;
      const nextVault = addSessionToVaultCookie(
        existingVault,
        userObj.id,
        result.body.token,
        options.sessionSecret
      );
      const nextBackup = buildUpdatedBackupCookie(existingBackup, nextVault, [userObj.id], options);
      const cookies = [buildVaultSetCookieHeader(nextVault)];
      if (nextBackup) cookies.push(buildAccountBackupSetCookieHeader(nextBackup));
      res.setHeader('Set-Cookie', cookies);
    }
    res.status(result.status).json(result.body);
    return;
  }

  if (route === 'login' && method === 'POST') {
    if (!checkAuthRateLimit(`login:${getClientIp(req)}`)) {
      res.status(429).json({
        error: 'Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.',
      });
      return;
    }
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await loginAccount(parsedBody.data, options);
    if (result.status === 200 && typeof result.body.token === 'string' && result.body.user) {
      const userObj = result.body.user as PublicUserProfile;
      const nextVault = addSessionToVaultCookie(
        existingVault,
        userObj.id,
        result.body.token,
        options.sessionSecret
      );
      const nextBackup = buildUpdatedBackupCookie(existingBackup, nextVault, [userObj.id], options);
      const cookies = [buildVaultSetCookieHeader(nextVault)];
      if (nextBackup) cookies.push(buildAccountBackupSetCookieHeader(nextBackup));
      res.setHeader('Set-Cookie', cookies);
    }
    res.status(result.status).json(result.body);
    return;
  }

  if (route === 'sessions' && method === 'GET') {
    const restored = restoreMultiSessionsFromVault(existingVault, options);
    if (existingVault && restored.refreshedCookie !== existingVault) {
      res.setHeader('Set-Cookie', buildVaultSetCookieHeader(restored.refreshedCookie));
    }
    res.status(200).json({
      activeUserId: restored.activeUserId,
      sessions: restored.sessions,
    });
    return;
  }

  if (route === 'sessions/active' && method === 'POST') {
    if (!verifyCsrfHeader(req, res)) return;
    const session = requireAuthSession(req, res, options);
    if (!session) return;

    const switched = switchActiveInVaultCookie(existingVault, session.sub, options.sessionSecret);
    if (switched.ok) {
      res.setHeader('Set-Cookie', buildVaultSetCookieHeader(switched.cookieValue));
    } else {
      const token = extractBearerToken(req.headers.authorization);
      if (token) {
        const nextVault = addSessionToVaultCookie(
          existingVault,
          session.sub,
          token,
          options.sessionSecret
        );
        res.setHeader('Set-Cookie', buildVaultSetCookieHeader(nextVault));
      }
    }
    const profileRes = getAccountById(session.sub, options);
    res.status(profileRes.status).json(profileRes.body);
    return;
  }

  if (route === 'logout' && method === 'POST') {
    if (!verifyCsrfHeader(req, res)) return;
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }

    const logoutAll = parsedBody.data.all === true;
    const targetUserId =
      typeof parsedBody.data.userId === 'string' && parsedBody.data.userId.trim()
        ? parsedBody.data.userId.trim()
        : '';

    const removeMode = logoutAll || !targetUserId ? 'all' : targetUserId;
    const next = removeSessionFromVaultCookie(existingVault, removeMode, options.sessionSecret);

    const cookies = [buildVaultSetCookieHeader(next.cookieValue)];
    if (removeMode === 'all') {
      cookies.push(buildAccountBackupSetCookieHeader(null));
    } else {
      const remainingIds = extractUserIdsFromVaultCookie(next.cookieValue, options.sessionSecret);
      const filteredBackupRecords = decryptAccountRecordsFromCookie(
        existingBackup,
        options.sessionSecret
      ).filter((r) => r.id !== removeMode || remainingIds.includes(r.id));
      const nextBackup =
        filteredBackupRecords.length > 0
          ? encryptAccountRecordsForCookie(filteredBackupRecords, options.sessionSecret)
          : null;
      cookies.push(buildAccountBackupSetCookieHeader(nextBackup));
    }

    res.setHeader('Set-Cookie', cookies);
    res.status(200).json({ ok: true, activeUserId: next.activeUserId });
    return;
  }

  if (route === 'me' && method === 'GET') {
    const session = requireAuthSession(req, res, options);
    if (!session) return;
    const result = getAccountById(session.sub, options);
    res.status(result.status).json(result.body);
    return;
  }

  if (route === 'spreadsheet' && method === 'PUT') {
    const session = requireAuthSession(req, res, options);
    if (!session) return;
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await updateAccountSpreadsheet(session.sub, parsedBody.data, options);
    if (result.status === 200) {
      await persistStoreToKvIfConfigured(options);
      const nextBackup = buildUpdatedBackupCookie(
        existingBackup,
        existingVault,
        [session.sub],
        options
      );
      if (nextBackup) {
        res.setHeader('Set-Cookie', buildAccountBackupSetCookieHeader(nextBackup));
      }
    }
    res.status(result.status).json(result.body);
    return;
  }

  if (route === 'password' && method === 'PUT') {
    const session = requireAuthSession(req, res, options);
    if (!session) return;
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await changeAccountPassword(session.sub, parsedBody.data, options);
    if (result.status === 200) {
      await persistStoreToKvIfConfigured(options);
      const nextBackup = buildUpdatedBackupCookie(
        existingBackup,
        existingVault,
        [session.sub],
        options
      );
      if (nextBackup) {
        res.setHeader('Set-Cookie', buildAccountBackupSetCookieHeader(nextBackup));
      }
    }
    res.status(result.status).json(result.body);
    return;
  }

  res.status(404).json({ error: 'Endpoint autentikasi tidak ditemukan.' });
}
