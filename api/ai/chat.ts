import { handleAIChatPayload, parseJsonBody } from '../_lib/geminiChat.js';

interface VercelLikeRequest {
  method?: string;
  body?: unknown;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  json: (payload: unknown) => void;
  setHeader: (name: string, value: string) => void;
  end: () => void;
}

export default async function handler(req: VercelLikeRequest, res: VercelLikeResponse) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    res.status(405).json({ error: 'Method not allowed. Gunakan POST.' });
    return;
  }

  const parsedBody = parseJsonBody(req.body);
  if (!parsedBody.ok) {
    res.status(400).json({ error: 'Format permintaan JSON tidak valid.' });
    return;
  }

  const result = await handleAIChatPayload(parsedBody.data);
  res.status(result.status).json(result.body);
}
