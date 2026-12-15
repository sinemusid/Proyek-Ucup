import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { handleAuthHttpRequest } from '../../api/_lib/authHttp.ts';
import { signSessionToken } from '../../api/_lib/authService.ts';
import {
  FAST_FALLBACK_MODEL,
  PRIMARY_GEMINI_MODEL,
  handleAIChatPayload,
  parseJsonBody,
} from '../../api/_lib/geminiChat.ts';
import { handleSheetsProxyRequest } from '../../api/_lib/sheetsProxy.ts';
import authHandler from '../../api/auth.ts';
import chatHandler from '../../api/ai/chat.ts';
import healthHandler from '../../api/health.ts';

function createMockRes() {
  const headers: Record<string, string | string[]> = {};
  let statusCode = 200;
  let jsonBody: unknown = undefined;
  let ended = false;

  const res = {
    setHeader(name: string, value: string | string[]) {
      headers[name.toLowerCase()] = value;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      jsonBody = payload;
      ended = true;
    },
    end() {
      ended = true;
    },
  };

  return {
    res,
    get statusCode() {
      return statusCode;
    },
    get jsonBody() {
      return jsonBody;
    },
    get headers() {
      return headers;
    },
    get ended() {
      return ended;
    },
  };
}

test('parseJsonBody parses objects, JSON strings, Buffers, and rejects malformed JSON or arrays', () => {
  assert.deepEqual(parseJsonBody({ message: 'kopi 25rb' }), {
    ok: true,
    data: { message: 'kopi 25rb' },
  });
  assert.deepEqual(parseJsonBody('{"message":"bensin 50rb"}'), {
    ok: true,
    data: { message: 'bensin 50rb' },
  });
  assert.deepEqual(parseJsonBody(Buffer.from('{"message":"makan 30rb"}', 'utf8')), {
    ok: true,
    data: { message: 'makan 30rb' },
  });
  assert.deepEqual(parseJsonBody(undefined), { ok: true, data: {} });
  assert.deepEqual(parseJsonBody('{bad json'), { ok: false });
  assert.deepEqual(parseJsonBody('[1,2,3]'), { ok: false });
});

test('handleAIChatPayload rejects empty or overly long messages', async () => {
  const emptyRes = await handleAIChatPayload({ message: '   ' });
  assert.equal(emptyRes.status, 400);
  assert.match(String(emptyRes.body.error), /kosong/i);

  const longRes = await handleAIChatPayload({ message: 'a'.repeat(4001) });
  assert.equal(longRes.status, 400);
  assert.match(String(longRes.body.error), /panjang/i);
});

test('handleAIChatPayload returns 503 when GEMINI_API_KEY is missing', async () => {
  const res = await handleAIChatPayload({ message: 'beli kopi 20rb' }, { apiKey: '' });
  assert.equal(res.status, 503);
  assert.match(String(res.body.error), /GEMINI_API_KEY/);
});

test('handleAIChatPayload retries PRIMARY_GEMINI_MODEL on transient 503 errors', async () => {
  const calledModels: string[] = [];
  let attemptCount = 0;
  const res = await handleAIChatPayload(
    {
      message: 'beli kopi 25rb pakai Cash',
      context: { todayISO: '2026-11-25', bankAccounts: ['Cash'] },
    },
    {
      sleepFn: async () => {},
      sendChatTurn: async ({ model }) => {
        calledModels.push(model);
        attemptCount += 1;
        if (attemptCount < 3) {
          throw new Error('503 UNAVAILABLE: high demand');
        }
        return JSON.stringify({
          reply: 'Siap, draf kopi Rp 25.000 via Cash sudah dibuat.',
          needsClarification: false,
          transactions: [
            {
              kind: 'expense',
              date: '2026-11-25',
              amount: 25000,
              paidThrough: 'Cash',
              expenseAccount: 'Makanan & Minuman',
              description: 'Beli kopi',
            },
          ],
        });
      },
    }
  );

  assert.deepEqual(calledModels, [PRIMARY_GEMINI_MODEL, PRIMARY_GEMINI_MODEL, FAST_FALLBACK_MODEL]);
  assert.equal(res.status, 200);
  assert.equal(res.body.model, PRIMARY_GEMINI_MODEL);
  assert.equal(Array.isArray(res.body.transactions), true);
  assert.equal((res.body.transactions as unknown[]).length, 1);
});

test('Vercel /api/ai/chat handler enforces HTTP methods and JSON body validation', async () => {
  const getMock = createMockRes();
  await chatHandler({ method: 'GET' }, getMock.res);
  assert.equal(getMock.statusCode, 405);
  assert.equal(getMock.headers.allow, 'POST, OPTIONS');

  const optMock = createMockRes();
  await chatHandler({ method: 'OPTIONS' }, optMock.res);
  assert.equal(optMock.statusCode, 204);
  assert.equal(optMock.ended, true);

  const badJsonMock = createMockRes();
  await chatHandler({ method: 'POST', body: '{invalid' }, badJsonMock.res);
  assert.equal(badJsonMock.statusCode, 400);
});

test('Vercel /api/health handler returns 200 on GET and 405 on POST', () => {
  const getMock = createMockRes();
  healthHandler({ method: 'GET' }, getMock.res);
  assert.equal(getMock.statusCode, 200);
  assert.equal((getMock.jsonBody as { ok?: boolean }).ok, true);
  assert.equal((getMock.jsonBody as { model?: string }).model, PRIMARY_GEMINI_MODEL);

  const postMock = createMockRes();
  healthHandler({ method: 'POST' }, postMock.res);
  assert.equal(postMock.statusCode, 405);
});

function mergeCookieJar(jar: Map<string, string>, setCookieHeader: string | string[] | undefined): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : typeof setCookieHeader === 'string'
    ? [setCookieHeader]
    : [];
  for (const header of list) {
    const firstPart = header.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx === -1) continue;
    const name = firstPart.slice(0, eqIdx).trim();
    const val = firstPart.slice(eqIdx + 1).trim();
    if (!val || header.includes('Max-Age=0')) {
      jar.delete(name);
    } else {
      jar.set(name, val);
    }
  }
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

test('Vercel /api/auth handler supports register, multi-account switch, spreadsheet link, CSRF protection, and cold-start vault recovery', async () => {
  const storePath1 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fmt-vercel-a-')), 'accounts.json');
  const storePath2 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fmt-vercel-b-')), 'accounts.json');
  const secret = 'vercel-test-secret-key-32-bytes-long!';
  const jar = new Map<string, string>();
  let cookieHeader = '';

  // 1. Register first account via Vercel rewrite query (?__route=register)
  const reg1Mock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'POST',
      url: '/api/auth?__route=register',
      query: { __route: 'register' },
      headers: {},
      body: { username: 'Ucup', password: 'Password123!' },
    },
    reg1Mock.res,
    { storePath: storePath1, sessionSecret: secret }
  );
  assert.equal(reg1Mock.statusCode, 201);
  const body1 = reg1Mock.jsonBody as { token: string; user: { id: string; username: string } };
  assert.equal(body1.user.username, 'Ucup');
  cookieHeader = mergeCookieJar(jar, reg1Mock.headers['set-cookie']);
  assert.ok(jar.has('fmt_sessions'));
  assert.ok(jar.has('fmt_acct_vault'));

  // 2. Register second account while keeping first account signed in
  const reg2Mock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'POST',
      url: '/api/auth/register',
      headers: { cookie: cookieHeader },
      body: { username: 'TokoUcup', password: 'Password456!' },
    },
    reg2Mock.res,
    { storePath: storePath1, sessionSecret: secret }
  );
  assert.equal(reg2Mock.statusCode, 201);
  const body2 = reg2Mock.jsonBody as { token: string; user: { id: string; username: string } };
  assert.equal(body2.user.username, 'TokoUcup');
  cookieHeader = mergeCookieJar(jar, reg2Mock.headers['set-cookie']);

  // 3. Simulate Vercel cold start with a completely empty /tmp storePath2 -> sessions MUST restore both accounts!
  const restoreMock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'GET',
      url: '/api/auth?__route=sessions',
      query: { __route: 'sessions' },
      headers: { cookie: cookieHeader },
    },
    restoreMock.res,
    { storePath: storePath2, sessionSecret: secret }
  );
  assert.equal(restoreMock.statusCode, 200);
  const restored = restoreMock.jsonBody as {
    activeUserId: string;
    sessions: Array<{ token: string; user: { id: string; username: string } }>;
  };
  assert.equal(restored.activeUserId, body2.user.id);
  assert.equal(restored.sessions.length, 2);

  // 4. CSRF check blocks cookie-mutating POST without X-Requested-With header
  const csrfFailMock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'POST',
      url: '/api/auth?__route=sessions/active',
      query: { __route: 'sessions/active' },
      headers: {
        cookie: cookieHeader,
        authorization: `Bearer ${body1.token}`,
      },
      body: {},
    },
    csrfFailMock.res,
    { storePath: storePath2, sessionSecret: secret }
  );
  assert.equal(csrfFailMock.statusCode, 403);

  // 5. Switch active account to Ucup (1-click) on cold-started storePath2
  const switchMock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'POST',
      url: '/api/auth?__route=sessions/active',
      query: { __route: 'sessions/active' },
      headers: {
        cookie: cookieHeader,
        authorization: `Bearer ${body1.token}`,
        'x-requested-with': 'FMT-Web',
        origin: 'https://ucupfinance05.vercel.app',
        host: 'ucupfinance05.vercel.app',
      },
      body: {},
    },
    switchMock.res,
    { storePath: storePath2, sessionSecret: secret }
  );
  assert.equal(switchMock.statusCode, 200);
  cookieHeader = mergeCookieJar(jar, switchMock.headers['set-cookie']);

  // 6. Link personal spreadsheet for Ucup
  const sheetMock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'PUT',
      url: '/api/auth?__route=spreadsheet',
      query: { __route: 'spreadsheet' },
      headers: {
        cookie: cookieHeader,
        authorization: `Bearer ${body1.token}`,
      },
      body: {
        appsScriptUrl: 'https://script.google.com/macros/s/AKfycbUcup/exec',
        apiToken: 'ucup-secret',
        spreadsheetName: 'Keuangan Ucup',
      },
    },
    sheetMock.res,
    { storePath: storePath2, sessionSecret: secret }
  );
  assert.equal(sheetMock.statusCode, 200);
  cookieHeader = mergeCookieJar(jar, sheetMock.headers['set-cookie']);

  // 7. Unknown auth endpoint returns 404 JSON
  const unknownMock = createMockRes();
  await authHandler(
    {
      method: 'GET',
      url: '/api/auth?__route=nonexistent',
      query: { __route: 'nonexistent' },
      headers: {},
    },
    unknownMock.res
  );
  assert.equal(unknownMock.statusCode, 404);

  // 8. Logout all clears both cookies
  const logoutAllMock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'POST',
      url: '/api/auth?__route=logout',
      query: { __route: 'logout' },
      headers: {
        cookie: cookieHeader,
        'x-requested-with': 'FMT-Web',
      },
      body: { all: true },
    },
    logoutAllMock.res,
    { storePath: storePath2, sessionSecret: secret }
  );
  assert.equal(logoutAllMock.statusCode, 200);
  cookieHeader = mergeCookieJar(jar, logoutAllMock.headers['set-cookie']);
  assert.equal(jar.size, 0);
});

test('KV REST persistence preserves accounts across cold starts and clean logins without cookies', async () => {
  const storePathA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fmt-kv-a-')), 'accounts.json');
  const storePathB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fmt-kv-b-')), 'accounts.json');
  const secret = 'kv-persistence-test-secret-32-bytes!';
  const kvStore = new Map<string, string>();

  const mockKvFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    if (method === 'GET' && url.includes('/get/')) {
      const key = decodeURIComponent(url.split('/get/')[1] || '');
      const val = kvStore.get(key) ?? null;
      return new Response(JSON.stringify({ result: val }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (method === 'POST' && init?.body) {
      const parsed = JSON.parse(String(init.body)) as [string, string, string];
      if (parsed[0] === 'SET') {
        kvStore.set(parsed[1], parsed[2]);
        return new Response(JSON.stringify({ result: 'OK' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    return new Response(JSON.stringify({ error: 'unexpected' }), { status: 400 });
  }) as typeof fetch;

  const kvConfig = { url: 'https://example-redis.upstash.io', token: 'kv-test-token' };

  // 1. Register on instance A
  const regMock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'POST',
      url: '/api/auth?__route=register',
      query: { __route: 'register' },
      headers: {},
      body: { username: 'UcupPersist', password: 'Password123!' },
    },
    regMock.res,
    { storePath: storePathA, sessionSecret: secret, kvConfig, fetchFn: mockKvFetch }
  );
  assert.equal(regMock.statusCode, 201);
  assert.equal(kvStore.size, 1);

  // 2. Simulate brand-new cold-started instance B & fresh browser (no cookies) logging in later
  const loginMock = createMockRes();
  await handleAuthHttpRequest(
    {
      method: 'POST',
      url: '/api/auth?__route=login',
      query: { __route: 'login' },
      headers: {},
      body: { username: 'UcupPersist', password: 'Password123!' },
    },
    loginMock.res,
    { storePath: storePathB, sessionSecret: secret, kvConfig, fetchFn: mockKvFetch }
  );
  assert.equal(loginMock.statusCode, 200);
  const loginBody = loginMock.jsonBody as { user?: { username: string } };
  assert.equal(loginBody.user?.username, 'UcupPersist');
});

test('Vercel /api/sheets proxy enforces auth/CSRF, blocks non-Apps-Script hosts, follows Google 302 redirects, and diagnoses login redirects', async () => {
  const secret = 'sheets-proxy-test-secret-32-bytes!';
  const token = signSessionToken({ id: 'usr_1', username: 'Ucup' }, secret);

  // 1. Missing CSRF header -> 403
  const csrfMock = createMockRes();
  await handleSheetsProxyRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: { appsScriptUrl: 'https://script.google.com/macros/s/abc/exec', action: 'getAllData' },
    },
    csrfMock.res,
    { sessionSecret: secret }
  );
  assert.equal(csrfMock.statusCode, 403);

  // 2. Non-Apps-Script host (SSRF protection) -> 400
  const ssrfMock = createMockRes();
  await handleSheetsProxyRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-requested-with': 'FMT-Web' },
      body: { appsScriptUrl: 'https://evil.example.com/exec', action: 'getAllData' },
    },
    ssrfMock.res,
    { sessionSecret: secret }
  );
  assert.equal(ssrfMock.statusCode, 400);

  // 3. Google 302 redirect to script.googleusercontent.com succeeds
  const redirectMock = createMockRes();
  const calls: Array<{ url: string; method: string }> = [];
  await handleSheetsProxyRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-requested-with': 'FMT-Web' },
      body: {
        appsScriptUrl: 'https://script.google.com/macros/s/AKfycbTest/exec',
        apiToken: '150505',
        action: 'addDeposit',
        payload: { total: 50000 },
      },
    },
    redirectMock.res,
    {
      sessionSecret: secret,
      fetchFn: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method || 'GET';
        calls.push({ url, method });
        if (url.startsWith('https://script.google.com/')) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://script.googleusercontent.com/macros/echo?user_content_key=123' },
          });
        }
        return new Response(JSON.stringify({ status: 'success', action: 'addDeposit' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof fetch,
    }
  );
  assert.equal(redirectMock.statusCode, 200);
  assert.deepEqual(
    calls.map((c) => c.method),
    ['POST', 'GET']
  );

  // 4. Redirect to accounts.google.com returns clear "Siapa saja (Anyone)" guidance
  const loginRedirectMock = createMockRes();
  await handleSheetsProxyRequest(
    {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-requested-with': 'FMT-Web' },
      body: {
        appsScriptUrl: 'https://script.google.com/macros/s/AKfycbPrivate/exec',
        apiToken: '150505',
        action: 'getAllData',
      },
    },
    loginRedirectMock.res,
    {
      sessionSecret: secret,
      fetchFn: (async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://accounts.google.com/ServiceLogin?continue=...' },
        })) as typeof fetch,
    }
  );
  assert.equal(loginRedirectMock.statusCode, 502);
  assert.match(String((loginRedirectMock.jsonBody as { error?: string }).error), /Siapa saja/i);
});


