import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FAST_FALLBACK_MODEL,
  PRIMARY_GEMINI_MODEL,
  handleAIChatPayload,
  parseJsonBody,
} from '../../api/_lib/geminiChat.ts';
import chatHandler from '../../api/ai/chat.ts';
import healthHandler from '../../api/health.ts';

function createMockRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: unknown = undefined;
  let ended = false;

  const res = {
    setHeader(name: string, value: string) {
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

test('handleAIChatPayload retries and falls back to FAST_FALLBACK_MODEL on transient 503', async () => {
  const calledModels: string[] = [];
  const res = await handleAIChatPayload(
    {
      message: 'beli kopi 25rb pakai Cash',
      context: { todayISO: '2026-11-25', bankAccounts: ['Cash'] },
    },
    {
      sleepFn: async () => {},
      sendChatTurn: async ({ model }) => {
        calledModels.push(model);
        if (model === PRIMARY_GEMINI_MODEL) {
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
  assert.equal(res.body.model, FAST_FALLBACK_MODEL);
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
