import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Unplug,
  User,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import { APPS_SCRIPT_TEMPLATE } from '../services/sheetsApi';
import type { BankDetail, SaveBankDetailPayload } from '../types/finance';
import { filterOpeningBalanceJournals } from '../utils/accounting';
import { formatDateID, formatIDR, getTodayISO, translateAccountType } from '../utils/formatters';
import {
  downloadAppsScriptCodeFile,
  downloadSpreadsheetTemplateXlsx,
  type TemplateMode,
} from '../utils/spreadsheetTemplate';

type SettingsTab = 'integration' | 'opening-balances' | 'account';

interface OpeningDraftRow {
  openingBalanceDate: string;
  openingBalance: string;
}

function getBankKey(bank: BankDetail): string {
  return bank.accountId || bank.accountName;
}

export function SettingsView() {
  const {
    user,
    sessions,
    switchAccount,
    logout,
    logoutAll,
    changePassword,
    setAddAccountModalOpen,
  } = useAuth();
  const {
    dataset,
    config,
    connectionMode,
    isSyncing,
    isSubmitting,
    lastSyncedAt,
    updateConfig,
    syncData,
    disconnectSheets,
    resetDemo,
    saveOpeningBalances,
    openNewJournal,
    requestConfirm,
    addToast,
  } = useFinance();

  const [activeTab, setActiveTab] = useState<SettingsTab>('integration');

  // Google Sheets Integration Form State
  const [spreadsheetName, setSpreadsheetName] = useState(config.spreadsheetName ?? '');
  const [appsScriptUrl, setAppsScriptUrl] = useState(config.appsScriptUrl);
  const [apiToken, setApiToken] = useState(config.apiToken);
  const [showApiToken, setShowApiToken] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Account Password Form State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Opening Balances Editable State
  const [openingDrafts, setOpeningDrafts] = useState<Record<string, OpeningDraftRow>>({});

  useEffect(() => {
    setSpreadsheetName(config.spreadsheetName ?? '');
    setAppsScriptUrl(config.appsScriptUrl);
    setApiToken(config.apiToken);
  }, [config.appsScriptUrl, config.apiToken, config.spreadsheetName]);

  useEffect(() => {
    const next: Record<string, OpeningDraftRow> = {};
    for (const bank of dataset.bankDetails) {
      next[getBankKey(bank)] = {
        openingBalanceDate: bank.openingBalanceDate?.slice(0, 10) || getTodayISO(),
        openingBalance: String(Number(bank.openingBalance) || 0),
      };
    }
    setOpeningDrafts(next);
  }, [dataset.bankDetails]);

  const openingJournalSummary = useMemo(
    () => filterOpeningBalanceJournals(dataset.journals),
    [dataset.journals]
  );

  const openingStats = useMemo(() => {
    let totalBankAndCash = 0;
    const changedPayloads: SaveBankDetailPayload[] = [];

    for (const bank of dataset.bankDetails) {
      const key = getBankKey(bank);
      const draft = openingDrafts[key];
      const draftAmount =
        draft !== undefined ? Number(draft.openingBalance) || 0 : Number(bank.openingBalance) || 0;
      const draftDate =
        draft !== undefined ? draft.openingBalanceDate : bank.openingBalanceDate?.slice(0, 10) || '';
      totalBankAndCash += draftAmount;

      const origAmount = Number(bank.openingBalance) || 0;
      const origDate = bank.openingBalanceDate?.slice(0, 10) || '';
      if (draft && (draftAmount !== origAmount || draftDate !== origDate)) {
        changedPayloads.push({
          accountId: bank.accountId,
          accountName: bank.accountName,
          accountType: bank.accountType,
          bankName: bank.bankName,
          accountNumber: bank.accountNumber,
          bankIdentifierCode: bank.bankIdentifierCode,
          openingBalance: draftAmount,
          openingBalanceDate: draftDate || getTodayISO(),
          isPrimary: bank.isPrimary,
          status: bank.status,
          description: bank.description,
        });
      }
    }

    return {
      totalBankAndCash,
      changedPayloads,
      dirtyCount: changedPayloads.length,
    };
  }, [dataset.bankDetails, openingDrafts]);

  const updateOpeningRow = (key: string, field: keyof OpeningDraftRow, value: string) => {
    setOpeningDrafts((prev) => ({
      ...prev,
      [key]: {
        openingBalanceDate: prev[key]?.openingBalanceDate ?? getTodayISO(),
        openingBalance: prev[key]?.openingBalance ?? '0',
        [field]: value,
      },
    }));
  };

  const resetOpeningDrafts = () => {
    const next: Record<string, OpeningDraftRow> = {};
    for (const bank of dataset.bankDetails) {
      next[getBankKey(bank)] = {
        openingBalanceDate: bank.openingBalanceDate?.slice(0, 10) || getTodayISO(),
        openingBalance: String(Number(bank.openingBalance) || 0),
      };
    }
    setOpeningDrafts(next);
  };

  const handleSaveOpeningBalances = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveOpeningBalances(openingStats.changedPayloads);
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await updateConfig({ appsScriptUrl, apiToken, spreadsheetName });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDisconnect = async () => {
    const ok = await disconnectSheets();
    if (ok) {
      setSpreadsheetName('');
      setAppsScriptUrl('');
      setApiToken('');
    }
  };

  const handleDownloadTemplate = (mode: TemplateMode) => {
    downloadSpreadsheetTemplateXlsx(mode);
    addToast(
      'success',
      'Template Spreadsheet Diunduh',
      mode === 'sample'
        ? 'File Template_Financial_Manager_Tools_Contoh.xlsx berhasil diunduh.'
        : 'File Template_Financial_Manager_Tools_Siap_Pakai.xlsx berhasil diunduh.'
    );
  };

  const handleDownloadScript = () => {
    downloadAppsScriptCodeFile(APPS_SCRIPT_TEMPLATE);
    addToast(
      'success',
      'Skrip Apps Script Diunduh',
      'File Code_Financial_Manager_Tools.gs siap ditempel ke Google Apps Script.'
    );
  };

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 6) {
      setPasswordError('Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }

    setPasswordBusy(true);
    try {
      const msg = await changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      addToast('success', 'Kata Sandi Diperbarui', msg);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setPasswordBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Pengaturan</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Kelola tautan Google Sheets pribadi, unduh template spreadsheet, saldo awal, dan akun{' '}
          <span className="font-medium text-slate-700">{user?.username}</span>.
        </p>
      </div>

      {/* Settings Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Bagian Pengaturan"
        className="flex flex-wrap items-center gap-1 border-b border-slate-200"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'integration'}
          onClick={() => setActiveTab('integration')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            activeTab === 'integration'
              ? 'border-[#2F80ED] text-[#2F80ED]'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Cloud className="h-4 w-4" />
          <span>Integrasi Google Sheets & Template</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'opening-balances'}
          onClick={() => setActiveTab('opening-balances')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            activeTab === 'opening-balances'
              ? 'border-[#2F80ED] text-[#2F80ED]'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <Wallet className="h-4 w-4" />
          <span>Saldo Awal</span>
          {openingStats.dirtyCount > 0 && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              {openingStats.dirtyCount}
            </span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'account'}
          onClick={() => setActiveTab('account')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
            activeTab === 'account'
              ? 'border-[#2F80ED] text-[#2F80ED]'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          <User className="h-4 w-4" />
          <span>Akun & Keamanan</span>
        </button>
      </div>

      {/* =====================================================================
       * TAB 1: INTEGRASI GOOGLE SHEETS & TEMPLATE
       * ==================================================================== */}
      {activeTab === 'integration' && (
        <div className="space-y-6">
          {/* Connection Status Summary */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-lg shrink-0 ${
                  connectionMode === 'connected'
                    ? 'bg-emerald-50 text-emerald-600'
                    : connectionMode === 'connecting'
                    ? 'bg-sky-50 text-[#2F80ED]'
                    : connectionMode === 'error'
                    ? 'bg-red-50 text-red-600'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {connectionMode === 'connected' ? (
                  <Cloud className="h-5 w-5" />
                ) : connectionMode === 'connecting' ? (
                  <RefreshCw className="h-5 w-5 animate-spin" />
                ) : connectionMode === 'error' ? (
                  <CloudOff className="h-5 w-5" />
                ) : (
                  <FileSpreadsheet className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Status Koneksi ({user?.username}):{' '}
                  {connectionMode === 'connected'
                    ? config.spreadsheetName
                      ? `Terhubung — ${config.spreadsheetName}`
                      : 'Terhubung ke Google Sheets'
                    : connectionMode === 'connecting'
                    ? 'Menghubungkan ke Google Sheets...'
                    : connectionMode === 'error'
                    ? 'Gagal Terhubung ke Google Sheets'
                    : 'Mode Lokal (Belum Menautkan Spreadsheet)'}
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {connectionMode === 'connected'
                    ? `Data langsung disinkronkan dua arah dengan spreadsheet milik akun ${user?.username}.${
                        lastSyncedAt ? ` Terakhir sinkronisasi: ${lastSyncedAt}.` : ''
                      }`
                    : connectionMode === 'connecting'
                    ? 'Sedang mengambil data live dari endpoint Google Apps Script Anda...'
                    : connectionMode === 'error'
                    ? 'Tidak dapat terhubung ke endpoint Google Apps Script. Periksa URL/Token lalu klik Sinkronkan Ulang.'
                    : 'Akun Anda saat ini menggunakan data lokal di browser. Unduh template di bawah lalu tautkan Google Sheets pribadi Anda.'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void syncData()}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Sinkronkan Ulang
            </button>
          </section>

          {/* Downloadable Spreadsheet Template Card */}
          <section className="rounded-lg border border-sky-200 bg-sky-50/50 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#2F80ED] text-white shrink-0">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Unduh Template Spreadsheet Financial Manager Tools (.xlsx)
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 max-w-2xl leading-relaxed">
                    File Excel ini sudah dilengkapi 7 tab struktur pembukuan (
                    <span className="font-mono text-[11px]">Bagan_Akun</span>,{' '}
                    <span className="font-mono text-[11px]">Detail_Rekening</span>,{' '}
                    <span className="font-mono text-[11px]">Setoran</span>,{' '}
                    <span className="font-mono text-[11px]">Pengeluaran</span>,{' '}
                    <span className="font-mono text-[11px]">Transfer_Dana</span>,{' '}
                    <span className="font-mono text-[11px]">Jurnal_Manual</span>,{' '}
                    <span className="font-mono text-[11px]">Rekonsiliasi_Bank</span>) plus tab{' '}
                    <span className="font-mono text-[11px]">Panduan_Setup</span>. Tinggal unggah ke
                    Google Drive dan simpan sebagai Google Sheets.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('starter')}
                className="inline-flex items-center gap-2 rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D6FD8] transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Template Siap Pakai (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadTemplate('sample')}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" />
                <span>Unduh Template Dengan Data Contoh (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadScript}
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <FileCode2 className="h-3.5 w-3.5 text-[#2F80ED]" />
                <span>Unduh Code.gs (Apps Script)</span>
              </button>
            </div>

            <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
              {[
                {
                  step: '1',
                  title: 'Unduh & Unggah',
                  desc: 'Unduh template .xlsx lalu unggah ke Google Drive dan buka dengan Google Sheets (File → Simpan sebagai Google Spreadsheet).',
                },
                {
                  step: '2',
                  title: 'Pasang Apps Script',
                  desc: 'Buka Ekstensi → Apps Script, tempel kode Code.gs di bawah, lalu ubah API_TOKEN dengan token rahasia Anda.',
                },
                {
                  step: '3',
                  title: 'Deploy Web App',
                  desc: 'Simpan script, lalu klik Terapkan → Deployment baru → Aplikasi Web (Saya, Siapa saja). Jika mengubah token nanti, pilih Edit → Versi baru.',
                },
                {
                  step: '4',
                  title: 'Tautkan ke Akun',
                  desc: 'Tempel URL Web App & API Token pada formulir di bawah, lalu klik Simpan & Sinkronkan.',
                },
              ].map((item) => (
                <li
                  key={item.step}
                  className="rounded-md border border-sky-200/80 bg-white p-3 space-y-1"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded bg-sky-100 text-[11px] font-bold text-[#2F80ED]">
                      {item.step}
                    </span>
                    <span className="text-xs font-semibold text-slate-900">{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-relaxed">{item.desc}</p>
                </li>
              ))}
            </ol>
          </section>

          {/* Apps Script Configuration Form */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="mb-4">
              <h2 className="text-sm font-semibold text-slate-900">
                Tautkan Google Sheets untuk Akun &ldquo;{user?.username}&rdquo;
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Konfigurasi ini tersimpan khusus untuk akun Anda di server, sehingga tidak bercampur
                dengan akun pengguna lain.
              </p>
            </div>

            <form onSubmit={handleSaveConfig} className="space-y-4">
              <div className="min-w-0">
                <label htmlFor="cfg-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Label / Nama Spreadsheet (Opsional)
                </label>
                <input
                  id="cfg-name"
                  type="text"
                  maxLength={100}
                  placeholder="Contoh: Pembukuan Pribadi 2026 atau Keuangan Toko"
                  value={spreadsheetName}
                  onChange={(e) => setSpreadsheetName(e.target.value)}
                  className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                />
              </div>

              <div className="min-w-0">
                <label htmlFor="cfg-url" className="block text-xs font-medium text-slate-700 mb-1">
                  Google Apps Script Web App URL (`APPS_SCRIPT_URL`)
                </label>
                <input
                  id="cfg-url"
                  type="url"
                  placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                  value={appsScriptUrl}
                  onChange={(e) => setAppsScriptUrl(e.target.value)}
                  className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 font-mono text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Wajib menggunakan HTTPS. Kosongkan kolom ini lalu simpan jika ingin beralih ke Mode Lokal.
                </p>
              </div>

              <div className="min-w-0">
                <label htmlFor="cfg-token" className="block text-xs font-medium text-slate-700 mb-1">
                  Token API (`API_TOKEN`)
                </label>
                <div className="relative">
                  <input
                    id="cfg-token"
                    type={showApiToken ? 'text' : 'password'}
                    placeholder="Masukkan token keamanan yang sama dengan Code.gs Anda..."
                    value={apiToken}
                    onChange={(e) => setApiToken(e.target.value)}
                    className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 pl-3 pr-10 font-mono text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiToken((v) => !v)}
                    aria-label={showApiToken ? 'Sembunyikan token' : 'Tampilkan token'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                  >
                    {showApiToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Harus sama persis dengan <span className="font-mono">API_TOKEN</span> pada versi Web App yang terakhir di-deploy (simpan &amp; terapkan sebagai <span className="font-medium text-slate-700">Versi baru</span> jika baru mengubah token di Apps Script).
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap items-center gap-2">
                  {config.appsScriptUrl && (
                    <button
                      type="button"
                      onClick={() => void handleDisconnect()}
                      disabled={savingConfig || isSyncing}
                      className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      Putuskan Tautan
                    </button>
                  )}

                  {connectionMode === 'local' && (
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirm({
                          title: 'Reset Data Demo Lokal?',
                          description:
                            'Seluruh transaksi lokal yang Anda ubah pada Mode Lokal untuk akun ini akan dikembalikan ke data contoh awal.',
                          confirmLabel: 'Reset Data Demo',
                          destructive: true,
                          onConfirm: () => resetDemo(),
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Data Demo Lokal
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={savingConfig || isSyncing}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingConfig || isSyncing ? 'Menyimpan & Menghubungkan...' : 'Simpan & Sinkronkan'}
                </button>
              </div>
            </form>
          </section>

          {/* Apps Script Contract & Template Reference */}
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Skrip Google Apps Script Siap Pakai (`Code.gs`)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mendukung pembacaan (`doGet`) dan seluruh aksi simpan/edit/hapus (`doPost`) untuk 7 tab pada template `.xlsx`, termasuk kolom `proofUrl` (link bukti pembayaran). Jika Anda sudah menautkan spreadsheet lama, perbarui `Code.gs` dan deploy sebagai <strong className="font-medium text-slate-700">Versi baru</strong>.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadScript}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh Code.gs
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyTemplate()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Salin Kode
                    </>
                  )}
                </button>
              </div>
            </div>

            <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-900 p-4 font-mono text-xs text-slate-100 leading-relaxed max-h-80">
              <code>{APPS_SCRIPT_TEMPLATE}</code>
            </pre>
          </section>
        </div>
      )}

      {/* =====================================================================
       * TAB 2: SALDO AWAL (OPENING BALANCES)
       * ==================================================================== */}
      {activeTab === 'opening-balances' && (
        <div className="space-y-6">
          {/* Sub-section A: Saldo Awal Rekening Bank & Kas */}
          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-[#2F80ED] shrink-0">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Saldo Awal Rekening Bank & Kas
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ubah tanggal dan saldo awal masing-masing rekening. Menyimpan akan memperbarui `Detail_Rekening` dan menghitung ulang seluruh saldo buku.
                  </p>
                </div>
              </div>
              {openingStats.dirtyCount > 0 && (
                <span className="self-start sm:self-auto text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1 whitespace-nowrap">
                  {openingStats.dirtyCount} rekening diubah
                </span>
              )}
            </div>

            <form onSubmit={handleSaveOpeningBalances}>
              {dataset.bankDetails.length === 0 ? (
                <div className="px-6 py-10 text-center text-xs text-slate-500">
                  Belum ada rekening Bank atau Kas yang terdaftar.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {/* Desktop Column Header */}
                  <div className="hidden md:grid md:grid-cols-12 gap-4 bg-slate-50 border-b border-slate-200 px-5 py-2.5 text-xs font-medium text-slate-500">
                    <div className="md:col-span-5">Rekening & Jenis</div>
                    <div className="md:col-span-3">Tanggal Saldo Awal</div>
                    <div className="md:col-span-4 text-right">Saldo Awal (IDR)</div>
                  </div>

                  {dataset.bankDetails.map((bank) => {
                    const key = getBankKey(bank);
                    const draft = openingDrafts[key] ?? {
                      openingBalanceDate: bank.openingBalanceDate?.slice(0, 10) || getTodayISO(),
                      openingBalance: String(Number(bank.openingBalance) || 0),
                    };
                    const origAmt = Number(bank.openingBalance) || 0;
                    const origDate = bank.openingBalanceDate?.slice(0, 10) || '';
                    const isModified =
                      (Number(draft.openingBalance) || 0) !== origAmt ||
                      draft.openingBalanceDate !== origDate;

                    return (
                      <div
                        key={key}
                        className={`px-5 py-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-center transition-colors ${
                          isModified ? 'bg-blue-50/40' : 'hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="md:col-span-5 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {bank.accountName}
                            </span>
                            {bank.isPrimary && (
                              <span className="text-[11px] font-medium text-[#2F80ED]">
                                · Primer
                              </span>
                            )}
                            {isModified && (
                              <span className="text-[11px] font-medium text-amber-700">
                                · Diubah
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {translateAccountType(bank.accountType)}
                            {bank.bankName ? ` · ${bank.bankName}` : ''}
                            {bank.accountNumber ? ` · ${bank.accountNumber}` : ''}
                          </p>
                        </div>

                        <div className="md:col-span-3 min-w-0">
                          <label
                            htmlFor={`ob-date-${key}`}
                            className="block md:hidden text-[11px] font-medium text-slate-600 mb-1"
                          >
                            Tanggal Saldo Awal
                          </label>
                          <input
                            id={`ob-date-${key}`}
                            type="date"
                            aria-label={`Tanggal Saldo Awal ${bank.accountName}`}
                            value={draft.openingBalanceDate}
                            onChange={(e) =>
                              updateOpeningRow(key, 'openingBalanceDate', e.target.value)
                            }
                            className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                          />
                        </div>

                        <div className="md:col-span-4 min-w-0">
                          <label
                            htmlFor={`ob-amt-${key}`}
                            className="block md:hidden text-[11px] font-medium text-slate-600 mb-1"
                          >
                            Saldo Awal (IDR)
                          </label>
                          <input
                            id={`ob-amt-${key}`}
                            type="number"
                            step="1"
                            aria-label={`Saldo Awal ${bank.accountName}`}
                            value={draft.openingBalance}
                            onChange={(e) =>
                              updateOpeningRow(key, 'openingBalance', e.target.value)
                            }
                            className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                          />
                        </div>
                      </div>
                    );
                  })}

                  {/* Combined Total Row */}
                  <div className="bg-slate-50 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-slate-200">
                    <div>
                      <p className="text-xs font-semibold text-slate-700">
                        Total Gabungan Saldo Awal Bank & Kas ({dataset.bankDetails.length} rekening)
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Otomatis tercermin pada Saldo Buku Perbankan, Dasbor, Neraca, dan Laporan Arus Kas.
                      </p>
                    </div>
                    <p className="font-mono text-base font-bold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatIDR(openingStats.totalBankAndCash)}
                    </p>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 bg-white px-5 py-3.5">
                {openingStats.dirtyCount > 0 && (
                  <button
                    type="button"
                    onClick={resetOpeningDrafts}
                    disabled={isSubmitting}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Batalkan Perubahan
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting || isSyncing || dataset.bankDetails.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {isSubmitting ? 'Menyimpan Saldo Awal...' : 'Simpan Saldo Awal'}
                </button>
              </div>
            </form>
          </section>

          {/* Sub-section B: Ringkasan Saldo Awal Non-Kas/Bank */}
          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 shrink-0">
                  <BookOpen className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Ringkasan Saldo Awal Non-Kas/Bank (Piutang, Aset & Utang)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Entri jurnal saldo awal (`JRN-OPENING-*` atau catatan &ldquo;Saldo Awal&rdquo;) menjaga keseimbangan pembukuan Debit = Kredit.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  openNewJournal({
                    notes: 'Penyesuaian Saldo Awal Non-Kas/Bank',
                    referenceNumber: 'OPENING-ADJ',
                  })
                }
                className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-md border border-[#2F80ED] bg-white px-3.5 py-2 text-xs font-medium text-[#2F80ED] hover:bg-blue-50 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah / Sesuaikan Saldo Awal Non-Kas
              </button>
            </div>

            {openingJournalSummary.lines.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700">
                  Belum ada jurnal saldo awal non-kas/bank
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Gunakan tombol &ldquo;Tambah / Sesuaikan Saldo Awal Non-Kas&rdquo; untuk mencatat saldo awal Piutang, Tabungan, Aset Tetap, atau Utang dengan pasangan Penyesuaian Saldo Awal.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4 whitespace-nowrap">Tanggal</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Referensi</th>
                      <th className="py-2.5 px-4">Akun</th>
                      <th className="py-2.5 px-4">Keterangan</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Debit (IDR)</th>
                      <th className="py-2.5 px-5 text-right whitespace-nowrap">Kredit (IDR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {openingJournalSummary.lines.map((line, idx) => (
                      <tr
                        key={`${line.journalId}-${line.rowIndex ?? idx}`}
                        className="hover:bg-slate-50/70 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateID(line.journalDate)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {line.referenceNumber || line.journalId || `#${line.journalNumber}`}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                          {line.accountName}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600">
                          {line.lineDescription || line.notes || '-'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                          {line.debit > 0 ? formatIDR(line.debit) : '-'}
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono text-xs tabular-nums text-slate-900 whitespace-nowrap">
                          {line.credit > 0 ? formatIDR(line.credit) : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold text-sm text-slate-900">
                      <td colSpan={4} className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>Total Saldo Awal Non-Kas/Bank</span>
                          {openingJournalSummary.isBalanced ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Seimbang (Debit = Kredit)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600">
                              <AlertCircle className="h-3.5 w-3.5" />
                              Selisih{' '}
                              {formatIDR(
                                Math.abs(
                                  openingJournalSummary.totalDebit -
                                    openingJournalSummary.totalCredit
                                )
                              )}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-sm tabular-nums whitespace-nowrap">
                        {formatIDR(openingJournalSummary.totalDebit)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-sm tabular-nums whitespace-nowrap">
                        {formatIDR(openingJournalSummary.totalCredit)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* =====================================================================
       * TAB 3: AKUN & KEAMANAN
       * ==================================================================== */}
      {activeTab === 'account' && (
        <div className="space-y-6">
          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1E2430] text-white font-bold text-base uppercase shrink-0">
                {(user?.username || 'U').slice(0, 2)}
              </div>
              <div>
                <p className="text-base font-semibold text-slate-900">{user?.username}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Terdaftar pada{' '}
                  {user?.createdAt ? formatDateID(user.createdAt.slice(0, 10)) : '-'} ·{' '}
                  {config.appsScriptUrl
                    ? `Spreadsheet tertaut${config.spreadsheetName ? ` (${config.spreadsheetName})` : ''}`
                    : 'Mode Lokal'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-md border border-red-200 bg-white px-4 py-2 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" />
              Keluar dari Akun Ini
            </button>
          </section>

          {/* Multi-Account Switcher Management Card */}
          <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-50 text-[#2F80ED] shrink-0">
                  <Users className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Akun yang Sedang Masuk ({sessions.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Tambahkan beberapa akun sekaligus dan berpindah dalam 1 klik tanpa mengetik ulang username atau kata sandi.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAddAccountModalOpen(true)}
                className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-md bg-[#2F80ED] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1D6FD8] transition-colors whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Tambah / Masuk Akun Lain
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {sessions.map((s) => {
                const isCurrent = s.user.id === user?.id;
                return (
                  <div
                    key={s.user.id}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                      isCurrent ? 'bg-sky-50/40' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-semibold uppercase text-white shrink-0 ${
                          isCurrent ? 'bg-[#1E2430]' : 'bg-slate-600'
                        }`}
                      >
                        {s.user.username.slice(0, 2)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {s.user.username}
                          </p>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                              <Check className="h-3 w-3" />
                              Sedang Aktif
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {s.user.spreadsheetConfig.appsScriptUrl
                            ? `Google Sheets · ${s.user.spreadsheetConfig.spreadsheetName || 'Tertaut'}`
                            : 'Mode Lokal'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                      {!isCurrent && (
                        <button
                          type="button"
                          onClick={() => void switchAccount(s.user.id)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-[#2F80ED] bg-white px-3 py-1.5 text-xs font-medium text-[#2F80ED] hover:bg-sky-50 transition-colors"
                        >
                          <ArrowLeftRight className="h-3.5 w-3.5" />
                          Ganti ke Akun Ini
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => logout(s.user.id)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition-colors"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Keluar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {sessions.length > 1 && (
              <div className="border-t border-slate-200 bg-slate-50 px-5 py-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500">
                  Data rekening, transaksi, dan tautan spreadsheet setiap akun terpisah sepenuhnya.
                </p>
                <button
                  type="button"
                  onClick={logoutAll}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 transition-colors"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar dari Semua Akun
                </button>
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3 mb-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 shrink-0">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Ubah Kata Sandi</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Perbarui kata sandi akun <span className="font-medium">{user?.username}</span> secara berkala untuk menjaga keamanan data Anda.
                </p>
              </div>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
              <div>
                <label
                  htmlFor="pwd-current"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Kata Sandi Saat Ini
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="pwd-current"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="block w-full h-10 rounded-md border border-slate-300 pl-9 pr-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="pwd-new" className="block text-xs font-medium text-slate-700 mb-1">
                  Kata Sandi Baru
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="pwd-new"
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    placeholder="Minimal 6 karakter"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="block w-full h-10 rounded-md border border-slate-300 pl-9 pr-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="pwd-confirm"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Konfirmasi Kata Sandi Baru
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="pwd-confirm"
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi baru"
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    className="block w-full h-10 rounded-md border border-slate-300 pl-9 pr-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={passwordBusy}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {passwordBusy ? 'Menyimpan...' : 'Simpan Kata Sandi Baru'}
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
