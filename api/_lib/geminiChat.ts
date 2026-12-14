import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FAST_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AccountContextPayload {
  todayISO?: string;
  bankAccounts?: string[];
  expenseAccounts?: string[];
  incomeAccounts?: string[];
  allAccounts?: Array<{ name: string; type: string; parent?: string }>;
}

export interface AIChatRequestBody {
  message?: string;
  history?: ChatHistoryTurn[];
  context?: AccountContextPayload;
}

export interface HandlerResult {
  status: number;
  body: Record<string, unknown>;
}

export interface AIChatExecutionOptions {
  apiKey?: string;
  sleepFn?: (ms: number) => Promise<void>;
  sendChatTurn?: (params: {
    model: string;
    history: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
    systemInstruction: string;
    message: string;
  }) => Promise<string>;
}

export function getGeminiClient(overrideApiKey?: string): GoogleGenAI | null {
  const apiKey = (overrideApiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getHealthPayload(): Record<string, unknown> {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  return {
    ok: true,
    model: PRIMARY_GEMINI_MODEL,
    fallbackModel: FAST_FALLBACK_MODEL,
    configured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
  };
}

export function parseJsonBody(rawBody: unknown): { ok: true; data: AIChatRequestBody } | { ok: false } {
  if (rawBody == null) {
    return { ok: true, data: {} };
  }
  if (typeof rawBody === 'string') {
    if (!rawBody.trim()) {
      return { ok: true, data: {} };
    }
    try {
      const parsed = JSON.parse(rawBody);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ok: true, data: parsed as AIChatRequestBody };
      }
      return { ok: false };
    } catch {
      return { ok: false };
    }
  }
  if (Buffer.isBuffer(rawBody)) {
    return parseJsonBody(rawBody.toString('utf8'));
  }
  if (typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    return { ok: true, data: rawBody as AIChatRequestBody };
  }
  return { ok: false };
}

export function buildSystemInstruction(context: AccountContextPayload): string {
  const todayISO =
    typeof context.todayISO === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(context.todayISO)
      ? context.todayISO
      : new Date().toISOString().slice(0, 10);

  const bankList =
    (Array.isArray(context.bankAccounts) ? context.bankAccounts : [])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 40)
      .join(', ') || 'Cash, BSI - Pribadi';

  const expenseList =
    (Array.isArray(context.expenseAccounts) ? context.expenseAccounts : [])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 80)
      .join(', ') || 'Beban Lain-Lain, Makanan & Minuman';

  const incomeList =
    (Array.isArray(context.incomeAccounts) ? context.incomeAccounts : [])
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, 60)
      .join(', ') || 'Pendapatan Jasa, Pendapatan Lain-Lain';

  const otherAccounts = (Array.isArray(context.allAccounts) ? context.allAccounts : [])
    .filter(
      (a) =>
        a &&
        typeof a.name === 'string' &&
        typeof a.type === 'string' &&
        ![
          'Cash',
          'Bank',
          'Credit Card',
          'Expense',
          'Other Expense',
          'Cost Of Goods Sold',
          'Income',
          'Other Income',
        ].includes(a.type)
    )
    .slice(0, 80)
    .map((a) => `${a.name} (${a.type})`)
    .join(', ');

  return [
    'Anda adalah Asisten Keuangan pintar di aplikasi pembukuan "Financial Manager Tools" (berbahasa Indonesia).',
    'Tugas utama Anda adalah membantu pengguna mencatat transaksi keuangan secara cepat melalui percakapan alami (multi-turn chat).',
    '',
    `Tanggal hari ini: ${todayISO} (format YYYY-MM-DD).`,
    '',
    'Daftar rekening Bank & Kas milik pengguna (PILIH PERSIS dari daftar ini bila relevan):',
    bankList,
    '',
    'Daftar akun Beban / Pengeluaran milik pengguna (PILIH PERSIS dari daftar ini untuk transaksi expense):',
    expenseList,
    '',
    'Daftar akun Pendapatan milik pengguna (PILIH PERSIS dari daftar ini untuk transaksi deposit):',
    incomeList,
    '',
    'Daftar akun Aset/Piutang/Utang/Ekuitas lainnya (gunakan untuk setoran pelunasan piutang, pinjaman, atau jurnal manual):',
    otherAccounts || 'Piutang, Utang, Modal Pemilik',
    '',
    'ATURAN ANALISA TRANSAKSI:',
    '1. Pahami bahasa sehari-hari Indonesia: "rb"/"ribu"/"k" = x1.000, "jt"/"juta" = x1.000.000, "kemarin" = 1 hari sebelum hari ini, "lusa kemarin"/"2 hari lalu" = 2 hari sebelum hari ini, "hari ini"/"tadi" = tanggal hari ini.',
    '2. Klasifikasikan setiap transaksi ke salah satu dari 4 jenis:',
    '   - "expense": pembelian, bayar tagihan, jajan, bensin, ongkir, bayar utang kas, dll. Wajib memiliki: date (YYYY-MM-DD), paidThrough (dari daftar Bank & Kas), expenseAccount (dari daftar Beban atau Utang/Aset terkait), description, amount (angka rupiah positif). Opsional: vendor, reference.',
    '   - "deposit": terima uang, gaji, bayaran klien, penjualan, terima pelunasan piutang, top-up dari luar. Wajib memiliki: date (YYYY-MM-DD), toAccount (dari daftar Bank & Kas), fromAccount (dari daftar Pendapatan atau Piutang/Utang/Ekuitas), description, amount (angka rupiah positif). Opsional: paymentMode ("Transfer Bank", "Tunai", "E-Wallet", "QRIS"), reference.',
    '   - "transfer": pindah dana antar 2 rekening Bank & Kas milik sendiri (misal tarik tunai ATM ke Cash, top up Gopay/Dana dari BSI, pindah BSI ke BRI). Wajib memiliki: date (YYYY-MM-DD), fromAccount (Bank/Kas asal), toAccount (Bank/Kas tujuan, HARUS berbeda dari asal), description, amount (angka rupiah positif). Opsional: reference.',
    '   - "journal": transaksi non-kas atau pencatatan akrual (misal mencatat tagihan piutang baru tanpa uang masuk, mencatat utang baru, penyesuaian modal/aset). Wajib memiliki: date (YYYY-MM-DD), notes, dan journalLines (minimal 2 baris, total debit HARUS sama persis dengan total credit, semua accountName diambil dari daftar akun pengguna).',
    '3. Satu pesan pengguna boleh berisi BEBERAPA transaksi sekaligus (misal "beli kopi 25rb pakai Gopay dan isi bensin 50rb pakai Cash"). Ekstrak semuanya ke dalam array "transactions".',
    '4. PENTING - PERCAKAPAN MULTI-TURN & KLARIFIKASI:',
    '   - Jika informasi penting BELUM lengkap (misalnya nominal tidak disebutkan, atau rekening Bank/Kas pembayar/penerima sama sekali tidak disebutkan untuk expense/deposit/transfer), JANGAN menebak secara asal! Kembalikan "transactions": [] dan ajukan 1 pertanyaan singkat yang ramah dalam "reply" (sambil sebutkan beberapa pilihan rekening yang tersedia agar pengguna mudah menjawab).',
    '   - Ingat konteks percakapan sebelumnya! Jika pengguna baru saja menjawab pertanyaan klarifikasi Anda (misal menjawab "pakai BSI Pribadi" atau "ubah jadi 40rb"), gabungkan dengan pesan sebelumnya untuk menghasilkan draf transaksi yang lengkap.',
    '   - Jika pengguna meminta mengubah draf sebelumnya ("ganti tanggalnya kemarin", "nominalnya 75rb bukan 50rb"), kirimkan ulang draf transaksi versi terbaru yang sudah diperbaiki.',
    '5. Jika pengguna hanya menyapa atau bertanya cara pakai / tanya akuntansi ringan tanpa mencatat transaksi, jawab singkat dan ramah dalam "reply" dengan "transactions": [].',
    '6. Balasan "reply" harus singkat, natural, jelas dalam Bahasa Indonesia (maksimal 2-3 kalimat), tanpa format markdown berlebihan.',
    '7. Selalu cocokkan nama akun dengan ejaan PERSIS seperti di daftar akun pengguna di atas (misalnya jika pengguna menulis "bsi pribadi", isi "BSI - Pribadi" sesuai daftar).',
  ].join('\n');
}

export const TRANSACTION_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Jawaban singkat dan ramah dalam Bahasa Indonesia untuk pengguna.',
    },
    needsClarification: {
      type: Type.BOOLEAN,
      description: 'True jika AI masih membutuhkan informasi tambahan sebelum membuat draf transaksi.',
    },
    transactions: {
      type: Type.ARRAY,
      description:
        'Daftar draf transaksi yang siap direview & disimpan oleh pengguna. Kosongkan jika belum lengkap atau hanya obrolan.',
      items: {
        type: Type.OBJECT,
        properties: {
          kind: {
            type: Type.STRING,
            description: 'Salah satu dari: "expense", "deposit", "transfer", "journal".',
          },
          date: {
            type: Type.STRING,
            description: 'Tanggal transaksi format YYYY-MM-DD.',
          },
          amount: {
            type: Type.NUMBER,
            description: 'Nominal transaksi dalam Rupiah (bilangan positif, untuk expense/deposit/transfer).',
          },
          description: {
            type: Type.STRING,
            description: 'Deskripsi singkat transaksi.',
          },
          reference: {
            type: Type.STRING,
            description: 'Nomor referensi jika disebutkan, atau string kosong.',
          },
          paidThrough: {
            type: Type.STRING,
            description: 'Untuk expense: nama rekening Bank/Kas yang dipakai membayar.',
          },
          expenseAccount: {
            type: Type.STRING,
            description: 'Untuk expense: nama akun Beban/Kategori pengeluaran dari Bagan Akun.',
          },
          vendor: {
            type: Type.STRING,
            description: 'Untuk expense: nama toko/merchant/penerima jika disebutkan.',
          },
          fromAccount: {
            type: Type.STRING,
            description:
              'Untuk deposit (akun sumber pendapatan/piutang) atau transfer (rekening kas/bank asal).',
          },
          toAccount: {
            type: Type.STRING,
            description:
              'Untuk deposit (rekening kas/bank penerima) atau transfer (rekening kas/bank tujuan).',
          },
          paymentMode: {
            type: Type.STRING,
            description: 'Untuk deposit: metode pembayaran (Transfer Bank, Tunai, E-Wallet, QRIS).',
          },
          notes: {
            type: Type.STRING,
            description: 'Untuk journal: catatan ringkas jurnal manual.',
          },
          journalLines: {
            type: Type.ARRAY,
            description: 'Untuk journal: baris debit & kredit yang seimbang.',
            items: {
              type: Type.OBJECT,
              properties: {
                accountName: { type: Type.STRING },
                lineDescription: { type: Type.STRING },
                debit: { type: Type.NUMBER },
                credit: { type: Type.NUMBER },
              },
              required: ['accountName', 'debit', 'credit'],
            },
          },
        },
        required: ['kind', 'date'],
      },
    },
  },
  required: ['reply', 'transactions'],
};

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  const lower = rawMessage.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'API key Gemini tidak valid atau belum memiliki izin. Periksa pengaturan GEMINI_API_KEY di Settings > Secrets atau Vercel Environment Variables.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Kuota permintaan Gemini sedang penuh. Mohon tunggu beberapa saat lalu coba lagi.',
    };
  }
  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      status: 503,
      message:
        'Server AI sedang mengalami antrean tinggi sementara. Silakan klik Coba Lagi beberapa detik lagi.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: 'Model AI sedang tidak tersedia saat ini. Silakan coba lagi sebentar lagi.',
    };
  }
  return {
    status: 500,
    message: 'Terjadi kendala saat menganalisa transaksi. Silakan coba lagi.',
  };
}

export async function handleAIChatPayload(
  body: AIChatRequestBody,
  options: AIChatExecutionOptions = {}
): Promise<HandlerResult> {
  const userMessage = typeof body.message === 'string' ? body.message.trim() : '';
  if (!userMessage) {
    return { status: 400, body: { error: 'Pesan tidak boleh kosong.' } };
  }
  if (userMessage.length > 4000) {
    return { status: 400, body: { error: 'Pesan terlalu panjang (maksimal 4.000 karakter).' } };
  }

  let sendChatTurn = options.sendChatTurn;
  if (!sendChatTurn) {
    const ai = getGeminiClient(options.apiKey);
    if (!ai) {
      return {
        status: 503,
        body: {
          error:
            'Layanan AI belum aktif karena GEMINI_API_KEY belum diatur (di Settings > Secrets atau Vercel Environment Variables).',
        },
      };
    }

    sendChatTurn = async ({ model, history, systemInstruction, message }) => {
      const chat = ai.chats.create({
        model,
        history,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: TRANSACTION_RESPONSE_SCHEMA,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });
      const response = await chat.sendMessage({ message });
      return (response.text ?? '').trim();
    };
  }

  const rawHistory = Array.isArray(body.history) ? body.history : [];
  const safeHistory = rawHistory
    .filter(
      (turn): turn is ChatHistoryTurn =>
        Boolean(turn) &&
        (turn.role === 'user' || turn.role === 'model') &&
        typeof turn.text === 'string' &&
        turn.text.trim().length > 0
    )
    .slice(-16)
    .map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text.trim().slice(0, 2000) }],
    }));

  const systemInstruction = buildSystemInstruction(body.context ?? {});
  const sleepFn = options.sleepFn ?? defaultSleep;

  // Try primary model first, then fast fallback model on transient 503/high-demand or unavailable model errors
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: PRIMARY_GEMINI_MODEL, delayMs: 0 },
    { model: PRIMARY_GEMINI_MODEL, delayMs: 500 },
    { model: FAST_FALLBACK_MODEL, delayMs: 300 },
  ];

  let lastError: unknown = null;
  for (let i = 0; i < attempts.length; i++) {
    const { model, delayMs } = attempts[i];
    if (delayMs > 0) {
      await sleepFn(delayMs);
    }
    try {
      const rawText = await sendChatTurn({
        model,
        history: safeHistory,
        systemInstruction,
        message: userMessage,
      });

      if (!rawText) {
        throw new Error('Respons AI kosong.');
      }

      const parsed = JSON.parse(rawText) as {
        reply?: string;
        needsClarification?: boolean;
        transactions?: unknown[];
      };

      return {
        status: 200,
        body: {
          reply:
            typeof parsed.reply === 'string' && parsed.reply.trim()
              ? parsed.reply.trim()
              : 'Transaksi berhasil dianalisa.',
          needsClarification: Boolean(parsed.needsClarification),
          transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
          model,
        },
      };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const shouldRetryOrFallback =
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('429') ||
        msg.includes('404') ||
        msg.includes('not_found') ||
        msg.includes('unavailable') ||
        msg.includes('high demand') ||
        msg.includes('timeout') ||
        msg.includes('fetch failed');

      if (!shouldRetryOrFallback) {
        break;
      }
    }
  }

  const formatted = formatGeminiError(lastError);
  return { status: formatted.status, body: { error: formatted.message } };
}
