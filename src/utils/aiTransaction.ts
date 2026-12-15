import type {
  AddDepositPayload,
  AddExpensePayload,
  AddJournalPayload,
  AddTransferPayload,
  FinanceDataset,
} from '../types/finance';
import { getEligibleTransferAccounts } from './accounting';
import { sanitizeProofUrl, validateProofUrlInput } from './proofLink';

export type DraftTransactionKind = 'expense' | 'deposit' | 'transfer' | 'journal';

export interface DraftExpenseTransaction {
  id: string;
  kind: 'expense';
  date: string;
  paidThrough: string;
  expenseAccount: string;
  description: string;
  vendor: string;
  reference: string;
  proofUrl?: string;
  amount: number;
}

export interface DraftDepositTransaction {
  id: string;
  kind: 'deposit';
  date: string;
  fromAccount: string;
  toAccount: string;
  paymentMode: string;
  reference: string;
  description: string;
  proofUrl?: string;
  amount: number;
}

export interface DraftTransferTransaction {
  id: string;
  kind: 'transfer';
  date: string;
  fromAccount: string;
  toAccount: string;
  reference: string;
  description: string;
  proofUrl?: string;
  amount: number;
}

export interface DraftJournalLine {
  accountName: string;
  lineDescription: string;
  debit: number;
  credit: number;
}

export interface DraftJournalTransaction {
  id: string;
  kind: 'journal';
  date: string;
  reference: string;
  notes: string;
  proofUrl?: string;
  lines: DraftJournalLine[];
}

export type DraftTransaction =
  | DraftExpenseTransaction
  | DraftDepositTransaction
  | DraftTransferTransaction
  | DraftJournalTransaction;

export interface RawAITransaction {
  kind?: string;
  date?: string;
  amount?: number | string;
  description?: string;
  reference?: string;
  proofUrl?: string;
  paidThrough?: string;
  expenseAccount?: string;
  vendor?: string;
  fromAccount?: string;
  toAccount?: string;
  paymentMode?: string;
  notes?: string;
  journalLines?: Array<{
    accountName?: string;
    lineDescription?: string;
    debit?: number | string;
    credit?: number | string;
  }>;
}

export interface AIAccountContext {
  todayISO: string;
  bankAccounts: string[];
  expenseAccounts: string[];
  incomeAccounts: string[];
  allAccounts: Array<{ name: string; type: string; parent: string }>;
}

export function buildAccountContextForAI(
  dataset: FinanceDataset,
  todayISO: string
): AIAccountContext {
  const activeAccounts = dataset.accounts.filter((a) => a.accountStatus !== 'Inactive');

  const bankSet = new Set<string>();
  for (const b of dataset.bankDetails) {
    if (b.status !== 'Inactive' && b.accountName.trim()) {
      bankSet.add(b.accountName.trim());
    }
  }
  for (const a of activeAccounts) {
    if (['Cash', 'Bank', 'Credit Card'].includes(a.accountType) && a.accountName.trim()) {
      bankSet.add(a.accountName.trim());
    }
  }

  const expenseAccounts = activeAccounts
    .filter((a) => ['Expense', 'Other Expense', 'Cost Of Goods Sold'].includes(a.accountType))
    .map((a) => a.accountName);

  const incomeAccounts = activeAccounts
    .filter((a) => ['Income', 'Other Income'].includes(a.accountType))
    .map((a) => a.accountName);

  const allAccounts = activeAccounts.map((a) => ({
    name: a.accountName,
    type: String(a.accountType),
    parent: a.parentAccount || '',
  }));

  return {
    todayISO,
    bankAccounts: Array.from(bankSet),
    expenseAccounts,
    incomeAccounts,
    allAccounts,
  };
}

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Resolve an AI-suggested account name to the closest exact account name in the user's dataset.
 */
export function resolveClosestAccountName(
  candidate: string | undefined,
  availableNames: string[],
  fallback = ''
): string {
  const raw = (candidate ?? '').trim();
  if (!raw) return fallback;
  if (availableNames.length === 0) return raw;

  const lowerRaw = raw.toLowerCase();

  // 1. Exact case-insensitive match
  const exact = availableNames.find((name) => name.toLowerCase() === lowerRaw);
  if (exact) return exact;

  // 2. Normalized punctuation-stripped exact match (e.g. "BSI Pribadi" -> "BSI - Pribadi")
  const normRaw = normalizeTokens(raw).join(' ');
  if (normRaw) {
    const normExact = availableNames.find((name) => normalizeTokens(name).join(' ') === normRaw);
    if (normExact) return normExact;
  }

  // 3. Substring containment match (prefer shortest exact-ish match)
  const containsMatches = availableNames.filter((name) => {
    const ln = name.toLowerCase();
    return ln.includes(lowerRaw) || lowerRaw.includes(ln);
  });
  if (containsMatches.length > 0) {
    containsMatches.sort((a, b) => a.length - b.length);
    return containsMatches[0];
  }

  // 4. Token overlap scoring
  const rawTokens = new Set(normalizeTokens(raw));
  if (rawTokens.size > 0) {
    let bestName = '';
    let bestScore = 0;
    for (const name of availableNames) {
      const nameTokens = normalizeTokens(name);
      if (nameTokens.length === 0) continue;
      let overlap = 0;
      for (const tok of nameTokens) {
        if (rawTokens.has(tok)) overlap += 1;
      }
      const score = overlap / Math.max(rawTokens.size, nameTokens.length);
      if (score > bestScore) {
        bestScore = score;
        bestName = name;
      }
    }
    if (bestScore >= 0.5 && bestName) {
      return bestName;
    }
  }

  return fallback || raw;
}

function sanitizeISODate(rawDate: string | undefined, fallbackISO: string): string {
  if (!rawDate) return fallbackISO;
  const trimmed = rawDate.trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  return fallbackISO;
}

function sanitizeAmount(val: number | string | undefined): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.max(0, Math.round(val)) : 0;
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^\d.-]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
  }
  return 0;
}

export function normalizeAIDrafts(
  rawTransactions: RawAITransaction[],
  dataset: FinanceDataset,
  todayISO: string,
  idPrefix = 'draft'
): DraftTransaction[] {
  const ctx = buildAccountContextForAI(dataset, todayISO);
  const allAccountNames = ctx.allAccounts.map((a) => a.name);
  const defaultBank = ctx.bankAccounts[0] ?? '';
  const defaultExpense = ctx.expenseAccounts[0] ?? '';
  const defaultIncome = ctx.incomeAccounts[0] ?? '';

  const drafts: DraftTransaction[] = [];

  rawTransactions.forEach((raw, idx) => {
    const kind = (raw.kind ?? '').toLowerCase().trim();
    const id = `${idPrefix}-${idx}-${Date.now()}`;
    const date = sanitizeISODate(raw.date, todayISO);
    const reference = (raw.reference ?? '').trim();
    const proofUrl = sanitizeProofUrl(raw.proofUrl);

    if (kind === 'expense') {
      const expensePool = [...ctx.expenseAccounts, ...allAccountNames];
      drafts.push({
        id,
        kind: 'expense',
        date,
        paidThrough: resolveClosestAccountName(raw.paidThrough, ctx.bankAccounts, defaultBank),
        expenseAccount: resolveClosestAccountName(raw.expenseAccount, expensePool, defaultExpense),
        description: (raw.description ?? '').trim() || 'Pengeluaran',
        vendor: (raw.vendor ?? '').trim(),
        reference,
        proofUrl,
        amount: sanitizeAmount(raw.amount),
      });
      return;
    }

    if (kind === 'deposit') {
      const fromPool = [...ctx.incomeAccounts, ...allAccountNames];
      drafts.push({
        id,
        kind: 'deposit',
        date,
        toAccount: resolveClosestAccountName(raw.toAccount, ctx.bankAccounts, defaultBank),
        fromAccount: resolveClosestAccountName(raw.fromAccount, fromPool, defaultIncome),
        paymentMode: (raw.paymentMode ?? '').trim() || 'Transfer Bank',
        reference,
        description: (raw.description ?? '').trim() || 'Setoran / Pemasukan',
        proofUrl,
        amount: sanitizeAmount(raw.amount),
      });
      return;
    }

    if (kind === 'transfer') {
      const transferPool = Array.from(
        new Set([
          ...ctx.bankAccounts,
          ...getEligibleTransferAccounts(dataset.accounts).map((a) => a.accountName),
        ])
      );
      const fromAccount = resolveClosestAccountName(raw.fromAccount, transferPool, defaultBank);
      const fallbackTo = transferPool.find((b) => b !== fromAccount) ?? '';
      const toAccount = resolveClosestAccountName(raw.toAccount, transferPool, fallbackTo);
      drafts.push({
        id,
        kind: 'transfer',
        date,
        fromAccount,
        toAccount,
        reference,
        description:
          (raw.description ?? '').trim() ||
          (fromAccount && toAccount ? `Transfer ${fromAccount} ke ${toAccount}` : 'Transfer Dana'),
        proofUrl,
        amount: sanitizeAmount(raw.amount),
      });
      return;
    }

    if (kind === 'journal') {
      const lines: DraftJournalLine[] = (raw.journalLines ?? []).map((line) => ({
        accountName: resolveClosestAccountName(line.accountName, allAccountNames, line.accountName ?? ''),
        lineDescription: (line.lineDescription ?? '').trim(),
        debit: sanitizeAmount(line.debit),
        credit: sanitizeAmount(line.credit),
      }));

      drafts.push({
        id,
        kind: 'journal',
        date,
        reference,
        notes: (raw.notes ?? raw.description ?? '').trim() || 'Jurnal Manual',
        proofUrl,
        lines,
      });
    }
  });

  return drafts;
}

export function validateDraftTransaction(draft: DraftTransaction): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) {
    errors.push('Tanggal tidak valid.');
  }

  const proofCheck = validateProofUrlInput(draft.proofUrl);
  if (!proofCheck.isValid && proofCheck.error) {
    errors.push(proofCheck.error);
  }

  if (draft.kind === 'expense') {
    if (!draft.paidThrough.trim()) errors.push('Rekening pembayaran wajib diisi.');
    if (!draft.expenseAccount.trim()) errors.push('Kategori beban wajib diisi.');
    if (draft.amount <= 0) errors.push('Nominal pengeluaran harus lebih dari Rp 0.');
  } else if (draft.kind === 'deposit') {
    if (!draft.toAccount.trim()) errors.push('Rekening tujuan wajib diisi.');
    if (!draft.fromAccount.trim()) errors.push('Akun sumber pendapatan/piutang wajib diisi.');
    if (draft.amount <= 0) errors.push('Nominal setoran harus lebih dari Rp 0.');
  } else if (draft.kind === 'transfer') {
    if (!draft.fromAccount.trim()) errors.push('Rekening asal wajib diisi.');
    if (!draft.toAccount.trim()) errors.push('Rekening tujuan wajib diisi.');
    if (draft.fromAccount.trim() && draft.fromAccount.trim() === draft.toAccount.trim()) {
      errors.push('Rekening asal dan tujuan tidak boleh sama.');
    }
    if (draft.amount <= 0) errors.push('Nominal transfer harus lebih dari Rp 0.');
  } else if (draft.kind === 'journal') {
    if (draft.lines.length < 2) {
      errors.push('Jurnal manual minimal memiliki 2 baris akun.');
    }
    const totalDebit = draft.lines.reduce((s, l) => s + l.debit, 0);
    const totalCredit = draft.lines.reduce((s, l) => s + l.credit, 0);
    if (totalDebit <= 0 || totalCredit <= 0) {
      errors.push('Total debit dan kredit harus lebih dari Rp 0.');
    }
    if (totalDebit !== totalCredit) {
      errors.push('Jurnal tidak seimbang (Total Debit harus sama dengan Total Kredit).');
    }
    if (draft.lines.some((l) => !l.accountName.trim())) {
      errors.push('Semua baris jurnal wajib memilih akun.');
    }
  }

  return { valid: errors.length === 0, errors };
}

export function draftToExpensePayload(draft: DraftExpenseTransaction): AddExpensePayload {
  return {
    expenseDate: draft.date,
    paidThrough: draft.paidThrough,
    vendor: draft.vendor,
    reference: draft.reference,
    proofUrl: sanitizeProofUrl(draft.proofUrl),
    items: [
      {
        expenseAccount: draft.expenseAccount,
        expenseDescription: draft.description,
        expenseAmount: draft.amount,
      },
    ],
  };
}

export function draftToDepositPayload(draft: DraftDepositTransaction): AddDepositPayload {
  return {
    transactionDate: draft.date,
    fromAccount: draft.fromAccount,
    toAccount: draft.toAccount,
    paymentMode: draft.paymentMode || 'Transfer Bank',
    reference: draft.reference,
    description: draft.description,
    total: draft.amount,
    proofUrl: sanitizeProofUrl(draft.proofUrl),
  };
}

export function draftToTransferPayload(draft: DraftTransferTransaction): AddTransferPayload {
  return {
    transactionDate: draft.date,
    fromAccount: draft.fromAccount,
    toAccount: draft.toAccount,
    reference: draft.reference,
    description: draft.description,
    total: draft.amount,
    proofUrl: sanitizeProofUrl(draft.proofUrl),
  };
}

export function draftToJournalPayload(draft: DraftJournalTransaction): AddJournalPayload {
  return {
    journalDate: draft.date,
    reversingDate: '',
    referenceNumber: draft.reference,
    notes: draft.notes,
    reportingMethod: 'Akrual maupun Kas',
    status: 'Published',
    proofUrl: sanitizeProofUrl(draft.proofUrl),
    lines: draft.lines.map((l) => ({
      accountName: l.accountName,
      lineDescription: l.lineDescription || draft.notes,
      debit: l.debit,
      credit: l.credit,
    })),
  };
}
