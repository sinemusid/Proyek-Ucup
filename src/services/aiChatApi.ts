import { getAuthToken } from './authApi';
import type { AIAccountContext, RawAITransaction } from '../utils/aiTransaction';

export interface AIChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AIChatApiResponse {
  reply: string;
  needsClarification: boolean;
  transactions: RawAITransaction[];
  model?: string;
}

export async function sendAIChatMessage(params: {
  message: string;
  history: AIChatHistoryTurn[];
  context: AIAccountContext;
}): Promise<AIChatApiResponse> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });

  const payload = (await res.json().catch(() => ({}))) as Partial<AIChatApiResponse> & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(
      payload.error || `Gagal menghubungi layanan AI (HTTP ${res.status}).`
    );
  }

  return {
    reply: payload.reply || 'Analisa selesai.',
    needsClarification: Boolean(payload.needsClarification),
    transactions: Array.isArray(payload.transactions) ? payload.transactions : [],
    model: payload.model,
  };
}
