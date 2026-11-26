import React, { useMemo } from 'react';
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
  ChevronRight,
  MessageSquareText,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import { getDashboardMetrics } from '../utils/accounting';
import { formatCompactIDR, formatDateID, formatIDR } from '../utils/formatters';

const DONUT_COLORS = ['#2F80ED', '#10B981', '#F59E0B', '#6366F1', '#EF4444', '#64748B'];

function DeltaLabel({ pct, invertColor = false }: { pct: number | null; invertColor?: boolean }) {
  if (pct === null) {
    return <span className="text-xs text-slate-400">Belum ada data bulan lalu</span>;
  }
  const rounded = Math.abs(pct).toFixed(1).replace('.', ',');
  const isUp = pct >= 0;
  const isGood = invertColor ? !isUp : isUp;

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-medium tabular-nums ${
        pct === 0 ? 'text-slate-500' : isGood ? 'text-emerald-600' : 'text-red-600'
      }`}
    >
      {isUp ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
      <span>
        {isUp ? '+' : '-'}
        {rounded}% vs bulan lalu
      </span>
    </span>
  );
}

export function DashboardView() {
  const { dataset, setActiveModal, setAiChatOpen, navigate, openBankDetail, openReport } = useFinance();

  const metrics = useMemo(() => getDashboardMetrics(dataset), [dataset]);

  const totalDonut = useMemo(
    () => metrics.expenseComposition.reduce((s, item) => s + item.value, 0),
    [metrics.expenseComposition]
  );

  const topReceivables = metrics.arAp.receivables.filter((r) => r.balance !== 0).slice(0, 5);
  const topPayables = metrics.arAp.payables.filter((p) => p.balance !== 0).slice(0, 5);

  return (
    <div className="space-y-6 max-w-[1400px] mx-auto">
      {/* Header + Quick Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3.5">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Dasbor Keuangan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Ringkasan saldo kas, arus kas bulanan, piutang, dan utang aktif Ucup.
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

      {/* 4 Main KPI Cards */}
      <section aria-label="Ringkasan KPI Utama" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Kas & Bank</p>
          <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-slate-900">
            {formatIDR(metrics.totalCashAndBank)}
          </p>
          <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
            <span>Kas {formatCompactIDR(metrics.totalCash)} · Bank {formatCompactIDR(metrics.totalBank)}</span>
          </div>
          <div className="mt-1">
            <DeltaLabel pct={metrics.cashAndBankChangePct} />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Pemasukan Bulan Ini</p>
          <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-emerald-600">
            {formatIDR(metrics.currIncome)}
          </p>
          <p className="mt-2.5 text-xs text-slate-500">Pendapatan usaha & pribadi</p>
          <div className="mt-1">
            <DeltaLabel pct={metrics.incomeChangePct} />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Pengeluaran Bulan Ini</p>
          <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-red-600">
            {formatIDR(metrics.currExpense)}
          </p>
          <p className="mt-2.5 text-xs text-slate-500">Beban operasi & HPP berjalan</p>
          <div className="mt-1">
            <DeltaLabel pct={metrics.expenseChangePct} invertColor />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Arus Kas Bersih Bulan Ini</p>
          <p
            className={`mt-2 text-2xl font-bold tracking-tight tabular-nums ${
              metrics.currNetCashFlow >= 0 ? 'text-slate-900' : 'text-red-600'
            }`}
          >
            {formatIDR(metrics.currNetCashFlow)}
          </p>
          <p className="mt-2.5 text-xs text-slate-500">Surplus / defisit operasional</p>
          <div className="mt-1">
            <DeltaLabel pct={metrics.netCashFlowChangePct} />
          </div>
        </div>
      </section>

      {/* Charts Row: 6-Month Cash Flow (8 cols) + Expense Donut (4 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 xl:col-span-8 rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Arus Kas 6 Bulan Terakhir</h2>
              <p className="text-xs text-slate-500">Perbandingan pemasukan dan pengeluaran bulanan</p>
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
              <BarChart data={metrics.sixMonths} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 12, fill: '#64748B' }}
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
            <p className="text-xs text-slate-500">Kategori induk bulan berjalan</p>
          </div>

          {metrics.expenseComposition.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-12">
              Belum ada pengeluaran bulan ini.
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

      {/* Active Receivables & Payables Summary */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Piutang Aktif */}
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Ringkasan Piutang Aktif</h2>
              <p className="text-xs text-slate-500 mt-0.5">Tagihan & pinjaman belum kembali</p>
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
              <p className="py-6 text-center text-xs text-slate-400">Tidak ada saldo piutang aktif.</p>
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
              <p className="text-xs text-slate-500 mt-0.5">Kewajiban & pinjaman belum lunas</p>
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
              <p className="py-6 text-center text-xs text-slate-400">Tidak ada saldo utang aktif.</p>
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

      {/* Recent 8 Transactions */}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Transaksi Terbaru</h2>
            <p className="text-xs text-slate-500">8 mutasi terakhir gabungan Setoran, Pengeluaran, dan Transfer</p>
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
                  <td colSpan={4} className="py-10 text-center text-xs text-slate-400">
                    Belum ada transaksi tercatat.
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
                        : tx.kind === 'Pengeluaran'
                        ? formatIDR(tx.amount)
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
