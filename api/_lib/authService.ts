import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_STORE_DIR = path.resolve(__dirname, '..', '..', 'data');
const DEFAULT_STORE_PATH = path.join(DEFAULT_STORE_DIR, 'accounts.json');

// Session signing key: read from process.env with a secure in-memory random fallback.
const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,32}$/;
const MIN_PASSWORD_LEN = 6;
const MAX_PASSWORD_LEN = 128;

export interface UserSpreadsheetConfig {
  appsScriptUrl: string;
  apiToken: string;
  spreadsheetName: string;
}

export interface StoredUserRecord {
  id: string;
  username: string;
  usernameLower: string;
  passwordSalt: string;
  passwordHash: string;
  spreadsheetConfig: UserSpreadsheetConfig;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserProfile {
  id: string;
  username: string;
  spreadsheetConfig: UserSpreadsheetConfig;
  createdAt: string;
  updatedAt: string;
}

export interface SessionTokenPayload {
  sub: string;
  username: string;
  iat: number;
  exp: number;
}

export interface AuthServiceResult<T = Record<string, unknown>> {
  status: number;
  body: T;
}

export interface AuthServiceOptions {
  storePath?: string;
  sessionSecret?: string;
}

interface AccountStoreSchema {
  version: 1;
  users: StoredUserRecord[];
}

// Serialize file writes to avoid race conditions between concurrent requests.
let writeQueue: Promise<void> = Promise.resolve();

function getSessionSecret(override?: string): string {
  if (override && override.trim()) return override.trim();
  const envSecret = process.env.AUTH_SESSION_SECRET?.trim();
  return envSecret || FALLBACK_SESSION_SECRET;
}

function getStorePath(override?: string): string {
  if (override) return path.resolve(override);
  return DEFAULT_STORE_PATH;
}

function readStoreSync(storePath: string): AccountStoreSchema {
  try {
    if (!fs.existsSync(storePath)) {
      return { version: 1, users: [] };
    }
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<AccountStoreSchema>;
    if (!parsed || !Array.isArray(parsed.users)) {
      return { version: 1, users: [] };
    }
    return {
      version: 1,
      users: parsed.users.filter(
        (u): u is StoredUserRecord =>
          Boolean(u && typeof u === 'object' && typeof u.id === 'string' && typeof u.username === 'string')
      ),
    };
  } catch {
    return { version: 1, users: [] };
  }
}

function writeStoreAtomicSync(storePath: string, data: AccountStoreSchema): void {
  const dir = path.dirname(storePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${storePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, storePath);
}

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function hashPassword(password: string, salt?: string): Promise<{ salt: string; hash: string }> {
  const usedSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, usedSalt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return { salt: usedSalt, hash: derived.toString('hex') };
}

async function verifyPassword(password: string, salt: string, expectedHashHex: string): Promise<boolean> {
  try {
    const { hash } = await hashPassword(password, salt);
    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(expectedHashHex, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function signSessionToken(user: { id: string; username: string }, secretOverride?: string): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    sub: user.id,
    username: user.username,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret(secretOverride))
    .update(encodedPayload)
    .digest();
  return `${encodedPayload}.${toBase64Url(sig)}`;
}

export function verifySessionToken(
  token: string,
  secretOverride?: string
): SessionTokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret(secretOverride))
      .update(encodedPayload)
      .digest();
    const providedSig = fromBase64Url(encodedSig);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(fromBase64Url(encodedPayload).toString('utf8')) as Partial<SessionTokenPayload>;
    if (
      !decoded ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.username !== 'string' ||
      typeof decoded.exp !== 'number'
    ) {
      return null;
    }
    const now = Math.floor(Date.now() / 1000);
    if (decoded.exp <= now) return null;

    return {
      sub: decoded.sub,
      username: decoded.username,
      iat: typeof decoded.iat === 'number' ? decoded.iat : 0,
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(authorizationHeader?: string | string[]): string | null {
  if (!authorizationHeader) return null;
  const raw = Array.isArray(authorizationHeader) ? authorizationHeader[0] : authorizationHeader;
  if (typeof raw !== 'string') return null;
  const match = /^Bearer\s+([A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+)$/i.exec(raw.trim());
  return match ? match[1] : null;
}

export function toPublicUser(user: StoredUserRecord): PublicUserProfile {
  return {
    id: user.id,
    username: user.username,
    spreadsheetConfig: {
      appsScriptUrl: user.spreadsheetConfig?.appsScriptUrl || '',
      apiToken: user.spreadsheetConfig?.apiToken || '',
      spreadsheetName: user.spreadsheetConfig?.spreadsheetName || '',
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '::1' ||
    lower === '[::1]' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }
  return false;
}

export function validateSpreadsheetUrl(rawUrl: string): { ok: true; value: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  if (trimmed.length > 512) {
    return { ok: false, error: 'URL Apps Script terlalu panjang (maksimal 512 karakter).' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Format URL Google Apps Script tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'URL Google Apps Script wajib menggunakan protokol HTTPS.' };
  }
  if (isPrivateOrLocalHostname(parsed.hostname)) {
    return { ok: false, error: 'URL tidak boleh mengarah ke host lokal atau jaringan privat.' };
  }
  return { ok: true, value: parsed.toString() };
}

export async function registerAccount(
  body: Record<string, unknown>,
  options: AuthServiceOptions = {}
): Promise<AuthServiceResult> {
  const rawUsername = typeof body.username === 'string' ? body.username.trim() : '';
  const rawPassword = typeof body.password === 'string' ? body.password : '';

  if (!USERNAME_REGEX.test(rawUsername)) {
    return {
      status: 400,
      body: {
        error: 'Username harus 3–32 karakter dan hanya boleh huruf, angka, titik, garis bawah, atau tanda hubung.',
      },
    };
  }
  if (rawPassword.length < MIN_PASSWORD_LEN || rawPassword.length > MAX_PASSWORD_LEN) {
    return {
      status: 400,
      body: {
        error: `Kata sandi harus terdiri dari ${MIN_PASSWORD_LEN} sampai ${MAX_PASSWORD_LEN} karakter.`,
      },
    };
  }

  const storePath = getStorePath(options.storePath);

  return runSerialized(async () => {
    const store = readStoreSync(storePath);
    const usernameLower = rawUsername.toLowerCase();

    if (store.users.some((u) => u.usernameLower === usernameLower)) {
      return {
        status: 409,
        body: { error: 'Username sudah terdaftar. Silakan pilih username lain atau masuk.' },
      };
    }

    const { salt, hash } = await hashPassword(rawPassword);
    const now = new Date().toISOString();
    const newUser: StoredUserRecord = {
      id: `usr_${crypto.randomBytes(12).toString('hex')}`,
      username: rawUsername,
      usernameLower,
      passwordSalt: salt,
      passwordHash: hash,
      spreadsheetConfig: {
        appsScriptUrl: '',
        apiToken: '',
        spreadsheetName: '',
      },
      createdAt: now,
      updatedAt: now,
    };

    store.users.push(newUser);
    writeStoreAtomicSync(storePath, store);

    const token = signSessionToken(newUser, options.sessionSecret);
    return {
      status: 201,
      body: {
        token,
        user: toPublicUser(newUser),
      },
    };
  });
}

export async function loginAccount(
  body: Record<string, unknown>,
  options: AuthServiceOptions = {}
): Promise<AuthServiceResult> {
  const rawUsername = typeof body.username === 'string' ? body.username.trim() : '';
  const rawPassword = typeof body.password === 'string' ? body.password : '';

  if (!rawUsername || !rawPassword) {
    return {
      status: 400,
      body: { error: 'Username dan kata sandi wajib diisi.' },
    };
  }

  const storePath = getStorePath(options.storePath);
  const store = readStoreSync(storePath);
  const usernameLower = rawUsername.toLowerCase();
  const user = store.users.find((u) => u.usernameLower === usernameLower);

  if (!user) {
    // Perform a dummy scrypt computation to reduce timing disparity for unknown usernames.
    await hashPassword(rawPassword, '00000000000000000000000000000000');
    return {
      status: 401,
      body: { error: 'Username atau kata sandi salah.' },
    };
  }

  const valid = await verifyPassword(rawPassword, user.passwordSalt, user.passwordHash);
  if (!valid) {
    return {
      status: 401,
      body: { error: 'Username atau kata sandi salah.' },
    };
  }

  const token = signSessionToken(user, options.sessionSecret);
  return {
    status: 200,
    body: {
      token,
      user: toPublicUser(user),
    },
  };
}

export function getAccountById(
  userId: string,
  options: AuthServiceOptions = {}
): AuthServiceResult {
  const storePath = getStorePath(options.storePath);
  const store = readStoreSync(storePath);
  const user = store.users.find((u) => u.id === userId);
  if (!user) {
    return { status: 404, body: { error: 'Akun tidak ditemukan.' } };
  }
  return { status: 200, body: { user: toPublicUser(user) } };
}

export async function updateAccountSpreadsheet(
  userId: string,
  body: Record<string, unknown>,
  options: AuthServiceOptions = {}
): Promise<AuthServiceResult> {
  const rawUrl = typeof body.appsScriptUrl === 'string' ? body.appsScriptUrl : '';
  const rawToken = typeof body.apiToken === 'string' ? body.apiToken.trim() : '';
  const rawName = typeof body.spreadsheetName === 'string' ? body.spreadsheetName.trim() : '';

  const urlCheck = validateSpreadsheetUrl(rawUrl);
  if (!urlCheck.ok) {
    return { status: 400, body: { error: urlCheck.error } };
  }
  if (rawToken.length > 256) {
    return { status: 400, body: { error: 'Token API terlalu panjang (maksimal 256 karakter).' } };
  }
  if (rawName.length > 100) {
    return { status: 400, body: { error: 'Nama spreadsheet maksimal 100 karakter.' } };
  }

  const storePath = getStorePath(options.storePath);

  return runSerialized(async () => {
    const store = readStoreSync(storePath);
    const idx = store.users.findIndex((u) => u.id === userId);
    if (idx < 0) {
      return { status: 404, body: { error: 'Akun tidak ditemukan.' } };
    }

    const updated: StoredUserRecord = {
      ...store.users[idx],
      spreadsheetConfig: {
        appsScriptUrl: urlCheck.value,
        apiToken: urlCheck.value ? rawToken : '',
        spreadsheetName: urlCheck.value ? rawName : '',
      },
      updatedAt: new Date().toISOString(),
    };

    store.users[idx] = updated;
    writeStoreAtomicSync(storePath, store);

    return {
      status: 200,
      body: { user: toPublicUser(updated) },
    };
  });
}

export async function changeAccountPassword(
  userId: string,
  body: Record<string, unknown>,
  options: AuthServiceOptions = {}
): Promise<AuthServiceResult> {
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!currentPassword || !newPassword) {
    return { status: 400, body: { error: 'Kata sandi lama dan baru wajib diisi.' } };
  }
  if (newPassword.length < MIN_PASSWORD_LEN || newPassword.length > MAX_PASSWORD_LEN) {
    return {
      status: 400,
      body: {
        error: `Kata sandi baru harus terdiri dari ${MIN_PASSWORD_LEN} sampai ${MAX_PASSWORD_LEN} karakter.`,
      },
    };
  }

  const storePath = getStorePath(options.storePath);

  return runSerialized(async () => {
    const store = readStoreSync(storePath);
    const idx = store.users.findIndex((u) => u.id === userId);
    if (idx < 0) {
      return { status: 404, body: { error: 'Akun tidak ditemukan.' } };
    }

    const user = store.users[idx];
    const valid = await verifyPassword(currentPassword, user.passwordSalt, user.passwordHash);
    if (!valid) {
      return { status: 401, body: { error: 'Kata sandi saat ini tidak sesuai.' } };
    }

    const { salt, hash } = await hashPassword(newPassword);
    store.users[idx] = {
      ...user,
      passwordSalt: salt,
      passwordHash: hash,
      updatedAt: new Date().toISOString(),
    };
    writeStoreAtomicSync(storePath, store);

    return { status: 200, body: { ok: true, message: 'Kata sandi berhasil diperbarui.' } };
  });
}

// Lightweight per-IP rate limiter for auth routes (login/register)
const authRateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkAuthRateLimit(ip: string, limit = 25, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const key = ip || 'unknown';
  const entry = authRateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    authRateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) {
    return false;
  }
  entry.count += 1;
  return true;
}

// ============================================================================
// Multi-Account Signed HttpOnly Session Vault
// Allows staying signed into multiple accounts and switching in 1 click
// without exposing tokens in localStorage or sessionStorage.
// ============================================================================

export const MULTI_SESSION_COOKIE_NAME = 'fmt_sessions';
const MAX_STORED_SESSIONS = 8;

interface MultiSessionVaultPayload {
  activeUserId: string;
  tokens: string[];
}

export interface RestoredAccountSession {
  token: string;
  user: PublicUserProfile;
}

export function extractCookieValue(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader || typeof cookieHeader !== 'string') return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(eqIdx + 1).trim());
    }
  }
  return null;
}

function signVaultPayload(payload: MultiSessionVaultPayload, secretOverride?: string): string {
  const encoded = toBase64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSessionSecret(secretOverride))
    .update(`vault:${encoded}`)
    .digest();
  return `${encoded}.${toBase64Url(sig)}`;
}

function verifyVaultCookie(
  rawCookieValue: string | null,
  secretOverride?: string
): MultiSessionVaultPayload {
  if (!rawCookieValue || typeof rawCookieValue !== 'string') {
    return { activeUserId: '', tokens: [] };
  }
  const parts = rawCookieValue.split('.');
  if (parts.length !== 2) return { activeUserId: '', tokens: [] };
  const [encoded, encodedSig] = parts;
  if (!encoded || !encodedSig) return { activeUserId: '', tokens: [] };

  try {
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret(secretOverride))
      .update(`vault:${encoded}`)
      .digest();
    const providedSig = fromBase64Url(encodedSig);
    if (expectedSig.length !== providedSig.length) return { activeUserId: '', tokens: [] };
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return { activeUserId: '', tokens: [] };

    const parsed = JSON.parse(
      fromBase64Url(encoded).toString('utf8')
    ) as Partial<MultiSessionVaultPayload>;
    const rawTokens = Array.isArray(parsed.tokens)
      ? parsed.tokens.filter((t): t is string => typeof t === 'string' && t.length > 0)
      : [];

    const bySub = new Map<string, string>();
    for (const token of rawTokens) {
      const claim = verifySessionToken(token, secretOverride);
      if (claim) {
        bySub.set(claim.sub, token);
      }
    }
    const validTokens = Array.from(bySub.values()).slice(-MAX_STORED_SESSIONS);
    const activeUserId =
      typeof parsed.activeUserId === 'string' && bySub.has(parsed.activeUserId)
        ? parsed.activeUserId
        : Array.from(bySub.keys())[0] ?? '';

    return { activeUserId, tokens: validTokens };
  } catch {
    return { activeUserId: '', tokens: [] };
  }
}

export function addSessionToVaultCookie(
  rawCookieValue: string | null,
  userId: string,
  token: string,
  secretOverride?: string
): string {
  const current = verifyVaultCookie(rawCookieValue, secretOverride);
  const bySub = new Map<string, string>();
  for (const existingTok of current.tokens) {
    const claim = verifySessionToken(existingTok, secretOverride);
    if (claim) {
      bySub.set(claim.sub, existingTok);
    }
  }
  bySub.set(userId, token);
  const tokens = Array.from(bySub.values()).slice(-MAX_STORED_SESSIONS);
  return signVaultPayload({ activeUserId: userId, tokens }, secretOverride);
}

export function switchActiveInVaultCookie(
  rawCookieValue: string | null,
  targetUserId: string,
  secretOverride?: string
): { ok: true; cookieValue: string } | { ok: false } {
  const current = verifyVaultCookie(rawCookieValue, secretOverride);
  const exists = current.tokens.some((tok) => {
    const claim = verifySessionToken(tok, secretOverride);
    return claim?.sub === targetUserId;
  });
  if (!exists) return { ok: false };
  return {
    ok: true,
    cookieValue: signVaultPayload(
      { activeUserId: targetUserId, tokens: current.tokens },
      secretOverride
    ),
  };
}

export function removeSessionFromVaultCookie(
  rawCookieValue: string | null,
  userIdToRemove: string | 'all',
  secretOverride?: string
): { cookieValue: string | null; activeUserId: string | null } {
  if (userIdToRemove === 'all') {
    return { cookieValue: null, activeUserId: null };
  }
  const current = verifyVaultCookie(rawCookieValue, secretOverride);
  const remainingEntries: Array<{ sub: string; token: string }> = [];
  for (const tok of current.tokens) {
    const claim = verifySessionToken(tok, secretOverride);
    if (claim && claim.sub !== userIdToRemove) {
      remainingEntries.push({ sub: claim.sub, token: tok });
    }
  }
  if (remainingEntries.length === 0) {
    return { cookieValue: null, activeUserId: null };
  }
  const nextActive =
    current.activeUserId && remainingEntries.some((e) => e.sub === current.activeUserId)
      ? current.activeUserId
      : remainingEntries[0].sub;

  return {
    cookieValue: signVaultPayload(
      {
        activeUserId: nextActive,
        tokens: remainingEntries.map((e) => e.token),
      },
      secretOverride
    ),
    activeUserId: nextActive,
  };
}

export function restoreMultiSessionsFromVault(
  rawCookieValue: string | null,
  options: AuthServiceOptions = {}
): { activeUserId: string | null; sessions: RestoredAccountSession[]; refreshedCookie: string | null } {
  const vault = verifyVaultCookie(rawCookieValue, options.sessionSecret);
  if (vault.tokens.length === 0) {
    return { activeUserId: null, sessions: [], refreshedCookie: null };
  }

  const storePath = getStorePath(options.storePath);
  const store = readStoreSync(storePath);
  const userById = new Map(store.users.map((u) => [u.id, u]));

  const sessions: RestoredAccountSession[] = [];
  const validTokens: string[] = [];

  for (const tok of vault.tokens) {
    const claim = verifySessionToken(tok, options.sessionSecret);
    if (!claim) continue;
    const record = userById.get(claim.sub);
    if (!record) continue;
    sessions.push({ token: tok, user: toPublicUser(record) });
    validTokens.push(tok);
  }

  if (sessions.length === 0) {
    return { activeUserId: null, sessions: [], refreshedCookie: null };
  }

  const activeUserId =
    vault.activeUserId && sessions.some((s) => s.user.id === vault.activeUserId)
      ? vault.activeUserId
      : sessions[0].user.id;

  const refreshedCookie = signVaultPayload(
    { activeUserId, tokens: validTokens },
    options.sessionSecret
  );

  return { activeUserId, sessions, refreshedCookie };
}

export function buildVaultSetCookieHeader(cookieValue: string | null): string {
  if (!cookieValue) {
    return `${MULTI_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`;
  }
  return `${MULTI_SESSION_COOKIE_NAME}=${encodeURIComponent(cookieValue)}; Path=/; Max-Age=${TOKEN_TTL_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`;
}
