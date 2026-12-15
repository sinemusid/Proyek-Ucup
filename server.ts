import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleAuthHttpRequest, requireAuthSession } from './api/_lib/authHttp.ts';
import {
  getHealthPayload,
  handleAIChatPayload,
  parseJsonBody,
} from './api/_lib/geminiChat.ts';
import { handleSheetsProxyRequest } from './api/_lib/sheetsProxy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getHealthPayload());
  });

  // Delegate all /api/auth/* routes to the shared handler used by Vercel & Express
  app.all('/api/auth/*', async (req, res) => {
    await handleAuthHttpRequest(
      {
        method: req.method,
        url: req.originalUrl || req.url,
        ip: req.ip,
        headers: req.headers,
        body: req.body,
      },
      res
    );
  });

  // Server-side proxy for Google Apps Script (avoids Safari/iPadOS CORS & redirect issues)
  app.all('/api/sheets', async (req, res) => {
    await handleSheetsProxyRequest(
      {
        method: req.method,
        url: req.originalUrl || req.url,
        ip: req.ip,
        headers: req.headers,
        body: req.body,
      },
      res
    );
  });

  app.post('/api/ai/chat', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = requireAuthSession({ headers: req.headers }, res);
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
