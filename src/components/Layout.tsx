import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cloud,
  CloudOff,
  FileSpreadsheet,
  Home,
  LogOut,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Target,
  User,
  UserPlus,
  Users,
  X,
  AlertCircle,
  Info,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  FileText,
  Download,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useFinance } from '../context/FinanceContext';
import type { NavPage, ReportId } from '../types/finance';
import { formatDateID, formatIDR } from '../utils/formatters';
import { downloadSpreadsheetTemplateXlsx } from '../utils/spreadsheetTemplate';

interface LayoutProps {
  children: React.ReactNode;
}

const REPORT_SEARCH_ITEMS: Array<{ id: ReportId; name: string; category: string }> = [
  { id: 'profit-loss', name: 'Laba-Rugi (Profit & Loss)', category: 'Gambaran Umum Keuangan' },
  { id: 'balance-sheet', name: 'Neraca (Balance Sheet)', category: 'Gambaran Umum Keuangan' },
  { id: 'cash-flow', name: 'Laporan Arus Kas (Cash Flow)', category: 'Perbankan & Kas' },
  { id: 'ar-ap-summary', name: 'Ringkasan Utang & Piutang', category: 'Piutang & Utang' },
  { id: 'general-ledger', name: 'Buku Besar / Rincian Transaksi Akun', category: 'Akuntan' },
];

export function Layout({ children }: LayoutProps) {
  const { user, sessions, switchAccount, logout, logoutAll, setAddAccountModalOpen } = useAuth();
  const otherSessions = useMemo(
    () => sessions.filter((s) => s.user.id !== user?.id),
    [sessions, user?.id]
  );
  const {
    dataset,
    config,
    activePage,
    connectionMode,
    isSyncing,
    lastSyncedAt,
    toasts,
    confirmDialog,
    navigate,
    openBankDetail,
    openReport,
    setActiveModal,
    setAiChatOpen,
    syncData,
    dismissToast,
    closeConfirm,
    addToast,
  } = useFinance();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountantExpanded, setAccountantExpanded] = useState(true);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const quickAddRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (quickAddRef.current && !quickAddRef.current.contains(e.target as Node)) {
        setQuickAddOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Global search results across Bank Accounts, Chart of Accounts, Transactions, Reports
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;

    const banks = dataset.bankDetails
      .filter(
        (b) =>
          b.accountName.toLowerCase().includes(q) ||
          b.bankName.toLowerCase().includes(q) ||
          b.accountNumber.toLowerCase().includes(q)
      )
      .slice(0, 4);

    const accounts = dataset.accounts
      .filter(
        (a) =>
          a.accountName.toLowerCase().includes(q) ||
          a.accountCode.toLowerCase().includes(q) ||
          a.parentAccount.toLowerCase().includes(q)
      )
      .slice(0, 4);

    const reports = REPORT_SEARCH_ITEMS.filter(
      (r) => r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)
    ).slice(0, 4);

    const transactions = [
      ...dataset.expenses.map((e) => ({
        id: `s-exp-${e.rowIndex}`,
        label: e.expenseDescription || e.expenseAccount,
        meta: `${formatDateID(e.expenseDate)} · ${e.paidThrough} · ${formatIDR(-e.expenseAmount)}`,
        bankName: e.paidThrough,
      })),
      ...dataset.deposits.map((d) => ({
        id: `s-dep-${d.rowIndex}`,
        label: d.description || d.fromAccount,
        meta: `${formatDateID(d.transactionDate)} · ${d.toAccount} · ${formatIDR(d.total)}`,
        bankName: d.toAccount,
      })),
      ...dataset.transfers.map((t) => ({
        id: `s-tr-${t.rowIndex}`,
        label: t.description || `${t.fromAccount} → ${t.toAccount}`,
        meta: `${formatDateID(t.transactionDate)} · Transfer · ${formatIDR(t.total)}`,
        bankName: t.fromAccount,
      })),
    ]
      .filter(
        (tx) => tx.label.toLowerCase().includes(q) || tx.meta.toLowerCase().includes(q)
      )
      .slice(0, 5);

    return { banks, accounts, reports, transactions };
  }, [searchQuery, dataset]);

  const handleNav = (page: NavPage) => {
    navigate(page);
    setMobileMenuOpen(false);
  };

  const isAccountantActive = activePage === 'journals' || activePage === 'chart-of-accounts';
  const isBankingActive = activePage === 'banking' || activePage === 'banking-detail';

  const handleConfirm = async () => {
    if (!confirmDialog) return;
    setConfirmBusy(true);
    try {
      await confirmDialog.onConfirm();
    } finally {
      setConfirmBusy(false);
      closeConfirm();
    }
  };

  const renderSidebarNav = (isMobile = false) => {
    const compact = !isMobile && sidebarCollapsed;
    return (
      <div className="flex h-full flex-col justify-between bg-[#F7F8FA] border-r border-slate-200 select-none">
        <nav aria-label="Menu utama" className="p-2.5 space-y-1 overflow-y-auto">
          {/* 1. Dasbor */}
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            title="Dasbor"
            className={`w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              activePage === 'dashboard'
                ? 'bg-[#2F80ED] text-white'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <Home className="h-4 w-4 shrink-0" />
            {!compact && <span>Dasbor</span>}
          </button>

          {/* 2. Perbankan */}
          <button
            type="button"
            onClick={() => handleNav('banking')}
            title="Perbankan"
            className={`w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              isBankingActive
                ? 'bg-[#2F80ED] text-white'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <Building2 className="h-4 w-4 shrink-0" />
            {!compact && <span>Perbankan</span>}
          </button>

          {/* 3. Budgeting */}
          <button
            type="button"
            onClick={() => handleNav('budgeting')}
            title="Budgeting"
            className={`w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              activePage === 'budgeting'
                ? 'bg-[#2F80ED] text-white'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <Target className="h-4 w-4 shrink-0" />
            {!compact && <span>Budgeting</span>}
          </button>

          {/* 4. Akuntan (Accordion) */}
          <div>
            <button
              type="button"
              onClick={() => {
                if (compact) {
                  setSidebarCollapsed(false);
                  setAccountantExpanded(true);
                } else {
                  setAccountantExpanded((v) => !v);
                }
              }}
              aria-expanded={accountantExpanded}
              title="Akuntan"
              className={`w-full flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                isAccountantActive && compact
                  ? 'bg-[#2F80ED] text-white'
                  : isAccountantActive
                  ? 'bg-slate-200/70 text-slate-900'
                  : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
              } ${compact ? 'justify-center px-2' : ''}`}
            >
              <span className="flex items-center gap-3">
                <BookOpen className="h-4 w-4 shrink-0" />
                {!compact && <span>Akuntan</span>}
              </span>
              {!compact &&
                (accountantExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
                ))}
            </button>

            {!compact && accountantExpanded && (
              <div className="mt-1 ml-4 pl-3 border-l border-slate-200 space-y-1">
                <button
                  type="button"
                  onClick={() => handleNav('journals')}
                  className={`w-full flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    activePage === 'journals'
                      ? 'bg-[#2F80ED] text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  <span>Jurnal Manual</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('chart-of-accounts')}
                  className={`w-full flex items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    activePage === 'chart-of-accounts'
                      ? 'bg-[#2F80ED] text-white'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  <span>Bagan Akun</span>
                </button>
              </div>
            )}
          </div>

          {/* 4. Laporan */}
          <button
            type="button"
            onClick={() => {
              openReport(null);
              setMobileMenuOpen(false);
            }}
            title="Laporan"
            className={`w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              activePage === 'reports'
                ? 'bg-[#2F80ED] text-white'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <BarChart3 className="h-4 w-4 shrink-0" />
            {!compact && <span>Laporan</span>}
          </button>
        </nav>

        {/* Bottom Section: Pengaturan, Keluar & Collapse toggle */}
        <div className="p-2.5 border-t border-slate-200 space-y-1">
          <button
            type="button"
            onClick={() => handleNav('settings')}
            title="Pengaturan"
            className={`w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              activePage === 'settings'
                ? 'bg-[#2F80ED] text-white'
                : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!compact && <span>Pengaturan</span>}
          </button>

          {isMobile && (
            <div className="pt-1.5 mt-1.5 border-t border-slate-200 space-y-1">
              {otherSessions.length > 0 && (
                <div className="pb-1 space-y-0.5">
                  <p className="px-3 py-1 text-[11px] font-semibold text-slate-400">
                    Ganti Akun (1 Klik)
                  </p>
                  {otherSessions.map((s) => (
                    <button
                      key={s.user.id}
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void switchAccount(s.user.id);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-md px-3 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-200/70 transition-colors"
                    >
                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-600 text-[10px] font-semibold uppercase text-white shrink-0">
                        {s.user.username.slice(0, 2)}
                      </span>
                      <span className="truncate flex-1">{s.user.username}</span>
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAddAccountModalOpen(true);
                }}
                className="w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-[#2F80ED] hover:bg-sky-50 transition-colors whitespace-nowrap"
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>Tambah Akun Lain</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  logout();
                }}
                className="w-full flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors whitespace-nowrap"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span className="truncate">Keluar ({user?.username})</span>
              </button>
            </div>
          )}

          {!isMobile && (
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={compact ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              className={`w-full flex items-center gap-3 rounded-md px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-200/60 hover:text-slate-800 transition-colors ${
                compact ? 'justify-center px-2' : ''
              }`}
            >
              {compact ? (
                <PanelLeftOpen className="h-4 w-4 shrink-0" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4 shrink-0" />
                  <span>Ciutkan Menu</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      {/* =====================================================================
       * TOP NAVIGATION BAR (Dark #1E2430 — Zoho Books Style)
       * ==================================================================== */}
      <header className="no-print sticky top-0 z-40 h-14 bg-[#1E2430] text-white border-b border-slate-800 flex items-center justify-between gap-2 sm:gap-3 px-2.5 sm:px-4">
        {/* Left: Hamburger + Brand + Global Search */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Buka menu navigasi"
            className="lg:hidden inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white transition-colors"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className="inline-flex items-center gap-2 text-left shrink-0 whitespace-nowrap focus:outline-none"
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#2F80ED] text-white font-bold text-[11px] tracking-tight">
              FM
            </span>
            <span className="text-sm sm:text-[15px] font-semibold tracking-tight text-white whitespace-nowrap">
              Financial Manager Tools
            </span>
          </button>

          {/* Global Search */}
          <div ref={searchRef} className="relative hidden md:block flex-1 min-w-[140px] max-w-sm ml-2 lg:ml-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              aria-label="Pencarian global"
              placeholder="Cari transaksi, akun, atau laporan..."
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              className="h-9 w-full rounded-md bg-[#2A3242] border border-slate-700/80 pl-9 pr-3 text-sm text-white placeholder:text-slate-400 focus:border-[#2F80ED] focus:bg-[#2F384A] focus:outline-none transition-colors"
            />

            {searchOpen && searchResults && (
              <div className="absolute left-0 right-0 top-full mt-1.5 rounded-lg border border-slate-200 bg-white text-slate-900 shadow-xl overflow-hidden z-50 max-h-96 overflow-y-auto">
                {searchResults.banks.length === 0 &&
                searchResults.accounts.length === 0 &&
                searchResults.reports.length === 0 &&
                searchResults.transactions.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-slate-500">
                    Tidak ada hasil untuk &ldquo;{searchQuery}&rdquo;
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {searchResults.banks.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Rekening Bank & Kas
                        </p>
                        {searchResults.banks.map((b) => (
                          <button
                            key={b.accountId || b.accountName}
                            type="button"
                            onClick={() => {
                              openBankDetail(b.accountName);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full flex items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                          >
                            <span className="font-medium text-slate-800">{b.accountName}</span>
                            <span className="text-xs text-slate-500">{b.bankName}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.reports.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Laporan Keuangan
                        </p>
                        {searchResults.reports.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              openReport(r.id);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full flex items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                          >
                            <span className="font-medium text-slate-800">{r.name}</span>
                            <span className="text-xs text-slate-500">{r.category}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.accounts.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Bagan Akun (Buku Besar)
                        </p>
                        {searchResults.accounts.map((a) => (
                          <button
                            key={a.accountId || a.accountName}
                            type="button"
                            onClick={() => {
                              openReport('general-ledger', a.accountName);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full flex items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-slate-50"
                          >
                            <span className="font-medium text-slate-800">{a.accountName}</span>
                            <span className="text-xs font-mono text-slate-500">{a.accountCode}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.transactions.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[11px] font-semibold text-slate-400">
                          Transaksi
                        </p>
                        {searchResults.transactions.map((tx) => (
                          <button
                            key={tx.id}
                            type="button"
                            onClick={() => {
                              openBankDetail(tx.bankName);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full flex flex-col rounded px-2 py-1.5 text-left hover:bg-slate-50"
                          >
                            <span className="text-sm font-medium text-slate-800 truncate">
                              {tx.label}
                            </span>
                            <span className="text-xs text-slate-500 tabular-nums">{tx.meta}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Org Label, Quick AI, Quick +, Sync, Settings */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Connection status (clean text + icon, no pulsing decorative dot) */}
          <button
            type="button"
            onClick={() => handleNav('settings')}
            title={lastSyncedAt ? `Terakhir disinkronkan pukul ${lastSyncedAt}` : 'Klik untuk atur integrasi Google Sheets'}
            className="hidden xl:inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-slate-300 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            {connectionMode === 'connected' ? (
              <>
                <Cloud className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>{config.spreadsheetName || 'Terhubung ke Google Sheets'}</span>
              </>
            ) : connectionMode === 'connecting' ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 text-sky-400 animate-spin shrink-0" />
                <span>Memuat Google Sheets...</span>
              </>
            ) : connectionMode === 'error' ? (
              <>
                <CloudOff className="h-3.5 w-3.5 text-red-400 shrink-0" />
                <span>Gagal Terhubung</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>Mode Lokal</span>
              </>
            )}
          </button>

          <span className="hidden xl:inline-block h-4 w-px bg-slate-700" aria-hidden="true" />

          {/* User Account & Multi-Account Switcher Dropdown */}
          <div ref={accountMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setAccountMenuOpen((v) => !v)}
              aria-label="Menu akun dan ganti akun"
              aria-expanded={accountMenuOpen}
              className="inline-flex h-8 sm:h-9 items-center gap-2 rounded-md px-2 text-xs font-medium text-slate-200 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-700 text-[11px] font-semibold uppercase text-white shrink-0">
                {(user?.username || 'U').slice(0, 2)}
              </span>
              <span className="hidden lg:inline-block max-w-[120px] truncate font-semibold">
                {user?.username}
              </span>
              {sessions.length > 1 && (
                <span
                  title={`${sessions.length} akun aktif`}
                  className="inline-flex items-center gap-0.5 rounded bg-[#2F80ED]/25 border border-[#2F80ED]/50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-200 tabular-nums"
                >
                  <Users className="h-2.5 w-2.5" />
                  {sessions.length}
                </span>
              )}
              <ChevronDown className="hidden lg:inline-block h-3.5 w-3.5 text-slate-400" />
            </button>

            {accountMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-72 rounded-lg border border-slate-200 bg-white py-1.5 text-slate-800 shadow-xl z-50">
                {/* Active Account Header */}
                <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1E2430] text-xs font-semibold uppercase text-white shrink-0">
                    {(user?.username || 'U').slice(0, 2)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        {user?.username}
                      </p>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                        <Check className="h-3 w-3" />
                        Aktif
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {connectionMode === 'connected'
                        ? config.spreadsheetName || 'Terhubung ke Google Sheets'
                        : 'Mode Lokal · Belum ditautkan'}
                    </p>
                  </div>
                </div>

                {/* 1-Click Account Switcher Section */}
                {otherSessions.length > 0 && (
                  <div className="py-1.5 border-b border-slate-100">
                    <p className="px-3.5 py-1 text-[11px] font-semibold text-slate-400">
                      Ganti Akun (1 Klik)
                    </p>
                    <div className="max-h-48 overflow-y-auto">
                      {otherSessions.map((s) => (
                        <div
                          key={s.user.id}
                          className="flex items-center gap-1 px-2 py-0.5 hover:bg-slate-50 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              void switchAccount(s.user.id);
                            }}
                            className="flex flex-1 min-w-0 items-center gap-2.5 rounded px-1.5 py-1.5 text-left"
                          >
                            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-600 text-[11px] font-semibold uppercase text-white shrink-0">
                              {s.user.username.slice(0, 2)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-800 truncate">
                                {s.user.username}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {s.user.spreadsheetConfig.appsScriptUrl
                                  ? s.user.spreadsheetConfig.spreadsheetName || 'Google Sheets'
                                  : 'Mode Lokal'}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => logout(s.user.id)}
                            title={`Keluar dari ${s.user.username}`}
                            aria-label={`Keluar dari ${s.user.username}`}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors shrink-0"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Add Another Account Action */}
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    setAddAccountModalOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-semibold text-[#2F80ED] hover:bg-sky-50 transition-colors"
                >
                  <UserPlus className="h-3.5 w-3.5 shrink-0" />
                  <span>Tambah / Masuk Akun Lain</span>
                </button>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    handleNav('settings');
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <User className="h-3.5 w-3.5 text-slate-500" />
                  <span>Pengaturan Akun & Spreadsheet</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    downloadSpreadsheetTemplateXlsx('starter');
                    addToast(
                      'success',
                      'Template Diunduh',
                      'File Template_Financial_Manager_Tools_Siap_Pakai.xlsx berhasil diunduh.'
                    );
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5 text-[#2F80ED]" />
                  <span>Unduh Template Spreadsheet</span>
                </button>

                <div className="my-1 border-t border-slate-100" />

                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Keluar ({user?.username})</span>
                </button>

                {sessions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      logoutAll();
                    }}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Users className="h-3.5 w-3.5 shrink-0" />
                    <span>Keluar dari Semua Akun ({sessions.length})</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Mobile Search Toggle */}
          <button
            type="button"
            onClick={() => setMobileSearchOpen((v) => !v)}
            aria-label="Buka pencarian"
            aria-expanded={mobileSearchOpen}
            className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white transition-colors shrink-0"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Quick AI Chat Button */}
          <button
            type="button"
            onClick={() => setAiChatOpen(true)}
            aria-label="Catat Cepat AI"
            title="Catat transaksi cepat via chat AI"
            className="inline-flex h-8 sm:h-9 w-8 sm:w-auto sm:px-3 items-center justify-center gap-1.5 rounded-md border border-[#2F80ED]/60 bg-[#2F80ED]/15 text-xs font-medium text-sky-200 hover:bg-[#2F80ED] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
            <span className="hidden sm:inline">Catat AI</span>
          </button>

          {/* Quick + Dropdown Button */}
          <div ref={quickAddRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setQuickAddOpen((v) => !v)}
              aria-label="Tambah transaksi cepat"
              aria-expanded={quickAddOpen}
              className="inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md bg-[#2F80ED] text-white hover:bg-[#1D6FD8] transition-colors"
            >
              <Plus className="h-4 w-4" />
            </button>

            {quickAddOpen && (
              <div className="absolute right-0 top-full mt-2 w-56 rounded-lg border border-slate-200 bg-white py-1.5 text-slate-800 shadow-xl z-50">
                <p className="px-3 py-1 text-[11px] font-semibold text-slate-400">
                  Buat Baru
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    setAiChatOpen(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm font-medium text-[#2F80ED] hover:bg-sky-50"
                >
                  <MessageSquareText className="h-4 w-4 shrink-0" />
                  <span>Catat Cepat via AI</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    setActiveModal({ type: 'expense' });
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  <ArrowUpRight className="h-4 w-4 text-red-500" />
                  <span>Pengeluaran</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    setActiveModal({ type: 'deposit' });
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
                  <span>Setoran</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    setActiveModal({ type: 'transfer' });
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  <ArrowLeftRight className="h-4 w-4 text-[#2F80ED]" />
                  <span>Transfer Dana</span>
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen(false);
                    handleNav('journals');
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-slate-50"
                >
                  <FileText className="h-4 w-4 text-slate-500" />
                  <span>Jurnal Manual</span>
                </button>
              </div>
            )}
          </div>

          {/* Sync Button */}
          <button
            type="button"
            onClick={() => void syncData()}
            disabled={isSyncing}
            aria-label="Sinkronkan Data"
            title="Sinkronkan Data"
            className="inline-flex h-8 w-8 sm:h-9 sm:w-9 lg:w-auto lg:px-3 items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#273040] text-xs font-medium text-slate-200 hover:bg-[#313B4F] hover:text-white disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
            <span className="hidden lg:inline">Sinkronkan Data</span>
          </button>

          {/* Settings Icon (Desktop/Tablet; on Mobile Pengaturan is in the Drawer Menu) */}
          <button
            type="button"
            onClick={() => handleNav('settings')}
            aria-label="Pengaturan"
            title="Pengaturan"
            className="hidden sm:inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-300 hover:bg-white/10 hover:text-white transition-colors shrink-0"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Expandable Mobile Global Search Bar */}
      {mobileSearchOpen && (
        <div className="no-print md:hidden bg-[#1E2430] border-b border-slate-700 px-3 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              autoFocus
              aria-label="Pencarian global seluler"
              placeholder="Cari transaksi, akun, atau laporan..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-md bg-[#2A3242] border border-slate-700 pl-9 pr-8 py-1.5 text-sm text-white placeholder:text-slate-400 focus:border-[#2F80ED] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setMobileSearchOpen(false);
                setSearchQuery('');
              }}
              aria-label="Tutup pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {searchResults && (
            <div className="mt-2 rounded-lg border border-slate-200 bg-white text-slate-900 shadow-lg max-h-72 overflow-y-auto divide-y divide-slate-100">
              {searchResults.banks.length === 0 &&
              searchResults.reports.length === 0 &&
              searchResults.accounts.length === 0 &&
              searchResults.transactions.length === 0 ? (
                <p className="px-3 py-4 text-center text-xs text-slate-500">
                  Tidak ada hasil untuk &ldquo;{searchQuery}&rdquo;
                </p>
              ) : (
                <>
                  {searchResults.banks.map((b) => (
                    <button
                      key={`mob-b-${b.accountName}`}
                      type="button"
                      onClick={() => {
                        openBankDetail(b.accountName);
                        setMobileSearchOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="font-medium text-slate-900">{b.accountName}</span>
                      <span className="text-slate-400">Rekening</span>
                    </button>
                  ))}
                  {searchResults.reports.map((r) => (
                    <button
                      key={`mob-r-${r.id}`}
                      type="button"
                      onClick={() => {
                        openReport(r.id);
                        setMobileSearchOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="font-medium text-slate-900">{r.name}</span>
                      <span className="text-slate-400">Laporan</span>
                    </button>
                  ))}
                  {searchResults.accounts.map((a) => (
                    <button
                      key={`mob-a-${a.accountName}`}
                      type="button"
                      onClick={() => {
                        openReport('general-ledger', a.accountName);
                        setMobileSearchOpen(false);
                        setSearchQuery('');
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="font-medium text-slate-900">{a.accountName}</span>
                      <span className="text-slate-400">Akun</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
       * WORKSPACE BODY: Left Sidebar + Main Content
       * ==================================================================== */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside
          className={`no-print hidden lg:block shrink-0 transition-[width] duration-150 ${
            sidebarCollapsed ? 'w-16' : 'w-56'
          }`}
        >
          <div className="sticky top-14 h-[calc(100vh-3.5rem)]">
            {renderSidebarNav(false)}
          </div>
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-[#F7F8FA] shadow-xl">
              <div className="flex h-14 items-center justify-between bg-[#1E2430] px-4 text-white">
                <span className="text-sm font-semibold">Financial Manager Tools</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Tutup menu navigasi"
                  className="rounded p-1.5 text-slate-300 hover:bg-white/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{renderSidebarNav(true)}</div>
            </div>
          </div>
        )}

        {/* Main Page Content */}
        <main className="flex-1 min-w-0 px-4 py-5 sm:px-6 lg:px-7">
          {children}
        </main>
      </div>

      {/* =====================================================================
       * TOAST NOTIFICATIONS
       * ==================================================================== */}
      <div
        aria-live="polite"
        className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border px-4 py-3 shadow-lg bg-white ${
              toast.type === 'success'
                ? 'border-emerald-200'
                : toast.type === 'error'
                ? 'border-red-200'
                : 'border-slate-200'
            }`}
          >
            {toast.type === 'success' && (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            )}
            {toast.type === 'error' && (
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            )}
            {toast.type === 'info' && (
              <Info className="h-4 w-4 text-[#2F80ED] shrink-0 mt-0.5" />
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900">{toast.title}</p>
              {toast.message && (
                <p className="text-xs text-slate-600 mt-0.5">{toast.message}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="rounded p-0.5 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* =====================================================================
       * CONFIRMATION DIALOG
       * ==================================================================== */}
      {confirmDialog && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={confirmDialog.title}
        >
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <h3 className="text-base font-semibold text-slate-900">{confirmDialog.title}</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{confirmDialog.description}</p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={closeConfirm}
                disabled={confirmBusy}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Batalkan
              </button>
              <button
                type="button"
                onClick={() => void handleConfirm()}
                disabled={confirmBusy}
                className={`rounded-md px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
                  confirmDialog.destructive
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-[#2F80ED] hover:bg-[#1D6FD8]'
                }`}
              >
                {confirmBusy ? 'Memproses...' : confirmDialog.confirmLabel ?? 'Konfirmasi'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
