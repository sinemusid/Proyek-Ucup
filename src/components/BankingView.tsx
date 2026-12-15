import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownUp,
  ArrowLeft,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { BankDetail } from '../types/finance';
import {
  calculateBankAccountBalance,
  getBankAccountLedger,
  getBankingTrendSeries,
  getDateRangeFromPreset,
  type LedgerEntry,
} from '../utils/accounting';
import { formatCompactIDR, formatDateID, formatIDR, toISODate } from '../utils/formatters';
import { isSafeProofUrl } from '../utils/proofLink';
import {
  formatDateDividerLabel,
  groupByDateSections,
  type OrderableRowRef,
} from '../utils/transactionOrder';

/* ============================================================================
 * A. BANKING OVERVIEW (Gambaran Umum Perbankan)
 * ==========================================================================*/
export function BankingOverview() {
  const {
    dataset,
    isSyncing,
    syncData,
    openBankDetail,
    setActiveModal,
  } = useFinance();

  const [accountFilter, setAccountFilter] = useState<string>('ALL');
  const [rangeFilter, setRangeFilter] = useState<'30d' | 'this-month' | 'this-quarter' | 'this-year'>('30d');
  const [showChart, setShowChart] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'Active' | 'All' | 'Inactive'>('Active');
  const [searchTerm, setSearchTerm] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const menuContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const dateBounds = useMemo(() => {
    const now = new Date();
    if (rangeFilter === '30d') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30);
      return { startDate: toISODate(start), endDate: toISODate(now) };
    }
    return getDateRangeFromPreset(rangeFilter, now);
  }, [rangeFilter]);

  const enrichedBanks = useMemo(() => {
    return dataset.bankDetails.map((b) => ({
      ...b,
      bookBalance: calculateBankAccountBalance(dataset, b.accountName),
    }));
  }, [dataset]);

  const summaryMetrics = useMemo(() => {
    const scoped = enrichedBanks.filter((b) =>
      accountFilter === 'ALL' ? b.status === 'Active' : b.accountName === accountFilter
    );
    const cashOnHand = scoped
      .filter((b) => b.accountType === 'Cash')
      .reduce((s, b) => s + b.bookBalance, 0);
    const bankBalance = scoped
      .filter((b) => b.accountType !== 'Cash')
      .reduce((s, b) => s + b.bookBalance, 0);
    return { cashOnHand, bankBalance };
  }, [enrichedBanks, accountFilter]);

  const trendSeries = useMemo(
    () => getBankingTrendSeries(dataset, dateBounds.startDate, dateBounds.endDate, accountFilter),
    [dataset, dateBounds, accountFilter]
  );

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return enrichedBanks.filter((b) => {
      if (statusFilter === 'Active' && b.status !== 'Active') return false;
      if (statusFilter === 'Inactive' && b.status !== 'Inactive') return false;
      if (
        q &&
        !b.accountName.toLowerCase().includes(q) &&
        !b.bankName.toLowerCase().includes(q) &&
        !b.accountNumber.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [enrichedBanks, statusFilter, searchTerm]);

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Gambaran Umum Perbankan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pantau saldo kas tunai, rekening bank, dan e-wallet secara real-time.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => void syncData()}
            disabled={isSyncing}
            className="inline-flex h-10 sm:h-9 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Refresh Saldo</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'bank-account' })}
            className="inline-flex h-10 sm:h-9 w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-[#2F80ED] px-3.5 text-xs font-medium text-white shadow-xs hover:bg-[#1D6FD8] transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>Tambah Rekening</span>
          </button>
        </div>
      </div>

      {/* Balance Summary & Trend Card */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter akun perbankan"
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="ALL">Semua Akun</option>
              {dataset.bankDetails.map((b) => (
                <option key={b.accountId || b.accountName} value={b.accountName}>
                  {b.accountName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter rentang waktu perbankan"
              value={rangeFilter}
              onChange={(e) =>
                setRangeFilter(e.target.value as '30d' | 'this-month' | 'this-quarter' | 'this-year')
              }
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="30d">30 hari yang lalu</option>
              <option value="this-month">Bulan ini</option>
              <option value="this-quarter">Kuartal ini</option>
              <option value="this-year">Tahun ini</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowChart((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
          >
            {showChart ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                Sembunyikan Bagan
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" />
                Tampilkan Bagan
              </>
            )}
          </button>
        </div>

        {/* Two side-by-side metric summaries separated by hairline divider */}
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-t border-b border-slate-100 py-4">
          <div className="pb-4 sm:pb-0 sm:pr-6 flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Kas di Tangan</p>
              <p className="text-xl font-bold tracking-tight tabular-nums text-slate-900 mt-0.5">
                {formatIDR(summaryMetrics.cashOnHand)}
              </p>
            </div>
          </div>

          <div className="pt-4 sm:pt-0 sm:pl-6 flex items-center gap-3.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-[#2F80ED] shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Saldo Bank</p>
              <p className="text-xl font-bold tracking-tight tabular-nums text-slate-900 mt-0.5">
                {formatIDR(summaryMetrics.bankBalance)}
              </p>
            </div>
          </div>
        </div>

        {showChart && (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactIDR(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  formatter={(val: unknown, name: unknown) => [
                    formatIDR(Number(val) || 0),
                    name === 'bank' ? 'Saldo Bank' : 'Kas di Tangan',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="bank"
                  name="bank"
                  stroke="#2F80ED"
                  strokeWidth={2.2}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="kas"
                  name="kas"
                  stroke="#10B981"
                  strokeWidth={2.2}
                  dot={false}
                  activeDot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Active Accounts Table */}
      <section className="rounded-lg border border-slate-200 bg-white" ref={menuContainerRef}>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <select
              aria-label="Filter status akun perbankan"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'Active' | 'All' | 'Inactive')}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="Active">Akun Aktif</option>
              <option value="All">Semua Akun</option>
              <option value="Inactive">Tidak Aktif</option>
            </select>
            <span className="text-xs text-slate-500">{filteredRows.length} rekening</span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              placeholder="Cari nama akun atau bank..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Detail Akun</th>
                <th className="py-2.5 px-4">Jenis</th>
                <th className="py-2.5 px-4 text-right">Saldo Awal</th>
                <th className="py-2.5 px-4 text-right">Saldo Buku (IDR)</th>
                <th className="py-2.5 px-5 text-right w-24">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-400">
                    Tidak ada rekening yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((bank) => (
                  <tr key={bank.accountId || bank.accountName} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-600 shrink-0">
                          {bank.accountType === 'Cash' ? (
                            <Wallet className="h-4 w-4 text-emerald-600" />
                          ) : bank.accountType === 'Credit Card' ? (
                            <CreditCard className="h-4 w-4 text-amber-600" />
                          ) : (
                            <Building2 className="h-4 w-4 text-[#2F80ED]" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openBankDetail(bank.accountName)}
                            className="font-semibold text-[#2F80ED] hover:underline text-left"
                          >
                            {bank.accountName}
                          </button>
                          <p className="text-xs text-slate-500">
                            {bank.bankName}
                            {bank.accountNumber ? ` · ${bank.accountNumber}` : ''}
                            {bank.isPrimary ? ' · Primer' : ''}
                            {bank.status === 'Inactive' ? ' · Tidak Aktif' : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {bank.accountType === 'Cash'
                        ? 'Kas'
                        : bank.accountType === 'Credit Card'
                        ? 'Kartu Kredit'
                        : 'Bank'}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatIDR(bank.openingBalance)}
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        bank.bookBalance < 0 ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {formatIDR(bank.bookBalance)}
                    </td>
                    <td className="py-3.5 px-5 text-right relative">
                      <button
                        type="button"
                        aria-label={`Aksi untuk ${bank.accountName}`}
                        onClick={() =>
                          setOpenMenuId((cur) => (cur === bank.accountName ? null : bank.accountName))
                        }
                        className="inline-flex items-center justify-center rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50"
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </button>

                      {openMenuId === bank.accountName && (
                        <div className="absolute right-5 top-12 z-30 w-48 rounded-lg border border-slate-200 bg-white py-1 text-left text-xs text-slate-700 shadow-lg">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              openBankDetail(bank.accountName);
                            }}
                            className="w-full px-3.5 py-2 hover:bg-slate-50 font-medium text-slate-900"
                          >
                            Lihat Mutasi
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setActiveModal({ type: 'expense', defaultAccount: bank.accountName });
                            }}
                            className="w-full px-3.5 py-2 hover:bg-slate-50"
                          >
                            Catat Pengeluaran
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setActiveModal({ type: 'deposit', defaultAccount: bank.accountName });
                            }}
                            className="w-full px-3.5 py-2 hover:bg-slate-50"
                          >
                            Catat Setoran
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setActiveModal({
                                type: 'transfer',
                                defaultFromAccount: bank.accountName,
                              });
                            }}
                            className="w-full px-3.5 py-2 hover:bg-slate-50"
                          >
                            Transfer Dana
                          </button>
                          <div className="my-1 border-t border-slate-100" />
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setActiveModal({ type: 'bank-account', editing: bank });
                            }}
                            className="w-full px-3.5 py-2 hover:bg-slate-50"
                          >
                            Edit Rekening
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/* ============================================================================
 * B. BANK ACCOUNT DETAIL & TRANSACTION LEDGER (Detail Rekening & Mutasi)
 * ==========================================================================*/
export function BankDetailView() {
  const {
    dataset,
    selectedBankName,
    txOrderMap,
    openBankDetail,
    openEditJournal,
    navigate,
    setActiveModal,
    saveBankDetail,
    deleteTransactionRow,
    reorderTransaction,
    requestConfirm,
  } = useFinance();

  const currentBank: BankDetail | undefined =
    dataset.bankDetails.find((b) => b.accountName === selectedBankName) ??
    dataset.bankDetails[0];

  const [activeTab, setActiveTab] = useState<'transactions' | 'summary'>('transactions');
  const [txMenuOpen, setTxMenuOpen] = useState(false);
  const [gearMenuOpen, setGearMenuOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'Setoran' | 'Pengeluaran' | 'Transfer'>('ALL');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [currentPage, setCurrentPage] = useState(1);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    type: 'row' | 'divider';
    keyOrDate: string;
    position?: 'before' | 'after';
  } | null>(null);

  const txMenuRef = useRef<HTMLDivElement>(null);
  const gearMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (txMenuRef.current && !txMenuRef.current.contains(e.target as Node)) setTxMenuOpen(false);
      if (gearMenuRef.current && !gearMenuRef.current.contains(e.target as Node)) setGearMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const accountName = currentBank?.accountName ?? '';

  const ledgerChronological = useMemo(
    () => (accountName ? getBankAccountLedger(dataset, accountName, txOrderMap) : []),
    [dataset, accountName, txOrderMap]
  );

  const bookBalance = useMemo(
    () => (accountName ? calculateBankAccountBalance(dataset, accountName) : 0),
    [dataset, accountName]
  );

  const latestReconciliation = useMemo(
    () => dataset.reconciliations.find((r) => r.accountName === accountName),
    [dataset.reconciliations, accountName]
  );

  // Filtered and sorted ledger rows
  const filteredLedger = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = ledgerChronological.filter((row) => {
      if (typeFilter === 'Setoran' && row.type !== 'Setoran') return false;
      if (typeFilter === 'Pengeluaran' && row.type !== 'Pengeluaran') return false;
      if (
        typeFilter === 'Transfer' &&
        row.type !== 'Transfer Masuk' &&
        row.type !== 'Transfer Keluar'
      ) {
        return false;
      }
      if (
        q &&
        !row.description.toLowerCase().includes(q) &&
        !row.counterpart.toLowerCase().includes(q) &&
        !row.reference.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return sortDir === 'desc' ? [...list].reverse() : list;
  }, [ledgerChronological, typeFilter, searchTerm, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredLedger.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedLedger = filteredLedger.slice((safePage - 1) * pageSize, safePage * pageSize);

  const ledgerDateSections = useMemo(
    () => groupByDateSections(pagedLedger, (row) => row.date),
    [pagedLedger]
  );

  const ledgerOrderRefs = useMemo<OrderableRowRef[]>(
    () =>
      filteredLedger.map((r) => ({
        key: r.orderKey,
        date: r.date,
        locked: r.sheetKey === 'opening',
      })),
    [filteredLedger]
  );

  const movableOrderRefs = useMemo(
    () => ledgerOrderRefs.filter((r) => !r.locked),
    [ledgerOrderRefs]
  );

  const handleEditLedgerRow = (row: LedgerEntry) => {
    if (row.sheetKey === 'expenses' && typeof row.rowIndex === 'number') {
      const found = dataset.expenses.find((e) => e.rowIndex === row.rowIndex);
      if (found) setActiveModal({ type: 'expense', editing: found });
    } else if (row.sheetKey === 'deposits' && typeof row.rowIndex === 'number') {
      const found = dataset.deposits.find((d) => d.rowIndex === row.rowIndex);
      if (found) setActiveModal({ type: 'deposit', editing: found });
    } else if (row.sheetKey === 'transfers' && typeof row.rowIndex === 'number') {
      const found = dataset.transfers.find((t) => t.rowIndex === row.rowIndex);
      if (found) setActiveModal({ type: 'transfer', editing: found });
    } else if (row.sheetKey === 'journals') {
      const journalId = row.orderKey.slice(4);
      const lines = dataset.journals.filter((j) => j.journalId === journalId);
      if (lines.length > 0) openEditJournal(lines);
    }
  };

  // Mini monthly inflow vs outflow chart for "Ringkasan Akun" tab
  const monthlySummaryChart = useMemo(() => {
    const byMonth = new Map<string, { month: string; masuk: number; keluar: number }>();
    for (const row of ledgerChronological) {
      if (row.type === 'Saldo Awal') continue;
      const key = row.date.slice(0, 7);
      const item = byMonth.get(key) ?? { month: key, masuk: 0, keluar: 0 };
      item.masuk += row.deposit;
      item.keluar += row.withdrawal;
      byMonth.set(key, item);
    }
    return Array.from(byMonth.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [ledgerChronological]);

  if (!currentBank) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
        <p className="text-sm text-slate-600">Belum ada rekening terdaftar.</p>
        <button
          type="button"
          onClick={() => navigate('banking')}
          className="mt-3 rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-medium text-white"
        >
          Kembali ke Perbankan
        </button>
      </div>
    );
  }

  const toggleActiveStatus = () => {
    const nextStatus = currentBank.status === 'Active' ? 'Inactive' : 'Active';
    void saveBankDetail({ ...currentBank, status: nextStatus });
    setGearMenuOpen(false);
  };

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => navigate('banking')}
            aria-label="Kembali ke Gambaran Umum Perbankan"
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          {/* Account Switcher Dropdown */}
          <select
            aria-label="Pilih rekening bank"
            value={currentBank.accountName}
            onChange={(e) => {
              openBankDetail(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-base font-semibold text-slate-900 focus:border-[#2F80ED] focus:outline-none"
          >
            {dataset.bankDetails.map((b) => (
              <option key={b.accountId || b.accountName} value={b.accountName}>
                {b.accountName}
              </option>
            ))}
          </select>

          <span className="text-xs text-slate-500">
            {currentBank.bankName}
            {currentBank.accountNumber ? ` · ${currentBank.accountNumber}` : ''}
          </span>
        </div>

        {/* Right Controls: Tambahkan Transaksi v, Catat Setoran, Gear Menu */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Tambahkan Transaksi Dropdown */}
          <div ref={txMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setTxMenuOpen((v) => !v)}
              aria-expanded={txMenuOpen}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#2F80ED] px-3.5 text-xs font-medium text-white shadow-xs hover:bg-[#1D6FD8] transition-colors whitespace-nowrap shrink-0"
            >
              <span>Tambahkan Transaksi</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </button>

            {txMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-60 rounded-lg border border-slate-200 bg-white py-1.5 text-xs shadow-xl z-40">
                <p className="px-3.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400">
                  UANG KELUAR
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTxMenuOpen(false);
                    setActiveModal({ type: 'expense', defaultAccount: currentBank.accountName });
                  }}
                  className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Pengeluaran
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTxMenuOpen(false);
                    setActiveModal({
                      type: 'transfer',
                      defaultFromAccount: currentBank.accountName,
                    });
                  }}
                  className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Transfer ke Rekening Lain
                </button>

                <div className="my-1.5 border-t border-slate-100" />
                <p className="px-3.5 py-1 text-[10px] font-semibold tracking-wider text-slate-400">
                  UANG MASUK
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTxMenuOpen(false);
                    setActiveModal({ type: 'deposit', defaultAccount: currentBank.accountName });
                  }}
                  className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Catat Setoran
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTxMenuOpen(false);
                    setActiveModal({
                      type: 'transfer',
                      defaultToAccount: currentBank.accountName,
                    });
                  }}
                  className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Terima Transfer / Pengembalian Piutang
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setActiveModal({ type: 'deposit', defaultAccount: currentBank.accountName })
            }
            className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            Catat Setoran
          </button>

          {/* Gear Menu */}
          <div ref={gearMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setGearMenuOpen((v) => !v)}
              aria-label="Pengaturan rekening"
              aria-expanded={gearMenuOpen}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 transition-colors shrink-0"
            >
              <Settings className="h-4 w-4" />
            </button>

            {gearMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-52 rounded-lg border border-slate-200 bg-white py-1 text-xs shadow-xl z-40">
                <button
                  type="button"
                  onClick={() => {
                    setGearMenuOpen(false);
                    setActiveModal({ type: 'bank-account', editing: currentBank });
                  }}
                  className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50"
                >
                  Edit Rekening
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGearMenuOpen(false);
                    setActiveModal({ type: 'reconcile', accountName: currentBank.accountName });
                  }}
                  className="w-full px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50"
                >
                  Rekonsiliasi Akun
                </button>
                <div className="my-1 border-t border-slate-100" />
                <button
                  type="button"
                  onClick={toggleActiveStatus}
                  className="w-full px-3.5 py-2 text-left text-red-600 hover:bg-red-50"
                >
                  {currentBank.status === 'Active'
                    ? 'Tandai sebagai Tidak Aktif'
                    : 'Aktifkan Kembali Rekening'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Book Balance Summary Strip */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">Saldo Buku Saat Ini</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              bookBalance < 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {formatIDR(bookBalance)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-600">
          <div>
            <p className="text-slate-400">Saldo Awal ({formatDateID(currentBank.openingBalanceDate)})</p>
            <p className="font-mono font-medium tabular-nums text-slate-800 mt-0.5">
              {formatIDR(currentBank.openingBalance)}
            </p>
          </div>
          <div>
            <p className="text-slate-400">Total Mutasi</p>
            <p className="font-mono font-medium tabular-nums text-slate-800 mt-0.5">
              {ledgerChronological.length} baris
            </p>
          </div>
          <div>
            <p className="text-slate-400">Rekonsiliasi Terakhir</p>
            <p className="font-medium text-slate-800 mt-0.5">
              {latestReconciliation
                ? `${formatDateID(latestReconciliation.statementDate)} (${
                    latestReconciliation.difference === 0 ? 'Cocok' : 'Selisih'
                  })`
                : 'Belum pernah'}
            </p>
          </div>
        </div>
      </section>

      {/* Tabs: Ringkasan Akun | Semua Transaksi */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex items-center gap-1 border-b border-slate-200 px-4 pt-2">
          <button
            type="button"
            onClick={() => setActiveTab('summary')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'summary'
                ? 'border-[#2F80ED] text-[#2F80ED]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Ringkasan Akun
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
              activeTab === 'transactions'
                ? 'border-[#2F80ED] text-[#2F80ED]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Semua Transaksi ({ledgerChronological.length})
          </button>
        </div>

        {activeTab === 'summary' ? (
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Arus Masuk vs Keluar — {currentBank.accountName}
                </h3>
                <p className="text-xs text-slate-500">Ringkasan bulanan seluruh setoran, pengeluaran, dan transfer</p>
              </div>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
                  Uang Masuk
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-red-500" />
                  Uang Keluar
                </span>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySummaryChart}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => formatCompactIDR(Number(v))}
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      formatIDR(Number(val) || 0),
                      name === 'masuk' ? 'Uang Masuk' : 'Uang Keluar',
                    ]}
                  />
                  <Bar dataKey="masuk" fill="#10B981" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="keluar" fill="#EF4444" radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div>
            {/* Filter & Search Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'ALL', label: 'Semua' },
                    { id: 'Setoran', label: 'Setoran' },
                    { id: 'Pengeluaran', label: 'Pengeluaran' },
                    { id: 'Transfer', label: 'Transfer' },
                  ] as const
                ).map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => {
                      setTypeFilter(btn.id);
                      setCurrentPage(1);
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                      typeFilter === btn.id
                        ? 'bg-[#2F80ED] text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  placeholder="Cari deskripsi, kategori, ref..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                />
              </div>
            </div>

            {/* Transaction Ledger Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pl-4 pr-2 w-10 whitespace-nowrap">Urutan</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        <span>Tanggal</span>
                        <ArrowDownUp className="h-3 w-3" />
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">No. Referensi</th>
                    <th className="py-2.5 px-4">Jenis & Keterangan</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Setoran</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Penarikan</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Saldo Berjalan</th>
                    <th className="py-2.5 px-3 w-20 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {pagedLedger.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-xs text-slate-400">
                        Tidak ada mutasi transaksi yang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    ledgerDateSections.map((sec) => {
                      const isDividerTarget =
                        dropIndicator?.type === 'divider' && dropIndicator.keyOrDate === sec.date;
                      const secHasMovable = sec.items.some((r) => r.sheetKey !== 'opening');
                      return (
                        <React.Fragment key={`bank-sec-${sec.date}`}>
                          {/* Garis Pemisah Tanggal */}
                          <tr
                            data-date-divider={sec.date}
                            onDragOver={(e) => {
                              if (!draggingKey || !secHasMovable) return;
                              e.preventDefault();
                              setDropIndicator({ type: 'divider', keyOrDate: sec.date });
                            }}
                            onDragLeave={() => {
                              if (isDividerTarget) setDropIndicator(null);
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              const sourceKey = draggingKey || e.dataTransfer.getData('text/plain');
                              setDraggingKey(null);
                              setDropIndicator(null);
                              if (sourceKey && secHasMovable) {
                                void reorderTransaction(
                                  ledgerOrderRefs,
                                  sourceKey,
                                  { type: 'divider', date: sec.date },
                                  sortDir
                                );
                              }
                            }}
                            className={`border-y transition-colors ${
                              isDividerTarget
                                ? 'bg-blue-50/90 border-[#2F80ED]'
                                : 'bg-slate-50/90 border-slate-200/80'
                            }`}
                          >
                            <td colSpan={9} className="py-2 px-4">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                                  <Calendar className="h-3.5 w-3.5 text-[#2F80ED] shrink-0" />
                                  <span>{formatDateDividerLabel(sec.date)}</span>
                                </span>
                                <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                                  {isDividerTarget
                                    ? `Lepas di sini untuk ubah tanggal ke ${formatDateID(sec.date)}`
                                    : `${sec.items.length} mutasi`}
                                </span>
                              </div>
                            </td>
                          </tr>

                          {sec.items.map((row) => {
                            const isMovable = row.sheetKey !== 'opening';
                            const canEdit = row.sheetKey !== 'opening';
                            const canDelete =
                              row.sheetKey !== 'opening' &&
                              row.sheetKey !== 'journals' &&
                              typeof row.rowIndex === 'number';
                            const movableIdx = movableOrderRefs.findIndex(
                              (m) => m.key === row.orderKey
                            );
                            const isFirstMovable = movableIdx <= 0;
                            const isLastMovable =
                              movableIdx === -1 || movableIdx >= movableOrderRefs.length - 1;
                            const isDragging = draggingKey === row.orderKey;
                            const isRowBefore =
                              dropIndicator?.type === 'row' &&
                              dropIndicator.keyOrDate === row.orderKey &&
                              dropIndicator.position === 'before';
                            const isRowAfter =
                              dropIndicator?.type === 'row' &&
                              dropIndicator.keyOrDate === row.orderKey &&
                              dropIndicator.position === 'after';

                            return (
                              <tr
                                key={row.id}
                                data-tx-key={row.orderKey}
                                draggable={isMovable}
                                onDragStart={(e) => {
                                  if (!isMovable) return;
                                  setDraggingKey(row.orderKey);
                                  e.dataTransfer.effectAllowed = 'move';
                                  e.dataTransfer.setData('text/plain', row.orderKey);
                                }}
                                onDragEnd={() => {
                                  setDraggingKey(null);
                                  setDropIndicator(null);
                                }}
                                onDragOver={(e) => {
                                  if (!isMovable || !draggingKey || draggingKey === row.orderKey) {
                                    return;
                                  }
                                  e.preventDefault();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  const pos =
                                    e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                                  setDropIndicator({
                                    type: 'row',
                                    keyOrDate: row.orderKey,
                                    position: pos,
                                  });
                                }}
                                onDrop={(e) => {
                                  e.preventDefault();
                                  const sourceKey =
                                    draggingKey || e.dataTransfer.getData('text/plain');
                                  const pos =
                                    dropIndicator?.type === 'row' &&
                                    dropIndicator.keyOrDate === row.orderKey
                                      ? dropIndicator.position ?? 'after'
                                      : 'after';
                                  setDraggingKey(null);
                                  setDropIndicator(null);
                                  if (isMovable && sourceKey && sourceKey !== row.orderKey) {
                                    void reorderTransaction(
                                      ledgerOrderRefs,
                                      sourceKey,
                                      { type: 'row', targetKey: row.orderKey, position: pos },
                                      sortDir
                                    );
                                  }
                                }}
                                className={`transition-colors ${
                                  isDragging ? 'opacity-45 bg-blue-50/40' : 'hover:bg-slate-50/70'
                                } ${isRowBefore ? 'border-t-2 border-t-[#2F80ED]' : ''} ${
                                  isRowAfter ? 'border-b-2 border-b-[#2F80ED]' : ''
                                }`}
                              >
                                <td className="py-3 pl-3 pr-2 whitespace-nowrap">
                                  {isMovable ? (
                                    <div className="inline-flex items-center gap-0.5 text-slate-400">
                                      <span
                                        title="Seret untuk menggeser posisi"
                                        className="cursor-grab active:cursor-grabbing rounded p-1 hover:bg-slate-100 hover:text-slate-700"
                                      >
                                        <GripVertical className="h-3.5 w-3.5" />
                                      </span>
                                      <div className="flex flex-col">
                                        <button
                                          type="button"
                                          disabled={isFirstMovable}
                                          aria-label={`Geser ${row.description} ke atas`}
                                          title="Geser ke atas"
                                          onClick={() =>
                                            void reorderTransaction(
                                              ledgerOrderRefs,
                                              row.orderKey,
                                              { type: 'step', direction: 'up' },
                                              sortDir
                                            )
                                          }
                                          className="rounded p-0.5 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 disabled:pointer-events-none"
                                        >
                                          <ChevronUp className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isLastMovable}
                                          aria-label={`Geser ${row.description} ke bawah`}
                                          title="Geser ke bawah (melewati batas tanggal mengubah tanggal)"
                                          onClick={() =>
                                            void reorderTransaction(
                                              ledgerOrderRefs,
                                              row.orderKey,
                                              { type: 'step', direction: 'down' },
                                              sortDir
                                            )
                                          }
                                          className="rounded p-0.5 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25 disabled:pointer-events-none"
                                        >
                                          <ChevronDown className="h-3 w-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-slate-300 pl-2">Tetap</span>
                                  )}
                                </td>
                                <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                                  {formatDateID(row.date)}
                                </td>
                                <td className="py-3 px-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                                  {row.reference}
                                </td>
                                <td className="py-3 px-4">
                                  <p className="font-medium text-slate-900">{row.description}</p>
                                  <p className="text-xs text-slate-500">
                                    {row.type} · {row.counterpart}
                                    {row.proofUrl && isSafeProofUrl(row.proofUrl) && (
                                      <>
                                        {' · '}
                                        <a
                                          href={row.proofUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 font-medium text-[#2F80ED] hover:underline whitespace-nowrap"
                                        >
                                          <span>Lihat Bukti</span>
                                          <ExternalLink className="h-3 w-3 shrink-0" />
                                        </a>
                                      </>
                                    )}
                                  </p>
                                </td>
                                <td className="py-3 px-3 text-xs text-slate-500 whitespace-nowrap">
                                  {row.status}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-xs font-medium tabular-nums text-emerald-600 whitespace-nowrap">
                                  {row.deposit > 0 ? formatIDR(row.deposit) : '-'}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-xs font-medium tabular-nums text-red-600 whitespace-nowrap">
                                  {row.withdrawal > 0 ? formatIDR(row.withdrawal) : '-'}
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                                  {formatIDR(row.runningBalance)}
                                </td>
                                <td className="py-3 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    {canEdit && (
                                      <button
                                        type="button"
                                        aria-label={`Edit transaksi ${row.description}`}
                                        title="Edit transaksi"
                                        onClick={() => handleEditLedgerRow(row)}
                                        className="rounded p-1.5 text-slate-400 hover:bg-blue-50 hover:text-[#2F80ED] transition-colors"
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                    {canDelete && (
                                      <button
                                        type="button"
                                        aria-label={`Hapus transaksi ${row.description}`}
                                        title="Hapus transaksi"
                                        onClick={() =>
                                          requestConfirm({
                                            title: 'Hapus Transaksi?',
                                            description: `Transaksi "${row.description}" pada ${formatDateID(
                                              row.date
                                            )} akan dihapus permanen dan saldo rekening akan dihitung ulang.`,
                                            confirmLabel: 'Hapus',
                                            destructive: true,
                                            onConfirm: async () => {
                                              await deleteTransactionRow(
                                                row.sheetKey as 'deposits' | 'expenses' | 'transfers',
                                                row.rowIndex!
                                              );
                                            },
                                          })
                                        }
                                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
              <div className="flex items-center gap-2">
                <span>Baris per halaman:</span>
                <select
                  aria-label="Jumlah baris per halaman"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value) as 25 | 50);
                    setCurrentPage(1);
                  }}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
                <span className="text-slate-400">
                  Menampilkan {filteredLedger.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
                  {Math.min(safePage * pageSize, filteredLedger.length)} dari {filteredLedger.length}
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  Sebelumnya
                </button>
                <span className="px-2 tabular-nums">
                  Hal. {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 hover:bg-slate-50 disabled:opacity-40"
                >
                  Berikutnya
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
