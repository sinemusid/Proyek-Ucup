import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useFinance } from '../context/FinanceContext';
import {
  calculateBudgetSummary,
  getEligibleBudgetAccounts,
  shiftMonthKey,
  type BudgetProgressRow,
} from '../utils/budgeting';
import { formatCompactIDR, formatDateID, formatIDR, getTodayISO } from '../utils/formatters';

function formatMonthLabelID(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(
    new Date(y, m - 1, 1)
  );
}

interface BudgetModalState {
  id?: string;
  accountName: string;
  amount: string;
  alertThresholdPct: string;
  notes: string;
}

export function BudgetingView() {
  const { dataset, budgets, saveBudget, deleteBudget, copyBudgetsFromMonth, requestConfirm } =
    useFinance();

  const initialMonthKey = useMemo(() => {
    const todayMonth = getTodayISO().slice(0, 7);
    const hasTodayData =
      budgets.some((b) => b.monthKey === todayMonth) ||
      dataset.expenses.some((e) => e.expenseDate.startsWith(todayMonth));
    if (hasTodayData || dataset.expenses.length === 0) return todayMonth;
    const latestExpenseDate = [...dataset.expenses]
      .map((e) => e.expenseDate.slice(0, 7))
      .filter((m) => /^\d{4}-\d{2}$/.test(m))
      .sort()
      .pop();
    return latestExpenseDate || todayMonth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [monthKey, setMonthKey] = useState<string>(initialMonthKey);
  const [modal, setModal] = useState<BudgetModalState | null>(null);
  const [modalError, setModalError] = useState('');

  const eligibleAccounts = useMemo(
    () => getEligibleBudgetAccounts(dataset.accounts),
    [dataset.accounts]
  );

  const parentAccountNames = useMemo(() => {
    const set = new Set<string>();
    for (const acc of dataset.accounts) {
      if (acc.parentAccount) set.add(acc.parentAccount);
    }
    return set;
  }, [dataset.accounts]);

  const summary = useMemo(
    () => calculateBudgetSummary(dataset, budgets, monthKey),
    [dataset, budgets, monthKey]
  );

  const prevMonthKey = useMemo(() => shiftMonthKey(monthKey, -1), [monthKey]);
  const prevMonthBudgetCount = useMemo(
    () => budgets.filter((b) => b.monthKey === prevMonthKey).length,
    [budgets, prevMonthKey]
  );

  const monthLabel = useMemo(() => formatMonthLabelID(monthKey), [monthKey]);
  const prevMonthLabel = useMemo(() => formatMonthLabelID(prevMonthKey), [prevMonthKey]);

  const chartData = useMemo(
    () =>
      summary.rows.map((r) => ({
        name:
          r.budget.accountName.length > 18
            ? `${r.budget.accountName.slice(0, 17)}…`
            : r.budget.accountName,
        fullName: r.budget.accountName,
        anggaran: r.budget.amount,
        realisasi: Math.max(0, r.actual),
      })),
    [summary.rows]
  );

  const openCreateModal = (presetAccountName = '', presetAmount = '') => {
    const fallbackAccount =
      presetAccountName ||
      eligibleAccounts.find(
        (acc) => !summary.rows.some((r) => r.budget.accountName === acc.accountName)
      )?.accountName ||
      eligibleAccounts[0]?.accountName ||
      '';
    setModalError('');
    setModal({
      accountName: fallbackAccount,
      amount: presetAmount,
      alertThresholdPct: '80',
      notes: '',
    });
  };

  const openEditModal = (row: BudgetProgressRow) => {
    setModalError('');
    setModal({
      id: row.budget.id,
      accountName: row.budget.accountName,
      amount: String(row.budget.amount),
      alertThresholdPct: String(row.budget.alertThresholdPct),
      notes: row.budget.notes,
    });
  };

  const handleSaveModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!modal) return;
    const numericAmount = Number(modal.amount);
    const numericThreshold = Number(modal.alertThresholdPct);

    if (!modal.accountName) {
      setModalError('Pilih kategori atau akun pengeluaran terlebih dahulu.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setModalError('Nominal anggaran harus lebih dari Rp 0.');
      return;
    }
    if (!Number.isFinite(numericThreshold) || numericThreshold < 10 || numericThreshold > 100) {
      setModalError('Ambang peringatan harus antara 10% hingga 100%.');
      return;
    }

    saveBudget({
      id: modal.id,
      accountName: modal.accountName,
      monthKey,
      amount: Math.round(numericAmount),
      alertThresholdPct: Math.round(numericThreshold),
      notes: modal.notes,
    });
    setModal(null);
  };

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto">
      {/* Header & Month Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Budgeting & Anggaran Bulanan
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Pantau batas pengeluaran per kategori terhadap realisasi transaksi & jurnal terbit ({formatDateID(summary.startDate)} – {formatDateID(summary.endDate)}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-slate-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, -1))}
              aria-label="Bulan sebelumnya"
              className="h-9 px-2.5 text-slate-600 hover:bg-slate-50 border-r border-slate-200 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0 w-36 sm:w-40">
              <input
                type="month"
                aria-label="Pilih bulan anggaran"
                value={monthKey}
                onChange={(e) => {
                  if (e.target.value) setMonthKey(e.target.value);
                }}
                className="block w-full min-w-0 max-w-full box-border h-9 border-0 bg-white px-2.5 text-xs font-medium text-slate-800 focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setMonthKey((m) => shiftMonthKey(m, 1))}
              aria-label="Bulan berikutnya"
              className="h-9 px-2.5 text-slate-600 hover:bg-slate-50 border-l border-slate-200 transition-colors"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={prevMonthBudgetCount === 0}
            onClick={() => copyBudgetsFromMonth(prevMonthKey, monthKey)}
            title={
              prevMonthBudgetCount > 0
                ? `Salin ${prevMonthBudgetCount} kategori anggaran dari ${prevMonthLabel}`
                : `Belum ada anggaran di ${prevMonthLabel}`
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5 text-slate-500 shrink-0" />
            <span>Salin Bulan Lalu</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#2F80ED] px-3.5 text-xs font-medium text-white hover:bg-[#1D6FD8] transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>Tambah Anggaran</span>
          </button>
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Total Anggaran ({monthLabel})</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-slate-900">
            {formatIDR(summary.totals.totalBudgeted)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {summary.rows.length} kategori anggaran aktif
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Realisasi Terpakai</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums text-[#2F80ED]">
            {formatIDR(summary.totals.totalActual)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {summary.totals.totalBudgeted > 0
              ? `${summary.totals.overallPct.toFixed(1)}% dari total pagu`
              : 'Belum ada anggaran ditetapkan'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Sisa Anggaran</p>
          <p
            className={`mt-1.5 font-mono text-2xl font-bold tracking-tight tabular-nums ${
              summary.totals.totalRemaining < 0 ? 'text-red-600' : 'text-emerald-600'
            }`}
          >
            {formatIDR(summary.totals.totalRemaining)}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {summary.totals.totalRemaining < 0
              ? 'Total realisasi melampaui anggaran'
              : 'Ruang pengeluaran tersisa bulan ini'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">Status Kepatuhan</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold tabular-nums">
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {summary.totals.amanCount} Aman
            </span>
            <span className="inline-flex items-center gap-1 text-amber-600">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {summary.totals.mendekatiCount} Mendekati
            </span>
            <span className="inline-flex items-center gap-1 text-red-600">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              {summary.totals.melebihiCount} Melebihi
            </span>
          </div>
          <p className="mt-2.5 text-xs text-slate-500">
            {summary.unbudgeted.length} kategori pengeluaran belum dianggarkan
          </p>
        </div>
      </section>

      {/* Budget vs Actual Chart */}
      {chartData.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Perbandingan Anggaran vs Realisasi ({monthLabel})
              </h2>
              <p className="text-xs text-slate-500">
                Membandingkan pagu bulanan terhadap total pengeluaran aktual di periode terpilih
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-400" aria-hidden="true" />
                Anggaran
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#2F80ED]" aria-hidden="true" />
                Realisasi
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="name"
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
                  labelFormatter={(_label, payload) => {
                    const first = Array.isArray(payload) && payload[0]?.payload;
                    return first?.fullName || String(_label ?? '');
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    formatIDR(Number(value) || 0),
                    name === 'anggaran' ? 'Anggaran' : 'Realisasi',
                  ]}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="anggaran" name="anggaran" fill="#94A3B8" radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="realisasi" name="realisasi" fill="#2F80ED" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Budgeted Categories Table */}
      <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Daftar Anggaran Kategori — {monthLabel}
            </h2>
            <p className="text-xs text-slate-500">
              Memilih kategori induk otomatis menggabungkan seluruh pengeluaran sub-akun di bawahnya.
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {summary.rows.length} kategori
          </span>
        </div>

        {summary.rows.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <Target className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800">
                Belum ada anggaran untuk {monthLabel}
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Tetapkan batas pengeluaran bulanan per akun (misal Konsumsi, Transportasi, atau Pengeluaran Pokok) untuk memantau arus kas lebih disiplin.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#2F80ED] px-4 text-xs font-medium text-white hover:bg-[#1D6FD8]"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat Anggaran Pertama
              </button>
              {prevMonthBudgetCount > 0 && (
                <button
                  type="button"
                  onClick={() => copyBudgetsFromMonth(prevMonthKey, monthKey)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin dari {prevMonthLabel}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Kategori / Akun</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Anggaran</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Realisasi</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Sisa</th>
                  <th className="py-2.5 px-4 min-w-[200px]">Pemakaian & Status</th>
                  <th className="py-2.5 px-4 text-right w-24">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.rows.map((row) => {
                  const barWidth = Math.max(0, Math.min(100, row.pctUsed));
                  const barColor =
                    row.status === 'melebihi'
                      ? 'bg-red-500'
                      : row.status === 'mendekati'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500';
                  const statusColor =
                    row.status === 'melebihi'
                      ? 'text-red-600'
                      : row.status === 'mendekati'
                      ? 'text-amber-600'
                      : 'text-emerald-700';
                  const statusText =
                    row.status === 'melebihi'
                      ? 'Melebihi'
                      : row.status === 'mendekati'
                      ? 'Mendekati'
                      : 'Aman';

                  return (
                    <tr key={row.budget.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-900">{row.budget.accountName}</p>
                        <p className="text-xs text-slate-500">
                          {row.isParentCategory
                            ? `Kategori Induk · ${row.childAccountCount} sub-akun`
                            : row.parentAccount
                            ? `${row.parentAccount} · ${row.accountType}`
                            : row.accountType}
                          {row.budget.notes ? ` · ${row.budget.notes}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-medium tabular-nums text-slate-800 whitespace-nowrap">
                        {formatIDR(row.budget.amount)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                          {formatIDR(row.actual)}
                        </p>
                        <p className="text-[11px] text-slate-400">{row.txCount} transaksi</p>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                          row.remaining < 0 ? 'text-red-600' : 'text-emerald-600'
                        }`}
                      >
                        {formatIDR(row.remaining)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className={`font-semibold ${statusColor}`}>{statusText}</span>
                          <span className="font-mono tabular-nums text-slate-600">
                            {row.pctUsed.toFixed(0)}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${barColor}`}
                            style={{ width: `${barWidth}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            aria-label={`Edit anggaran ${row.budget.accountName}`}
                            title="Edit anggaran"
                            onClick={() => openEditModal(row)}
                            className="rounded p-1.5 text-slate-400 hover:bg-blue-50 hover:text-[#2F80ED]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus anggaran ${row.budget.accountName}`}
                            title="Hapus anggaran"
                            onClick={() =>
                              requestConfirm({
                                title: `Hapus anggaran "${row.budget.accountName}"?`,
                                description: `Target anggaran untuk ${row.budget.accountName} pada ${monthLabel} akan dihapus.`,
                                confirmLabel: 'Hapus Anggaran',
                                destructive: true,
                                onConfirm: () => deleteBudget(row.budget.id),
                              })
                            }
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Unbudgeted Spending Helper */}
      {summary.unbudgeted.length > 0 && (
        <section className="rounded-lg border border-slate-200 bg-white overflow-hidden">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Pengeluaran Tanpa Anggaran ({monthLabel})
            </h2>
            <p className="text-xs text-slate-500">
              Kategori di bawah ini memiliki pengeluaran pada {monthLabel}, namun belum dipantau oleh anggaran apa pun.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {summary.unbudgeted.map((item) => (
              <div
                key={item.accountName}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-5 py-3 hover:bg-slate-50/60"
              >
                <div>
                  <p className="text-sm font-medium text-slate-800">{item.accountName}</p>
                  <p className="text-xs text-slate-500">
                    {item.parentAccount ? `${item.parentAccount} · ` : ''}
                    {item.txCount} transaksi · Terpakai{' '}
                    <span className="font-mono font-semibold text-slate-800">
                      {formatIDR(item.actual)}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    openCreateModal(
                      item.accountName,
                      String(Math.max(100000, Math.ceil(item.actual / 50000) * 50000))
                    )
                  }
                  className="inline-flex h-8 items-center gap-1.5 self-start sm:self-auto rounded-md border border-slate-300 bg-white px-3 text-xs font-medium text-[#2F80ED] hover:bg-blue-50 transition-colors whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tetapkan Anggaran
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add / Edit Budget Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={modal.id ? 'Edit Anggaran' : 'Tambah Anggaran'}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-2xl overflow-hidden my-auto">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {modal.id ? 'Edit Anggaran Kategori' : 'Tambah Anggaran Kategori'}
                </h2>
                <p className="text-xs text-slate-500">Periode {monthLabel}</p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                aria-label="Tutup modal anggaran"
                className="rounded p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModal} className="p-5 space-y-4">
              {modalError && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {modalError}
                </div>
              )}

              <div className="min-w-0">
                <label htmlFor="bdg-account" className="block text-xs font-medium text-slate-700 mb-1">
                  Kategori / Akun Pengeluaran <span className="text-red-500">*</span>
                </label>
                <select
                  id="bdg-account"
                  value={modal.accountName}
                  onChange={(e) => setModal((m) => (m ? { ...m, accountName: e.target.value } : m))}
                  className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                >
                  <option value="">-- Pilih Akun Pengeluaran --</option>
                  {eligibleAccounts.map((acc) => {
                    const isParent = parentAccountNames.has(acc.accountName);
                    return (
                      <option key={acc.accountId || acc.accountName} value={acc.accountName}>
                        {acc.accountCode ? `[${acc.accountCode}] ` : ''}
                        {acc.parentAccount ? `${acc.parentAccount} › ` : ''}
                        {acc.accountName}
                        {isParent ? ' (Semua Sub-Akun)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label htmlFor="bdg-amount" className="block text-xs font-medium text-slate-700 mb-1">
                    Batas Anggaran Bulanan (IDR) <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="bdg-amount"
                    type="number"
                    min="1"
                    step="1"
                    required
                    placeholder="Contoh: 1500000"
                    value={modal.amount}
                    onChange={(e) => setModal((m) => (m ? { ...m, amount: e.target.value } : m))}
                    className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                  />
                </div>

                <div className="min-w-0">
                  <label htmlFor="bdg-threshold" className="block text-xs font-medium text-slate-700 mb-1">
                    Ambang Peringatan (%)
                  </label>
                  <input
                    id="bdg-threshold"
                    type="number"
                    min="10"
                    max="100"
                    step="1"
                    value={modal.alertThresholdPct}
                    onChange={(e) =>
                      setModal((m) => (m ? { ...m, alertThresholdPct: e.target.value } : m))
                    }
                    className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                  />
                </div>
              </div>

              <div className="min-w-0">
                <label htmlFor="bdg-notes" className="block text-xs font-medium text-slate-700 mb-1">
                  Catatan (Opsional)
                </label>
                <input
                  id="bdg-notes"
                  type="text"
                  placeholder="Misal: Termasuk makan siang & kopi"
                  value={modal.notes}
                  onChange={(e) => setModal((m) => (m ? { ...m, notes: e.target.value } : m))}
                  className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batalkan
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8]"
                >
                  {modal.id ? 'Simpan Perubahan' : 'Simpan Anggaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
