import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Calendar,
  ChevronRight,
  Eye,
  EyeOff,
  MessageSquareText,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import {
  getDashboardMetrics,
  type DashboardPeriodPreset,
} from '../utils/accounting';
import {
  isAllKpiHidden,
  loadKpiPrivacyState,
  saveKpiPrivacyState,
  toggleAllKpiPrivacy,
  toggleSingleKpiPrivacy,
  type KpiCardKey,
  type KpiPrivacyMap,
} from '../utils/dashboardPrivacy';
import { formatCompactIDR, formatDateID, formatIDR, toISODate } from '../utils/formatters';

const DONUT_COLORS = ['#2F80ED', '#10B981', '#F59E0B', '#6366F1', '#EF4444', '#64748B'];

const PERIOD_OPTIONS: Array<{ id: DashboardPeriodPreset; label: string }> = [
  { id: '1d', label: '1 Hari' },
  { id: '1w', label: '1 Minggu' },
  { id: '1m', label: '1 Bulan' },
  { id: '3m', label: '3 Bulan' },
  { id: '1y', label: '1 Tahun' },
  { id: 'custom', label: 'Kustom' },
];

function DeltaLabel({
  pct,
  comparisonLabel,
  invertColor = false,
  hidden = false,
}: {
  pct: number | null;
  comparisonLabel: string;
  invertColor?: boolean;
  hidden?: boolean;
}) {
  if (hidden) {
    return (
      <span className="inline-flex h-5 items-center text-xs font-medium tabular-nums text-slate-400">
        •••% {comparisonLabel}
      </span>
    );
  }
  if (pct === null) {
    return (
      <span className="inline-flex h-5 items-center text-xs text-slate-400">
        Belum ada data periode sebelumnya
      </span>
    );
  }
  const rounded = Math.abs(pct).toFixed(1).replace('.', ',');
  const isUp = pct >= 0;
  const isGood = invertColor ? !isUp : isUp;

  return (
    <span
      className={`inline-flex h-5 items-center gap-1 text-xs font-medium tabular-nums ${
        pct === 0 ? 'text-slate-500' : isGood ? 'text-emerald-600' : 'text-red-600'
      }`}
    >
      {isUp ? (
        <TrendingUp className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <TrendingDown className="h-3.5 w-3.5 shrink-0" />
      )}
      <span>
        {isUp ? '+' : '-'}
        {rounded}% {comparisonLabel}
      </span>
    </span>
  );
}

function CardEyeButton({
  cardLabel,
  hidden,
  onToggle,
}: {
  cardLabel: string;
  hidden: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={hidden ? `Tampilkan nominal ${cardLabel}` : `Sembunyikan nominal ${cardLabel}`}
      aria-pressed={hidden}
      title={hidden ? `Tampilkan ${cardLabel}` : `Sembunyikan ${cardLabel}`}
      className="inline-flex h-7 w-7 -mr-1.5 -mt-1 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F80ED]/40 transition-colors"
    >
      {hidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
    </button>
  );
}

export function DashboardView() {
  const { dataset, setActiveModal, setAiChatOpen, navigate, openBankDetail, openReport } = useFinance();

  // Privacy state persisted in localStorage
  const [kpiPrivacy, setKpiPrivacy] = useState<KpiPrivacyMap>(() => loadKpiPrivacyState());

  useEffect(() => {
    saveKpiPrivacyState(kpiPrivacy);
  }, [kpiPrivacy]);

  const allHidden = isAllKpiHidden(kpiPrivacy);

  const handleToggleAllPrivacy = () => {
    setKpiPrivacy((prev) => toggleAllKpiPrivacy(prev));
  };

  const handleToggleCardPrivacy = (key: KpiCardKey) => {
    setKpiPrivacy((prev) => toggleSingleKpiPrivacy(prev, key));
  };

  // Date range filter state (default: 1 Bulan / 30 hari terakhir)
  const [periodPreset, setPeriodPreset] = useState<DashboardPeriodPreset>('1m');
  const [customStart, setCustomStart] = useState<string>(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    return toISODate(start);
  });
  const [customEnd, setCustomEnd] = useState<string>(() => toISODate(new Date()));

  const metrics = useMemo(
    () =>
      getDashboardMetrics(dataset, new Date(), {
        preset: periodPreset,
        customStart,
        customEnd,
      }),
    [dataset, periodPreset, customStart, customEnd]
  );

  const totalDonut = useMemo(
    () => metrics.expenseComposition.reduce((s, item) => s + item.value, 0),
    [metrics.expenseComposition]
  );

  const topReceivables = metrics.arAp.receivables.filter((r) => r.balance !== 0).slice(0, 5);
  const topPayables = metrics.arAp.payables.filter((p) => p.balance !== 0).slice(0, 5);

  const periodRangeDisplay =
    metrics.period.startDate === metrics.period.endDate
      ? formatDateID(metrics.period.endDate)
      : `${formatDateID(metrics.period.startDate)} – ${formatDateID(metrics.period.endDate)}`;

  const granularityLabel =
    metrics.period.granularity === 'day'
      ? 'harian'
      : metrics.period.granularity === 'week'
      ? 'mingguan'
      : 'bulanan';

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto">
      {/* Header Row 1: Title + Quick Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Dasbor Keuangan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Periode <span className="font-medium text-slate-700 tabular-nums">{periodRangeDisplay}</span>
            <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
            Ringkasan kas, arus kas, piutang, dan utang aktif Ucup.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:flex xl:items-center gap-2 w-full xl:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setAiChatOpen(true)}
            className="inline-flex h-10 sm:h-9 w-full xl:w-auto items-center justify-center gap-1.5 rounded-lg bg-[#2F80ED] px-3.5 text-xs font-medium text-white shadow-xs hover:bg-[#1D6FD8] transition-colors whitespace-nowrap shrink-0"
          >
            <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
            <span>Catat via AI</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'expense' })}
            className="inline-flex h-10 sm:h-9 w-full xl:w-auto items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-400/80 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-red-500 shrink-0" />
            <span>Pengeluaran</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'deposit' })}
            className="inline-flex h-10 sm:h-9 w-full xl:w-auto items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-400/80 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>Setoran</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveModal({ type: 'transfer' })}
            className="inline-flex h-10 sm:h-9 w-full xl:w-auto items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:border-slate-400/80 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="h-3.5 w-3.5 text-[#2F80ED] shrink-0" />
            <span>Transfer Dana</span>
          </button>
        </div>
      </div>

      {/* Header Row 2: Period Filter Bar + Global Privacy Mode Toggle */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
          {/* Segmented Date Range Control */}
          <div
            role="group"
            aria-label="Filter rentang waktu dasbor"
            className="grid grid-cols-3 sm:inline-flex sm:items-center gap-1 rounded-lg border border-slate-200 bg-slate-100/90 p-1 w-full sm:w-auto"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = periodPreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPeriodPreset(opt.id)}
                  aria-pressed={active}
                  className={`inline-flex h-8 sm:h-7 items-center justify-center gap-1 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
                  }`}
                >
                  {opt.id === 'custom' && <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-500" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Global Privacy Toggle */}
          <button
            type="button"
            onClick={handleToggleAllPrivacy}
            aria-pressed={allHidden}
            className={`inline-flex h-9 w-full md:w-auto items-center justify-center gap-1.5 rounded-lg border px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              allHidden
                ? 'border-[#2F80ED]/40 bg-sky-50 text-[#1D6FD8] hover:bg-sky-100/80'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-400/80'
            }`}
          >
            {allHidden ? (
              <>
                <Eye className="h-3.5 w-3.5 shrink-0" />
                <span>Tampilkan Nominal</span>
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5 shrink-0" />
                <span>Sembunyikan Nominal</span>
              </>
            )}
          </button>
        </div>

        {/* Custom Date Range Picker Panel (Safari iPad safe: min-w-0 + w-full) */}
        {periodPreset === 'custom' && (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,220px)_minmax(0,220px)_1fr] gap-4 items-end">
              <div className="min-w-0">
                <label
                  htmlFor="dashboard-custom-start"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Tanggal Mulai
                </label>
                <input
                  id="dashboard-custom-start"
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border block h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="dashboard-custom-end"
                  className="block text-xs font-medium text-slate-600 mb-1.5"
                >
                  Tanggal Akhir
                </label>
                <input
                  id="dashboard-custom-end"
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="w-full min-w-0 max-w-full box-border block h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                />
              </div>
              <div className="min-w-0 sm:col-span-2 lg:col-span-1 flex items-center lg:justify-end h-auto lg:h-10">
                <p className="text-xs text-slate-500 tabular-nums">
                  Rentang <span className="font-medium text-slate-700">{metrics.period.spanDays} hari</span>
                  <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                  Dibandingkan dengan {formatDateID(metrics.period.prevStartDate)} –{' '}
                  {formatDateID(metrics.period.prevEndDate)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4 Main KPI Cards */}
      <section aria-label="Ringkasan KPI Utama" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: Total Kas & Bank */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium text-slate-500">Total Kas & Bank</p>
            <CardEyeButton
              cardLabel="Total Kas & Bank"
              hidden={kpiPrivacy.cashAndBank}
              onToggle={() => handleToggleCardPrivacy('cashAndBank')}
            />
          </div>
          <p
            className={`mt-1.5 text-2xl leading-8 font-bold tracking-tight tabular-nums ${
              kpiPrivacy.cashAndBank ? 'text-slate-400 select-none' : 'text-slate-900'
            }`}
          >
            {kpiPrivacy.cashAndBank ? 'Rp •••••••' : formatIDR(metrics.totalCashAndBank)}
          </p>
          <div className="mt-2.5 flex h-5 items-center justify-between text-xs text-slate-500 tabular-nums">
            <span className="truncate">
              {kpiPrivacy.cashAndBank
                ? 'Kas ••• · Bank •••'
                : `Kas ${formatCompactIDR(metrics.totalCash)} · Bank ${formatCompactIDR(metrics.totalBank)}`}
            </span>
          </div>
          <div className="mt-1">
            <DeltaLabel
              pct={metrics.cashAndBankChangePct}
              comparisonLabel={metrics.period.comparisonLabel}
              hidden={kpiPrivacy.cashAndBank}
            />
          </div>
        </div>

        {/* Card 2: Pemasukan */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 truncate">
              Pemasukan ({metrics.period.shortLabel})
            </p>
            <CardEyeButton
              cardLabel="Pemasukan"
              hidden={kpiPrivacy.income}
              onToggle={() => handleToggleCardPrivacy('income')}
            />
          </div>
          <p
            className={`mt-1.5 text-2xl leading-8 font-bold tracking-tight tabular-nums ${
              kpiPrivacy.income ? 'text-slate-400 select-none' : 'text-emerald-600'
            }`}
          >
            {kpiPrivacy.income ? 'Rp •••••••' : formatIDR(metrics.currIncome)}
          </p>
          <p className="mt-2.5 flex h-5 items-center text-xs text-slate-500">
            Pendapatan usaha & pribadi
          </p>
          <div className="mt-1">
            <DeltaLabel
              pct={metrics.incomeChangePct}
              comparisonLabel={metrics.period.comparisonLabel}
              hidden={kpiPrivacy.income}
            />
          </div>
        </div>

        {/* Card 3: Pengeluaran */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 truncate">
              Pengeluaran ({metrics.period.shortLabel})
            </p>
            <CardEyeButton
              cardLabel="Pengeluaran"
              hidden={kpiPrivacy.expense}
              onToggle={() => handleToggleCardPrivacy('expense')}
            />
          </div>
          <p
            className={`mt-1.5 text-2xl leading-8 font-bold tracking-tight tabular-nums ${
              kpiPrivacy.expense ? 'text-slate-400 select-none' : 'text-red-600'
            }`}
          >
            {kpiPrivacy.expense ? 'Rp •••••••' : formatIDR(metrics.currExpense)}
          </p>
          <p className="mt-2.5 flex h-5 items-center text-xs text-slate-500">
            Beban operasi & HPP periode ini
          </p>
          <div className="mt-1">
            <DeltaLabel
              pct={metrics.expenseChangePct}
              comparisonLabel={metrics.period.comparisonLabel}
              invertColor
              hidden={kpiPrivacy.expense}
            />
          </div>
        </div>

        {/* Card 4: Arus Kas Bersih */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 truncate">
              Arus Kas Bersih ({metrics.period.shortLabel})
            </p>
            <CardEyeButton
              cardLabel="Arus Kas Bersih"
              hidden={kpiPrivacy.netCashFlow}
              onToggle={() => handleToggleCardPrivacy('netCashFlow')}
            />
          </div>
          <p
            className={`mt-1.5 text-2xl leading-8 font-bold tracking-tight tabular-nums ${
              kpiPrivacy.netCashFlow
                ? 'text-slate-400 select-none'
                : metrics.currNetCashFlow >= 0
                ? 'text-slate-900'
                : 'text-red-600'
            }`}
          >
            {kpiPrivacy.netCashFlow ? 'Rp •••••••' : formatIDR(metrics.currNetCashFlow)}
          </p>
          <p className="mt-2.5 flex h-5 items-center text-xs text-slate-500">
            Surplus / defisit operasional
          </p>
          <div className="mt-1">
            <DeltaLabel
              pct={metrics.netCashFlowChangePct}
              comparisonLabel={metrics.period.comparisonLabel}
              hidden={kpiPrivacy.netCashFlow}
            />
          </div>
        </div>
      </section>

      {/* Charts Row: Adaptive Cash Flow (8 cols) + Expense Donut (4 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 xl:col-span-8 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Arus Kas ({metrics.period.shortLabel})
              </h2>
              <p className="text-xs text-slate-500">
                Perbandingan pemasukan dan pengeluaran {granularityLabel} · {periodRangeDisplay}
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#2F80ED]" aria-hidden="true" />
                Pemasukan
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#EF4444]" aria-hidden="true" />
                Pengeluaran
              </span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.cashFlowSeries} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactIDR(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  labelFormatter={(_label, payload) => {
                    const first = Array.isArray(payload) && payload[0]?.payload;
                    return first?.tooltipLabel || String(_label ?? '');
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatIDR(Number(value) || 0),
                    name === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="pemasukan" name="pemasukan" fill="#2F80ED" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="pengeluaran" name="pengeluaran" fill="#EF4444" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 xl:col-span-4 rounded-lg border border-slate-200 bg-white p-5 flex flex-col">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Komposisi Pengeluaran</h2>
            <p className="text-xs text-slate-500">Kategori induk · {metrics.period.shortLabel}</p>
          </div>

          {metrics.expenseComposition.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-center text-xs text-slate-400 py-12 px-4">
              Belum ada pengeluaran pada rentang waktu yang dipilih.
            </div>
          ) : (
            <>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics.expenseComposition}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={74}
                      paddingAngle={2}
                    >
                      {metrics.expenseComposition.map((entry, idx) => (
                        <Cell key={entry.name} fill={DONUT_COLORS[idx % DONUT_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown) => formatIDR(Number(value) || 0)}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {metrics.expenseComposition.slice(0, 5).map((item, idx) => {
                  const pct = totalDonut > 0 ? Math.round((item.value / totalDonut) * 100) : 0;
                  return (
                    <div key={item.name} className="flex items-center justify-between gap-2 text-xs">
                      <span className="flex items-center gap-2 min-w-0 text-slate-700">
                        <span
                          className="h-2.5 w-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length] }}
                        />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 shrink-0">
                        {formatIDR(item.value)} <span className="text-slate-400">({pct}%)</span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Active Receivables & Payables Summary (as of endDate) */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Piutang Aktif */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Ringkasan Piutang Aktif</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Posisi per {formatDateID(metrics.period.endDate)} · Tagihan belum kembali
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-lg font-semibold tabular-nums text-[#2F80ED]">
                {formatIDR(metrics.arAp.totalReceivables)}
              </p>
              <button
                type="button"
                onClick={() => openReport('ar-ap-summary')}
                className="text-xs text-[#2F80ED] hover:underline inline-flex items-center gap-0.5 mt-0.5"
              >
                Lihat laporan
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {topReceivables.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Tidak ada saldo piutang aktif per {formatDateID(metrics.period.endDate)}.
              </p>
            ) : (
              topReceivables.map((item) => (
                <button
                  key={item.accountName}
                  type="button"
                  onClick={() => openReport('general-ledger', item.accountName)}
                  className="w-full flex items-center justify-between py-2.5 text-left hover:bg-slate-50 px-1.5 -mx-1.5 rounded transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{item.accountName}</p>
                    <p className="text-xs text-slate-400">
                      {item.transactionCount} transaksi · Terakhir {formatDateID(item.lastDate)}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-slate-900 shrink-0 ml-3">
                    {formatIDR(item.balance)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Utang Aktif */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Ringkasan Utang Aktif</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Posisi per {formatDateID(metrics.period.endDate)} · Kewajiban belum lunas
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-lg font-semibold tabular-nums text-red-600">
                {formatIDR(metrics.arAp.totalPayables)}
              </p>
              <button
                type="button"
                onClick={() => openReport('ar-ap-summary')}
                className="text-xs text-[#2F80ED] hover:underline inline-flex items-center gap-0.5 mt-0.5"
              >
                Lihat laporan
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {topPayables.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Tidak ada saldo utang aktif per {formatDateID(metrics.period.endDate)}.
              </p>
            ) : (
              topPayables.map((item) => (
                <button
                  key={item.accountName}
                  type="button"
                  onClick={() => openReport('general-ledger', item.accountName)}
                  className="w-full flex items-center justify-between py-2.5 text-left hover:bg-slate-50 px-1.5 -mx-1.5 rounded transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{item.accountName}</p>
                    <p className="text-xs text-slate-400">
                      {item.transactionCount} transaksi · Terakhir {formatDateID(item.lastDate)}
                    </p>
                  </div>
                  <span className="font-mono text-sm font-semibold tabular-nums text-red-600 shrink-0 ml-3">
                    {formatIDR(item.balance)}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Recent Transactions Filtered by Selected Date Range */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Transaksi Terbaru</h2>
            <p className="text-xs text-slate-500">
              {metrics.totalTransactionsInRange > 0
                ? `Menampilkan ${metrics.recentTransactions.length} dari ${metrics.totalTransactionsInRange} mutasi (${periodRangeDisplay})`
                : `Periode ${periodRangeDisplay}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('banking')}
            className="text-xs font-medium text-[#2F80ED] hover:underline inline-flex items-center gap-1"
          >
            Buka Perbankan
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Tanggal</th>
                <th className="py-2.5 px-4">Jenis</th>
                <th className="py-2.5 px-4">Keterangan & Rekening</th>
                <th className="py-2.5 px-5 text-right">Jumlah (IDR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {metrics.recentTransactions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 px-5 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      Tidak ada transaksi pada periode {periodRangeDisplay}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Coba pilih rentang waktu yang lebih luas atau catat transaksi baru.
                    </p>
                    {periodPreset !== '1m' && (
                      <button
                        type="button"
                        onClick={() => setPeriodPreset('1m')}
                        className="mt-3 inline-flex h-8 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        Kembali ke 1 Bulan Terakhir
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                metrics.recentTransactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-5 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateID(tx.date)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
                        {tx.kind === 'Setoran' && (
                          <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                        {tx.kind === 'Pengeluaran' && (
                          <ArrowUpRight className="h-3.5 w-3.5 text-red-500" />
                        )}
                        {tx.kind === 'Transfer' && (
                          <ArrowLeftRight className="h-3.5 w-3.5 text-[#2F80ED]" />
                        )}
                        <span>{tx.kind}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => openBankDetail(tx.accountName)}
                        className="text-left group"
                      >
                        <p className="font-medium text-slate-900 group-hover:text-[#2F80ED] transition-colors">
                          {tx.title}
                        </p>
                        <p className="text-xs text-slate-500">{tx.subtitle}</p>
                      </button>
                    </td>
                    <td
                      className={`py-3 px-5 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                        tx.kind === 'Setoran'
                          ? 'text-emerald-600'
                          : tx.kind === 'Pengeluaran'
                          ? 'text-red-600'
                          : 'text-slate-700'
                      }`}
                    >
                      {tx.kind === 'Setoran'
                        ? `+${formatIDR(tx.amount)}`
                        : formatIDR(tx.amount)}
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
