import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Printer,
  Search,
  SlidersHorizontal,
  Star,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type {
  ComparisonMode,
  DateRangePreset,
  ReportBasis,
  ReportFilter,
  ReportId,
} from '../types/finance';
import {
  calculateArApSummary,
  calculateBalanceSheet,
  calculateCashFlow,
  calculateProfitAndLoss,
  getDateRangeFromPreset,
  getGeneralLedgerForAccount,
  type ReportLineItem,
} from '../utils/accounting';
import { downloadCSV, formatDateID, formatDateLongID, formatIDR } from '../utils/formatters';
import { isSafeProofUrl } from '../utils/proofLink';
import { formatDateDividerLabel, groupByDateSections } from '../utils/transactionOrder';

const FAVORITES_KEY = 'fmt_favorite_reports';

interface ReportMeta {
  id: ReportId;
  name: string;
  category: 'Gambaran Umum Keuangan' | 'Perbankan & Kas' | 'Piutang & Utang';
  description: string;
}

const REPORT_CATALOG: ReportMeta[] = [
  {
    id: 'profit-loss',
    name: 'Laba-Rugi (Profit & Loss)',
    category: 'Gambaran Umum Keuangan',
    description: 'Ringkasan pendapatan, harga pokok penjualan, beban operasi, dan laba/rugi bersih.',
  },
  {
    id: 'balance-sheet',
    name: 'Neraca (Balance Sheet)',
    category: 'Gambaran Umum Keuangan',
    description: 'Posisi aset (kas, bank, tabungan, piutang), liabilitas (utang), dan ekuitas pada tanggal tertentu.',
  },
  {
    id: 'cash-flow',
    name: 'Laporan Arus Kas (Cash Flow Statement)',
    category: 'Perbankan & Kas',
    description: 'Aliran kas masuk & keluar dari aktivitas operasi, tabungan/investasi, serta utang & piutang.',
  },
  {
    id: 'ar-ap-summary',
    name: 'Ringkasan Utang & Piutang',
    category: 'Piutang & Utang',
    description: 'Daftar saldo akhir seluruh akun Piutang dan Utang per pihak beserta tautan mutasi.',
  },
  {
    id: 'general-ledger',
    name: 'Buku Besar / Rincian Transaksi Akun',
    category: 'Gambaran Umum Keuangan',
    description: 'Audit mutasi Debit, Kredit, dan saldo berjalan untuk akun apa pun di Bagan Akun.',
  },
];

const HUB_CATEGORIES = [
  'Beranda',
  'Favorit',
  'Gambaran Umum Keuangan',
  'Perbankan & Kas',
  'Piutang & Utang',
] as const;

const DATE_PRESETS: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'today', label: 'Hari ini' },
  { value: 'this-week', label: 'Minggu Ini' },
  { value: 'this-month', label: 'Bulan Ini' },
  { value: 'month-to-date', label: 'Month To Date' },
  { value: 'this-quarter', label: 'Kuartal Ini' },
  { value: 'quarter-to-date', label: 'Quarter To Date' },
  { value: 'this-year', label: 'Tahun Ini' },
  { value: 'previous-month', label: 'Bulan Sebelumnya' },
  { value: 'all-time', label: 'Semua Waktu' },
  { value: 'custom', label: 'Kustom' },
];

function loadFavorites(): ReportId[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    if (!raw) return ['profit-loss', 'balance-sheet'];
    return JSON.parse(raw) as ReportId[];
  } catch {
    return ['profit-loss', 'balance-sheet'];
  }
}

function formatDiffPct(curr: number, prev: number | undefined): string {
  if (prev === undefined) return '-';
  if (prev === 0) return curr === 0 ? '0%' : 'Baru';
  const pct = ((curr - prev) / Math.abs(prev)) * 100;
  return `${pct >= 0 ? '+' : ''}${pct.toFixed(1).replace('.', ',')}%`;
}

export function ReportsView() {
  const { dataset, activeReportId, reportFocusAccount, openReport } = useFinance();

  // Hub State
  const [selectedHubCategory, setSelectedHubCategory] = useState<(typeof HUB_CATEGORIES)[number]>('Beranda');
  const [hubSearch, setHubSearch] = useState('');
  const [favorites, setFavorites] = useState<ReportId[]>(() => loadFavorites());

  // Report Filter State
  const initialRange = getDateRangeFromPreset('this-month');
  const [appliedFilter, setAppliedFilter] = useState<ReportFilter>({
    preset: 'this-month',
    startDate: initialRange.startDate,
    endDate: initialRange.endDate,
    basis: 'Akrual',
    nonZeroOnly: true,
    collapseSubAccounts: false,
    compareWith: 'none',
    selectedAccount: reportFocusAccount || 'BSI - Pribadi',
  });

  const [draftFilter, setDraftFilter] = useState<ReportFilter>(appliedFilter);
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reportFocusAccount) {
      setAppliedFilter((prev) => ({ ...prev, selectedAccount: reportFocusAccount }));
      setDraftFilter((prev) => ({ ...prev, selectedAccount: reportFocusAccount }));
    }
  }, [reportFocusAccount]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const toggleFavorite = (id: ReportId) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id];
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      return next;
    });
  };

  // Filtered Hub Reports
  const hubReports = useMemo(() => {
    const q = hubSearch.trim().toLowerCase();
    return REPORT_CATALOG.filter((r) => {
      if (selectedHubCategory === 'Favorit' && !favorites.includes(r.id)) return false;
      if (
        selectedHubCategory !== 'Beranda' &&
        selectedHubCategory !== 'Favorit' &&
        r.category !== selectedHubCategory
      ) {
        return false;
      }
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.description.toLowerCase().includes(q) &&
        !r.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [selectedHubCategory, hubSearch, favorites]);

  // Computed Report Datasets
  const pnl = useMemo(
    () => (activeReportId === 'profit-loss' ? calculateProfitAndLoss(dataset, appliedFilter) : null),
    [dataset, activeReportId, appliedFilter]
  );

  const bs = useMemo(
    () => (activeReportId === 'balance-sheet' ? calculateBalanceSheet(dataset, appliedFilter) : null),
    [dataset, activeReportId, appliedFilter]
  );

  const cf = useMemo(
    () => (activeReportId === 'cash-flow' ? calculateCashFlow(dataset, appliedFilter) : null),
    [dataset, activeReportId, appliedFilter]
  );

  const arAp = useMemo(
    () =>
      activeReportId === 'ar-ap-summary'
        ? calculateArApSummary(dataset, appliedFilter.endDate)
        : null,
    [dataset, activeReportId, appliedFilter.endDate]
  );

  const gl = useMemo(
    () =>
      activeReportId === 'general-ledger'
        ? getGeneralLedgerForAccount(
            dataset,
            appliedFilter.selectedAccount || dataset.accounts[0]?.accountName || 'BSI - Pribadi',
            appliedFilter.startDate,
            appliedFilter.endDate,
            appliedFilter.basis
          )
        : null,
    [dataset, activeReportId, appliedFilter]
  );

  const handlePresetChange = (preset: DateRangePreset) => {
    const resolved = getDateRangeFromPreset(
      preset,
      new Date(),
      draftFilter.startDate,
      draftFilter.endDate
    );
    setDraftFilter((prev) => ({
      ...prev,
      preset,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
    }));
  };

  const applyCustomFilter = () => {
    setAppliedFilter(draftFilter);
    setCustomizeOpen(false);
  };

  const handleExportCSV = () => {
    setExportOpen(false);
    if (!activeReportId) return;

    if (activeReportId === 'profit-loss' && pnl) {
      const headers =
        appliedFilter.compareWith !== 'none'
          ? ['Kelompok / Akun', 'Periode Berjalan (IDR)', 'Periode Pembanding (IDR)', 'Selisih (IDR)']
          : ['Kelompok / Akun', 'Jumlah (IDR)'];
      const rows: Array<Array<string | number>> = [];
      const flatten = (items: ReportLineItem[], prefix = '') => {
        for (const item of items) {
          rows.push(
            appliedFilter.compareWith !== 'none'
              ? [
                  `${prefix}${item.accountName}`,
                  item.amount,
                  item.compareAmount ?? 0,
                  item.amount - (item.compareAmount ?? 0),
                ]
              : [`${prefix}${item.accountName}`, item.amount]
          );
          if (item.children?.length) flatten(item.children, `${prefix}  `);
        }
      };
      rows.push(['PENGHASILAN OPERASI', '']);
      flatten(pnl.incomeGroups);
      rows.push(['Total Penghasilan', pnl.totalIncome]);
      rows.push(['HARGA POKOK PENJUALAN', '']);
      flatten(pnl.cogsGroups);
      rows.push(['Laba Kotor', pnl.grossProfit]);
      rows.push(['BEBAN OPERASI', '']);
      flatten(pnl.expenseGroups);
      rows.push(['Total Beban Operasi', pnl.totalExpense]);
      rows.push(['LABA / RUGI BERSIH', pnl.netProfit]);
      downloadCSV(`Laba_Rugi_${pnl.startDate}_${pnl.endDate}.csv`, headers, rows);
    } else if (activeReportId === 'balance-sheet' && bs) {
      const headers = ['Kelompok / Akun', `Saldo per ${formatDateID(bs.asOfDate)} (IDR)`];
      const rows: Array<Array<string | number>> = [];
      const flatten = (items: ReportLineItem[], prefix = '') => {
        for (const item of items) {
          rows.push([`${prefix}${item.accountName}`, item.amount]);
          if (item.children?.length) flatten(item.children, `${prefix}  `);
        }
      };
      rows.push(['ASET - KAS & BANK', bs.totalCashAndBank]);
      flatten(bs.cashAndBank, '  ');
      rows.push(['ASET - TABUNGAN & PIUTANG', bs.totalSavingsAndReceivables]);
      flatten(bs.savingsAndReceivables, '  ');
      rows.push(['ASET LAINNYA', bs.totalOtherAssets]);
      flatten(bs.otherAssets, '  ');
      rows.push(['TOTAL ASET', bs.totalAssets]);
      rows.push(['LIABILITAS', bs.totalLiabilities]);
      flatten(bs.liabilities, '  ');
      rows.push(['EKUITAS', bs.totalEquity]);
      flatten(bs.equityItems, '  ');
      rows.push(['TOTAL LIABILITAS & EKUITAS', bs.totalLiabilitiesAndEquity]);
      downloadCSV(`Neraca_${bs.asOfDate}.csv`, headers, rows);
    } else if (activeReportId === 'cash-flow' && cf) {
      const headers = ['Aktivitas Arus Kas', 'Jumlah (IDR)'];
      const rows: Array<Array<string | number>> = [
        ['Saldo Kas & Bank Awal', cf.openingCash],
        ...cf.operatingLines.map((l) => [l.label, l.amount]),
        ['Arus Kas Bersih Aktivitas Operasi', cf.netOperating],
        ...cf.investingLines.map((l) => [l.label, l.amount]),
        ['Arus Kas Bersih Aktivitas Tabungan & Investasi', cf.netInvesting],
        ...cf.financingLines.map((l) => [l.label, l.amount]),
        ['Arus Kas Bersih Aktivitas Utang & Piutang', cf.netFinancing],
        ['Perubahan Kas Bersih', cf.netChange],
        ['Saldo Kas & Bank Akhir', cf.closingCash],
      ];
      downloadCSV(`Arus_Kas_${cf.startDate}_${cf.endDate}.csv`, headers, rows);
    } else if (activeReportId === 'ar-ap-summary' && arAp) {
      const headers = ['Kategori', 'Nama Akun', 'Jumlah Transaksi', 'Transaksi Terakhir', 'Saldo Akhir (IDR)'];
      const rows: Array<Array<string | number>> = [
        ...arAp.receivables.map((r) => [
          'Piutang',
          r.accountName,
          r.transactionCount,
          formatDateID(r.lastDate),
          r.balance,
        ]),
        ...arAp.payables.map((p) => [
          'Utang',
          p.accountName,
          p.transactionCount,
          formatDateID(p.lastDate),
          p.balance,
        ]),
      ];
      downloadCSV(`Ringkasan_Utang_Piutang_${appliedFilter.endDate}.csv`, headers, rows);
    } else if (activeReportId === 'general-ledger' && gl) {
      const headers = [
        'Tanggal',
        'Sumber',
        'Referensi',
        'Keterangan',
        'Akun Lawan',
        'Debit',
        'Kredit',
        'Saldo',
        'Link Bukti Pembayaran',
      ];
      const rows: Array<Array<string | number>> = gl.entries.map((e) => [
        formatDateID(e.date),
        e.source,
        e.reference,
        e.description,
        e.counterpart,
        e.debit,
        e.credit,
        e.runningBalance,
        e.proofUrl ?? '',
      ]);
      downloadCSV(
        `Buku_Besar_${(appliedFilter.selectedAccount || 'Akun').replace(/\s+/g, '_')}.csv`,
        headers,
        rows
      );
    }
  };

  /* ==========================================================================
   * A. PUSAT LAPORAN (2-Column Reports Hub)
   * ========================================================================*/
  if (!activeReportId) {
    return (
      <div className="space-y-5 max-w-[1400px] mx-auto">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Pusat Laporan</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Analisis Laba-Rugi, Neraca, Arus Kas, Piutang & Utang, hingga Buku Besar akun.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Category Sidebar */}
          <aside className="lg:col-span-3 rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
            {HUB_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedHubCategory(cat)}
                className={`w-full flex items-center justify-between rounded-md px-3 py-2 text-left text-sm font-medium transition-colors ${
                  selectedHubCategory === cat
                    ? 'bg-[#2F80ED] text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{cat}</span>
                {cat === 'Favorit' && (
                  <span
                    className={`text-xs font-mono ${
                      selectedHubCategory === cat ? 'text-blue-100' : 'text-slate-400'
                    }`}
                  >
                    {favorites.length}
                  </span>
                )}
              </button>
            ))}
          </aside>

          {/* Right Panel: Search + Report List Table */}
          <section className="lg:col-span-9 rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">{selectedHubCategory}</h2>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="search"
                  placeholder="Cari laporan..."
                  value={hubSearch}
                  onChange={(e) => setHubSearch(e.target.value)}
                  className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-4 w-10"></th>
                    <th className="py-2.5 px-3">Nama Laporan</th>
                    <th className="py-2.5 px-5">Kategori</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {hubReports.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-10 text-center text-xs text-slate-400">
                        Tidak ada laporan yang cocok.
                      </td>
                    </tr>
                  ) : (
                    hubReports.map((report) => {
                      const isFav = favorites.includes(report.id);
                      return (
                        <tr key={report.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-4">
                            <button
                              type="button"
                              onClick={() => toggleFavorite(report.id)}
                              aria-label={`${isFav ? 'Hapus dari' : 'Tambahkan ke'} favorit: ${report.name}`}
                              className="rounded p-1 hover:bg-slate-100"
                            >
                              <Star
                                className={`h-4 w-4 ${
                                  isFav
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300 hover:text-amber-400'
                                }`}
                              />
                            </button>
                          </td>
                          <td className="py-3.5 px-3">
                            <button
                              type="button"
                              onClick={() => openReport(report.id)}
                              className="text-left group"
                            >
                              <p className="font-semibold text-[#2F80ED] group-hover:underline">
                                {report.name}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">{report.description}</p>
                            </button>
                          </td>
                          <td className="py-3.5 px-5 text-xs text-slate-500 whitespace-nowrap">
                            {report.category}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    );
  }

  /* ==========================================================================
   * B. INDIVIDUAL REPORT PAGE + TOOLBAR & CUSTOMIZATION PANEL
   * ========================================================================*/
  const currentMeta = REPORT_CATALOG.find((r) => r.id === activeReportId)!;
  const hasCompare =
    appliedFilter.compareWith !== 'none' &&
    (activeReportId === 'profit-loss' ||
      activeReportId === 'balance-sheet' ||
      activeReportId === 'cash-flow');

  const renderHierarchicalRows = (
    items: ReportLineItem[],
    depth = 0,
    invertDiffColor = false
  ): React.ReactNode => {
    return items.map((item) => {
      const hasChildren = Boolean(item.children && item.children.length > 0);
      const diff =
        hasCompare && item.compareAmount !== undefined ? item.amount - item.compareAmount : 0;
      const isFavorable = invertDiffColor ? diff < 0 : diff > 0;
      const isUnfavorable = invertDiffColor ? diff > 0 : diff < 0;

      return (
        <React.Fragment key={`${item.accountName}-${depth}`}>
          <tr className="hover:bg-slate-50/70 transition-colors border-b border-slate-100">
            <td
              className={`py-2.5 pr-4 ${
                depth === 0 && hasChildren ? 'font-semibold text-slate-900' : 'text-slate-700'
              }`}
              style={{ paddingLeft: `${16 + depth * 22}px` }}
            >
              <button
                type="button"
                onClick={() => openReport('general-ledger', item.accountName)}
                className="text-left hover:text-[#2F80ED] hover:underline"
              >
                {item.accountCode && (
                  <span className="font-mono text-xs text-slate-400 mr-2">{item.accountCode}</span>
                )}
                {item.accountName}
              </button>
            </td>
            <td className="py-2.5 px-4 text-right font-mono text-sm tabular-nums text-slate-900 whitespace-nowrap">
              {formatIDR(item.amount)}
            </td>
            {hasCompare && (
              <>
                <td className="py-2.5 px-4 text-right font-mono text-sm tabular-nums text-slate-600 whitespace-nowrap">
                  {formatIDR(item.compareAmount ?? 0)}
                </td>
                <td
                  className={`py-2.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                    isFavorable
                      ? 'text-emerald-600'
                      : isUnfavorable
                      ? 'text-red-600'
                      : 'text-slate-500'
                  }`}
                >
                  {formatIDR(diff)} ({formatDiffPct(item.amount, item.compareAmount)})
                </td>
              </>
            )}
          </tr>
          {hasChildren && renderHierarchicalRows(item.children!, depth + 1, invertDiffColor)}
        </React.Fragment>
      );
    });
  };

  return (
    <div className="space-y-4 max-w-[1200px] mx-auto">
      {/* Report Toolbar (hidden in print) */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => openReport(null)}
            aria-label="Kembali ke Pusat Laporan"
            className="rounded-md border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-lg font-semibold text-slate-900">{currentMeta.name}</h1>
            <p className="text-xs text-slate-500">
              Dasar: {appliedFilter.basis} · Periode: {formatDateID(appliedFilter.startDate)} –{' '}
              {formatDateID(appliedFilter.endDate)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Ciutkan Sub-Akun Toggle */}
          {(activeReportId === 'profit-loss' || activeReportId === 'balance-sheet') && (
            <label className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={appliedFilter.collapseSubAccounts}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setAppliedFilter((p) => ({ ...p, collapseSubAccounts: checked }));
                  setDraftFilter((p) => ({ ...p, collapseSubAccounts: checked }));
                }}
                className="h-3.5 w-3.5 rounded border-slate-300 text-[#2F80ED]"
              />
              <span>Ciutkan Sub-Akun</span>
            </label>
          )}

          {/* Bandingkan dengan */}
          {(activeReportId === 'profit-loss' ||
            activeReportId === 'balance-sheet' ||
            activeReportId === 'cash-flow') && (
            <select
              aria-label="Bandingkan dengan"
              value={appliedFilter.compareWith}
              onChange={(e) => {
                const mode = e.target.value as ComparisonMode;
                setAppliedFilter((p) => ({ ...p, compareWith: mode }));
                setDraftFilter((p) => ({ ...p, compareWith: mode }));
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="none">Bandingkan: Tidak ada</option>
              <option value="previous-period">Bandingkan: Periode Sebelumnya</option>
              <option value="previous-year">Bandingkan: Tahun Sebelumnya</option>
            </select>
          )}

          {/* Account Picker for General Ledger */}
          {activeReportId === 'general-ledger' && (
            <select
              aria-label="Pilih akun Buku Besar"
              value={appliedFilter.selectedAccount || ''}
              onChange={(e) => {
                const val = e.target.value;
                setAppliedFilter((p) => ({ ...p, selectedAccount: val }));
                setDraftFilter((p) => ({ ...p, selectedAccount: val }));
              }}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:border-[#2F80ED] focus:outline-none max-w-[220px]"
            >
              {dataset.accounts.map((a) => (
                <option key={a.accountId || a.accountName} value={a.accountName}>
                  {a.accountCode ? `[${a.accountCode}] ` : ''}
                  {a.accountName}
                </option>
              ))}
            </select>
          )}

          {/* Kustomisasikan Laporan */}
          <button
            type="button"
            onClick={() => {
              setDraftFilter(appliedFilter);
              setCustomizeOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Kustomisasikan Laporan
          </button>

          {/* Ekspor Dropdown */}
          <div ref={exportRef} className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2F80ED] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#1D6FD8] whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
            {exportOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-44 rounded-lg border border-slate-200 bg-white py-1 text-xs shadow-xl z-40">
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    window.print();
                  }}
                  className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5 text-slate-500" />
                  PDF / Cetak
                </button>
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="w-full flex items-center gap-2 px-3.5 py-2 text-left text-slate-700 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                  CSV / Excel
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Kustomisasikan Laporan Panel */}
      {customizeOpen && (
        <section className="no-print rounded-lg border border-blue-200 bg-white p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="min-w-0">
              <label htmlFor="rep-preset" className="block text-xs font-medium text-slate-700 mb-1">
                Rentang Tanggal
              </label>
              <select
                id="rep-preset"
                value={draftFilter.preset}
                onChange={(e) => handlePresetChange(e.target.value as DateRangePreset)}
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
              >
                {DATE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="rep-start" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Mulai
              </label>
              <input
                id="rep-start"
                type="date"
                value={draftFilter.startDate}
                onChange={(e) =>
                  setDraftFilter((p) => ({ ...p, preset: 'custom', startDate: e.target.value }))
                }
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="rep-end" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Akhir
              </label>
              <input
                id="rep-end"
                type="date"
                value={draftFilter.endDate}
                onChange={(e) =>
                  setDraftFilter((p) => ({ ...p, preset: 'custom', endDate: e.target.value }))
                }
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="rep-basis" className="block text-xs font-medium text-slate-700 mb-1">
                Dasar Laporan
              </label>
              <select
                id="rep-basis"
                value={draftFilter.basis}
                onChange={(e) => setDraftFilter((p) => ({ ...p, basis: e.target.value as ReportBasis }))}
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
              >
                <option value="Akrual">Akrual</option>
                <option value="Kas">Kas</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="zeroFilter"
                  checked={draftFilter.nonZeroOnly}
                  onChange={() => setDraftFilter((p) => ({ ...p, nonZeroOnly: true }))}
                />
                <span>Akun tanpa Saldo Nol</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="zeroFilter"
                  checked={!draftFilter.nonZeroOnly}
                  onChange={() => setDraftFilter((p) => ({ ...p, nonZeroOnly: false }))}
                />
                <span>Semua Akun</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={applyCustomFilter}
                className="rounded-md bg-[#2F80ED] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1D6FD8]"
              >
                Proses Laporan
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Printable Report Sheet */}
      <article className="print-container rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
        {/* Report Document Header */}
        <div className="text-center border-b border-slate-200 pb-5 mb-6">
          <p className="text-xs font-semibold text-slate-500">Financial Manager Tools</p>
          <h2 className="text-xl font-bold text-slate-900 mt-1">{currentMeta.name}</h2>
          <p className="text-xs text-slate-500 mt-1">
            {activeReportId === 'balance-sheet' || activeReportId === 'ar-ap-summary'
              ? `Per Tanggal ${formatDateLongID(appliedFilter.endDate)}`
              : `Periode ${formatDateLongID(appliedFilter.startDate)} s/d ${formatDateLongID(
                  appliedFilter.endDate
                )}`}{' '}
            · Dasar {appliedFilter.basis} · Mata Uang: IDR
          </p>
        </div>

        {/* 1. LABA-RUGI (PROFIT & LOSS) */}
        {activeReportId === 'profit-loss' && pnl && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b-2 border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Akun</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Total (IDR)</th>
                  {hasCompare && (
                    <>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">
                        Pembanding ({formatDateID(pnl.compareStartDate || '')}–
                        {formatDateID(pnl.compareEndDate || '')})
                      </th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Selisih</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    Penghasilan Operasi
                  </td>
                </tr>
                {pnl.incomeGroups.length === 0 ? (
                  <tr>
                    <td colSpan={hasCompare ? 4 : 2} className="py-3 px-6 text-xs text-slate-400">
                      Tidak ada pendapatan pada periode ini.
                    </td>
                  </tr>
                ) : (
                  renderHierarchicalRows(pnl.incomeGroups)
                )}
                <tr className="border-b-2 border-slate-200 font-semibold text-slate-900 bg-slate-50/40">
                  <td className="py-2.5 px-4">Total Penghasilan Operasi</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700">
                    {formatIDR(pnl.totalIncome)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(pnl.compareTotalIncome ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(pnl.totalIncome - (pnl.compareTotalIncome ?? 0))} (
                        {formatDiffPct(pnl.totalIncome, pnl.compareTotalIncome)})
                      </td>
                    </>
                  )}
                </tr>

                {/* COGS */}
                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    Harga Pokok Penjualan (HPP)
                  </td>
                </tr>
                {pnl.cogsGroups.length === 0 ? (
                  <tr>
                    <td colSpan={hasCompare ? 4 : 2} className="py-3 px-6 text-xs text-slate-400">
                      Rp 0 pada periode ini.
                    </td>
                  </tr>
                ) : (
                  renderHierarchicalRows(pnl.cogsGroups, 0, true)
                )}
                <tr className="border-b border-slate-300 font-semibold text-slate-900">
                  <td className="py-2.5 px-4">Laba Kotor</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatIDR(pnl.grossProfit)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(pnl.compareGrossProfit ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(pnl.grossProfit - (pnl.compareGrossProfit ?? 0))} (
                        {formatDiffPct(pnl.grossProfit, pnl.compareGrossProfit)})
                      </td>
                    </>
                  )}
                </tr>

                {/* Operating Expenses */}
                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    Beban Operasi
                  </td>
                </tr>
                {pnl.expenseGroups.length === 0 ? (
                  <tr>
                    <td colSpan={hasCompare ? 4 : 2} className="py-3 px-6 text-xs text-slate-400">
                      Tidak ada beban operasi pada periode ini.
                    </td>
                  </tr>
                ) : (
                  renderHierarchicalRows(pnl.expenseGroups, 0, true)
                )}
                <tr className="border-b-2 border-slate-300 font-semibold text-slate-900">
                  <td className="py-2.5 px-4">Total Beban Operasi</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600">
                    {formatIDR(pnl.totalExpense)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(pnl.compareTotalExpense ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(pnl.totalExpense - (pnl.compareTotalExpense ?? 0))} (
                        {formatDiffPct(pnl.totalExpense, pnl.compareTotalExpense)})
                      </td>
                    </>
                  )}
                </tr>

                {/* Net Profit */}
                <tr className="bg-blue-50/60 font-bold text-slate-900">
                  <td className="py-3.5 px-4 text-base">Laba / Rugi Bersih</td>
                  <td
                    className={`py-3.5 px-4 text-right font-mono text-base tabular-nums ${
                      pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {formatIDR(pnl.netProfit)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-3.5 px-4 text-right font-mono text-sm tabular-nums">
                        {formatIDR(pnl.compareNetProfit ?? 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(pnl.netProfit - (pnl.compareNetProfit ?? 0))} (
                        {formatDiffPct(pnl.netProfit, pnl.compareNetProfit)})
                      </td>
                    </>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* 2. NERACA (BALANCE SHEET) */}
        {activeReportId === 'balance-sheet' && bs && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b-2 border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Akun</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">
                    Per {formatDateID(bs.asOfDate)}
                  </th>
                  {hasCompare && (
                    <>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">
                        Per {formatDateID(bs.compareAsOfDate || '')}
                      </th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Selisih</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    ASET — Kas & Bank
                  </td>
                </tr>
                {renderHierarchicalRows(bs.cashAndBank)}

                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    ASET — Tabungan & Piutang
                  </td>
                </tr>
                {renderHierarchicalRows(bs.savingsAndReceivables)}

                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    ASET — Aset Lancar Lainnya & Aset Tetap
                  </td>
                </tr>
                {renderHierarchicalRows(bs.otherAssets)}

                <tr className="border-y-2 border-slate-300 bg-blue-50/50 font-bold text-slate-900">
                  <td className="py-3 px-4">TOTAL ASET</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatIDR(bs.totalAssets)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatIDR(bs.compareTotalAssets ?? 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(bs.totalAssets - (bs.compareTotalAssets ?? 0))}
                      </td>
                    </>
                  )}
                </tr>

                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    LIABILITAS (UTANG)
                  </td>
                </tr>
                {renderHierarchicalRows(bs.liabilities, 0, true)}
                <tr className="border-b border-slate-200 font-semibold text-slate-900">
                  <td className="py-2.5 px-4">Total Liabilitas</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-red-600">
                    {formatIDR(bs.totalLiabilities)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(bs.compareTotalLiabilities ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(bs.totalLiabilities - (bs.compareTotalLiabilities ?? 0))}
                      </td>
                    </>
                  )}
                </tr>

                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    EKUITAS
                  </td>
                </tr>
                {renderHierarchicalRows(bs.equityItems)}
                <tr className="border-b border-slate-200 font-semibold text-slate-900">
                  <td className="py-2.5 px-4">Total Ekuitas</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatIDR(bs.totalEquity)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(bs.compareTotalEquity ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(bs.totalEquity - (bs.compareTotalEquity ?? 0))}
                      </td>
                    </>
                  )}
                </tr>

                <tr className="border-y-2 border-slate-300 bg-blue-50/50 font-bold text-slate-900">
                  <td className="py-3 px-4">TOTAL LIABILITAS & EKUITAS</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatIDR(bs.totalLiabilitiesAndEquity)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatIDR(bs.compareTotalLiabilitiesAndEquity ?? 0)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(
                          bs.totalLiabilitiesAndEquity - (bs.compareTotalLiabilitiesAndEquity ?? 0)
                        )}
                      </td>
                    </>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* 3. LAPORAN ARUS KAS (CASH FLOW) */}
        {activeReportId === 'cash-flow' && cf && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b-2 border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Aktivitas Arus Kas</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Total (IDR)</th>
                  {hasCompare && (
                    <>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Pembanding</th>
                      <th className="py-2.5 px-4 text-right whitespace-nowrap">Selisih</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200 font-semibold bg-slate-50/60">
                  <td className="py-2.5 px-4">Saldo Kas & Bank Awal Periode</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatIDR(cf.openingCash)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(cf.compareOpeningCash ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(cf.openingCash - (cf.compareOpeningCash ?? 0))}
                      </td>
                    </>
                  )}
                </tr>

                {/* Operating */}
                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    Arus Kas dari Aktivitas Operasi
                  </td>
                </tr>
                {cf.operatingLines.map((line) => (
                  <tr key={line.label} className="border-b border-slate-100">
                    <td className="py-2.5 pl-8 pr-4 text-slate-700">{line.label}</td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                        line.amount < 0 ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {formatIDR(line.amount)}
                    </td>
                    {hasCompare && (
                      <>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {formatIDR(line.compareAmount ?? 0)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                          {formatIDR(line.amount - (line.compareAmount ?? 0))}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                <tr className="border-b border-slate-200 font-semibold">
                  <td className="py-2.5 px-4">Arus Kas Bersih dari Aktivitas Operasi</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatIDR(cf.netOperating)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(cf.compareNetOperating ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(cf.netOperating - (cf.compareNetOperating ?? 0))}
                      </td>
                    </>
                  )}
                </tr>

                {/* Investing */}
                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    Arus Kas dari Aktivitas Tabungan & Investasi
                  </td>
                </tr>
                {cf.investingLines.map((line) => (
                  <tr key={line.label} className="border-b border-slate-100">
                    <td className="py-2.5 pl-8 pr-4 text-slate-700">{line.label}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatIDR(line.amount)}
                    </td>
                    {hasCompare && (
                      <>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {formatIDR(line.compareAmount ?? 0)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                          {formatIDR(line.amount - (line.compareAmount ?? 0))}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                <tr className="border-b border-slate-200 font-semibold">
                  <td className="py-2.5 px-4">Arus Kas Bersih dari Tabungan & Investasi</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatIDR(cf.netInvesting)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(cf.compareNetInvesting ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(cf.netInvesting - (cf.compareNetInvesting ?? 0))}
                      </td>
                    </>
                  )}
                </tr>

                {/* Financing / Receivables & Payables */}
                <tr className="bg-slate-50">
                  <td colSpan={hasCompare ? 4 : 2} className="py-2 px-4 text-xs font-semibold text-slate-700">
                    Arus Kas dari Aktivitas Utang & Piutang
                  </td>
                </tr>
                {cf.financingLines.map((line) => (
                  <tr key={line.label} className="border-b border-slate-100">
                    <td className="py-2.5 pl-8 pr-4 text-slate-700">{line.label}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {formatIDR(line.amount)}
                    </td>
                    {hasCompare && (
                      <>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-600">
                          {formatIDR(line.compareAmount ?? 0)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                          {formatIDR(line.amount - (line.compareAmount ?? 0))}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
                <tr className="border-b border-slate-200 font-semibold">
                  <td className="py-2.5 px-4">Arus Kas Bersih dari Utang & Piutang</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {formatIDR(cf.netFinancing)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(cf.compareNetFinancing ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(cf.netFinancing - (cf.compareNetFinancing ?? 0))}
                      </td>
                    </>
                  )}
                </tr>

                {/* Net Change & Closing Cash */}
                <tr className="border-b border-slate-200 font-semibold">
                  <td className="py-2.5 px-4">Perubahan Kas Bersih</td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                      cf.netChange >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {formatIDR(cf.netChange)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(cf.compareNetChange ?? 0)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(cf.netChange - (cf.compareNetChange ?? 0))}
                      </td>
                    </>
                  )}
                </tr>
                <tr className="bg-blue-50/60 font-bold text-slate-900">
                  <td className="py-3.5 px-4 text-base">Saldo Kas & Bank Akhir Periode</td>
                  <td className="py-3.5 px-4 text-right font-mono text-base tabular-nums">
                    {formatIDR(cf.closingCash)}
                  </td>
                  {hasCompare && (
                    <>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        {formatIDR(cf.compareClosingCash ?? 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums">
                        {formatIDR(cf.closingCash - (cf.compareClosingCash ?? 0))}
                      </td>
                    </>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        )}

        {/* 4. RINGKASAN UTANG & PIUTANG */}
        {activeReportId === 'ar-ap-summary' && arAp && (
          <div className="space-y-8">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Daftar Piutang (Receivables)</h3>
                <span className="font-mono text-sm font-bold tabular-nums text-[#2F80ED]">
                  Total: {formatIDR(arAp.totalReceivables)}
                </span>
              </div>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Akun Piutang</th>
                      <th className="py-2.5 px-4 text-right">Jumlah Transaksi</th>
                      <th className="py-2.5 px-4">Transaksi Terakhir</th>
                      <th className="py-2.5 px-4 text-right">Saldo Akhir (IDR)</th>
                      <th className="py-2.5 px-4 text-right no-print">Mutasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {arAp.receivables.map((item) => (
                      <tr key={item.accountName} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">{item.accountName}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                          {item.transactionCount}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-500">
                          {formatDateID(item.lastDate)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {formatIDR(item.balance)}
                        </td>
                        <td className="py-2.5 px-4 text-right no-print">
                          <button
                            type="button"
                            onClick={() => openReport('general-ledger', item.accountName)}
                            className="text-xs font-medium text-[#2F80ED] hover:underline"
                          >
                            Lihat Rincian
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Daftar Utang (Payables)</h3>
                <span className="font-mono text-sm font-bold tabular-nums text-red-600">
                  Total: {formatIDR(arAp.totalPayables)}
                </span>
              </div>
              <div className="overflow-x-auto rounded border border-slate-200">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                      <th className="py-2.5 px-4">Akun Utang</th>
                      <th className="py-2.5 px-4 text-right">Jumlah Transaksi</th>
                      <th className="py-2.5 px-4">Transaksi Terakhir</th>
                      <th className="py-2.5 px-4 text-right">Saldo Akhir (IDR)</th>
                      <th className="py-2.5 px-4 text-right no-print">Mutasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {arAp.payables.map((item) => (
                      <tr key={item.accountName} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-medium text-slate-900">{item.accountName}</td>
                        <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-600">
                          {item.transactionCount}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-500">
                          {formatDateID(item.lastDate)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-red-600">
                          {formatIDR(item.balance)}
                        </td>
                        <td className="py-2.5 px-4 text-right no-print">
                          <button
                            type="button"
                            onClick={() => openReport('general-ledger', item.accountName)}
                            className="text-xs font-medium text-[#2F80ED] hover:underline"
                          >
                            Lihat Rincian
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* 5. BUKU BESAR / RINCIAN TRANSAKSI AKUN */}
        {activeReportId === 'general-ledger' && gl && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <div>
                <span className="text-slate-500">Akun Dipilih: </span>
                <span className="font-semibold text-slate-900">{appliedFilter.selectedAccount}</span>
              </div>
              <div className="flex flex-wrap gap-5 font-mono tabular-nums">
                <span>
                  Saldo Awal: <strong className="text-slate-900">{formatIDR(gl.openingBalance)}</strong>
                </span>
                <span>
                  Total Debit: <strong className="text-emerald-700">{formatIDR(gl.totalDebit)}</strong>
                </span>
                <span>
                  Total Kredit: <strong className="text-red-600">{formatIDR(gl.totalCredit)}</strong>
                </span>
                <span>
                  Saldo Akhir: <strong className="text-[#2F80ED]">{formatIDR(gl.closingBalance)}</strong>
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b-2 border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-2.5 px-3">Tanggal</th>
                    <th className="py-2.5 px-3">Sumber</th>
                    <th className="py-2.5 px-3">Referensi</th>
                    <th className="py-2.5 px-3">Keterangan & Akun Lawan</th>
                    <th className="py-2.5 px-3 text-right">Debit (IDR)</th>
                    <th className="py-2.5 px-3 text-right">Kredit (IDR)</th>
                    <th className="py-2.5 px-3 text-right">Saldo (IDR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gl.entries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                        Tidak ada mutasi transaksi untuk akun ini pada rentang tanggal terpilih.
                      </td>
                    </tr>
                  ) : (
                    groupByDateSections(gl.entries, (e) => e.date).map((sec) => (
                      <React.Fragment key={`gl-sec-${sec.date}`}>
                        <tr data-date-divider={sec.date} className="border-y border-slate-200/80 bg-slate-50/90">
                          <td colSpan={7} className="py-2 px-3">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                                <Calendar className="h-3.5 w-3.5 text-[#2F80ED] shrink-0" />
                                <span>{formatDateDividerLabel(sec.date)}</span>
                              </span>
                              <span className="text-[11px] font-medium text-slate-400 tabular-nums">
                                {sec.items.length} mutasi
                              </span>
                            </div>
                          </td>
                        </tr>
                        {sec.items.map((entry) => (
                          <tr key={entry.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                              {formatDateID(entry.date)}
                            </td>
                            <td className="py-2.5 px-3 text-xs text-slate-600 whitespace-nowrap">
                              {entry.source}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                              {entry.reference}
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-medium text-slate-900">{entry.description}</p>
                              <p className="text-xs text-slate-500">
                                Akun lawan: {entry.counterpart}
                                {entry.proofUrl && isSafeProofUrl(entry.proofUrl) && (
                                  <>
                                    {' · '}
                                    <a
                                      href={entry.proofUrl}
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
                            <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-emerald-700 whitespace-nowrap">
                              {entry.debit > 0 ? formatIDR(entry.debit) : '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-xs tabular-nums text-red-600 whitespace-nowrap">
                              {entry.credit > 0 ? formatIDR(entry.credit) : '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                              {formatIDR(entry.runningBalance)}
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </article>
    </div>
  );
}
