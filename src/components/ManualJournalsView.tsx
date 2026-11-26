import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { JournalLine, JournalStatus, ReportingMethod } from '../types/finance';
import { formatDateID, formatIDR, getTodayISO } from '../utils/formatters';

interface GroupedJournal {
  journalId: string;
  journalNumber: number;
  journalDate: string;
  reversingDate: string;
  referenceNumber: string;
  notes: string;
  reportingMethod: string;
  currency: string;
  status: JournalStatus;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
}

export function ManualJournalsView() {
  const {
    dataset,
    addJournal,
    deleteTransactionRow,
    requestConfirm,
    isSubmitting,
    pendingJournalDraft,
    consumeJournalDraft,
  } = useFinance();

  const [mode, setMode] = useState<'list' | 'create'>('list');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Published' | 'Draft'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Group flat journal lines by journalId
  const groupedJournals = useMemo<GroupedJournal[]>(() => {
    const map = new Map<string, GroupedJournal>();
    for (const line of dataset.journals) {
      const key = line.journalId || `jrn-${line.journalNumber}`;
      const existing = map.get(key);
      if (existing) {
        existing.lines.push(line);
        existing.totalDebit += Number(line.debit) || 0;
        existing.totalCredit += Number(line.credit) || 0;
      } else {
        map.set(key, {
          journalId: key,
          journalNumber: line.journalNumber,
          journalDate: line.journalDate,
          reversingDate: line.reversingDate,
          referenceNumber: line.referenceNumber,
          notes: line.notes,
          reportingMethod: line.reportingMethod || 'Akrual maupun Kas',
          currency: line.currency || 'IDR',
          status: line.status,
          lines: [line],
          totalDebit: Number(line.debit) || 0,
          totalCredit: Number(line.credit) || 0,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const cmp = b.journalDate.localeCompare(a.journalDate);
      return cmp !== 0 ? cmp : b.journalNumber - a.journalNumber;
    });
  }, [dataset.journals]);

  const nextJournalNumber = useMemo(
    () => groupedJournals.reduce((max, j) => Math.max(max, j.journalNumber), 0) + 1,
    [groupedJournals]
  );

  const filteredJournals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return groupedJournals.filter((j) => {
      if (statusFilter !== 'ALL' && j.status !== statusFilter) return false;
      if (
        q &&
        !String(j.journalNumber).includes(q) &&
        !j.notes.toLowerCase().includes(q) &&
        !j.referenceNumber.toLowerCase().includes(q) &&
        !j.lines.some((l) => l.accountName.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [groupedJournals, statusFilter, searchTerm]);

  // Create Form State
  const [journalDate, setJournalDate] = useState(getTodayISO());
  const [reversingDate, setReversingDate] = useState('');
  const [autoPublishReverse, setAutoPublishReverse] = useState(false);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [reportingMethod, setReportingMethod] = useState<ReportingMethod>('Akrual maupun Kas');
  const [lines, setLines] = useState<
    Array<{ id: string; accountName: string; lineDescription: string; debit: string; credit: string }>
  >([
    { id: 'jl-1', accountName: '', lineDescription: '', debit: '', credit: '' },
    { id: 'jl-2', accountName: '', lineDescription: '', debit: '', credit: '' },
  ]);
  const [formError, setFormError] = useState('');

  const activeAccounts = useMemo(
    () => dataset.accounts.filter((a) => a.accountStatus === 'Active'),
    [dataset.accounts]
  );

  const totalDebit = useMemo(
    () => lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0),
    [lines]
  );
  const totalCredit = useMemo(
    () => lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0),
    [lines]
  );
  const difference = totalDebit - totalCredit;
  const isBalanced = totalDebit > 0 && Math.round(difference) === 0;

  const resetForm = () => {
    setJournalDate(getTodayISO());
    setReversingDate('');
    setAutoPublishReverse(false);
    setReferenceNumber('');
    setNotes('');
    setReportingMethod('Akrual maupun Kas');
    setLines([
      { id: `jl-${Date.now()}-1`, accountName: '', lineDescription: '', debit: '', credit: '' },
      { id: `jl-${Date.now()}-2`, accountName: '', lineDescription: '', debit: '', credit: '' },
    ]);
    setFormError('');
  };

  const openCreateForm = () => {
    resetForm();
    setMode('create');
  };

  useEffect(() => {
    if (pendingJournalDraft) {
      resetForm();
      if (pendingJournalDraft.journalDate) setJournalDate(pendingJournalDraft.journalDate);
      if (pendingJournalDraft.referenceNumber) setReferenceNumber(pendingJournalDraft.referenceNumber);
      if (pendingJournalDraft.notes) setNotes(pendingJournalDraft.notes);
      setMode('create');
      consumeJournalDraft();
    }
  }, [pendingJournalDraft, consumeJournalDraft]);

  const addLineRow = () => {
    setLines((prev) => [
      ...prev,
      { id: `jl-${Date.now()}-${prev.length + 1}`, accountName: '', lineDescription: '', debit: '', credit: '' },
    ]);
  };

  const removeLineRow = (id: string) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const updateLine = (
    id: string,
    field: 'accountName' | 'lineDescription' | 'debit' | 'credit',
    value: string
  ) => {
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        // Standard accounting UX: entering debit clears credit and vice versa
        if (field === 'debit' && Number(value) > 0) {
          return { ...l, debit: value, credit: '' };
        }
        if (field === 'credit' && Number(value) > 0) {
          return { ...l, credit: value, debit: '' };
        }
        return { ...l, [field]: value };
      })
    );
  };

  const handleSave = async (status: JournalStatus) => {
    setFormError('');
    if (!journalDate) {
      setFormError('Tanggal jurnal wajib diisi.');
      return;
    }
    if (!notes.trim()) {
      setFormError('Catatan jurnal wajib diisi.');
      return;
    }
    const cleanLines = lines
      .filter((l) => l.accountName || Number(l.debit) > 0 || Number(l.credit) > 0)
      .map((l) => ({
        accountName: l.accountName,
        lineDescription: l.lineDescription.trim(),
        debit: Number(l.debit) || 0,
        credit: Number(l.credit) || 0,
      }));

    if (cleanLines.length < 2) {
      setFormError('Jurnal minimal harus memiliki 2 baris akun (Debit dan Kredit).');
      return;
    }
    if (cleanLines.some((l) => !l.accountName)) {
      setFormError('Semua baris jurnal yang terisi wajib memilih Akun.');
      return;
    }
    if (status === 'Published' && !isBalanced) {
      setFormError('Total Debit dan Kredit harus sama (Perbedaan = Rp 0) sebelum diterbitkan.');
      return;
    }

    const ok = await addJournal({
      journalDate,
      reversingDate: reversingDate ? (autoPublishReverse ? `${reversingDate} (Auto)` : reversingDate) : '',
      referenceNumber: referenceNumber.trim(),
      notes: notes.trim(),
      reportingMethod,
      status,
      lines: cleanLines,
    });
    if (ok) {
      setMode('list');
      resetForm();
    }
  };

  if (mode === 'create') {
    return (
      <div className="space-y-5 max-w-[1200px] mx-auto">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Jurnal Baru</h1>
            <p className="text-sm text-slate-500 mt-0.5">
              Buat entri jurnal penyesuaian manual dengan keseimbangan Debit & Kredit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMode('list')}
            className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Kembali ke Daftar
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6 space-y-6">
          {formError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Header Metadata Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label htmlFor="jrn-date" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal <span className="text-red-500">*</span>
              </label>
              <input
                id="jrn-date"
                type="date"
                required
                value={journalDate}
                onChange={(e) => setJournalDate(e.target.value)}
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="jrn-num" className="block text-xs font-medium text-slate-700 mb-1">
                Jurnal# <span className="text-red-500">*</span>
              </label>
              <input
                id="jrn-num"
                type="text"
                readOnly
                value={nextJournalNumber}
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-200 bg-slate-50 px-3 font-mono text-sm text-slate-700"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="jrn-rev-date" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Jurnal Terbalik (Opsional)
              </label>
              <input
                id="jrn-rev-date"
                type="date"
                value={reversingDate}
                onChange={(e) => setReversingDate(e.target.value)}
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
              />
              {reversingDate && (
                <label className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoPublishReverse}
                    onChange={(e) => setAutoPublishReverse(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-[#2F80ED]"
                  />
                  <span>Terbitkan otomatis pada tanggal jurnal terbalik</span>
                </label>
              )}
            </div>

            <div className="min-w-0">
              <label htmlFor="jrn-ref" className="block text-xs font-medium text-slate-700 mb-1">
                No. Referensi
              </label>
              <input
                id="jrn-ref"
                type="text"
                placeholder="Contoh: ADJ-1126"
                value={referenceNumber}
                onChange={(e) => setReferenceNumber(e.target.value)}
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
              />
            </div>

            <div className="min-w-0">
              <label htmlFor="jrn-currency" className="block text-xs font-medium text-slate-700 mb-1">
                Mata Uang
              </label>
              <select
                id="jrn-currency"
                value="IDR"
                disabled
                className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700"
              >
                <option value="IDR">IDR - Indonesian Rupiah</option>
              </select>
            </div>

            <div className="min-w-0">
              <span className="block text-xs font-medium text-slate-700 mb-2">
                Metode Pelaporan
              </span>
              <div className="flex flex-wrap gap-4 pt-1">
                {(['Akrual maupun Kas', 'Hanya Akrual', 'Hanya Kas'] as ReportingMethod[]).map(
                  (method) => (
                    <label
                      key={method}
                      className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="reportingMethod"
                        checked={reportingMethod === method}
                        onChange={() => setReportingMethod(method)}
                        className="h-3.5 w-3.5 text-[#2F80ED]"
                      />
                      <span>{method}</span>
                    </label>
                  )
                )}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="jrn-notes" className="text-xs font-medium text-slate-700">
                Catatan <span className="text-red-500">*</span>
              </label>
              <span className="text-[11px] text-slate-400">{notes.length}/500</span>
            </div>
            <textarea
              id="jrn-notes"
              rows={2}
              maxLength={500}
              required
              placeholder="Jelaskan alasan pencatatan jurnal manual ini..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>

          {/* Journal Lines Table */}
          <div>
            <div className="overflow-x-auto rounded-md border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                    <th className="py-2.5 px-3 w-[32%]">Akun *</th>
                    <th className="py-2.5 px-3 w-[30%]">Deskripsi</th>
                    <th className="py-2.5 px-3 w-[16%] text-right">Debit (IDR)</th>
                    <th className="py-2.5 px-3 w-[16%] text-right">Kredit (IDR)</th>
                    <th className="py-2.5 px-2 w-[6%]"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((line, idx) => (
                    <tr key={line.id}>
                      <td className="p-2">
                        <select
                          aria-label={`Akun jurnal baris ${idx + 1}`}
                          value={line.accountName}
                          onChange={(e) => updateLine(line.id, 'accountName', e.target.value)}
                          className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                        >
                          <option value="">-- Pilih Akun --</option>
                          {activeAccounts.map((acc) => (
                            <option key={acc.accountId || acc.accountName} value={acc.accountName}>
                              {acc.accountCode ? `[${acc.accountCode}] ` : ''}
                              {acc.parentAccount ? `${acc.parentAccount} › ` : ''}
                              {acc.accountName}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          aria-label={`Deskripsi jurnal baris ${idx + 1}`}
                          placeholder="Deskripsi baris..."
                          value={line.lineDescription}
                          onChange={(e) => updateLine(line.id, 'lineDescription', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Debit baris ${idx + 1}`}
                          placeholder="0"
                          value={line.debit}
                          onChange={(e) => updateLine(line.id, 'debit', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Kredit baris ${idx + 1}`}
                          placeholder="0"
                          value={line.credit}
                          onChange={(e) => updateLine(line.id, 'credit', e.target.value)}
                          className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeLineRow(line.id)}
                          disabled={lines.length <= 2}
                          aria-label={`Hapus baris jurnal ${idx + 1}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-col md:flex-row md:items-start justify-between gap-4">
              <button
                type="button"
                onClick={addLineRow}
                className="inline-flex items-center gap-1.5 self-start rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#2F80ED] hover:bg-blue-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambahkan Baris Baru
              </button>

              {/* Balance Summary Box */}
              <div className="w-full md:w-96 rounded-md border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5">
                <div className="grid grid-cols-3 gap-2 text-slate-600">
                  <span>Sub Total</span>
                  <span className="text-right font-mono tabular-nums">{formatIDR(totalDebit)}</span>
                  <span className="text-right font-mono tabular-nums">{formatIDR(totalCredit)}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-2.5 text-sm font-semibold text-slate-900">
                  <span>Total (IDR)</span>
                  <span className="text-right font-mono tabular-nums">{formatIDR(totalDebit)}</span>
                  <span className="text-right font-mono tabular-nums">{formatIDR(totalCredit)}</span>
                </div>
                {difference !== 0 && (
                  <div className="grid grid-cols-3 gap-2 border-t border-red-200 pt-2 text-red-600 font-semibold">
                    <span>Perbedaan</span>
                    <span className="text-right font-mono tabular-nums">
                      {difference < 0 ? formatIDR(Math.abs(difference)) : ''}
                    </span>
                    <span className="text-right font-mono tabular-nums">
                      {difference > 0 ? formatIDR(difference) : ''}
                    </span>
                  </div>
                )}
                {isBalanced && (
                  <div className="flex items-center gap-1.5 border-t border-emerald-200 pt-2 text-emerald-700 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Jurnal seimbang (Debit = Kredit)</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batalkan
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => void handleSave('Draft')}
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Simpan sebagai Draf
            </button>
            <button
              type="button"
              disabled={!isBalanced || isSubmitting}
              onClick={() => void handleSave('Published')}
              className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Menyimpan...' : 'Simpan dan Terbitkan'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // LIST VIEW
  return (
    <div className="space-y-5 max-w-[1400px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Jurnal Manual</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Kelola entri jurnal penyesuaian, reklasifikasi stok, dan pencatatan akrual.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D6FD8] whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          Baru
        </button>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <select
              aria-label="Filter status jurnal manual"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Published' | 'Draft')}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="ALL">Semua Jurnal Manual</option>
              <option value="Published">Diterbitkan</option>
              <option value="Draft">Draf</option>
            </select>
            <span className="text-xs text-slate-500">{filteredJournals.length} jurnal</span>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              placeholder="Cari nomor jurnal, catatan, akun..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
        </div>

        {filteredJournals.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-800">Belum ada Jurnal Manual</p>
              <p className="text-xs text-slate-500 mt-1">
                Catat jurnal penyesuaian akuntansi atau reklasifikasi akun secara langsung.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-medium text-white hover:bg-[#1D6FD8]"
            >
              <Plus className="h-3.5 w-3.5" />
              Buat Jurnal Baru
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4 w-8"></th>
                  <th className="py-2.5 px-3">Tanggal</th>
                  <th className="py-2.5 px-3">Jurnal#</th>
                  <th className="py-2.5 px-3">No. Referensi</th>
                  <th className="py-2.5 px-4">Catatan & Metode</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Jumlah (IDR)</th>
                  <th className="py-2.5 px-4 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredJournals.map((j) => {
                  const isOpen = expandedId === j.journalId;
                  return (
                    <React.Fragment key={j.journalId}>
                      <tr className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            aria-label={`Tampilkan rincian Jurnal #${j.journalNumber}`}
                            aria-expanded={isOpen}
                            onClick={() => setExpandedId(isOpen ? null : j.journalId)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-100"
                          >
                            {isOpen ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                          {formatDateID(j.journalDate)}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs font-semibold text-[#2F80ED] whitespace-nowrap">
                          #{j.journalNumber}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                          {j.referenceNumber || '-'}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-slate-900">{j.notes}</p>
                          <p className="text-xs text-slate-500">
                            {j.reportingMethod} · {j.lines.length} baris akun
                          </p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-semibold ${
                              j.status === 'Published' ? 'text-emerald-600' : 'text-amber-600'
                            }`}
                          >
                            {j.status === 'Published' ? 'Diterbitkan' : 'Draf'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                          {formatIDR(j.totalDebit)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            aria-label={`Hapus Jurnal #${j.journalNumber}`}
                            onClick={() =>
                              requestConfirm({
                                title: `Hapus Jurnal #${j.journalNumber}?`,
                                description: `Seluruh baris dalam Jurnal #${j.journalNumber} ("${j.notes}") akan dihapus permanen.`,
                                confirmLabel: 'Hapus Jurnal',
                                destructive: true,
                                onConfirm: async () => {
                                  await deleteTransactionRow(
                                    'journals',
                                    j.lines[0]?.rowIndex ?? j.journalNumber
                                  );
                                },
                              })
                            }
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={8} className="px-6 py-3">
                            <table className="w-full text-xs border-collapse">
                              <thead>
                                <tr className="border-b border-slate-200 text-slate-500">
                                  <th className="py-1.5 text-left font-medium">Akun</th>
                                  <th className="py-1.5 text-left font-medium">Deskripsi</th>
                                  <th className="py-1.5 text-right font-medium">Debit</th>
                                  <th className="py-1.5 text-right font-medium">Kredit</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200/60">
                                {j.lines.map((line, i) => (
                                  <tr key={`${j.journalId}-line-${i}`}>
                                    <td className="py-1.5 font-medium text-slate-800">
                                      {line.accountName}
                                    </td>
                                    <td className="py-1.5 text-slate-600">
                                      {line.lineDescription || '-'}
                                    </td>
                                    <td className="py-1.5 text-right font-mono tabular-nums text-slate-900">
                                      {line.debit > 0 ? formatIDR(line.debit) : '-'}
                                    </td>
                                    <td className="py-1.5 text-right font-mono tabular-nums text-slate-900">
                                      {line.credit > 0 ? formatIDR(line.credit) : '-'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
