import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  applyLocalMutation,
  clearSheetsConfig,
  createEmptyDataset,
  DEFAULT_SHEETS_CONFIG,
  fetchAllDataFromSheets,
  isLiveConfigured,
  loadLocalDemoData,
  loadSheetsConfig,
  postActionToSheets,
  resetLocalDemoData,
  saveSheetsConfig,
  setExplicitLocalConfig,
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
  ConnectionMode,
  FinanceDataset,
  NavPage,
  ReportId,
  SaveBankDetailPayload,
  SheetKey,
  SheetsApiConfig,
  ToastMessage,
} from '../types/finance';

export type ActiveModal =
  | null
  | { type: 'expense'; defaultAccount?: string }
  | { type: 'deposit'; defaultAccount?: string; defaultFromAccount?: string }
  | { type: 'transfer'; defaultFromAccount?: string; defaultToAccount?: string }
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
  activeModal: ActiveModal;
  aiChatOpen: boolean;
  toasts: ToastMessage[];
  confirmDialog: ConfirmDialogState | null;
  navigate: (page: NavPage) => void;
  openBankDetail: (accountName: string) => void;
  openReport: (reportId: ReportId | null, focusAccount?: string) => void;
  openNewJournal: (draft?: JournalDraftPreset) => void;
  consumeJournalDraft: () => void;
  setActiveModal: (modal: ActiveModal) => void;
  setAiChatOpen: (open: boolean) => void;
  addToast: (type: ToastMessage['type'], title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  requestConfirm: (dialog: ConfirmDialogState) => void;
  closeConfirm: () => void;
  syncData: (overrideConfig?: SheetsApiConfig) => Promise<boolean>;
  updateConfig: (newConfig: SheetsApiConfig) => Promise<boolean>;
  restoreDefaultConfig: () => Promise<boolean>;
  disconnectSheets: () => void;
  resetDemo: () => void;
  addExpense: (payload: AddExpensePayload) => Promise<boolean>;
  addDeposit: (payload: AddDepositPayload) => Promise<boolean>;
  addTransfer: (payload: AddTransferPayload) => Promise<boolean>;
  addJournal: (payload: AddJournalPayload) => Promise<boolean>;
  addAccount: (payload: AddAccountPayload) => Promise<boolean>;
  updateAccountStatus: (accountId: string, accountStatus: AccountStatus) => Promise<boolean>;
  saveBankDetail: (payload: SaveBankDetailPayload) => Promise<boolean>;
  saveOpeningBalances: (payloads: SaveBankDetailPayload[]) => Promise<boolean>;
  addReconciliation: (payload: AddReconciliationPayload) => Promise<boolean>;
  deleteTransactionRow: (sheetKey: SheetKey, rowIndex: number) => Promise<boolean>;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<SheetsApiConfig>(() => loadSheetsConfig());
  const [dataset, setDataset] = useState<FinanceDataset>(() =>
    isLiveConfigured(loadSheetsConfig()) ? createEmptyDataset() : loadLocalDemoData()
  );
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>(() =>
    isLiveConfigured(loadSheetsConfig()) ? 'connecting' : 'local'
  );
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(() =>
    isLiveConfigured(loadSheetsConfig())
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

  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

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
        setDataset(loadLocalDemoData());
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
    [config, addToast]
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
      saveSheetsConfig(newConfig);
      setConfig(newConfig);
      if (!isLiveConfigured(newConfig)) {
        setDataset(loadLocalDemoData());
        setConnectionMode('local');
        setInitialLoadError(null);
        setIsInitialLoading(false);
        addToast('info', 'Mode Lokal Aktif', 'Aplikasi menggunakan data demo tersimpan di browser.');
        return true;
      }
      setConnectionMode('connecting');
      const ok = await syncData(newConfig);
      if (ok) {
        addToast('success', 'Terhubung ke Google Sheets', 'Data keuangan berhasil disinkronkan.');
      }
      return ok;
    },
    [syncData, addToast]
  );

  const restoreDefaultConfig = useCallback(async (): Promise<boolean> => {
    clearSheetsConfig();
    const defaultCfg: SheetsApiConfig = { ...DEFAULT_SHEETS_CONFIG };
    setConfig(defaultCfg);
    setConnectionMode('connecting');
    const ok = await syncData(defaultCfg);
    if (ok) {
      addToast('success', 'Konfigurasi Default Aktif', 'Data live Google Sheets berhasil dimuat.');
    }
    return ok;
  }, [syncData, addToast]);

  const disconnectSheets = useCallback(() => {
    setExplicitLocalConfig();
    setConfig({ appsScriptUrl: '', apiToken: '' });
    setDataset(loadLocalDemoData());
    setConnectionMode('local');
    setInitialLoadError(null);
    setIsInitialLoading(false);
    addToast('info', 'Koneksi Diputus', 'Beralih ke Mode Lokal.');
  }, [addToast]);

  const resetDemo = useCallback(() => {
    const fresh = resetLocalDemoData();
    setDataset(fresh);
    addToast('success', 'Data Demo Direset', 'Data contoh telah dikembalikan ke kondisi awal.');
  }, [addToast]);

  const executeMutation = useCallback(
    async (action: SheetsAction, payload: unknown, successTitle: string, successDetail?: string): Promise<boolean> => {
      setIsSubmitting(true);
      try {
        if (isLiveConfigured(config)) {
          await postActionToSheets(config, action, payload);
          await syncData(config);
        } else {
          setDataset((prev) => applyLocalMutation(prev, action, payload));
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
    [config, syncData, addToast]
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
              next = applyLocalMutation(next, 'saveBankDetail', item);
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
    [config, syncData, addToast]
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
    setPendingJournalDraft(draft ?? {});
    setActivePage('journals');
  }, []);

  const consumeJournalDraft = useCallback(() => {
    setPendingJournalDraft(null);
  }, []);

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
        activeModal,
        aiChatOpen,
        toasts,
        confirmDialog,
        navigate,
        openBankDetail,
        openReport,
        openNewJournal,
        consumeJournalDraft,
        setActiveModal,
        setAiChatOpen,
        addToast,
        dismissToast,
        requestConfirm,
        closeConfirm,
        syncData,
        updateConfig,
        restoreDefaultConfig,
        disconnectSheets,
        resetDemo,
        addExpense,
        addDeposit,
        addTransfer,
        addJournal,
        addAccount,
        updateAccountStatus,
        saveBankDetail,
        saveOpeningBalances,
        addReconciliation,
        deleteTransactionRow,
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
