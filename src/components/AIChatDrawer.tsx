import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { sendAIChatMessage, type AIChatHistoryTurn } from '../services/aiChatApi';
import {
  buildAccountContextForAI,
  draftToDepositPayload,
  draftToExpensePayload,
  draftToJournalPayload,
  draftToTransferPayload,
  normalizeAIDrafts,
  validateDraftTransaction,
  type DraftTransaction,
} from '../utils/aiTransaction';
import { getEligibleTransferAccounts } from '../utils/accounting';
import { formatDateID, formatIDR, getTodayISO } from '../utils/formatters';
import { isSafeProofUrl } from '../utils/proofLink';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  drafts?: DraftTransaction[];
  savedDraftIds?: Record<string, boolean>;
  error?: boolean;
  retryPrompt?: string;
}

const STARTER_PROMPTS = [
  'Beli kopi susu 28rb dan snack 15rb pakai Gopay hari ini',
  'Terima pembayaran jasa desain dari Sinemus 2,5jt masuk ke BSI Pribadi',
  'Transfer 500rb dari BSI Pribadi ke Dana untuk operasional',
  'Catat piutang ke Ust Hilman 1jt untuk jasa editing video',
];

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome-msg',
    role: 'assistant',
    text: 'Halo! Tulis saja transaksi yang ingin dicatat dengan bahasa sehari-hari. Saya akan menganalisa jenis transaksi, nominal, tanggal, serta akun yang sesuai di Financial Manager Tools agar siap Anda simpan dalam satu klik.',
    timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
  };
}

function getKindMeta(kind: DraftTransaction['kind']): {
  label: string;
  amountClass: string;
  icon: React.ReactNode;
} {
  switch (kind) {
    case 'expense':
      return {
        label: 'Pengeluaran',
        amountClass: 'text-red-600',
        icon: <ArrowUpRight className="h-4 w-4 text-red-500 shrink-0" />,
      };
    case 'deposit':
      return {
        label: 'Setoran / Pemasukan',
        amountClass: 'text-emerald-600',
        icon: <ArrowDownLeft className="h-4 w-4 text-emerald-600 shrink-0" />,
      };
    case 'transfer':
      return {
        label: 'Transfer Dana',
        amountClass: 'text-[#2F80ED]',
        icon: <ArrowLeftRight className="h-4 w-4 text-[#2F80ED] shrink-0" />,
      };
    case 'journal':
      return {
        label: 'Jurnal Manual',
        amountClass: 'text-slate-900',
        icon: <FileText className="h-4 w-4 text-slate-600 shrink-0" />,
      };
  }
}

function getDraftDisplayAmount(draft: DraftTransaction): number {
  if (draft.kind === 'journal') {
    return draft.lines.reduce((sum, l) => sum + l.debit, 0);
  }
  return draft.amount;
}

export function AIChatDrawer() {
  const {
    dataset,
    aiChatOpen,
    setAiChatOpen,
    addExpense,
    addDeposit,
    addTransfer,
    addJournal,
  } = useFinance();

  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [savingDraftId, setSavingDraftId] = useState<string | null>(null);
  const [savingBatchMsgId, setSavingBatchMsgId] = useState<string | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const accountLists = useMemo(
    () => buildAccountContextForAI(dataset, getTodayISO()),
    [dataset]
  );

  const allAccountNames = useMemo(
    () => accountLists.allAccounts.map((a) => a.name),
    [accountLists]
  );

  const transferableAccountNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...accountLists.bankAccounts,
          ...getEligibleTransferAccounts(dataset.accounts).map((a) => a.accountName),
        ])
      ),
    [accountLists.bankAccounts, dataset.accounts]
  );

  useEffect(() => {
    if (aiChatOpen) {
      window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 60);
    }
  }, [aiChatOpen]);

  useEffect(() => {
    if (aiChatOpen) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isAnalyzing, aiChatOpen]);

  useEffect(() => {
    if (!aiChatOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAiChatOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aiChatOpen, setAiChatOpen]);

  const buildHistoryForAPI = (currentMessages: ChatMessage[]): AIChatHistoryTurn[] => {
    return currentMessages
      .filter((m) => m.id !== 'welcome-msg' && !m.error)
      .map((m) => {
        if (m.role === 'user') {
          return { role: 'user' as const, text: m.text };
        }
        const draftSummary =
          m.drafts && m.drafts.length > 0
            ? `\n[Draf dihasilkan: ${JSON.stringify(m.drafts)}]`
            : '';
        return {
          role: 'model' as const,
          text: `${m.text}${draftSummary}`,
        };
      });
  };

  const handleSendMessage = async (overrideText?: string, retryErrorMsgId?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || isAnalyzing) return;

    const nowTime = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const baseMessages = retryErrorMsgId
      ? messages.filter((m) => m.id !== retryErrorMsgId)
      : messages;

    const historyBeforeTurn = buildHistoryForAPI(
      retryErrorMsgId ? baseMessages.slice(0, -1) : baseMessages
    );

    if (retryErrorMsgId) {
      setMessages(baseMessages);
    } else {
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        text,
        timestamp: nowTime,
      };
      setMessages((prev) => [...prev, userMsg]);
      if (!overrideText) setInput('');
    }
    setIsAnalyzing(true);

    try {
      const todayISO = getTodayISO();
      const context = buildAccountContextForAI(dataset, todayISO);
      const res = await sendAIChatMessage({
        message: text,
        history: historyBeforeTurn,
        context,
      });

      const normalizedDrafts = normalizeAIDrafts(
        res.transactions,
        dataset,
        todayISO,
        `draft-${Date.now()}`
      );

      const assistantMsg: ChatMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
        drafts: normalizedDrafts,
        savedDraftIds: {},
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: errMsg,
          timestamp: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          error: true,
          retryPrompt: text,
        },
      ]);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleResetChat = () => {
    setMessages([createWelcomeMessage()]);
    setInput('');
    setEditingDraftId(null);
    textareaRef.current?.focus();
  };

  const updateDraftInMessage = (
    messageId: string,
    draftId: string,
    updater: (draft: DraftTransaction) => DraftTransaction
  ) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId || !m.drafts) return m;
        return {
          ...m,
          drafts: m.drafts.map((d) => (d.id === draftId ? updater(d) : d)),
        };
      })
    );
  };

  const markDraftSaved = (messageId: string, draftId: string) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        return {
          ...m,
          savedDraftIds: {
            ...(m.savedDraftIds ?? {}),
            [draftId]: true,
          },
        };
      })
    );
  };

  const persistSingleDraft = async (draft: DraftTransaction): Promise<boolean> => {
    const check = validateDraftTransaction(draft);
    if (!check.valid) return false;

    if (draft.kind === 'expense') {
      return addExpense(draftToExpensePayload(draft));
    }
    if (draft.kind === 'deposit') {
      return addDeposit(draftToDepositPayload(draft));
    }
    if (draft.kind === 'transfer') {
      return addTransfer(draftToTransferPayload(draft));
    }
    return addJournal(draftToJournalPayload(draft));
  };

  const handleSaveDraft = async (messageId: string, draft: DraftTransaction) => {
    if (savingDraftId || savingBatchMsgId) return;
    setSavingDraftId(draft.id);
    try {
      const ok = await persistSingleDraft(draft);
      if (ok) {
        markDraftSaved(messageId, draft.id);
        if (editingDraftId === draft.id) {
          setEditingDraftId(null);
        }
      }
    } finally {
      setSavingDraftId(null);
    }
  };

  const handleSaveAllDrafts = async (message: ChatMessage) => {
    if (!message.drafts || savingDraftId || savingBatchMsgId) return;
    const unsavedValid = message.drafts.filter(
      (d) => !message.savedDraftIds?.[d.id] && validateDraftTransaction(d).valid
    );
    if (unsavedValid.length === 0) return;

    setSavingBatchMsgId(message.id);
    try {
      for (const draft of unsavedValid) {
        const ok = await persistSingleDraft(draft);
        if (ok) {
          markDraftSaved(message.id, draft.id);
        } else {
          break;
        }
      }
      setEditingDraftId(null);
    } finally {
      setSavingBatchMsgId(null);
    }
  };

  if (!aiChatOpen) return null;

  const isFreshConversation = messages.length === 1 && messages[0].id === 'welcome-msg';
  const inputClasses =
    'block w-full min-w-0 max-w-full box-border h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none';

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Catat Cepat AI"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/40 transition-opacity"
        onClick={() => setAiChatOpen(false)}
        aria-hidden="true"
      />

      {/* Slide-Over Panel */}
      <section className="relative z-10 flex h-full w-full sm:w-[460px] lg:w-[500px] max-w-full flex-col bg-white shadow-2xl border-l border-slate-200">
        {/* Header */}
        <header className="flex items-center justify-between gap-3 bg-[#1E2430] px-4 py-3.5 text-white shrink-0 border-b border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#2F80ED] text-white shrink-0">
              <MessageSquareText className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-tight text-white truncate">
                Catat Cepat AI
              </h2>
              <p className="text-[11px] text-slate-300 truncate">
                Tulis transaksi lewat chat · analisa otomatis
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResetChat}
              disabled={isAnalyzing}
              title="Mulai percakapan baru"
              aria-label="Percakapan baru"
              className="inline-flex h-8 w-8 sm:w-auto sm:px-2.5 items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#273040] text-xs font-medium text-slate-200 hover:bg-[#313B4F] hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Reset</span>
            </button>
            <button
              type="button"
              onClick={() => setAiChatOpen(false)}
              aria-label="Tutup Catat Cepat AI"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white transition-colors shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Message Thread */}
        <div
          data-testid="ai-chat-thread"
          className="flex-1 overflow-y-auto bg-[#F8FAFC] px-4 py-4 space-y-4"
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            const unsavedValidCount =
              msg.drafts?.filter(
                (d) => !msg.savedDraftIds?.[d.id] && validateDraftTransaction(d).valid
              ).length ?? 0;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-[#2F80ED] text-white'
                      : msg.error
                      ? 'bg-red-50 border border-red-200 text-red-800'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  {msg.error && (
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700 mb-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>Gagal Memproses</span>
                    </div>
                  )}
                  <p className="whitespace-pre-wrap">{msg.text}</p>

                  {msg.error && msg.retryPrompt && (
                    <button
                      type="button"
                      onClick={() => void handleSendMessage(msg.retryPrompt, msg.id)}
                      disabled={isAnalyzing}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 transition-colors"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Coba Lagi
                    </button>
                  )}

                  {/* Parsed Transaction Draft Cards */}
                  {msg.drafts && msg.drafts.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-3">
                      {msg.drafts.map((draft) => {
                        const meta = getKindMeta(draft.kind);
                        const isSaved = Boolean(msg.savedDraftIds?.[draft.id]);
                        const isSavingThis = savingDraftId === draft.id;
                        const isEditing = editingDraftId === draft.id && !isSaved;
                        const validation = validateDraftTransaction(draft);
                        const amount = getDraftDisplayAmount(draft);

                        return (
                          <div
                            key={draft.id}
                            data-testid="ai-draft-card"
                            className={`rounded-lg border p-3 transition-colors ${
                              isSaved
                                ? 'border-emerald-200 bg-emerald-50/40'
                                : 'border-slate-200 bg-[#F8FAFC]'
                            }`}
                          >
                            {/* Top Row: Type + Date + Amount */}
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {meta.icon}
                                <span className="text-xs font-semibold text-slate-900 truncate">
                                  {meta.label}
                                </span>
                                <span className="text-slate-300" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-xs text-slate-500 tabular-nums shrink-0">
                                  {formatDateID(draft.date)}
                                </span>
                              </div>
                              <span
                                className={`text-sm font-bold tabular-nums shrink-0 ${meta.amountClass}`}
                              >
                                {draft.kind === 'expense'
                                  ? formatIDR(-amount)
                                  : formatIDR(amount)}
                              </span>
                            </div>

                            {/* View Mode Details */}
                            {!isEditing && (
                              <div className="mt-2.5 space-y-1 text-xs text-slate-600">
                                {draft.kind === 'expense' && (
                                  <>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Kategori</span>
                                      <span className="font-medium text-slate-800 text-right truncate">
                                        {draft.expenseAccount || '-'}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Dibayar Melalui</span>
                                      <span className="font-medium text-slate-800 text-right truncate">
                                        {draft.paidThrough || '-'}
                                      </span>
                                    </div>
                                    {draft.vendor && (
                                      <div className="flex justify-between gap-2">
                                        <span className="text-slate-500 shrink-0">Vendor</span>
                                        <span className="text-slate-800 text-right truncate">
                                          {draft.vendor}
                                        </span>
                                      </div>
                                    )}
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Deskripsi</span>
                                      <span className="text-slate-800 text-right">
                                        {draft.description}
                                      </span>
                                    </div>
                                  </>
                                )}

                                {draft.kind === 'deposit' && (
                                  <>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Masuk Ke</span>
                                      <span className="font-medium text-slate-800 text-right truncate">
                                        {draft.toAccount || '-'}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Dari Akun</span>
                                      <span className="font-medium text-slate-800 text-right truncate">
                                        {draft.fromAccount || '-'}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Metode</span>
                                      <span className="text-slate-800 text-right">
                                        {draft.paymentMode}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Deskripsi</span>
                                      <span className="text-slate-800 text-right">
                                        {draft.description}
                                      </span>
                                    </div>
                                  </>
                                )}

                                {draft.kind === 'transfer' && (
                                  <>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Dari Rekening</span>
                                      <span className="font-medium text-slate-800 text-right truncate">
                                        {draft.fromAccount || '-'}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Ke Rekening</span>
                                      <span className="font-medium text-slate-800 text-right truncate">
                                        {draft.toAccount || '-'}
                                      </span>
                                    </div>
                                    <div className="flex justify-between gap-2">
                                      <span className="text-slate-500 shrink-0">Deskripsi</span>
                                      <span className="text-slate-800 text-right">
                                        {draft.description}
                                      </span>
                                    </div>
                                  </>
                                )}

                                {draft.kind === 'journal' && (
                                  <div className="space-y-1.5">
                                    <p className="text-slate-700 font-medium">{draft.notes}</p>
                                    <div className="border-t border-slate-200/80 pt-1.5 space-y-1">
                                      {draft.lines.map((line, lIdx) => (
                                        <div
                                          key={`${draft.id}-l-${lIdx}`}
                                          className="flex items-center justify-between gap-2 text-[11px]"
                                        >
                                          <span className="text-slate-700 truncate">
                                            {line.accountName}
                                          </span>
                                          <span className="tabular-nums text-slate-900 shrink-0">
                                            {line.debit > 0
                                              ? `Dr ${formatIDR(line.debit)}`
                                              : `Cr ${formatIDR(line.credit)}`}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {draft.proofUrl && isSafeProofUrl(draft.proofUrl) && (
                                  <div className="flex justify-between gap-2 pt-0.5">
                                    <span className="text-slate-500 shrink-0">Bukti Pembayaran</span>
                                    <a
                                      href={draft.proofUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 font-medium text-[#2F80ED] hover:underline whitespace-nowrap"
                                    >
                                      <span>Lihat Bukti</span>
                                      <ExternalLink className="h-3 w-3 shrink-0" />
                                    </a>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Inline Edit Mode */}
                            {isEditing && (
                              <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-2.5">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  <div className="min-w-0">
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Tanggal
                                    </label>
                                    <input
                                      type="date"
                                      value={draft.date}
                                      onChange={(e) =>
                                        updateDraftInMessage(msg.id, draft.id, (cur) => ({
                                          ...cur,
                                          date: e.target.value,
                                        }))
                                      }
                                      className={inputClasses}
                                    />
                                  </div>

                                  {draft.kind !== 'journal' && (
                                    <div className="min-w-0">
                                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Nominal (IDR)
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={draft.amount || ''}
                                        onChange={(e) =>
                                          updateDraftInMessage(msg.id, draft.id, (cur) =>
                                            cur.kind === 'journal'
                                              ? cur
                                              : { ...cur, amount: Number(e.target.value) || 0 }
                                          )
                                        }
                                        className={`${inputClasses} tabular-nums`}
                                      />
                                    </div>
                                  )}
                                </div>

                                {draft.kind === 'expense' && (
                                  <>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                      <div className="min-w-0">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Dibayar Melalui
                                        </label>
                                        <select
                                          value={draft.paidThrough}
                                          onChange={(e) =>
                                            updateDraftInMessage(msg.id, draft.id, (cur) =>
                                              cur.kind === 'expense'
                                                ? { ...cur, paidThrough: e.target.value }
                                                : cur
                                            )
                                          }
                                          className={inputClasses}
                                        >
                                          {accountLists.bankAccounts.map((acc) => (
                                            <option key={acc} value={acc}>
                                              {acc}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div className="min-w-0">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Kategori Beban
                                        </label>
                                        <select
                                          value={draft.expenseAccount}
                                          onChange={(e) =>
                                            updateDraftInMessage(msg.id, draft.id, (cur) =>
                                              cur.kind === 'expense'
                                                ? { ...cur, expenseAccount: e.target.value }
                                                : cur
                                            )
                                          }
                                          className={inputClasses}
                                        >
                                          {Array.from(
                                            new Set([
                                              draft.expenseAccount,
                                              ...accountLists.expenseAccounts,
                                              ...allAccountNames,
                                            ].filter(Boolean))
                                          ).map((acc) => (
                                            <option key={acc} value={acc}>
                                              {acc}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>
                                    <div className="min-w-0">
                                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Deskripsi
                                      </label>
                                      <input
                                        type="text"
                                        value={draft.description}
                                        onChange={(e) =>
                                          updateDraftInMessage(msg.id, draft.id, (cur) =>
                                            cur.kind === 'expense'
                                              ? { ...cur, description: e.target.value }
                                              : cur
                                          )
                                        }
                                        className={inputClasses}
                                      />
                                    </div>
                                  </>
                                )}

                                {draft.kind === 'deposit' && (
                                  <>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                      <div className="min-w-0">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Masuk Ke Rekening
                                        </label>
                                        <select
                                          value={draft.toAccount}
                                          onChange={(e) =>
                                            updateDraftInMessage(msg.id, draft.id, (cur) =>
                                              cur.kind === 'deposit'
                                                ? { ...cur, toAccount: e.target.value }
                                                : cur
                                            )
                                          }
                                          className={inputClasses}
                                        >
                                          {accountLists.bankAccounts.map((acc) => (
                                            <option key={acc} value={acc}>
                                              {acc}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div className="min-w-0">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Dari Akun
                                        </label>
                                        <select
                                          value={draft.fromAccount}
                                          onChange={(e) =>
                                            updateDraftInMessage(msg.id, draft.id, (cur) =>
                                              cur.kind === 'deposit'
                                                ? { ...cur, fromAccount: e.target.value }
                                                : cur
                                            )
                                          }
                                          className={inputClasses}
                                        >
                                          {Array.from(
                                            new Set([
                                              draft.fromAccount,
                                              ...accountLists.incomeAccounts,
                                              ...allAccountNames,
                                            ].filter(Boolean))
                                          ).map((acc) => (
                                            <option key={acc} value={acc}>
                                              {acc}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>
                                    <div className="min-w-0">
                                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Deskripsi
                                      </label>
                                      <input
                                        type="text"
                                        value={draft.description}
                                        onChange={(e) =>
                                          updateDraftInMessage(msg.id, draft.id, (cur) =>
                                            cur.kind === 'deposit'
                                              ? { ...cur, description: e.target.value }
                                              : cur
                                          )
                                        }
                                        className={inputClasses}
                                      />
                                    </div>
                                  </>
                                )}

                                {draft.kind === 'transfer' && (
                                  <>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                      <div className="min-w-0">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Dari Rekening
                                        </label>
                                        <select
                                          value={draft.fromAccount}
                                          onChange={(e) =>
                                            updateDraftInMessage(msg.id, draft.id, (cur) =>
                                              cur.kind === 'transfer'
                                                ? { ...cur, fromAccount: e.target.value }
                                                : cur
                                            )
                                          }
                                          className={inputClasses}
                                        >
                                          {Array.from(
                                            new Set([draft.fromAccount, ...transferableAccountNames].filter(Boolean))
                                          ).map((acc) => (
                                            <option key={acc} value={acc}>
                                              {acc}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                      <div className="min-w-0">
                                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                          Ke Akun
                                        </label>
                                        <select
                                          value={draft.toAccount}
                                          onChange={(e) =>
                                            updateDraftInMessage(msg.id, draft.id, (cur) =>
                                              cur.kind === 'transfer'
                                                ? { ...cur, toAccount: e.target.value }
                                                : cur
                                            )
                                          }
                                          className={inputClasses}
                                        >
                                          {Array.from(
                                            new Set([draft.toAccount, ...transferableAccountNames].filter(Boolean))
                                          ).map((acc) => (
                                            <option key={acc} value={acc}>
                                              {acc}
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    </div>
                                    <div className="min-w-0">
                                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                        Deskripsi
                                      </label>
                                      <input
                                        type="text"
                                        value={draft.description}
                                        onChange={(e) =>
                                          updateDraftInMessage(msg.id, draft.id, (cur) =>
                                            cur.kind === 'transfer'
                                              ? { ...cur, description: e.target.value }
                                              : cur
                                          )
                                        }
                                        className={inputClasses}
                                      />
                                    </div>
                                  </>
                                )}

                                {draft.kind === 'journal' && (
                                  <div className="min-w-0">
                                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                      Catatan Jurnal
                                    </label>
                                    <input
                                      type="text"
                                      value={draft.notes}
                                      onChange={(e) =>
                                        updateDraftInMessage(msg.id, draft.id, (cur) =>
                                          cur.kind === 'journal'
                                            ? { ...cur, notes: e.target.value }
                                            : cur
                                        )
                                      }
                                      className={inputClasses}
                                    />
                                  </div>
                                )}

                                <div className="min-w-0">
                                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                    Link Bukti Pembayaran (Opsional)
                                  </label>
                                  <input
                                    type="url"
                                    placeholder="https://drive.google.com/... atau link struk"
                                    value={draft.proofUrl ?? ''}
                                    onChange={(e) =>
                                      updateDraftInMessage(msg.id, draft.id, (cur) => ({
                                        ...cur,
                                        proofUrl: e.target.value,
                                      }))
                                    }
                                    className={inputClasses}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Validation Warnings */}
                            {!validation.valid && !isSaved && (
                              <div className="mt-2 rounded bg-red-50 px-2.5 py-1.5 text-[11px] text-red-700 space-y-0.5">
                                {validation.errors.map((errText, idx) => (
                                  <p key={idx}>{errText}</p>
                                ))}
                              </div>
                            )}

                            {/* Card Footer Actions */}
                            <div className="mt-3 pt-2.5 border-t border-slate-200/70 flex items-center justify-between gap-2">
                              {isSaved ? (
                                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                                  <CheckCircle2 className="h-3.5 w-3.5" />
                                  Tersimpan ke Pembukuan
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingDraftId(isEditing ? null : draft.id)
                                    }
                                    disabled={Boolean(savingDraftId || savingBatchMsgId)}
                                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                                  >
                                    {isEditing ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 shrink-0" />
                                        Selesai Ubah
                                      </>
                                    ) : (
                                      <>
                                        <Pencil className="h-3.5 w-3.5 shrink-0" />
                                        Ubah
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => void handleSaveDraft(msg.id, draft)}
                                    disabled={
                                      !validation.valid ||
                                      Boolean(savingDraftId || savingBatchMsgId)
                                    }
                                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-[#2F80ED] px-3 text-xs font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                                  >
                                    {isSavingThis ? (
                                      <>
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        Menyimpan...
                                      </>
                                    ) : (
                                      <>
                                        <Check className="h-3.5 w-3.5" />
                                        Simpan Transaksi
                                      </>
                                    )}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Batch Save All button when 2+ unsaved valid drafts exist */}
                      {unsavedValidCount >= 2 && (
                        <button
                          type="button"
                          onClick={() => void handleSaveAllDrafts(msg)}
                          disabled={Boolean(savingDraftId || savingBatchMsgId)}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 transition-colors"
                        >
                          {savingBatchMsgId === msg.id ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Menyimpan semua transaksi...
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Simpan Semua ({unsavedValidCount} Transaksi)
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <span className="mt-1 px-1 text-[11px] text-slate-400 tabular-nums">
                  {isUser ? 'Anda' : 'Asisten AI'} · {msg.timestamp}
                </span>
              </div>
            );
          })}

          {/* Starter Example Prompts (Fresh Conversation Only) */}
          {isFreshConversation && !isAnalyzing && (
            <div className="pt-1 space-y-2">
              <p className="text-xs font-medium text-slate-500">
                Contoh chat yang bisa dicoba:
              </p>
              <div className="grid grid-cols-1 gap-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void handleSendMessage(prompt)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-xs text-slate-700 hover:border-[#2F80ED] hover:text-[#2F80ED] transition-colors"
                  >
                    &ldquo;{prompt}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Analyzing Indicator */}
          {isAnalyzing && (
            <div className="flex items-start" role="status" aria-live="polite">
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2F80ED]" />
                <span>Menganalisa transaksi dan mencocokkan akun...</span>
              </div>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Composer Footer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendMessage();
          }}
          className="border-t border-slate-200 bg-white p-3 shrink-0"
        >
          <div className="flex items-end gap-2">
            <div className="flex-1 min-w-0">
              <textarea
                ref={textareaRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendMessage();
                  }
                }}
                disabled={isAnalyzing}
                aria-label="Tulis transaksi untuk dianalisa AI"
                placeholder="Contoh: Beli bensin 50rb pakai Cash kemarin..."
                className="block w-full min-w-0 max-w-full box-border resize-none rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2F80ED] focus:ring-2 focus:ring-[#2F80ED]/15 focus:outline-none disabled:bg-slate-50"
              />
            </div>
            <button
              type="submit"
              disabled={!input.trim() || isAnalyzing}
              aria-label="Kirim pesan"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#2F80ED] px-4 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {isAnalyzing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-400">
            Tekan Enter untuk kirim · Shift+Enter untuk baris baru
          </p>
        </form>
      </section>
    </div>
  );
}
