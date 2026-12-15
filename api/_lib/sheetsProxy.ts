import {
  parseObjectBody,
  requireAuthSession,
  verifyCsrfHeader,
  type AuthHttpRequest,
  type AuthHttpResponse,
} from './authHttp.js';
import { validateSpreadsheetUrl } from './authService.js';

const ALLOWED_APPS_SCRIPT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function isAllowedGoogleRedirectHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === 'script.google.com' ||
    lower === 'script.googleusercontent.com' ||
    lower.endsWith('.googleusercontent.com')
  );
}

function classifyHtmlOrRedirectError(rawText: string, finalUrl?: string): string {
  const combined = `${finalUrl ?? ''}\n${rawText}`.toLowerCase();
  if (
    combined.includes('accounts.google.com') ||
    combined.includes('servicelogin') ||
    combined.includes('sign in')
  ) {
    return "Web App Apps Script masih meminta login Google. Buka Apps Script → Terapkan → Kelola deployment → Edit → ubah 'Yang memiliki akses' menjadi 'Siapa saja (Anyone)' lalu Terapkan.";
  }
  if (
    combined.includes('authorization is required') ||
    combined.includes('need permission') ||
    combined.includes('izin diperlukan')
  ) {
    return "Skrip Apps Script belum diberi izin akses ke Spreadsheet. Buka editor Apps Script → pilih fungsi doGet → klik Jalankan sekali → setujui izin (Review permissions), lalu deploy ulang.";
  }
  if (
    combined.includes('script function not found') ||
    combined.includes('tidak ditemukan: doget') ||
    combined.includes('tidak ditemukan: dopost')
  ) {
    return "Fungsi doGet/doPost belum ditemukan di Apps Script. Pastikan seluruh kode Code.gs sudah ditempel dan disimpan sebelum Deploy.";
  }
  if (combined.includes('sorry, unable to open the file') || combined.includes('page not found')) {
    return "URL Web App Apps Script tidak ditemukan atau sudah dihapus. Salin ulang URL /exec terbaru dari menu Terapkan → Kelola deployment.";
  }
  return "Google Apps Script mengembalikan halaman error HTML (bukan JSON). Pastikan URL /exec benar, kode Code.gs sudah disimpan, dan akses deployment disetel ke 'Siapa saja (Anyone)'.";
}

export interface SheetsProxyOptions {
  fetchFn?: typeof fetch;
  sessionSecret?: string;
}

async function fetchAppsScriptWithSafeRedirects(
  initialUrl: string,
  init: { method: 'GET' | 'POST'; body?: string },
  fetchFn: typeof fetch
): Promise<Response> {
  let currentUrl = initialUrl;
  let currentMethod: 'GET' | 'POST' = init.method;
  let currentBody = init.body;

  for (let hop = 0; hop < 6; hop++) {
    const res = await fetchFn(currentUrl, {
      method: currentMethod,
      headers:
        currentMethod === 'POST'
          ? { 'Content-Type': 'text/plain;charset=utf-8' }
          : undefined,
      body: currentMethod === 'POST' ? currentBody : undefined,
      redirect: 'manual',
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return res;
      }
      const nextUrl = new URL(location, currentUrl);
      const nextHost = nextUrl.hostname.toLowerCase();

      if (nextHost === 'accounts.google.com' || nextHost.endsWith('.accounts.google.com')) {
        throw new Error(classifyHtmlOrRedirectError('', nextUrl.toString()));
      }
      if (nextUrl.protocol !== 'https:' || !isAllowedGoogleRedirectHost(nextHost)) {
        throw new Error('Redirect dari Google Apps Script mengarah ke host yang tidak diizinkan.');
      }

      currentUrl = nextUrl.toString();
      // Google Apps Script 302 redirects POST -> GET to script.googleusercontent.com
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      continue;
    }

    return res;
  }

  throw new Error('Terlalu banyak redirect dari Google Apps Script.');
}

export async function handleSheetsProxyRequest(
  req: AuthHttpRequest,
  res: AuthHttpResponse,
  options: SheetsProxyOptions = {}
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  const method = (req.method || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ error: 'Method not allowed. Gunakan POST.' });
    return;
  }

  if (!verifyCsrfHeader(req, res)) return;
  const session = requireAuthSession(req, res, { sessionSecret: options.sessionSecret });
  if (!session) return;

  const parsedBody = parseObjectBody(req.body);
  if (!parsedBody.ok) {
    res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
    return;
  }

  const rawUrl = typeof parsedBody.data.appsScriptUrl === 'string' ? parsedBody.data.appsScriptUrl.trim() : '';
  const apiToken = typeof parsedBody.data.apiToken === 'string' ? parsedBody.data.apiToken.trim() : '';
  const action = typeof parsedBody.data.action === 'string' ? parsedBody.data.action.trim() : '';

  if (!rawUrl) {
    res.status(400).json({ error: 'URL Google Apps Script wajib diisi.' });
    return;
  }

  const urlCheck = validateSpreadsheetUrl(rawUrl);
  if (!urlCheck.ok) {
    res.status(400).json({ error: urlCheck.error });
    return;
  }

  const parsedTarget = new URL(urlCheck.value);
  if (!ALLOWED_APPS_SCRIPT_HOSTS.has(parsedTarget.hostname.toLowerCase())) {
    res.status(400).json({
      error: 'URL harus mengarah ke domain resmi Google Apps Script (script.google.com).',
    });
    return;
  }

  if (!action) {
    res.status(400).json({ error: 'Action sinkronisasi Google Sheets wajib diisi.' });
    return;
  }

  const fetchFn = options.fetchFn ?? fetch;

  try {
    let upstreamRes: Response;
    if (action === 'getAllData') {
      const separator = urlCheck.value.includes('?') ? '&' : '?';
      const targetUrl = `${urlCheck.value}${separator}action=getAllData&token=${encodeURIComponent(apiToken)}`;
      upstreamRes = await fetchAppsScriptWithSafeRedirects(targetUrl, { method: 'GET' }, fetchFn);
    } else {
      upstreamRes = await fetchAppsScriptWithSafeRedirects(
        urlCheck.value,
        {
          method: 'POST',
          body: JSON.stringify({
            token: apiToken,
            action,
            payload: parsedBody.data.payload ?? {},
          }),
        },
        fetchFn
      );
    }

    const rawText = await upstreamRes.text();
    let jsonPayload: { status?: string; message?: string; data?: unknown } | null = null;
    try {
      jsonPayload = JSON.parse(rawText) as { status?: string; message?: string; data?: unknown };
    } catch {
      const diagnostic = classifyHtmlOrRedirectError(rawText, upstreamRes.url);
      res.status(502).json({ error: diagnostic });
      return;
    }

    if (!upstreamRes.ok) {
      res.status(upstreamRes.status).json({
        error: jsonPayload?.message || `Google Sheets mengembalikan HTTP ${upstreamRes.status}.`,
      });
      return;
    }

    if (jsonPayload && jsonPayload.status && jsonPayload.status !== 'success') {
      const rawMsg = String(jsonPayload.message || 'Google Apps Script mengembalikan error.');
      if (/token tidak valid/i.test(rawMsg)) {
        res.status(401).json({
          error: `${rawMsg}. Jika API_TOKEN di Code.gs sudah sama, buka Apps Script → Terapkan → Kelola deployment → Edit → pilih "Versi baru" → Terapkan.`,
        });
        return;
      }
      res.status(400).json({ error: rawMsg });
      return;
    }

    res.status(200).json(jsonPayload);
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Gagal menghubungi endpoint Google Apps Script.';
    res.status(502).json({ error: msg });
  }
}
