import { createDemoDataset } from '../data/demoData';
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

const CONFIG_STORAGE_KEY = 'ucup_finance_sheets_config';
const DEMO_DATA_STORAGE_KEY = 'ucup_finance_demo_dataset_v3';

export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxfbk_970kA0jCgvc2FSl-0WTXqzcnJxELhka3B2_noYRciHc9fgq4Aat1BuNpfVKCOFg/exec';
export const DEFAULT_API_TOKEN = 'yusufal123';

export const DEFAULT_SHEETS_CONFIG: SheetsApiConfig = {
  appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
  apiToken: DEFAULT_API_TOKEN,
};

interface StoredSheetsConfig extends Partial<SheetsApiConfig> {
  explicitLocal?: boolean;
}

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

export function isUsingDefaultConfig(config: SheetsApiConfig): boolean {
  return (
    config.appsScriptUrl.trim() === DEFAULT_APPS_SCRIPT_URL &&
    config.apiToken.trim() === DEFAULT_API_TOKEN
  );
}

export function loadSheetsConfig(): SheetsApiConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SHEETS_CONFIG };
    }
    const parsed = JSON.parse(raw) as StoredSheetsConfig;
    if (parsed.explicitLocal) {
      return { appsScriptUrl: '', apiToken: '' };
    }
    const url = (parsed.appsScriptUrl ?? '').trim();
    const token = (parsed.apiToken ?? '').trim();
    if (!url) {
      return { ...DEFAULT_SHEETS_CONFIG };
    }
    return {
      appsScriptUrl: url,
      apiToken: token,
    };
  } catch {
    return { ...DEFAULT_SHEETS_CONFIG };
  }
}

export function saveSheetsConfig(config: SheetsApiConfig): void {
  const url = config.appsScriptUrl.trim();
  const token = config.apiToken.trim();
  if (!url) {
    const localPayload: StoredSheetsConfig = {
      appsScriptUrl: '',
      apiToken: '',
      explicitLocal: true,
    };
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(localPayload));
    return;
  }
  const clean: SheetsApiConfig = {
    appsScriptUrl: url,
    apiToken: token,
  };
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(clean));
}

export function setExplicitLocalConfig(): void {
  const localPayload: StoredSheetsConfig = {
    appsScriptUrl: '',
    apiToken: '',
    explicitLocal: true,
  };
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(localPayload));
}

export function clearSheetsConfig(): void {
  localStorage.removeItem(CONFIG_STORAGE_KEY);
}

export function isLiveConfigured(config: SheetsApiConfig): boolean {
  return Boolean(config.appsScriptUrl && /^https?:\/\//i.test(config.appsScriptUrl));
}

export function loadLocalDemoData(): FinanceDataset {
  try {
    const raw = localStorage.getItem(DEMO_DATA_STORAGE_KEY);
    if (!raw) {
      const seed = createDemoDataset();
      localStorage.setItem(DEMO_DATA_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return JSON.parse(raw) as FinanceDataset;
  } catch {
    return createDemoDataset();
  }
}

export function saveLocalDemoData(dataset: FinanceDataset): void {
  try {
    localStorage.setItem(DEMO_DATA_STORAGE_KEY, JSON.stringify(dataset));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function resetLocalDemoData(): FinanceDataset {
  const fresh = createDemoDataset();
  saveLocalDemoData(fresh);
  return fresh;
}

/**
 * Fetch complete FinanceDataset from Google Apps Script Web App API via GET.
 */
export async function fetchAllDataFromSheets(config: SheetsApiConfig): Promise<FinanceDataset> {
  const baseUrl = config.appsScriptUrl.trim();
  const separator = baseUrl.includes('?') ? '&' : '?';
  const url = `${baseUrl}${separator}action=getAllData&token=${encodeURIComponent(config.apiToken)}`;

  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error(`Gagal memuat data dari Google Sheets (HTTP ${response.status}).`);
  }

  const json = await response.json();
  if (json.status !== 'success' || !json.data) {
    throw new Error(json.message || 'Respons API Google Sheets tidak valid.');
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
 * Send write/update mutation to Google Apps Script using text/plain to prevent CORS preflight.
 */
export async function postActionToSheets<T = unknown>(
  config: SheetsApiConfig,
  action: SheetsAction,
  payload: T
): Promise<{ status: string; message?: string; data?: unknown }> {
  const response = await fetch(config.appsScriptUrl.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    redirect: 'follow',
    body: JSON.stringify({
      token: config.apiToken,
      action,
      payload,
    }),
  });

  if (!response.ok) {
    throw new Error(`Permintaan ke Google Sheets gagal (HTTP ${response.status}).`);
  }

  const json = await response.json();
  if (json.status && json.status !== 'success') {
    throw new Error(json.message || 'Google Apps Script mengembalikan error.');
  }
  return json;
}

/**
 * Apply mutations locally when running in Local Demo Mode (persisted in localStorage).
 */
export function applyLocalMutation(
  current: FinanceDataset,
  action: SheetsAction,
  payload: unknown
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
        });
      });
      break;
    }

    case 'updateJournal': {
      const p = payload as UpdateJournalPayload;
      next.journals = next.journals.filter((j) => j.journalId !== p.journalId);
      const nextRowBase =
        next.journals.reduce((max, j) => Math.max(max, j.rowIndex ?? 1), 1) + 1;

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

  saveLocalDemoData(next);
  return next;
}

export const APPS_SCRIPT_TEMPLATE = `// Google Apps Script Web App API untuk Ucup Finance
// Deploy sebagai Web App: Execute as "Me", Who has access: "Anyone"
const API_TOKEN = "GANTI_DENGAN_TOKEN_RAHASIA_ANDA";

const SHEET_IDS = {
  accounts: "ID_SPREADSHEET_BAGAN_AKUN",
  deposits: "ID_SPREADSHEET_SETORAN",
  expenses: "ID_SPREADSHEET_PENGELUARAN",
  transfers: "ID_SPREADSHEET_TRANSFER_DANA",
  journals: "ID_SPREADSHEET_JURNAL_DAN_REKENING"
};

function doGet(e) {
  if (API_TOKEN && e.parameter.token !== API_TOKEN) {
    return jsonResponse({ status: "error", message: "Token tidak valid" });
  }
  if (e.parameter.action === "getAllData") {
    return jsonResponse({
      status: "success",
      data: {
        accounts: readSheet(SHEET_IDS.accounts, "Bagan_Akun"),
        deposits: readSheet(SHEET_IDS.deposits, "Setoran", true),
        expenses: readSheet(SHEET_IDS.expenses, "Pengeluaran", true),
        transfers: readSheet(SHEET_IDS.transfers, "Transfer_Dana", true),
        journals: readSheet(SHEET_IDS.journals, "Jurnal_Manual", true),
        bankDetails: readSheet(SHEET_IDS.journals, "Detail_Rekening"),
        reconciliations: readSheet(SHEET_IDS.journals, "Rekonsiliasi_Bank")
      }
    });
  }
  return jsonResponse({ status: "error", message: "Action tidak dikenal" });
}

function doPost(e) {
  const body = JSON.parse(e.postData.contents);
  if (API_TOKEN && body.token !== API_TOKEN) {
    return jsonResponse({ status: "error", message: "Token tidak valid" });
  }
  // Tangani action: addExpense, addDeposit, addTransfer, addJournal,
  // addAccount, updateAccountStatus, saveBankDetail, addReconciliation, deleteRow
  return jsonResponse({ status: "success", action: body.action });
}

function readSheet(ssId, tabName, includeRowIndex) {
  const sheet = SpreadsheetApp.openById(ssId).getSheetByName(tabName);
  if (!sheet) return [];
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];
  return values.slice(1).map(function(row, idx) {
    const obj = includeRowIndex ? { rowIndex: idx + 2 } : {};
    headers.forEach(function(h, col) { obj[h] = row[col]; });
    return obj;
  });
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}`;
