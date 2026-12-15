import { getAuthToken } from './authApi';
import { sanitizeProofUrl } from '../utils/proofLink';
import { createStarterTemplateDataset } from '../utils/spreadsheetTemplate';
import type {
  AccountStatus,
  AddAccountPayload,
  AddDepositPayload,
  AddExpensePayload,
  AddJournalPayload,
  AddReconciliationPayload,
  AddTransferPayload,
  FinanceDataset,
  SaveBankDetailPayload,
  SheetKey,
  SheetsApiConfig,
  UpdateDepositPayload,
  UpdateExpensePayload,
  UpdateJournalPayload,
  UpdateTransferPayload,
} from '../types/finance';

const DEMO_DATA_STORAGE_PREFIX = 'fmt_local_dataset_v2';

export const EMPTY_SHEETS_CONFIG: SheetsApiConfig = {
  appsScriptUrl: '',
  apiToken: '',
  spreadsheetName: '',
};

export type SheetsAction =
  | 'addExpense'
  | 'updateExpense'
  | 'addDeposit'
  | 'updateDeposit'
  | 'addTransfer'
  | 'updateTransfer'
  | 'addJournal'
  | 'updateJournal'
  | 'addAccount'
  | 'updateAccountStatus'
  | 'saveBankDetail'
  | 'addReconciliation'
  | 'deleteRow';

export function createEmptyDataset(): FinanceDataset {
  return {
    accounts: [],
    deposits: [],
    expenses: [],
    transfers: [],
    journals: [],
    bankDetails: [],
    reconciliations: [],
  };
}

export function isLiveConfigured(config: SheetsApiConfig): boolean {
  const url = (config.appsScriptUrl ?? '').trim();
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getDemoStorageKey(scopeKey?: string): string {
  return scopeKey ? `${DEMO_DATA_STORAGE_PREFIX}:${scopeKey}` : DEMO_DATA_STORAGE_PREFIX;
}

export function loadLocalDemoData(scopeKey?: string): FinanceDataset {
  try {
    if (typeof localStorage === 'undefined') return createStarterTemplateDataset();
    const key = getDemoStorageKey(scopeKey);
    const raw = localStorage.getItem(key);
    if (!raw) {
      const seed = createStarterTemplateDataset();
      localStorage.setItem(key, JSON.stringify(seed));
      return seed;
    }
    return JSON.parse(raw) as FinanceDataset;
  } catch {
    return createStarterTemplateDataset();
  }
}

export function saveLocalDemoData(dataset: FinanceDataset, scopeKey?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(getDemoStorageKey(scopeKey), JSON.stringify(dataset));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function resetLocalDemoData(scopeKey?: string): FinanceDataset {
  const fresh = createStarterTemplateDataset();
  saveLocalDemoData(fresh, scopeKey);
  return fresh;
}

async function callSheetsViaServerProxy(
  config: SheetsApiConfig,
  action: 'getAllData' | SheetsAction,
  payload?: unknown
): Promise<{ status?: string; message?: string; data?: unknown }> {
  const token = getAuthToken();
  const response = await fetch('/api/sheets', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'FMT-Web',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: 'same-origin',
    body: JSON.stringify({
      appsScriptUrl: config.appsScriptUrl.trim(),
      apiToken: (config.apiToken ?? '').trim(),
      action,
      payload,
    }),
  });

  const json = (await response.json().catch(() => ({}))) as {
    status?: string;
    message?: string;
    error?: string;
    data?: unknown;
  };
  if (!response.ok) {
    throw new Error(
      json.error || json.message || `Gagal menghubungi proxy Google Sheets (HTTP ${response.status}).`
    );
  }
  return json;
}

function formatBrowserFetchError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/load failed|failed to fetch|networkerror/i.test(msg)) {
    return new Error(
      'Browser memblokir/gagal mengakses URL Apps Script (kemungkinan akses belum disetel ke "Siapa saja / Anyone", izin script belum disetujui, atau script mengembalikan error HTML).'
    );
  }
  return err instanceof Error ? err : new Error(msg || 'Gagal menghubungi Google Sheets.');
}

/**
 * Fetch complete FinanceDataset from Google Apps Script Web App API via GET (proxied via /api/sheets when signed in).
 */
export async function fetchAllDataFromSheets(config: SheetsApiConfig): Promise<FinanceDataset> {
  const baseUrl = config.appsScriptUrl.trim();
  const apiToken = (config.apiToken ?? '').trim();

  let json: { status?: string; message?: string; data?: Record<string, unknown> };
  if (getAuthToken() && typeof window !== 'undefined') {
    const proxied = await callSheetsViaServerProxy(config, 'getAllData');
    json = proxied as { status?: string; message?: string; data?: Record<string, unknown> };
  } else {
    const separator = baseUrl.includes('?') ? '&' : '?';
    const url = `${baseUrl}${separator}action=getAllData&token=${encodeURIComponent(apiToken)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
      });
    } catch (err) {
      throw formatBrowserFetchError(err);
    }

    if (!response.ok) {
      throw new Error(`Gagal memuat data dari Google Sheets (HTTP ${response.status}).`);
    }

    json = await response.json();
  }

  if (json.status !== 'success' || !json.data) {
    const rawMsg = String(json.message || 'Respons API Google Sheets tidak valid.');
    if (/token tidak valid/i.test(rawMsg)) {
      throw new Error(
        `${rawMsg}. Jika API_TOKEN di Code.gs sudah sama, buka Apps Script lalu klik Terapkan → Kelola deployment → Edit → pilih "Versi baru" → Terapkan.`
      );
    }
    throw new Error(rawMsg);
  }

  const d = json.data;
  const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const dateStr = (v: unknown) => str(v).slice(0, 10);

  return {
    accounts: Array.isArray(d.accounts)
      ? d.accounts.map((item: Record<string, unknown>) => ({
          accountId: str(item.accountId),
          accountName: str(item.accountName),
          accountCode: str(item.accountCode),
          description: str(item.description),
          accountType: str(item.accountType),
          accountStatus: str(item.accountStatus) === 'Inactive' ? 'Inactive' : 'Active',
          currency: str(item.currency) || 'IDR',
          parentAccount: str(item.parentAccount),
        }))
      : [],
    deposits: Array.isArray(d.deposits)
      ? d.deposits.map((item: Record<string, unknown>) => ({
          rowIndex: Number(item.rowIndex) || 0,
          transactionDate: dateStr(item.transactionDate),
          transactionType: str(item.transactionType) || 'Deposit',
          fromAccount: str(item.fromAccount),
          toAccount: str(item.toAccount),
          reference: str(item.reference),
          description: str(item.description),
          paymentMode: str(item.paymentMode),
          total: Number(item.total) || 0,
          proofUrl: sanitizeProofUrl(str(item.proofUrl)),
        }))
      : [],
    expenses: Array.isArray(d.expenses)
      ? d.expenses.map((item: Record<string, unknown>) => ({
          rowIndex: Number(item.rowIndex) || 0,
          expenseDate: dateStr(item.expenseDate),
          expenseDescription: str(item.expenseDescription),
          expenseAccount: str(item.expenseAccount),
          paidThrough: str(item.paidThrough),
          vendor: str(item.vendor),
          entryNumber: Number(item.entryNumber) || 0,
          expenseAmount: Number(item.expenseAmount) || 0,
          total: Number(item.total) || 0,
          reference: str(item.reference),
          proofUrl: sanitizeProofUrl(str(item.proofUrl)),
        }))
      : [],
    transfers: Array.isArray(d.transfers)
      ? d.transfers.map((item: Record<string, unknown>) => ({
          rowIndex: Number(item.rowIndex) || 0,
          transactionDate: dateStr(item.transactionDate),
          transactionType: str(item.transactionType) || 'Funds Transfer',
          fromAccount: str(item.fromAccount),
          toAccount: str(item.toAccount),
          reference: str(item.reference),
          description: str(item.description),
          total: Number(item.total) || 0,
          proofUrl: sanitizeProofUrl(str(item.proofUrl)),
        }))
      : [],
    journals: Array.isArray(d.journals)
      ? d.journals.map((item: Record<string, unknown>) => ({
          rowIndex: item.rowIndex !== undefined ? Number(item.rowIndex) : undefined,
          journalId: str(item.journalId),
          journalNumber: Number(item.journalNumber) || 0,
          journalDate: dateStr(item.journalDate),
          reversingDate: dateStr(item.reversingDate),
          referenceNumber: str(item.referenceNumber),
          notes: str(item.notes),
          reportingMethod: str(item.reportingMethod) || 'Akrual maupun Kas',
          currency: str(item.currency) || 'IDR',
          status: str(item.status) === 'Draft' ? 'Draft' : 'Published',
          accountName: str(item.accountName),
          lineDescription: str(item.lineDescription),
          debit: Number(item.debit) || 0,
          credit: Number(item.credit) || 0,
          proofUrl: sanitizeProofUrl(str(item.proofUrl)),
        }))
      : [],
    bankDetails: Array.isArray(d.bankDetails)
      ? d.bankDetails.map((item: Record<string, unknown>) => ({
          accountId: str(item.accountId),
          accountName: str(item.accountName),
          accountType:
            str(item.accountType) === 'Cash'
              ? 'Cash'
              : str(item.accountType) === 'Credit Card'
              ? 'Credit Card'
              : 'Bank',
          bankName: str(item.bankName),
          accountNumber: str(item.accountNumber),
          bankIdentifierCode: str(item.bankIdentifierCode),
          openingBalance: Number(item.openingBalance) || 0,
          openingBalanceDate: dateStr(item.openingBalanceDate),
          isPrimary: Boolean(item.isPrimary),
          status: str(item.status) === 'Inactive' ? 'Inactive' : 'Active',
          description: str(item.description),
        }))
      : [],
    reconciliations: Array.isArray(d.reconciliations)
      ? d.reconciliations.map((item: Record<string, unknown>) => ({
          reconciliationId: str(item.reconciliationId),
          accountName: str(item.accountName),
          statementDate: dateStr(item.statementDate),
          closingBalanceBank: Number(item.closingBalanceBank) || 0,
          bookBalance: Number(item.bookBalance) || 0,
          difference: Number(item.difference) || 0,
          status: str(item.status) === 'Discrepancy' ? 'Discrepancy' : 'Reconciled',
          notes: str(item.notes),
        }))
      : [],
  };
}

/**
 * Send write/update mutation to Google Apps Script (proxied via /api/sheets when signed in).
 */
export async function postActionToSheets<T = unknown>(
  config: SheetsApiConfig,
  action: SheetsAction,
  payload: T
): Promise<{ status: string; message?: string; data?: unknown }> {
  let json: { status?: string; message?: string; data?: unknown };
  if (getAuthToken() && typeof window !== 'undefined') {
    json = await callSheetsViaServerProxy(config, action, payload);
  } else {
    const apiToken = (config.apiToken ?? '').trim();
    let response: Response;
    try {
      response = await fetch(config.appsScriptUrl.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        redirect: 'follow',
        body: JSON.stringify({
          token: apiToken,
          action,
          payload,
        }),
      });
    } catch (err) {
      throw formatBrowserFetchError(err);
    }

    if (!response.ok) {
      throw new Error(`Permintaan ke Google Sheets gagal (HTTP ${response.status}).`);
    }

    json = await response.json();
  }

  if (json.status && json.status !== 'success') {
    const rawMsg = String(json.message || 'Google Apps Script mengembalikan error.');
    if (/token tidak valid/i.test(rawMsg)) {
      throw new Error(
        `${rawMsg}. Jika API_TOKEN di Code.gs sudah sama, klik Terapkan → Kelola deployment → Edit → "Versi baru" → Terapkan di Apps Script.`
      );
    }
    throw new Error(rawMsg);
  }
  return {
    status: json.status || 'success',
    message: json.message,
    data: json.data,
  };
}

/**
 * Apply mutations locally when running in Local Demo Mode (persisted in localStorage).
 */
export function applyLocalMutation(
  current: FinanceDataset,
  action: SheetsAction,
  payload: unknown,
  scopeKey?: string
): FinanceDataset {
  const next: FinanceDataset = {
    accounts: [...current.accounts],
    deposits: [...current.deposits],
    expenses: [...current.expenses],
    transfers: [...current.transfers],
    journals: [...current.journals],
    bankDetails: [...current.bankDetails],
    reconciliations: [...current.reconciliations],
  };

  switch (action) {
    case 'addExpense': {
      const p = payload as AddExpensePayload;
      const nextRowBase =
        next.expenses.reduce((max, e) => Math.max(max, e.rowIndex), 1) + 1;
      const nextEntry =
        next.expenses.reduce((max, e) => Math.max(max, e.entryNumber), 0) + 1;
      const grandTotal = p.items.reduce((s, it) => s + (Number(it.expenseAmount) || 0), 0);
      const proofUrl = sanitizeProofUrl(p.proofUrl);

      p.items.forEach((it, idx) => {
        next.expenses.push({
          rowIndex: nextRowBase + idx,
          expenseDate: p.expenseDate,
          expenseDescription: it.expenseDescription,
          expenseAccount: it.expenseAccount,
          paidThrough: p.paidThrough,
          vendor: p.vendor,
          entryNumber: nextEntry,
          expenseAmount: Number(it.expenseAmount) || 0,
          total: grandTotal,
          reference: p.reference,
          proofUrl,
        });
      });
      break;
    }

    case 'updateExpense': {
      const p = payload as UpdateExpensePayload;
      const idx = next.expenses.findIndex((e) => e.rowIndex === p.rowIndex);
      if (idx >= 0) {
        const targetEntry = next.expenses[idx].entryNumber;
        next.expenses[idx] = {
          ...next.expenses[idx],
          expenseDate: p.expenseDate,
          paidThrough: p.paidThrough,
          vendor: p.vendor,
          reference: p.reference,
          proofUrl: sanitizeProofUrl(p.proofUrl),
          expenseAccount: p.expenseAccount,
          expenseDescription: p.expenseDescription,
          expenseAmount: Number(p.expenseAmount) || 0,
          total: Number(p.expenseAmount) || 0,
        };
        // Recalculate split total if multiple rows share entryNumber
        if (targetEntry) {
          const siblingSum = next.expenses
            .filter((e) => e.entryNumber === targetEntry)
            .reduce((s, e) => s + (Number(e.expenseAmount) || 0), 0);
          next.expenses = next.expenses.map((e) =>
            e.entryNumber === targetEntry ? { ...e, total: siblingSum } : e
          );
        }
      }
      break;
    }

    case 'addDeposit': {
      const p = payload as AddDepositPayload;
      const nextRow = next.deposits.reduce((max, d) => Math.max(max, d.rowIndex), 1) + 1;
      next.deposits.push({
        rowIndex: nextRow,
        transactionDate: p.transactionDate,
        transactionType: 'Deposit',
        fromAccount: p.fromAccount,
        toAccount: p.toAccount,
        reference: p.reference,
        description: p.description,
        paymentMode: p.paymentMode,
        total: Number(p.total) || 0,
        proofUrl: sanitizeProofUrl(p.proofUrl),
      });
      break;
    }

    case 'updateDeposit': {
      const p = payload as UpdateDepositPayload;
      const idx = next.deposits.findIndex((d) => d.rowIndex === p.rowIndex);
      if (idx >= 0) {
        next.deposits[idx] = {
          ...next.deposits[idx],
          transactionDate: p.transactionDate,
          fromAccount: p.fromAccount,
          toAccount: p.toAccount,
          paymentMode: p.paymentMode,
          reference: p.reference,
          description: p.description,
          total: Number(p.total) || 0,
          proofUrl: sanitizeProofUrl(p.proofUrl),
        };
      }
      break;
    }

    case 'addTransfer': {
      const p = payload as AddTransferPayload;
      const nextRow = next.transfers.reduce((max, t) => Math.max(max, t.rowIndex), 1) + 1;
      next.transfers.push({
        rowIndex: nextRow,
        transactionDate: p.transactionDate,
        transactionType: 'Funds Transfer',
        fromAccount: p.fromAccount,
        toAccount: p.toAccount,
        reference: p.reference,
        description: p.description,
        total: Number(p.total) || 0,
        proofUrl: sanitizeProofUrl(p.proofUrl),
      });
      break;
    }

    case 'updateTransfer': {
      const p = payload as UpdateTransferPayload;
      const idx = next.transfers.findIndex((t) => t.rowIndex === p.rowIndex);
      if (idx >= 0) {
        next.transfers[idx] = {
          ...next.transfers[idx],
          transactionDate: p.transactionDate,
          fromAccount: p.fromAccount,
          toAccount: p.toAccount,
          reference: p.reference,
          description: p.description,
          total: Number(p.total) || 0,
          proofUrl: sanitizeProofUrl(p.proofUrl),
        };
      }
      break;
    }

    case 'addJournal': {
      const p = payload as AddJournalPayload;
      const nextNum =
        next.journals.reduce((max, j) => Math.max(max, j.journalNumber), 0) + 1;
      const nextRowBase =
        next.journals.reduce((max, j) => Math.max(max, j.rowIndex ?? 1), 1) + 1;
      const jId = `jrn-${Date.now()}`;
      const proofUrl = sanitizeProofUrl(p.proofUrl);

      p.lines.forEach((line, idx) => {
        next.journals.push({
          rowIndex: nextRowBase + idx,
          journalId: jId,
          journalNumber: nextNum,
          journalDate: p.journalDate,
          reversingDate: p.reversingDate,
          referenceNumber: p.referenceNumber,
          notes: p.notes,
          reportingMethod: p.reportingMethod,
          currency: 'IDR',
          status: p.status,
          accountName: line.accountName,
          lineDescription: line.lineDescription,
          debit: Number(line.debit) || 0,
          credit: Number(line.credit) || 0,
          proofUrl,
        });
      });
      break;
    }

    case 'updateJournal': {
      const p = payload as UpdateJournalPayload;
      next.journals = next.journals.filter((j) => j.journalId !== p.journalId);
      const nextRowBase =
        next.journals.reduce((max, j) => Math.max(max, j.rowIndex ?? 1), 1) + 1;
      const proofUrl = sanitizeProofUrl(p.proofUrl);

      p.lines.forEach((line, idx) => {
        next.journals.push({
          rowIndex: p.oldRowIndices[idx] ?? nextRowBase + idx,
          journalId: p.journalId,
          journalNumber: p.journalNumber,
          journalDate: p.journalDate,
          reversingDate: p.reversingDate,
          referenceNumber: p.referenceNumber,
          notes: p.notes,
          reportingMethod: p.reportingMethod,
          currency: 'IDR',
          status: p.status,
          accountName: line.accountName,
          lineDescription: line.lineDescription,
          debit: Number(line.debit) || 0,
          credit: Number(line.credit) || 0,
          proofUrl,
        });
      });
      break;
    }

    case 'addAccount': {
      const p = payload as AddAccountPayload;
      if (p.accountId) {
        const idx = next.accounts.findIndex((a) => a.accountId === p.accountId);
        if (idx >= 0) {
          next.accounts[idx] = {
            ...next.accounts[idx],
            accountName: p.accountName,
            accountCode: p.accountCode,
            description: p.description,
            accountType: p.accountType,
            parentAccount: p.parentAccount,
            accountStatus: p.accountStatus ?? next.accounts[idx].accountStatus,
          };
          break;
        }
      }
      next.accounts.push({
        accountId: `acc-${Date.now()}`,
        accountName: p.accountName,
        accountCode: p.accountCode,
        description: p.description,
        accountType: p.accountType,
        accountStatus: p.accountStatus ?? 'Active',
        currency: 'IDR',
        parentAccount: p.parentAccount,
      });
      break;
    }

    case 'updateAccountStatus': {
      const p = payload as { accountId: string; accountStatus: AccountStatus };
      const acc = next.accounts.find((a) => a.accountId === p.accountId);
      if (acc) {
        acc.accountStatus = p.accountStatus;
        const bank = next.bankDetails.find((b) => b.accountName === acc.accountName);
        if (bank) bank.status = p.accountStatus;
      }
      break;
    }

    case 'saveBankDetail': {
      const p = payload as SaveBankDetailPayload;
      if (p.isPrimary) {
        next.bankDetails = next.bankDetails.map((b) => ({ ...b, isPrimary: false }));
      }
      const existingIdx = next.bankDetails.findIndex(
        (b) => (p.accountId && b.accountId === p.accountId) || b.accountName === p.accountName
      );
      const id = p.accountId || `acc-bank-${Date.now()}`;
      const record = { ...p, accountId: id };

      if (existingIdx >= 0) {
        const oldName = next.bankDetails[existingIdx].accountName;
        next.bankDetails[existingIdx] = record;
        const acc = next.accounts.find((a) => a.accountId === id || a.accountName === oldName);
        if (acc) {
          acc.accountName = record.accountName;
          acc.accountType = record.accountType;
          acc.accountStatus = record.status;
          acc.description = record.description;
        }
      } else {
        next.bankDetails.push(record);
        // Auto-add to Bagan Akun if missing
        const existsInCoa = next.accounts.some(
          (a) => a.accountName.toLowerCase() === record.accountName.toLowerCase()
        );
        if (!existsInCoa) {
          next.accounts.push({
            accountId: id,
            accountName: record.accountName,
            accountCode: record.accountType === 'Cash' ? '1019' : '1190',
            description: record.description,
            accountType: record.accountType,
            accountStatus: record.status,
            currency: 'IDR',
            parentAccount: '',
          });
        }
      }
      break;
    }

    case 'addReconciliation': {
      const p = payload as AddReconciliationPayload;
      next.reconciliations.unshift({
        reconciliationId: `rec-${Date.now()}`,
        accountName: p.accountName,
        statementDate: p.statementDate,
        closingBalanceBank: Number(p.closingBalanceBank) || 0,
        bookBalance: Number(p.bookBalance) || 0,
        difference: Number(p.difference) || 0,
        status: Math.round(p.difference) === 0 ? 'Reconciled' : 'Discrepancy',
        notes: p.notes,
      });
      break;
    }

    case 'deleteRow': {
      const p = payload as { sheetKey: SheetKey; rowIndex: number };
      if (p.sheetKey === 'expenses') {
        next.expenses = next.expenses.filter((e) => e.rowIndex !== p.rowIndex);
      } else if (p.sheetKey === 'deposits') {
        next.deposits = next.deposits.filter((d) => d.rowIndex !== p.rowIndex);
      } else if (p.sheetKey === 'transfers') {
        next.transfers = next.transfers.filter((t) => t.rowIndex !== p.rowIndex);
      } else if (p.sheetKey === 'journals') {
        const target = next.journals.find((j) => j.rowIndex === p.rowIndex || j.journalNumber === p.rowIndex);
        if (target) {
          next.journals = next.journals.filter((j) => j.journalId !== target.journalId);
        }
      }
      break;
    }
  }

  saveLocalDemoData(next, scopeKey);
  return next;
}

export const APPS_SCRIPT_TEMPLATE = `// ============================================================================
// Google Apps Script Web App API — Financial Manager Tools
// ============================================================================
// Cara pasang:
// 1. Unggah file Template_Financial_Manager_Tools.xlsx ke Google Drive, lalu
//    buka dengan Google Sheets dan simpan sebagai Google Spreadsheet.
// 2. Buka Ekstensi -> Apps Script, tempel seluruh kode ini ke Code.gs.
// 3. Ganti API_TOKEN di bawah dengan token rahasia Anda sendiri, lalu Simpan (Ctrl/Cmd+S).
// 4. Klik Terapkan (Deploy) -> Deployment baru -> Aplikasi Web:
//    - Jalankan sebagai: Saya (Me)
//    - Yang memiliki akses: Siapa saja (Anyone)
// 5. Salin URL Web App (/exec) dan API_TOKEN ke Pengaturan -> Integrasi Google Sheets.
// Catatan: Jika Anda mengubah API_TOKEN setelah deploy, WAJIB pilih
//          Terapkan -> Kelola deployment -> Edit -> Versi baru -> Terapkan.

const API_TOKEN = "GANTI_DENGAN_TOKEN_RAHASIA_ANDA";

const TABS = {
  accounts: "Bagan_Akun",
  bankDetails: "Detail_Rekening",
  deposits: "Setoran",
  expenses: "Pengeluaran",
  transfers: "Transfer_Dana",
  journals: "Jurnal_Manual",
  reconciliations: "Rekonsiliasi_Bank"
};

function doGet(e) {
  const expectedToken = String(API_TOKEN || "").trim();
  const providedToken = e && e.parameter && e.parameter.token !== undefined ? String(e.parameter.token).trim() : "";
  if (expectedToken && providedToken !== expectedToken) {
    return jsonResponse({ status: "error", message: "Token tidak valid" });
  }
  if (e && e.parameter && e.parameter.action === "getAllData") {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    return jsonResponse({
      status: "success",
      data: {
        accounts: readSheet(ss, TABS.accounts, false),
        bankDetails: readSheet(ss, TABS.bankDetails, false),
        deposits: readSheet(ss, TABS.deposits, true),
        expenses: readSheet(ss, TABS.expenses, true),
        transfers: readSheet(ss, TABS.transfers, true),
        journals: readSheet(ss, TABS.journals, true),
        reconciliations: readSheet(ss, TABS.reconciliations, false)
      }
    });
  }
  return jsonResponse({ status: "error", message: "Action tidak dikenal" });
}

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    const expectedToken = String(API_TOKEN || "").trim();
    const providedToken = body && body.token !== undefined ? String(body.token).trim() : "";
    if (expectedToken && providedToken !== expectedToken) {
      return jsonResponse({ status: "error", message: "Token tidak valid" });
    }
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = body.action;
    const p = body.payload || {};

    if (action === "addExpense") {
      const sheet = getTab(ss, TABS.expenses);
      ensureHeaderColumn(sheet, 10, "proofUrl");
      const items = Array.isArray(p.items) ? p.items : [];
      const grandTotal = items.reduce(function(sum, it) { return sum + (Number(it.expenseAmount) || 0); }, 0);
      const nextEntry = getNextNumber(sheet, 6);
      const proofUrl = sanitizeProofLink(p.proofUrl);
      items.forEach(function(it) {
        sheet.appendRow([
          p.expenseDate || "",
          it.expenseDescription || "",
          it.expenseAccount || "",
          p.paidThrough || "",
          p.vendor || "",
          nextEntry,
          Number(it.expenseAmount) || 0,
          grandTotal,
          p.reference || "",
          proofUrl
        ]);
      });
    } else if (action === "addDeposit") {
      const sheet = getTab(ss, TABS.deposits);
      ensureHeaderColumn(sheet, 9, "proofUrl");
      sheet.appendRow([
        p.transactionDate || "",
        "Deposit",
        p.fromAccount || "",
        p.toAccount || "",
        p.reference || "",
        p.description || "",
        p.paymentMode || "",
        Number(p.total) || 0,
        sanitizeProofLink(p.proofUrl)
      ]);
    } else if (action === "addTransfer") {
      const sheet = getTab(ss, TABS.transfers);
      ensureHeaderColumn(sheet, 8, "proofUrl");
      sheet.appendRow([
        p.transactionDate || "",
        "Funds Transfer",
        p.fromAccount || "",
        p.toAccount || "",
        p.reference || "",
        p.description || "",
        Number(p.total) || 0,
        sanitizeProofLink(p.proofUrl)
      ]);
    } else if (action === "addJournal") {
      const sheet = getTab(ss, TABS.journals);
      ensureHeaderColumn(sheet, 14, "proofUrl");
      const nextNum = getNextNumber(sheet, 2);
      const journalId = "jrn-" + Date.now();
      const lines = Array.isArray(p.lines) ? p.lines : [];
      const proofUrl = sanitizeProofLink(p.proofUrl);
      lines.forEach(function(line) {
        sheet.appendRow([
          journalId,
          nextNum,
          p.journalDate || "",
          p.reversingDate || "",
          p.referenceNumber || "",
          p.notes || "",
          p.reportingMethod || "Akrual maupun Kas",
          "IDR",
          p.status || "Published",
          line.accountName || "",
          line.lineDescription || "",
          Number(line.debit) || 0,
          Number(line.credit) || 0,
          proofUrl
        ]);
      });
    } else if (action === "addAccount") {
      const sheet = getTab(ss, TABS.accounts);
      const rows = sheet.getDataRange().getValues();
      let updated = false;
      if (p.accountId) {
        for (let r = 1; r < rows.length; r++) {
          if (String(rows[r][0]) === String(p.accountId)) {
            sheet.getRange(r + 1, 1, 1, 8).setValues([[
              p.accountId, p.accountName || "", p.accountCode || "", p.description || "",
              p.accountType || "Expense", p.accountStatus || "Active", "IDR", p.parentAccount || ""
            ]]);
            updated = true;
            break;
          }
        }
      }
      if (!updated) {
        sheet.appendRow([
          p.accountId || ("acc-" + Date.now()), p.accountName || "", p.accountCode || "",
          p.description || "", p.accountType || "Expense", p.accountStatus || "Active",
          "IDR", p.parentAccount || ""
        ]);
      }
    } else if (action === "updateAccountStatus") {
      const sheet = getTab(ss, TABS.accounts);
      const rows = sheet.getDataRange().getValues();
      for (let r = 1; r < rows.length; r++) {
        if (String(rows[r][0]) === String(p.accountId)) {
          sheet.getRange(r + 1, 6).setValue(p.accountStatus || "Active");
          break;
        }
      }
    } else if (action === "saveBankDetail") {
      const sheet = getTab(ss, TABS.bankDetails);
      const rows = sheet.getDataRange().getValues();
      const id = p.accountId || ("acc-bank-" + Date.now());
      if (p.isPrimary) {
        for (let r = 1; r < rows.length; r++) {
          sheet.getRange(r + 1, 9).setValue(false);
        }
      }
      const rowData = [
        id, p.accountName || "", p.accountType || "Bank", p.bankName || "",
        p.accountNumber || "", p.bankIdentifierCode || "", Number(p.openingBalance) || 0,
        p.openingBalanceDate || "", Boolean(p.isPrimary), p.status || "Active", p.description || ""
      ];
      let found = false;
      for (let r = 1; r < rows.length; r++) {
        if (String(rows[r][0]) === String(id) || String(rows[r][1]) === String(p.accountName)) {
          sheet.getRange(r + 1, 1, 1, 11).setValues([rowData]);
          found = true;
          break;
        }
      }
      if (!found) {
        sheet.appendRow(rowData);
      }
    } else if (action === "addReconciliation") {
      const sheet = getTab(ss, TABS.reconciliations);
      const diff = Number(p.difference) || 0;
      sheet.appendRow([
        "rec-" + Date.now(), p.accountName || "", p.statementDate || "",
        Number(p.closingBalanceBank) || 0, Number(p.bookBalance) || 0, diff,
        Math.round(diff) === 0 ? "Reconciled" : "Discrepancy", p.notes || ""
      ]);
    } else if (action === "deleteRow") {
      const tabMap = {
        expenses: TABS.expenses,
        deposits: TABS.deposits,
        transfers: TABS.transfers,
        journals: TABS.journals
      };
      const sheetName = tabMap[p.sheetKey];
      if (sheetName && Number(p.rowIndex) >= 2) {
        const sheet = getTab(ss, sheetName);
        if (p.sheetKey === "journals") {
          const rows = sheet.getDataRange().getValues();
          const targetIdx = Number(p.rowIndex) - 1;
          const targetId = rows[targetIdx] ? String(rows[targetIdx][0]) : "";
          for (let r = rows.length - 1; r >= 1; r--) {
            if ((targetId && String(rows[r][0]) === targetId) || r === targetIdx) {
              sheet.deleteRow(r + 1);
            }
          }
        } else {
          sheet.deleteRow(Number(p.rowIndex));
        }
      }
    } else {
      return jsonResponse({ status: "error", message: "Action POST tidak dikenal: " + action });
    }

    return jsonResponse({ status: "success", action: action });
  } catch (err) {
    return jsonResponse({ status: "error", message: String(err && err.message ? err.message : err) });
  }
}

function getTab(ss, tabName) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) throw new Error("Tab '" + tabName + "' tidak ditemukan di spreadsheet.");
  return sheet;
}

function ensureHeaderColumn(sheet, colIndex1Based, headerName) {
  const currentVal = String(sheet.getRange(1, colIndex1Based).getValue() || "").trim();
  if (!currentVal) {
    sheet.getRange(1, colIndex1Based).setValue(headerName);
  }
}

function sanitizeProofLink(val) {
  const s = val === null || val === undefined ? "" : String(val).trim();
  if (!s) return "";
  return /^https?:\\/\\/\\S+$/i.test(s) ? s : "";
}

function getNextNumber(sheet, colIndex1Based) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 1;
  const vals = sheet.getRange(2, colIndex1Based, lastRow - 1, 1).getValues();
  let maxVal = 0;
  vals.forEach(function(r) {
    const n = Number(r[0]) || 0;
    if (n > maxVal) maxVal = n;
  });
  return maxVal + 1;
}

function readSheet(ss, tabName, includeRowIndex) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1).map(function(row, idx) {
    const obj = includeRowIndex ? { rowIndex: idx + 2 } : {};
    headers.forEach(function(h, col) {
      let val = row[col];
      if (val instanceof Date) {
        val = Utilities.formatDate(val, ss.getSpreadsheetTimeZone(), "yyyy-MM-dd");
      }
      obj[h] = val;
    });
    return obj;
  });
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}`;
