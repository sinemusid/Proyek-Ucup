import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import {
  applyLocalMutation,
  createEmptyDataset,
  EMPTY_SHEETS_CONFIG,
  fetchAllDataFromSheets,
  isLiveConfigured,
  loadLocalDemoData,
  postActionToSheets,
  resetLocalDemoData,
  type SheetsAction,
} from '../services/sheetsApi';
import type {
  AccountStatus,
  AddAccountPayload,
  AddDepositPayload,
  AddExpensePayload,
  AddJournalPayload,
  AddReconciliationPayload,
  AddTransferPayload,
  BankDetail,
  BudgetItem,
  BudgetItemPayload,
  ConnectionMode,
  Deposit,
  Expense,
  FinanceDataset,
  JournalLine,
  NavPage,
  ReportId,
  SaveBankDetailPayload,
  SheetKey,
  SheetsApiConfig,
  ToastMessage,
  Transfer,
  UpdateDepositPayload,
  UpdateExpensePayload,
  UpdateJournalPayload,
  UpdateTransferPayload,
} from '../types/finance';
import {
  copyBudgetsFromPreviousMonth,
  loadBudgets,
  saveBudgets,
  upsertBudgetItem,
} from '../utils/budgeting';
import { formatDateID } from '../utils/formatters';
import {
  loadTransactionOrderMap,
  remapOrderKey,
  resolveTransactionReorder,
  saveTransactionOrderMap,
  type OrderableRowRef,
  type ReorderDropTarget,
  type TransactionOrderMap,
} from '../utils/transactionOrder';

export type ActiveModal =
  | null
  | { type: 'expense'; defaultAccount?: string; editing?: Expense }
  | { type: 'deposit'; defaultAccount?: string; defaultFromAccount?: string; editing?: Deposit }
  | { type: 'transfer'; defaultFromAccount?: string; defaultToAccount?: string; editing?: Transfer }
  | { type: 'bank-account'; editing?: BankDetail }
  | { type: 'reconcile'; accountName: string };

export interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

export interface JournalDraftPreset {
  notes?: string;
  referenceNumber?: string;
  journalDate?: string;
}

interface FinanceContextValue {
  dataset: FinanceDataset;
  config: SheetsApiConfig;
  connectionMode: ConnectionMode;
  isInitialLoading: boolean;
  initialLoadError: string | null;
  isSyncing: boolean;
  isSubmitting: boolean;
  lastSyncedAt: string | null;
  activePage: NavPage;
  selectedBankName: string | null;
  activeReportId: ReportId | null;
  reportFocusAccount: string | null;
  pendingJournalDraft: JournalDraftPreset | null;
  pendingJournalEdit: JournalLine[] | null;
  txOrderMap: TransactionOrderMap;
  budgets: BudgetItem[];
  activeModal: ActiveModal;
  aiChatOpen: boolean;
  toasts: ToastMessage[];
  confirmDialog: ConfirmDialogState | null;
  navigate: (page: NavPage) => void;
  openBankDetail: (accountName: string) => void;
  openReport: (reportId: ReportId | null, focusAccount?: string) => void;
  openNewJournal: (draft?: JournalDraftPreset) => void;
  openEditJournal: (lines: JournalLine[]) => void;
  consumeJournalDraft: () => void;
  consumeJournalEdit: () => void;
  setActiveModal: (modal: ActiveModal) => void;
  setAiChatOpen: (open: boolean) => void;
  addToast: (type: ToastMessage['type'], title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  requestConfirm: (dialog: ConfirmDialogState) => void;
  closeConfirm: () => void;
  syncData: (overrideConfig?: SheetsApiConfig) => Promise<boolean>;
  updateConfig: (newConfig: SheetsApiConfig) => Promise<boolean>;
  disconnectSheets: () => Promise<boolean>;
  resetDemo: () => void;
  addExpense: (payload: AddExpensePayload) => Promise<boolean>;
  updateExpense: (payload: UpdateExpensePayload) => Promise<boolean>;
  addDeposit: (payload: AddDepositPayload) => Promise<boolean>;
  updateDeposit: (payload: UpdateDepositPayload) => Promise<boolean>;
  addTransfer: (payload: AddTransferPayload) => Promise<boolean>;
  updateTransfer: (payload: UpdateTransferPayload) => Promise<boolean>;
  addJournal: (payload: AddJournalPayload) => Promise<boolean>;
  updateJournal: (payload: UpdateJournalPayload) => Promise<boolean>;
  reorderTransaction: (
    visualRows: OrderableRowRef[],
    sourceKey: string,
    target: ReorderDropTarget,
    sortDir: 'asc' | 'desc'
  ) => Promise<boolean>;
  addAccount: (payload: AddAccountPayload) => Promise<boolean>;
  updateAccountStatus: (accountId: string, accountStatus: AccountStatus) => Promise<boolean>;
  saveBankDetail: (payload: SaveBankDetailPayload) => Promise<boolean>;
  saveOpeningBalances: (payloads: SaveBankDetailPayload[]) => Promise<boolean>;
  addReconciliation: (payload: AddReconciliationPayload) => Promise<boolean>;
  deleteTransactionRow: (sheetKey: SheetKey, rowIndex: number) => Promise<boolean>;
  saveBudget: (payload: BudgetItemPayload) => void;
  deleteBudget: (id: string) => void;
  copyBudgetsFromMonth: (fromMonthKey: string, toMonthKey: string) => number;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const { user, saveAccountSpreadsheet } = useAuth();
  const userScope = user?.id ?? 'guest';
  const initialConfig: SheetsApiConfig = user?.spreadsheetConfig ?? EMPTY_SHEETS_CONFIG;

  const [config, setConfig] = useState<SheetsApiConfig>(() => ({
    appsScriptUrl: initialConfig.appsScriptUrl || '',
    apiToken: initialConfig.apiToken || '',
    spreadsheetName: initialConfig.spreadsheetName || '',
  }));
  const [dataset, setDataset] = useState<FinanceDataset>(() =>
    isLiveConfigured(initialConfig) ? createEmptyDataset() : loadLocalDemoData(userScope)
  );
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() =>
    isLiveConfigured(initialConfig) ? 'connecting' : 'local'
  );
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(() =>
    isLiveConfigured(initialConfig)
  );
  const [initialLoadError, setInitialLoadError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [selectedBankName, setSelectedBankName] = useState<string | null>(null);
  const [activeReportId, setActiveReportId] = useState<ReportId | null>(null);
  const [reportFocusAccount, setReportFocusAccount] = useState<string | null>(null);
  const [pendingJournalDraft, setPendingJournalDraft] = useState<JournalDraftPreset | null>(null);
  const [pendingJournalEdit, setPendingJournalEdit] = useState<JournalLine[] | null>(null);
  const [txOrderMap, setTxOrderMap] = useState<TransactionOrderMap>(() =>
    loadTransactionOrderMap(userScope)
  );
  const [budgets, setBudgets] = useState<BudgetItem[]>(() => loadBudgets(userScope));

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const persistOrderMap = useCallback(
    (nextMap: TransactionOrderMap) => {
      setTxOrderMap(nextMap);
      saveTransactionOrderMap(nextMap, userScope);
    },
    [userScope]
  );

  const addToast = useCallback(
    (type: ToastMessage['type'], title: string, message?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const syncData = useCallback(
    async (overrideConfig?: SheetsApiConfig): Promise<boolean> => {
      const activeCfg = overrideConfig ?? config;
      if (!isLiveConfigured(activeCfg)) {
        setIsSyncing(true);
        await new Promise((r) => setTimeout(r, 220));
        setDataset(loadLocalDemoData(userScope));
        setConnectionMode('local');
        setInitialLoadError(null);
        setIsInitialLoading(false);
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
        setIsSyncing(false);
        return true;
      }

      setIsSyncing(true);
      setInitialLoadError(null);
      try {
        const liveData = await fetchAllDataFromSheets(activeCfg);
        setDataset(liveData);
        setConnectionMode('connected');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
        return true;
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : 'Periksa URL Web App dan Token API Anda.';
        setConnectionMode('error');
        setInitialLoadError(errMsg);
        addToast('error', 'Gagal Sinkronisasi Google Sheets', errMsg);
        return false;
      } finally {
        setIsSyncing(false);
        setIsInitialLoading(false);
      }
    },
    [config, userScope, addToast]
  );

  // Initial load: immediately pull live Google Sheets data without flashing demo data
  useEffect(() => {
    if (isLiveConfigured(config)) {
      void syncData(config);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateConfig = useCallback(
    async (newConfig: SheetsApiConfig): Promise<boolean> => {
      const cleaned: SheetsApiConfig = {
        appsScriptUrl: newConfig.appsScriptUrl.trim(),
        apiToken: newConfig.apiToken.trim(),
        spreadsheetName: (newConfig.spreadsheetName ?? '').trim(),
      };
      try {
        const updatedUser = await saveAccountSpreadsheet(cleaned);
        const savedCfg = updatedUser.spreadsheetConfig;
        setConfig(savedCfg);
        if (!isLiveConfigured(savedCfg)) {
          setDataset(loadLocalDemoData(userScope));
          setConnectionMode('local');
          setInitialLoadError(null);
          setIsInitialLoading(false);
          addToast(
            'info',
            'Mode Lokal Aktif',
            'Tautan spreadsheet akun dikosongkan. Menggunakan data lokal di browser.'
          );
          return true;
        }
        setConnectionMode('connecting');
        const ok = await syncData(savedCfg);
        if (ok) {
          addToast(
            'success',
            'Spreadsheet Ditautkan',
            'Konfigurasi disimpan ke akun Anda dan data berhasil disinkronkan.'
          );
        }
        return ok;
      } catch (err) {
        addToast(
          'error',
          'Gagal Menyimpan Konfigurasi',
          err instanceof Error ? err.message : 'Periksa kembali format URL Google Apps Script Anda.'
        );
        return false;
      }
    },
    [saveAccountSpreadsheet, userScope, syncData, addToast]
  );

  const disconnectSheets = useCallback(async (): Promise<boolean> => {
    try {
      await saveAccountSpreadsheet(EMPTY_SHEETS_CONFIG);
      setConfig({ ...EMPTY_SHEETS_CONFIG });
      setDataset(loadLocalDemoData(userScope));
      setConnectionMode('local');
      setInitialLoadError(null);
      setIsInitialLoading(false);
      addToast('info', 'Tautan Spreadsheet Diputus', 'Akun beralih ke Mode Lokal.');
      return true;
    } catch (err) {
      addToast(
        'error',
        'Gagal Memutus Tautan',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat memutus tautan spreadsheet.'
      );
      return false;
    }
  }, [saveAccountSpreadsheet, userScope, addToast]);

  const resetDemo = useCallback(() => {
    const fresh = resetLocalDemoData(userScope);
    setDataset(fresh);
    addToast('success', 'Data Demo Direset', 'Data contoh lokal akun Anda dikembalikan ke kondisi awal.');
  }, [userScope, addToast]);

  const executeMutation = useCallback(
    async (action: SheetsAction, payload: unknown, successTitle: string, successDetail?: string): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        if (isLiveConfigured(config)) {
          await postActionToSheets(config, action, payload);
          await syncData(config);
        } else {
          setDataset((prev) => applyLocalMutation(prev, action, payload, userScope));
        }
        addToast('success', successTitle, successDetail);
        return true;
      } catch (err) {
        addToast(
          'error',
          'Gagal Menyimpan Data',
          err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses data.'
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [config, userScope, syncData, addToast]
  );

  const addExpense = useCallback(
    (payload: AddExpensePayload) =>
      executeMutation(
        'addExpense',
        payload,
        'Pengeluaran Tercatat',
        `${payload.items.length} baris pengeluaran berhasil disimpan.`
      ),
    [executeMutation]
  );

  const updateExpense = useCallback(
    async (payload: UpdateExpensePayload): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        if (isLiveConfigured(config)) {
          await postActionToSheets(config, 'addExpense', {
            expenseDate: payload.expenseDate,
            paidThrough: payload.paidThrough,
            vendor: payload.vendor,
            reference: payload.reference,
            proofUrl: payload.proofUrl,
            items: [
              {
                expenseAccount: payload.expenseAccount,
                expenseDescription: payload.expenseDescription,
                expenseAmount: payload.expenseAmount,
              },
            ],
          } satisfies AddExpensePayload);
          await postActionToSheets(config, 'deleteRow', {
            sheetKey: 'expenses',
            rowIndex: payload.rowIndex,
          });
          const refreshed = await fetchAllDataFromSheets(config);
          setDataset(refreshed);
          const candidate = [...refreshed.expenses]
            .filter(
              (e) =>
                e.expenseDate === payload.expenseDate &&
                e.paidThrough === payload.paidThrough &&
                e.expenseAccount === payload.expenseAccount &&
                Number(e.expenseAmount) === Number(payload.expenseAmount)
            )
            .sort((a, b) => b.rowIndex - a.rowIndex)[0];
          if (candidate) {
            persistOrderMap(
              remapOrderKey(
                txOrderMap,
                `exp-${payload.rowIndex}`,
                `exp-${candidate.rowIndex}`,
                payload.expenseDate
              )
            );
          }
        } else {
          setDataset((prev) => applyLocalMutation(prev, 'updateExpense', payload, userScope));
        }
        addToast('success', 'Pengeluaran Diperbarui', 'Perubahan transaksi berhasil disimpan.');
        return true;
      } catch (err) {
        addToast(
          'error',
          'Gagal Memperbarui Pengeluaran',
          err instanceof Error ? err.message : 'Terjadi kesalahan saat memperbarui data.'
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [config, userScope, addToast, txOrderMap, persistOrderMap]
  );

  const addDeposit = useCallback(
    (payload: AddDepositPayload) =>
      executeMutation(
        'addDeposit',
        payload,
        'Setoran Tercatat',
        `Setoran ke ${payload.toAccount} berhasil disimpan.`
      ),
    [executeMutation]
  );

  const updateDeposit = useCallback(
    async (payload: UpdateDepositPayload): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        if (isLiveConfigured(config)) {
          await postActionToSheets(config, 'addDeposit', {
            transactionDate: payload.transactionDate,
            fromAccount: payload.fromAccount,
            toAccount: payload.toAccount,
            paymentMode: payload.paymentMode,
            reference: payload.reference,
            description: payload.description,
            total: payload.total,
            proofUrl: payload.proofUrl,
          } satisfies AddDepositPayload);
          await postActionToSheets(config, 'deleteRow', {
            sheetKey: 'deposits',
            rowIndex: payload.rowIndex,
          });
          const refreshed = await fetchAllDataFromSheets(config);
          setDataset(refreshed);
          const candidate = [...refreshed.deposits]
            .filter(
              (d) =>
                d.transactionDate === payload.transactionDate &&
                d.fromAccount === payload.fromAccount &&
                d.toAccount === payload.toAccount &&
                Number(d.total) === Number(payload.total)
            )
            .sort((a, b) => b.rowIndex - a.rowIndex)[0];
          if (candidate) {
            persistOrderMap(
              remapOrderKey(
                txOrderMap,
                `dep-${payload.rowIndex}`,
                `dep-${candidate.rowIndex}`,
                payload.transactionDate
              )
            );
          }
        } else {
          setDataset((prev) => applyLocalMutation(prev, 'updateDeposit', payload, userScope));
        }
        addToast('success', 'Setoran Diperbarui', 'Perubahan setoran berhasil disimpan.');
        return true;
      } catch (err) {
        addToast(
          'error',
          'Gagal Memperbarui Setoran',
          err instanceof Error ? err.message : 'Terjadi kesalahan saat memperbarui data.'
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [config, userScope, addToast, txOrderMap, persistOrderMap]
  );

  const addTransfer = useCallback(
    (payload: AddTransferPayload) =>
      executeMutation(
        'addTransfer',
        payload,
        'Transfer Dana Tercatat',
        `Transfer ${payload.fromAccount} → ${payload.toAccount} berhasil disimpan.`
      ),
    [executeMutation]
  );

  const updateTransfer = useCallback(
    async (payload: UpdateTransferPayload): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        if (isLiveConfigured(config)) {
          await postActionToSheets(config, 'addTransfer', {
            transactionDate: payload.transactionDate,
            fromAccount: payload.fromAccount,
            toAccount: payload.toAccount,
            reference: payload.reference,
            description: payload.description,
            total: payload.total,
            proofUrl: payload.proofUrl,
          } satisfies AddTransferPayload);
          await postActionToSheets(config, 'deleteRow', {
            sheetKey: 'transfers',
            rowIndex: payload.rowIndex,
          });
          const refreshed = await fetchAllDataFromSheets(config);
          setDataset(refreshed);
          const candidate = [...refreshed.transfers]
            .filter(
              (t) =>
                t.transactionDate === payload.transactionDate &&
                t.fromAccount === payload.fromAccount &&
                t.toAccount === payload.toAccount &&
                Number(t.total) === Number(payload.total)
            )
            .sort((a, b) => b.rowIndex - a.rowIndex)[0];
          if (candidate) {
            persistOrderMap(
              remapOrderKey(
                txOrderMap,
                `tr-${payload.rowIndex}`,
                `tr-${candidate.rowIndex}`,
                payload.transactionDate
              )
            );
          }
        } else {
          setDataset((prev) => applyLocalMutation(prev, 'updateTransfer', payload, userScope));
        }
        addToast('success', 'Transfer Dana Diperbarui', 'Perubahan transfer berhasil disimpan.');
        return true;
      } catch (err) {
        addToast(
          'error',
          'Gagal Memperbarui Transfer',
          err instanceof Error ? err.message : 'Terjadi kesalahan saat memperbarui data.'
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [config, userScope, addToast, txOrderMap, persistOrderMap]
  );

  const addJournal = useCallback(
    (payload: AddJournalPayload) =>
      executeMutation(
        'addJournal',
        payload,
        payload.status === 'Published' ? 'Jurnal Diterbitkan' : 'Draf Jurnal Disimpan',
        `Jurnal manual (${payload.lines.length} baris) berhasil dicatat.`
      ),
    [executeMutation]
  );

  const updateJournal = useCallback(
    async (payload: UpdateJournalPayload): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        if (isLiveConfigured(config)) {
          await postActionToSheets(config, 'addJournal', {
            journalDate: payload.journalDate,
            reversingDate: payload.reversingDate,
            referenceNumber: payload.referenceNumber,
            notes: payload.notes,
            reportingMethod: payload.reportingMethod,
            status: payload.status,
            proofUrl: payload.proofUrl,
            lines: payload.lines,
          } satisfies AddJournalPayload);
          await postActionToSheets(config, 'deleteRow', {
            sheetKey: 'journals',
            rowIndex: payload.oldRowIndices[0] ?? payload.journalNumber,
          });
          await syncData(config);
        } else {
          setDataset((prev) => applyLocalMutation(prev, 'updateJournal', payload, userScope));
        }
        addToast('success', 'Jurnal Diperbarui', `Jurnal #${payload.journalNumber} berhasil diperbarui.`);
        return true;
      } catch (err) {
        addToast(
          'error',
          'Gagal Memperbarui Jurnal',
          err instanceof Error ? err.message : 'Terjadi kesalahan saat memperbarui jurnal.'
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [config, userScope, syncData, addToast]
  );

  const reorderTransaction = useCallback(
    async (
      visualRows: OrderableRowRef[],
      sourceKey: string,
      target: ReorderDropTarget,
      sortDir: 'asc' | 'desc'
    ): Promise<boolean> => {
      const res = resolveTransactionReorder(visualRows, sourceKey, target, sortDir, txOrderMap);
      if (!res.moved) return false;

      persistOrderMap(res.nextOrderMap);

      if (!res.dateChanged) {
        return true;
      }

      const targetDate = res.targetDate;
      let ok = false;

      if (sourceKey.startsWith('exp-')) {
        const rowIndex = Number(sourceKey.slice(4));
        const exp = dataset.expenses.find((e) => e.rowIndex === rowIndex);
        if (exp) {
          ok = await updateExpense({
            rowIndex: exp.rowIndex,
            expenseDate: targetDate,
            paidThrough: exp.paidThrough,
            vendor: exp.vendor,
            reference: exp.reference,
            proofUrl: exp.proofUrl,
            expenseAccount: exp.expenseAccount,
            expenseDescription: exp.expenseDescription,
            expenseAmount: exp.expenseAmount,
          });
        }
      } else if (sourceKey.startsWith('dep-')) {
        const rowIndex = Number(sourceKey.slice(4));
        const dep = dataset.deposits.find((d) => d.rowIndex === rowIndex);
        if (dep) {
          ok = await updateDeposit({
            rowIndex: dep.rowIndex,
            transactionDate: targetDate,
            fromAccount: dep.fromAccount,
            toAccount: dep.toAccount,
            paymentMode: dep.paymentMode,
            reference: dep.reference,
            description: dep.description,
            total: dep.total,
            proofUrl: dep.proofUrl,
          });
        }
      } else if (sourceKey.startsWith('tr-')) {
        const rowIndex = Number(sourceKey.slice(3));
        const tr = dataset.transfers.find((t) => t.rowIndex === rowIndex);
        if (tr) {
          ok = await updateTransfer({
            rowIndex: tr.rowIndex,
            transactionDate: targetDate,
            fromAccount: tr.fromAccount,
            toAccount: tr.toAccount,
            reference: tr.reference,
            description: tr.description,
            total: tr.total,
            proofUrl: tr.proofUrl,
          });
        }
      } else if (sourceKey.startsWith('jrn-')) {
        const journalId = sourceKey.slice(4);
        const lines = dataset.journals.filter((j) => j.journalId === journalId);
        if (lines.length > 0) {
          const head = lines[0];
          const groupProofUrl = lines.find((l) => l.proofUrl)?.proofUrl ?? '';
          ok = await updateJournal({
            journalId,
            journalNumber: head.journalNumber,
            oldRowIndices: lines.map((l) => l.rowIndex).filter((v): v is number => typeof v === 'number'),
            journalDate: targetDate,
            reversingDate: head.reversingDate,
            referenceNumber: head.referenceNumber,
            notes: head.notes,
            reportingMethod: (head.reportingMethod as UpdateJournalPayload['reportingMethod']) || 'Akrual maupun Kas',
            status: head.status,
            proofUrl: groupProofUrl,
            lines: lines.map((l) => ({
              accountName: l.accountName,
              lineDescription: l.lineDescription,
              debit: l.debit,
              credit: l.credit,
            })),
          });
        }
      }

      if (ok) {
        addToast('info', 'Tanggal Transaksi Diubah', `Dipindahkan ke tanggal ${formatDateID(targetDate)}.`);
      }
      return ok;
    },
    [
      txOrderMap,
      persistOrderMap,
      dataset.expenses,
      dataset.deposits,
      dataset.transfers,
      dataset.journals,
      updateExpense,
      updateDeposit,
      updateTransfer,
      updateJournal,
      addToast,
    ]
  );

  const addAccount = useCallback(
    (payload: AddAccountPayload) =>
      executeMutation(
        'addAccount',
        payload,
        payload.accountId ? 'Akun Diperbarui' : 'Akun Baru Ditambahkan',
        `Akun "${payload.accountName}" berhasil disimpan di Bagan Akun.`
      ),
    [executeMutation]
  );

  const updateAccountStatus = useCallback(
    (accountId: string, accountStatus: AccountStatus) =>
      executeMutation(
        'updateAccountStatus',
        { accountId, accountStatus },
        'Status Akun Diperbarui',
        `Akun sekarang berstatus ${accountStatus === 'Active' ? 'Aktif' : 'Tidak Aktif'}.`
      ),
    [executeMutation]
  );

  const saveBankDetail = useCallback(
    (payload: SaveBankDetailPayload) =>
      executeMutation(
        'saveBankDetail',
        payload,
        'Rekening Disimpan',
        `Rekening "${payload.accountName}" berhasil diperbarui.`
      ),
    [executeMutation]
  );

  const saveOpeningBalances = useCallback(
    async (payloads: SaveBankDetailPayload[]): Promise<boolean> => {
      if (payloads.length === 0) {
        addToast('info', 'Tidak Ada Perubahan', 'Semua saldo awal sudah sesuai dengan data tersimpan.');
        return true;
      }
      setIsSubmitting(true);
      try {
        if (isLiveConfigured(config)) {
          for (const item of payloads) {
            await postActionToSheets(config, 'saveBankDetail', item);
          }
          await syncData(config);
        } else {
          setDataset((prev) => {
            let next = prev;
            for (const item of payloads) {
              next = applyLocalMutation(next, 'saveBankDetail', item, userScope);
            }
            return next;
          });
        }
        addToast(
          'success',
          'Saldo Awal Diperbarui',
          `${payloads.length} rekening berhasil disimpan dan saldo buku telah dihitung ulang.`
        );
        return true;
      } catch (err) {
        addToast(
          'error',
          'Gagal Menyimpan Saldo Awal',
          err instanceof Error ? err.message : 'Terjadi kesalahan saat memperbarui saldo awal.'
        );
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [config, userScope, syncData, addToast]
  );

  const addReconciliation = useCallback(
    (payload: AddReconciliationPayload) =>
      executeMutation(
        'addReconciliation',
        payload,
        'Rekonsiliasi Disimpan',
        `Rekonsiliasi untuk ${payload.accountName} berhasil dicatat.`
      ),
    [executeMutation]
  );

  const deleteTransactionRow = useCallback(
    (sheetKey: SheetKey, rowIndex: number) =>
      executeMutation('deleteRow', { sheetKey, rowIndex }, 'Data Dihapus', 'Transaksi berhasil dihapus.'),
    [executeMutation]
  );

  const navigate = useCallback((page: NavPage) => {
    setActivePage(page);
    if (page !== 'reports') {
      setActiveReportId(null);
      setReportFocusAccount(null);
    }
  }, []);

  const openBankDetail = useCallback((accountName: string) => {
    setSelectedBankName(accountName);
    setActivePage('banking-detail');
  }, []);

  const openReport = useCallback((reportId: ReportId | null, focusAccount?: string) => {
    setActiveReportId(reportId);
    setReportFocusAccount(focusAccount ?? null);
    setActivePage('reports');
  }, []);

  const openNewJournal = useCallback((draft?: JournalDraftPreset) => {
    setPendingJournalEdit(null);
    setPendingJournalDraft(draft ?? {});
    setActivePage('journals');
  }, []);

  const openEditJournal = useCallback((lines: JournalLine[]) => {
    setPendingJournalDraft(null);
    setPendingJournalEdit(lines);
    setActivePage('journals');
  }, []);

  const consumeJournalDraft = useCallback(() => {
    setPendingJournalDraft(null);
  }, []);

  const consumeJournalEdit = useCallback(() => {
    setPendingJournalEdit(null);
  }, []);

  const saveBudget = useCallback(
    (payload: BudgetItemPayload) => {
      setBudgets((prev) => {
        const next = upsertBudgetItem(prev, payload);
        saveBudgets(next, userScope);
        return next;
      });
      addToast(
        'success',
        payload.id ? 'Anggaran Diperbarui' : 'Anggaran Disimpan',
        `Batas anggaran untuk "${payload.accountName}" berhasil disimpan.`
      );
    },
    [userScope, addToast]
  );

  const deleteBudget = useCallback(
    (id: string) => {
      setBudgets((prev) => {
        const next = prev.filter((b) => b.id !== id);
        saveBudgets(next, userScope);
        return next;
      });
      addToast('success', 'Anggaran Dihapus', 'Item anggaran berhasil dihapus.');
    },
    [userScope, addToast]
  );

  const copyBudgetsFromMonth = useCallback(
    (fromMonthKey: string, toMonthKey: string): number => {
      let copied = 0;
      setBudgets((prev) => {
        const res = copyBudgetsFromPreviousMonth(prev, fromMonthKey, toMonthKey);
        copied = res.copiedCount;
        saveBudgets(res.next, userScope);
        return res.next;
      });
      if (copied > 0) {
        addToast('success', 'Anggaran Disalin', `${copied} kategori anggaran berhasil disalin ke ${toMonthKey}.`);
      } else {
        addToast('info', 'Tidak Ada yang Disalin', 'Bulan sebelumnya kosong atau seluruh kategori sudah memiliki anggaran.');
      }
      return copied;
    },
    [userScope, addToast]
  );

  const requestConfirm = useCallback((dialog: ConfirmDialogState) => {
    setConfirmDialog(dialog);
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog(null);
  }, []);

  return (
    <FinanceContext.Provider
      value={{
        dataset,
        config,
        connectionMode,
        isInitialLoading,
        initialLoadError,
        isSyncing,
        isSubmitting,
        lastSyncedAt,
        activePage,
        selectedBankName,
        activeReportId,
        reportFocusAccount,
        pendingJournalDraft,
        pendingJournalEdit,
        txOrderMap,
        budgets,
        activeModal,
        aiChatOpen,
        toasts,
        confirmDialog,
        navigate,
        openBankDetail,
        openReport,
        openNewJournal,
        openEditJournal,
        consumeJournalDraft,
        consumeJournalEdit,
        setActiveModal,
        setAiChatOpen,
        addToast,
        dismissToast,
        requestConfirm,
        closeConfirm,
        syncData,
        updateConfig,
        disconnectSheets,
        resetDemo,
        addExpense,
        updateExpense,
        addDeposit,
        updateDeposit,
        addTransfer,
        updateTransfer,
        addJournal,
        updateJournal,
        reorderTransaction,
        addAccount,
        updateAccountStatus,
        saveBankDetail,
        saveOpeningBalances,
        addReconciliation,
        deleteTransactionRow,
        saveBudget,
        deleteBudget,
        copyBudgetsFromMonth,
      }}
    >
      {children}
    </FinanceContext.Provider>
  );
}

export function useFinance(): FinanceContextValue {
  const ctx = useContext(FinanceContext);
  if (!ctx) {
    throw new Error('useFinance must be used inside FinanceProvider');
  }
  return ctx;
}
