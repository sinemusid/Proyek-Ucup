import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addSessionToVaultCookie,
  buildVaultSetCookieHeader,
  changeAccountPassword,
  checkAuthRateLimit,
  extractBearerToken,
  extractCookieValue,
  getAccountById,
  loginAccount,
  MULTI_SESSION_COOKIE_NAME,
  registerAccount,
  removeSessionFromVaultCookie,
  restoreMultiSessionsFromVault,
  switchActiveInVaultCookie,
  updateAccountSpreadsheet,
  verifySessionToken,
  type PublicUserProfile,
  type SessionTokenPayload,
} from './api/_lib/authService.ts';
import {
  getHealthPayload,
  handleAIChatPayload,
  parseJsonBody,
} from './api/_lib/geminiChat.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function parseObjectBody(
  raw: unknown
): { ok: true; data: Record<string, unknown> } | { ok: false } {
  if (raw === undefined || raw === null) {
    return { ok: true, data: {} };
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return { ok: true, data: raw as Record<string, unknown> };
  }
  if (typeof raw === 'string') {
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

function verifyCsrfHeader(req: Request, res: Response): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith !== 'FMT-Web') {
    res.status(403).json({ error: 'Permintaan tidak diizinkan.' });
    return false;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    const forwardedHost = req.headers['x-forwarded-host'];
    const expectedHost = (
      Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host || ''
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

function requireAuth(req: Request, res: Response): SessionTokenPayload | null {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.' });
    return null;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi telah berakhir atau tidak valid. Silakan masuk kembali.' });
    return null;
  }
  return payload;
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getHealthPayload());
  });

  app.post('/api/auth/register', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkAuthRateLimit(`reg:${req.ip || 'unknown'}`)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan pendaftaran. Coba lagi beberapa menit lagi.' });
      return;
    }
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await registerAccount(parsedBody.data);
    if (result.status === 201 && typeof result.body.token === 'string' && result.body.user) {
      const existingVault = extractCookieValue(req.headers.cookie, MULTI_SESSION_COOKIE_NAME);
      const userObj = result.body.user as PublicUserProfile;
      const nextVault = addSessionToVaultCookie(existingVault, userObj.id, result.body.token);
      res.setHeader('Set-Cookie', buildVaultSetCookieHeader(nextVault));
    }
    res.status(result.status).json(result.body);
  });

  app.post('/api/auth/login', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!checkAuthRateLimit(`login:${req.ip || 'unknown'}`)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan masuk. Coba lagi beberapa menit lagi.' });
      return;
    }
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await loginAccount(parsedBody.data);
    if (result.status === 200 && typeof result.body.token === 'string' && result.body.user) {
      const existingVault = extractCookieValue(req.headers.cookie, MULTI_SESSION_COOKIE_NAME);
      const userObj = result.body.user as PublicUserProfile;
      const nextVault = addSessionToVaultCookie(existingVault, userObj.id, result.body.token);
      res.setHeader('Set-Cookie', buildVaultSetCookieHeader(nextVault));
    }
    res.status(result.status).json(result.body);
  });

  app.get('/api/auth/sessions', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const existingVault = extractCookieValue(req.headers.cookie, MULTI_SESSION_COOKIE_NAME);
    const restored = restoreMultiSessionsFromVault(existingVault);
    if (existingVault && restored.refreshedCookie !== existingVault) {
      res.setHeader('Set-Cookie', buildVaultSetCookieHeader(restored.refreshedCookie));
    }
    res.status(200).json({
      activeUserId: restored.activeUserId,
      sessions: restored.sessions,
    });
  });

  app.post('/api/auth/sessions/active', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!verifyCsrfHeader(req, res)) return;
    const session = requireAuth(req, res);
    if (!session) return;
    const existingVault = extractCookieValue(req.headers.cookie, MULTI_SESSION_COOKIE_NAME);
    const switched = switchActiveInVaultCookie(existingVault, session.sub);
    if (switched.ok) {
      res.setHeader('Set-Cookie', buildVaultSetCookieHeader(switched.cookieValue));
    } else {
      const token = extractBearerToken(req.headers.authorization);
      if (token) {
        const nextVault = addSessionToVaultCookie(existingVault, session.sub, token);
        res.setHeader('Set-Cookie', buildVaultSetCookieHeader(nextVault));
      }
    }
    const profileRes = getAccountById(session.sub);
    res.status(profileRes.status).json(profileRes.body);
  });

  app.post('/api/auth/logout', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!verifyCsrfHeader(req, res)) return;
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const existingVault = extractCookieValue(req.headers.cookie, MULTI_SESSION_COOKIE_NAME);
    const logoutAll = parsedBody.data.all === true;
    const targetUserId =
      typeof parsedBody.data.userId === 'string' && parsedBody.data.userId.trim()
        ? parsedBody.data.userId.trim()
        : '';

    const next = removeSessionFromVaultCookie(
      existingVault,
      logoutAll || !targetUserId ? 'all' : targetUserId
    );
    res.setHeader('Set-Cookie', buildVaultSetCookieHeader(next.cookieValue));
    res.status(200).json({ ok: true, activeUserId: next.activeUserId });
  });

  app.get('/api/auth/me', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = requireAuth(req, res);
    if (!session) return;
    const result = getAccountById(session.sub);
    res.status(result.status).json(result.body);
  });

  app.put('/api/auth/spreadsheet', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = requireAuth(req, res);
    if (!session) return;
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await updateAccountSpreadsheet(session.sub, parsedBody.data);
    res.status(result.status).json(result.body);
  });

  app.put('/api/auth/password', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = requireAuth(req, res);
    if (!session) return;
    const parsedBody = parseObjectBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }
    const result = await changeAccountPassword(session.sub, parsedBody.data);
    res.status(result.status).json(result.body);
  });

  app.post('/api/ai/chat', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = requireAuth(req, res);
    if (!session) return;
    const parsedBody = parseJsonBody(req.body);
    if (!parsedBody.ok) {
      res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
      return;
    }

    const result = await handleAIChatPayload(parsedBody.data);
    res.status(result.status).json(result.body);
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Financial Manager Tools server running at http://0.0.0.0:${PORT}`);
  });
}

void createApp();
