import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X, AlertCircle, CheckCircle2, ExternalLink, Link2 } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { BankDetail, Deposit, Expense, Transfer } from '../types/finance';
import {
  calculateBankAccountBalance,
  getEligibleDepositSourceAccounts,
  getEligibleExpenseAccounts,
  getEligibleTransferAccounts,
  isPayableAccount,
  isReceivableAccount,
  isSavingsAccount,
} from '../utils/accounting';
import { formatDateID, formatIDR, getTodayISO } from '../utils/formatters';
import { isSafeProofUrl, validateProofUrlInput } from '../utils/proofLink';

function ProofUrlField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const safePreview = isSafeProofUrl(value) ? value.trim() : '';

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
          <Link2 className="h-3.5 w-3.5 text-slate-400" />
          <span>Link Bukti Pembayaran (Opsional)</span>
        </label>
        {safePreview && (
          <a
            href={safePreview}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#2F80ED] hover:underline whitespace-nowrap"
          >
            <span>Buka Link</span>
            <ExternalLink className="h-3 w-3 shrink-0" />
          </a>
        )}
      </div>
      <input
        id={id}
        type="url"
        placeholder="https://drive.google.com/... atau link struk/bukti transfer"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
      />
      <p className="mt-1 text-[11px] text-slate-500">
        Masukkan tautan URL valid (`http://` atau `https://`) ke foto struk, Google Drive, atau bukti transfer.
      </p>
    </div>
  );
}

function ModalBackdrop({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-2xl',
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`w-full ${maxWidth} rounded-lg bg-white border border-slate-200 shadow-xl my-auto`}>
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ============================================================================
 * 1. Expense Modal (Supports Single & Multi-Item / Split Expense)
 * ==========================================================================*/
function ExpenseModal({
  defaultAccount,
  editing,
}: {
  defaultAccount?: string;
  editing?: Expense;
}) {
  const { dataset, addExpense, updateExpense, setActiveModal, isSubmitting } = useFinance();

  const paymentAccounts = useMemo(
    () => dataset.bankDetails.filter((b) => b.status === 'Active'),
    [dataset.bankDetails]
  );

  // Group expense, asset, piutang & utang accounts by Parent Account for Zoho-style grouped dropdown
  const groupedExpenseAccounts = useMemo(() => {
    const eligible = getEligibleExpenseAccounts(dataset.accounts);
    const groups = new Map<string, string[]>();

    for (const acc of eligible) {
      const groupName =
        acc.parentAccount ||
        (isPayableAccount(acc, acc.accountName)
          ? 'Utang / Kewajiban'
          : isReceivableAccount(acc, acc.accountName)
          ? 'Piutang'
          : acc.accountType === 'Other Current Asset' ||
            acc.accountType === 'Fixed Asset' ||
            acc.accountType === 'Stock'
          ? 'Aset (Non-Beban)'
          : acc.accountType === 'Cost Of Goods Sold'
          ? 'Harga Pokok Penjualan'
          : 'Beban Lainnya');
      const list = groups.get(groupName) ?? [];
      list.push(acc.accountName);
      groups.set(groupName, list);
    }
    return Array.from(groups.entries());
  }, [dataset.accounts]);

  const defaultBank =
    editing?.paidThrough ||
    defaultAccount ||
    paymentAccounts.find((b) => b.isPrimary)?.accountName ||
    paymentAccounts[0]?.accountName ||
    'BSI - Pribadi';

  const [expenseDate, setExpenseDate] = useState(editing?.expenseDate?.slice(0, 10) || getTodayISO());
  const [paidThrough, setPaidThrough] = useState(defaultBank);
  const [reference, setReference] = useState(editing?.reference ?? '');
  const [vendor, setVendor] = useState(editing?.vendor ?? '');
  const [proofUrl, setProofUrl] = useState(editing?.proofUrl ?? '');
  const [items, setItems] = useState<
    Array<{ id: string; expenseAccount: string; expenseDescription: string; expenseAmount: string }>
  >([
    {
      id: 'row-1',
      expenseAccount: editing?.expenseAccount || 'Konsumsi',
      expenseDescription: editing?.expenseDescription || '',
      expenseAmount: editing ? String(editing.expenseAmount) : '',
    },
  ]);
  const [error, setError] = useState('');

  const grandTotal = useMemo(
    () => items.reduce((sum, it) => sum + (Number(it.expenseAmount) || 0), 0),
    [items]
  );

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      {
        id: `row-${Date.now()}-${prev.length + 1}`,
        expenseAccount: groupedExpenseAccounts[0]?.[1]?.[0] ?? 'Konsumsi',
        expenseDescription: '',
        expenseAmount: '',
      },
    ]);
  };

  const removeItemRow = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((it) => it.id !== id));
  };

  const updateItem = (id: string, field: 'expenseAccount' | 'expenseDescription' | 'expenseAmount', value: string) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, [field]: value } : it)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!expenseDate || !paidThrough) {
      setError('Tanggal dan akun pembayaran (Dibayar Melalui) wajib diisi.');
      return;
    }
    const proofCheck = validateProofUrlInput(proofUrl);
    if (!proofCheck.isValid) {
      setError(proofCheck.error || 'Link bukti pembayaran tidak valid.');
      return;
    }
    const validItems = items.map((it) => ({
      expenseAccount: it.expenseAccount,
      expenseDescription: it.expenseDescription.trim() || it.expenseAccount,
      expenseAmount: Number(it.expenseAmount) || 0,
    }));
    if (validItems.some((it) => !it.expenseAccount || it.expenseAmount <= 0)) {
      setError('Setiap baris pengeluaran wajib memilih akun dan memiliki jumlah lebih dari 0.');
      return;
    }

    if (editing) {
      const first = validItems[0];
      const ok = await updateExpense({
        rowIndex: editing.rowIndex,
        expenseDate,
        paidThrough,
        vendor: vendor.trim(),
        reference: reference.trim(),
        proofUrl: proofCheck.normalizedUrl,
        expenseAccount: first.expenseAccount,
        expenseDescription: first.expenseDescription,
        expenseAmount: first.expenseAmount,
      });
      if (ok) setActiveModal(null);
      return;
    }

    const ok = await addExpense({
      expenseDate,
      paidThrough,
      vendor: vendor.trim(),
      reference: reference.trim(),
      proofUrl: proofCheck.normalizedUrl,
      items: validItems,
    });
    if (ok) setActiveModal(null);
  };

  return (
    <ModalBackdrop
      title={editing ? 'Edit Pengeluaran' : 'Catat Pengeluaran'}
      subtitle={
        editing
          ? 'Perbarui detail pengeluaran yang sudah tercatat. Saldo rekening akan dihitung ulang.'
          : 'Mendukung pengeluaran tunggal maupun rincian multi-item (split expense) dalam satu transaksi.'
      }
      onClose={() => setActiveModal(null)}
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-5">
        {error && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label htmlFor="exp-date" className="block text-xs font-medium text-slate-700 mb-1">
              Tanggal <span className="text-red-500">*</span>
            </label>
            <input
              id="exp-date"
              type="date"
              required
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="exp-paid" className="block text-xs font-medium text-slate-700 mb-1">
              Dibayar Melalui <span className="text-red-500">*</span>
            </label>
            <select
              id="exp-paid"
              required
              value={paidThrough}
              onChange={(e) => setPaidThrough(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
            >
              {paymentAccounts.map((b) => (
                <option key={b.accountId || b.accountName} value={b.accountName}>
                  {b.accountName}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="exp-ref" className="block text-xs font-medium text-slate-700 mb-1">
              No. Referensi
            </label>
            <input
              id="exp-ref"
              type="text"
              placeholder="Contoh: INV-001 / STRUK-12"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="exp-vendor" className="block text-xs font-medium text-slate-700 mb-1">
              Vendor / Penerima (Opsional)
            </label>
            <input
              id="exp-vendor"
              type="text"
              placeholder="Contoh: Superindo, PLN, Warung..."
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
            />
          </div>
          <div className="sm:col-span-2 min-w-0">
            <ProofUrlField id="exp-proof-url" value={proofUrl} onChange={setProofUrl} />
          </div>
        </div>

        {/* Multi-item expense table */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-slate-700">Rincian Item Pengeluaran</span>
            <span className="text-xs text-slate-500">{items.length} baris</span>
          </div>
          <div className="overflow-x-auto rounded-md border border-slate-200">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-600">
                  <th className="py-2 px-3 w-[34%]">Akun Pengeluaran *</th>
                  <th className="py-2 px-3 w-[36%]">Deskripsi</th>
                  <th className="py-2 px-3 w-[24%] text-right">Jumlah (IDR) *</th>
                  <th className="py-2 px-2 w-[6%]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item, idx) => (
                  <tr key={item.id}>
                    <td className="p-2">
                      <select
                        aria-label={`Akun pengeluaran baris ${idx + 1}`}
                        value={item.expenseAccount}
                        onChange={(e) => updateItem(item.id, 'expenseAccount', e.target.value)}
                        className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                      >
                        {groupedExpenseAccounts.map(([groupLabel, accNames]) => (
                          <optgroup key={groupLabel} label={groupLabel}>
                            {accNames.map((name) => (
                              <option key={name} value={name}>
                                {name}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        aria-label={`Deskripsi pengeluaran baris ${idx + 1}`}
                        placeholder="Keterangan singkat..."
                        value={item.expenseDescription}
                        onChange={(e) => updateItem(item.id, 'expenseDescription', e.target.value)}
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        aria-label={`Jumlah pengeluaran baris ${idx + 1}`}
                        placeholder="0"
                        value={item.expenseAmount}
                        onChange={(e) => updateItem(item.id, 'expenseAmount', e.target.value)}
                        className="w-full rounded border border-slate-300 px-2.5 py-1.5 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                      />
                    </td>
                    <td className="p-2 text-center">
                      <button
                        type="button"
                        onClick={() => removeItemRow(item.id)}
                        disabled={items.length <= 1}
                        aria-label={`Hapus baris ${idx + 1}`}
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

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            {!editing ? (
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#2F80ED] hover:bg-blue-50 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah Baris Item
              </button>
            ) : (
              <span className="text-xs text-slate-400">
                Mengedit 1 baris pengeluaran (Baris #{editing.rowIndex})
              </span>
            )}

            <div className="flex items-center gap-4 text-sm">
              <span className="text-slate-500">Total Pengeluaran:</span>
              <span className="font-mono text-base font-semibold tabular-nums text-red-600">
                {formatIDR(grandTotal)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batalkan
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
          >
            {isSubmitting ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Pengeluaran'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

/* ============================================================================
 * 2. Deposit Modal (Catat Setoran / Pemasukan)
 * ==========================================================================*/
function DepositModal({
  defaultAccount,
  defaultFromAccount,
  editing,
}: {
  defaultAccount?: string;
  defaultFromAccount?: string;
  editing?: Deposit;
}) {
  const { dataset, addDeposit, updateDeposit, setActiveModal, isSubmitting } = useFinance();

  const bankAccounts = useMemo(
    () => dataset.bankDetails.filter((b) => b.status === 'Active'),
    [dataset.bankDetails]
  );

  const sourceAccounts = useMemo(
    () => getEligibleDepositSourceAccounts(dataset.accounts),
    [dataset.accounts]
  );

  const groupedSourceAccounts = useMemo(() => {
    const order = ['Pendapatan', 'Piutang', 'Utang / Pinjaman Masuk', 'Tabungan & Aset', 'Ekuitas & Lainnya'];
    const groups = new Map<string, typeof sourceAccounts>();
    for (const label of order) groups.set(label, []);

    for (const acc of sourceAccounts) {
      let bucket = 'Ekuitas & Lainnya';
      if (acc.accountType === 'Income' || acc.accountType === 'Other Income') {
        bucket = 'Pendapatan';
      } else if (isReceivableAccount(acc, acc.accountName)) {
        bucket = 'Piutang';
      } else if (isPayableAccount(acc, acc.accountName)) {
        bucket = 'Utang / Pinjaman Masuk';
      } else if (isSavingsAccount(acc, acc.accountName) || acc.accountType === 'Other Current Asset') {
        bucket = 'Tabungan & Aset';
      }
      groups.get(bucket)!.push(acc);
    }
    return Array.from(groups.entries()).filter(([, list]) => list.length > 0);
  }, [sourceAccounts]);

  const [transactionDate, setTransactionDate] = useState(editing?.transactionDate?.slice(0, 10) || getTodayISO());
  const [fromAccount, setFromAccount] = useState(
    editing?.fromAccount || defaultFromAccount || sourceAccounts[0]?.accountName || 'Gaji.'
  );
  const [toAccount, setToAccount] = useState(
    editing?.toAccount ||
      defaultAccount ||
      bankAccounts.find((b) => b.isPrimary)?.accountName ||
      bankAccounts[0]?.accountName ||
      'BSI - Pribadi'
  );
  const [paymentMode, setPaymentMode] = useState(editing?.paymentMode || 'Transfer Bank');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [reference, setReference] = useState(editing?.reference ?? '');
  const [proofUrl, setProofUrl] = useState(editing?.proofUrl ?? '');
  const [total, setTotal] = useState(editing ? String(editing.total) : '');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const num = Number(total) || 0;
    if (!transactionDate || !fromAccount || !toAccount || !description.trim() || num <= 0) {
      setError('Mohon lengkapi semua kolom wajib dan pastikan jumlah setoran lebih dari 0.');
      return;
    }
    const proofCheck = validateProofUrlInput(proofUrl);
    if (!proofCheck.isValid) {
      setError(proofCheck.error || 'Link bukti pembayaran tidak valid.');
      return;
    }

    if (editing) {
      const ok = await updateDeposit({
        rowIndex: editing.rowIndex,
        transactionDate,
        fromAccount,
        toAccount,
        paymentMode,
        reference: reference.trim(),
        description: description.trim(),
        total: num,
        proofUrl: proofCheck.normalizedUrl,
      });
      if (ok) setActiveModal(null);
      return;
    }

    const ok = await addDeposit({
      transactionDate,
      fromAccount,
      toAccount,
      paymentMode,
      reference: reference.trim(),
      description: description.trim(),
      total: num,
      proofUrl: proofCheck.normalizedUrl,
    });
    if (ok) setActiveModal(null);
  };

  return (
    <ModalBackdrop
      title={editing ? 'Edit Setoran' : 'Catat Setoran'}
      subtitle={
        editing
          ? 'Perbarui detail setoran atau pemasukan yang sudah tercatat.'
          : 'Catat pemasukan pendapatan (Gaji, Fee, Penjualan) atau penerimaan pengembalian Piutang.'
      }
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label htmlFor="dep-date" className="block text-xs font-medium text-slate-700 mb-1">
              Tanggal <span className="text-red-500">*</span>
            </label>
            <input
              id="dep-date"
              type="date"
              required
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="dep-mode" className="block text-xs font-medium text-slate-700 mb-1">
              Mode Pembayaran
            </label>
            <select
              id="dep-mode"
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="Transfer Bank">Transfer Bank</option>
              <option value="Kas">Kas</option>
              <option value="E-Wallet">E-Wallet</option>
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="dep-from" className="block text-xs font-medium text-slate-700 mb-1">
              Dari Akun <span className="text-red-500">*</span>
            </label>
            <select
              id="dep-from"
              required
              value={fromAccount}
              onChange={(e) => setFromAccount(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            >
              {groupedSourceAccounts.map(([groupLabel, accs]) => (
                <optgroup key={groupLabel} label={groupLabel}>
                  {accs.map((acc) => (
                    <option key={acc.accountId || acc.accountName} value={acc.accountName}>
                      {acc.parentAccount ? `${acc.parentAccount} — ${acc.accountName}` : acc.accountName}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="dep-to" className="block text-xs font-medium text-slate-700 mb-1">
              Ke Rekening <span className="text-red-500">*</span>
            </label>
            <select
              id="dep-to"
              required
              value={toAccount}
              onChange={(e) => setToAccount(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            >
              {bankAccounts.map((b) => (
                <option key={b.accountId || b.accountName} value={b.accountName}>
                  {b.accountName}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="dep-amount" className="block text-xs font-medium text-slate-700 mb-1">
              Jumlah (IDR) <span className="text-red-500">*</span>
            </label>
            <input
              id="dep-amount"
              type="number"
              min="1"
              step="1"
              required
              placeholder="0"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="dep-ref" className="block text-xs font-medium text-slate-700 mb-1">
              No. Referensi
            </label>
            <input
              id="dep-ref"
              type="text"
              placeholder="Contoh: GJ-2611 / INV-115"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
        </div>

        <div className="min-w-0">
          <label htmlFor="dep-desc" className="block text-xs font-medium text-slate-700 mb-1">
            Deskripsi <span className="text-red-500">*</span>
          </label>
          <input
            id="dep-desc"
            type="text"
            required
            placeholder="Keterangan setoran / pemasukan..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
          />
        </div>

        <ProofUrlField id="dep-proof-url" value={proofUrl} onChange={setProofUrl} />

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batalkan
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
          >
            {isSubmitting ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Setoran'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

/* ============================================================================
 * 3. Transfer Dana Modal
 * ==========================================================================*/
function TransferModal({
  defaultFromAccount,
  defaultToAccount,
  editing,
}: {
  defaultFromAccount?: string;
  defaultToAccount?: string;
  editing?: Transfer;
}) {
  const { dataset, addTransfer, updateTransfer, setActiveModal, isSubmitting } = useFinance();

  const transferableAccounts = useMemo(
    () => getEligibleTransferAccounts(dataset.accounts),
    [dataset.accounts]
  );

  const groupedTransferAccounts = useMemo(() => {
    const order = ['Bank & Kas', 'Tabungan', 'Piutang', 'Utang', 'Aset & Kewajiban Lainnya'];
    const groups = new Map<string, typeof transferableAccounts>();
    for (const label of order) groups.set(label, []);

    for (const acc of transferableAccounts) {
      let bucket = 'Aset & Kewajiban Lainnya';
      if (acc.accountType === 'Bank' || acc.accountType === 'Cash' || acc.accountType === 'Credit Card') {
        bucket = 'Bank & Kas';
      } else if (isSavingsAccount(acc, acc.accountName)) {
        bucket = 'Tabungan';
      } else if (isReceivableAccount(acc, acc.accountName)) {
        bucket = 'Piutang';
      } else if (isPayableAccount(acc, acc.accountName)) {
        bucket = 'Utang';
      }
      groups.get(bucket)!.push(acc);
    }
    return Array.from(groups.entries()).filter(([, list]) => list.length > 0);
  }, [transferableAccounts]);

  const primaryBankName = dataset.bankDetails.find((b) => b.status === 'Active' && b.isPrimary)?.accountName;
  const bankCashList = transferableAccounts.filter(
    (a) => a.accountType === 'Bank' || a.accountType === 'Cash'
  );
  const initialFrom =
    editing?.fromAccount ||
    defaultFromAccount ||
    primaryBankName ||
    bankCashList[0]?.accountName ||
    transferableAccounts[0]?.accountName ||
    'BSI - Pribadi';
  const initialTo =
    editing?.toAccount ||
    defaultToAccount ||
    bankCashList.find((a) => a.accountName !== initialFrom)?.accountName ||
    transferableAccounts.find((a) => a.accountName !== initialFrom)?.accountName ||
    'Dana';

  const [transactionDate, setTransactionDate] = useState(editing?.transactionDate?.slice(0, 10) || getTodayISO());
  const [fromAccount, setFromAccount] = useState(initialFrom);
  const [toAccount, setToAccount] = useState(initialTo);
  const [total, setTotal] = useState(editing ? String(editing.total) : '');
  const [reference, setReference] = useState(editing?.reference ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [proofUrl, setProofUrl] = useState(editing?.proofUrl ?? '');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const num = Number(total) || 0;
    if (!transactionDate || !fromAccount || !toAccount) {
      setError('Tanggal, Dari Akun, dan Ke Akun wajib diisi.');
      return;
    }
    if (fromAccount === toAccount) {
      setError('Akun tujuan tidak boleh sama dengan akun asal.');
      return;
    }
    if (num <= 0) {
      setError('Jumlah transfer harus lebih dari 0.');
      return;
    }
    const proofCheck = validateProofUrlInput(proofUrl);
    if (!proofCheck.isValid) {
      setError(proofCheck.error || 'Link bukti pembayaran tidak valid.');
      return;
    }

    if (editing) {
      const ok = await updateTransfer({
        rowIndex: editing.rowIndex,
        transactionDate,
        fromAccount,
        toAccount,
        reference: reference.trim(),
        description: description.trim() || `Transfer ${fromAccount} ke ${toAccount}`,
        total: num,
        proofUrl: proofCheck.normalizedUrl,
      });
      if (ok) setActiveModal(null);
      return;
    }

    const ok = await addTransfer({
      transactionDate,
      fromAccount,
      toAccount,
      reference: reference.trim(),
      description: description.trim() || `Transfer ${fromAccount} ke ${toAccount}`,
      total: num,
      proofUrl: proofCheck.normalizedUrl,
    });
    if (ok) setActiveModal(null);
  };

  return (
    <ModalBackdrop
      title={editing ? 'Edit Transfer Dana' : 'Transfer Dana'}
      subtitle={
        editing
          ? 'Perbarui detail transfer dana yang sudah tercatat.'
          : 'Pindahkan saldo antar rekening Bank/Kas, alokasi Tabungan, pemberian/pelunasan Piutang, atau pembayaran Utang.'
      }
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label htmlFor="tr-date" className="block text-xs font-medium text-slate-700 mb-1">
              Tanggal <span className="text-red-500">*</span>
            </label>
            <input
              id="tr-date"
              type="date"
              required
              value={transactionDate}
              onChange={(e) => setTransactionDate(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="tr-amount" className="block text-xs font-medium text-slate-700 mb-1">
              Jumlah (IDR) <span className="text-red-500">*</span>
            </label>
            <input
              id="tr-amount"
              type="number"
              min="1"
              step="1"
              required
              placeholder="0"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="tr-from" className="block text-xs font-medium text-slate-700 mb-1">
              Dari Akun <span className="text-red-500">*</span>
            </label>
            <select
              id="tr-from"
              required
              value={fromAccount}
              onChange={(e) => setFromAccount(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            >
              {groupedTransferAccounts.map(([groupLabel, accs]) => (
                <optgroup key={groupLabel} label={groupLabel}>
                  {accs.map((acc) => (
                    <option key={acc.accountId || acc.accountName} value={acc.accountName}>
                      {acc.parentAccount ? `${acc.parentAccount} — ${acc.accountName}` : acc.accountName}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="tr-to" className="block text-xs font-medium text-slate-700 mb-1">
              Ke Akun <span className="text-red-500">*</span>
            </label>
            <select
              id="tr-to"
              required
              value={toAccount}
              onChange={(e) => setToAccount(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            >
              {groupedTransferAccounts.map(([groupLabel, accs]) => (
                <optgroup key={groupLabel} label={groupLabel}>
                  {accs.map((acc) => (
                    <option key={acc.accountId || acc.accountName} value={acc.accountName}>
                      {acc.parentAccount ? `${acc.parentAccount} — ${acc.accountName}` : acc.accountName}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label htmlFor="tr-ref" className="block text-xs font-medium text-slate-700 mb-1">
              No. Referensi
            </label>
            <input
              id="tr-ref"
              type="text"
              placeholder="Contoh: TRF-1125"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="tr-desc" className="block text-xs font-medium text-slate-700 mb-1">
              Deskripsi
            </label>
            <input
              id="tr-desc"
              type="text"
              placeholder="Catatan transfer dana..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
        </div>

        <ProofUrlField id="tr-proof-url" value={proofUrl} onChange={setProofUrl} />

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batalkan
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
          >
            {isSubmitting ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Transfer'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

/* ============================================================================
 * 4. Add / Edit Bank Account Modal (Tambahkan Bank atau Kartu Kredit)
 * ==========================================================================*/
function BankAccountModal({ editing }: { editing?: BankDetail }) {
  const { saveBankDetail, setActiveModal, isSubmitting } = useFinance();

  const [accountType, setAccountType] = useState<'Bank' | 'Cash' | 'Credit Card'>(
    editing?.accountType ?? 'Bank'
  );
  const [accountName, setAccountName] = useState(editing?.accountName ?? '');
  const [accountCode, setAccountCode] = useState('');
  const [currency, setCurrency] = useState('IDR');
  const [accountNumber, setAccountNumber] = useState(editing?.accountNumber ?? '');
  const [bankName, setBankName] = useState(editing?.bankName ?? '');
  const [bankIdentifierCode, setBankIdentifierCode] = useState(editing?.bankIdentifierCode ?? '');
  const [openingBalance, setOpeningBalance] = useState(
    editing ? String(editing.openingBalance) : '0'
  );
  const [openingBalanceDate, setOpeningBalanceDate] = useState(
    editing?.openingBalanceDate || getTodayISO()
  );
  const [description, setDescription] = useState(editing?.description ?? '');
  const [isPrimary, setIsPrimary] = useState(editing?.isPrimary ?? false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!accountName.trim()) {
      setError('Nama Akun wajib diisi.');
      return;
    }
    if (description.length > 500) {
      setError('Deskripsi maksimal 500 karakter.');
      return;
    }

    const ok = await saveBankDetail({
      accountId: editing?.accountId ?? '',
      accountName: accountName.trim(),
      accountType,
      bankName: bankName.trim() || (accountType === 'Cash' ? 'Kas Tunai' : accountName.trim()),
      accountNumber: accountNumber.trim(),
      bankIdentifierCode: bankIdentifierCode.trim(),
      openingBalance: Number(openingBalance) || 0,
      openingBalanceDate,
      isPrimary,
      status: editing?.status ?? 'Active',
      description: description.trim(),
    });
    if (ok) setActiveModal(null);
  };

  return (
    <ModalBackdrop
      title={editing ? `Edit Rekening — ${editing.accountName}` : 'Tambahkan Bank atau Kartu Kredit'}
      subtitle="Data tersimpan ke Detail_Rekening dan otomatis ditambahkan ke Bagan Akun jika belum ada."
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <span className="block text-xs font-medium text-slate-700 mb-2">
            Pilih Jenis Akun <span className="text-red-500">*</span>
          </span>
          <div className="flex flex-wrap gap-4">
            {(
              [
                { value: 'Bank', label: 'Bank / E-Wallet' },
                { value: 'Cash', label: 'Kas' },
                { value: 'Credit Card', label: 'Kartu Kredit' },
              ] as const
            ).map((opt) => (
              <label key={opt.value} className="inline-flex items-center gap-2 text-sm text-slate-800 cursor-pointer">
                <input
                  type="radio"
                  name="bankAccountType"
                  value={opt.value}
                  checked={accountType === opt.value}
                  onChange={() => setAccountType(opt.value)}
                  className="h-4 w-4 text-[#2F80ED] focus:ring-[#2F80ED]"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label htmlFor="bk-name" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Akun <span className="text-red-500">*</span>
            </label>
            <input
              id="bk-name"
              type="text"
              required
              placeholder="Contoh: BSI - Pribadi, Dana, Cash"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="bk-code" className="block text-xs font-medium text-slate-700 mb-1">
              Kode Akun (Opsional)
            </label>
            <input
              id="bk-code"
              type="text"
              placeholder="Contoh: 1150"
              value={accountCode}
              onChange={(e) => setAccountCode(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="bk-currency" className="block text-xs font-medium text-slate-700 mb-1">
              Mata Uang <span className="text-red-500">*</span>
            </label>
            <select
              id="bk-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="IDR">IDR - Indonesian Rupiah</option>
            </select>
          </div>
          <div className="min-w-0">
            <label htmlFor="bk-bankname" className="block text-xs font-medium text-slate-700 mb-1">
              Nama Bank
            </label>
            <input
              id="bk-bankname"
              type="text"
              placeholder="Contoh: Bank Syariah Indonesia"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="bk-number" className="block text-xs font-medium text-slate-700 mb-1">
              Nomor Rekening
            </label>
            <input
              id="bk-number"
              type="text"
              placeholder="Nomor rekening atau nomor HP e-wallet"
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="bk-bic" className="block text-xs font-medium text-slate-700 mb-1">
              Kode Pengenal Bank (Opsional)
            </label>
            <input
              id="bk-bic"
              type="text"
              placeholder="Contoh: BSIDIDJA / SWIFT"
              value={bankIdentifierCode}
              onChange={(e) => setBankIdentifierCode(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-sm font-mono text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="bk-opening" className="block text-xs font-medium text-slate-700 mb-1">
              Saldo Awal (Opening Balance)
            </label>
            <input
              id="bk-opening"
              type="number"
              step="1"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="bk-opendate" className="block text-xs font-medium text-slate-700 mb-1">
              Tanggal Saldo Awal
            </label>
            <input
              id="bk-opendate"
              type="date"
              value={openingBalanceDate}
              onChange={(e) => setOpeningBalanceDate(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="bk-desc" className="text-xs font-medium text-slate-700">
              Deskripsi
            </label>
            <span className="text-[11px] text-slate-400">{description.length}/500</span>
          </div>
          <textarea
            id="bk-desc"
            rows={2}
            maxLength={500}
            placeholder="Catatan penggunaan rekening ini..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={isPrimary}
            onChange={(e) => setIsPrimary(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#2F80ED] focus:ring-[#2F80ED]"
          />
          <span>Jadikan ini sebagai primer</span>
        </label>

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batalkan
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
          >
            {isSubmitting ? 'Menyimpan...' : 'Simpan'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

/* ============================================================================
 * 5. Reconciliation Modal (Rekonsiliasi Akun)
 * ==========================================================================*/
function ReconciliationModal({ accountName }: { accountName: string }) {
  const { dataset, addReconciliation, setActiveModal, isSubmitting } = useFinance();

  const [statementDate, setStatementDate] = useState(getTodayISO());
  const bookBalance = useMemo(
    () => calculateBankAccountBalance(dataset, accountName, statementDate),
    [dataset, accountName, statementDate]
  );
  const [closingBalanceBank, setClosingBalanceBank] = useState(String(bookBalance));
  const [notes, setNotes] = useState('');

  const parsedBankBalance = Number(closingBalanceBank) || 0;
  const difference = parsedBankBalance - bookBalance;

  const pastHistory = useMemo(
    () => dataset.reconciliations.filter((r) => r.accountName === accountName),
    [dataset.reconciliations, accountName]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await addReconciliation({
      accountName,
      statementDate,
      closingBalanceBank: parsedBankBalance,
      bookBalance,
      difference,
      notes: notes.trim(),
    });
    if (ok) setActiveModal(null);
  };

  return (
    <ModalBackdrop
      title={`Rekonsiliasi Akun — ${accountName}`}
      subtitle="Bandingkan saldo akhir rekening koran bank Anda dengan Saldo Buku Financial Manager Tools."
      onClose={() => setActiveModal(null)}
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="min-w-0">
            <label htmlFor="rec-date" className="block text-xs font-medium text-slate-700 mb-1">
              Tanggal Rekening Koran <span className="text-red-500">*</span>
            </label>
            <input
              id="rec-date"
              type="date"
              required
              value={statementDate}
              onChange={(e) => setStatementDate(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="rec-bank-bal" className="block text-xs font-medium text-slate-700 mb-1">
              Saldo Akhir di Bank (IDR) <span className="text-red-500">*</span>
            </label>
            <input
              id="rec-bank-bal"
              type="number"
              required
              step="1"
              value={closingBalanceBank}
              onChange={(e) => setClosingBalanceBank(e.target.value)}
              className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 text-right font-mono text-sm tabular-nums text-slate-900 focus:border-[#2F80ED] focus:outline-none"
            />
          </div>
        </div>

        {/* Live Difference Summary */}
        <div className="rounded-md border border-slate-200 bg-slate-50 p-4 space-y-2.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-slate-600">Saldo Buku per {formatDateID(statementDate)}</span>
            <span className="font-mono font-medium tabular-nums text-slate-900">
              {formatIDR(bookBalance)}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-600">Saldo Akhir di Bank</span>
            <span className="font-mono font-medium tabular-nums text-slate-900">
              {formatIDR(parsedBankBalance)}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-slate-200 pt-2.5">
            <span className="font-semibold text-slate-800">Selisih (Difference)</span>
            <span
              className={`inline-flex items-center gap-1.5 font-mono font-semibold tabular-nums ${
                difference === 0 ? 'text-emerald-600' : 'text-red-600'
              }`}
            >
              {difference === 0 ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <AlertCircle className="h-4 w-4" />
              )}
              {formatIDR(difference)}
            </span>
          </div>
        </div>

        <div>
          <label htmlFor="rec-notes" className="block text-xs font-medium text-slate-700 mb-1">
            Catatan
          </label>
          <textarea
            id="rec-notes"
            rows={2}
            placeholder="Catatan pemeriksaan rekening koran..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
          />
        </div>

        {pastHistory.length > 0 && (
          <div className="border-t border-slate-200 pt-3">
            <p className="text-xs font-semibold text-slate-600 mb-2">Riwayat Rekonsiliasi Terakhir</p>
            <div className="max-h-32 overflow-y-auto divide-y divide-slate-100 rounded border border-slate-200 text-xs">
              {pastHistory.map((item) => (
                <div key={item.reconciliationId} className="flex items-center justify-between px-3 py-2 bg-white">
                  <div>
                    <span className="font-medium text-slate-800">{formatDateID(item.statementDate)}</span>
                    {item.notes && <span className="text-slate-500"> · {item.notes}</span>}
                  </div>
                  <span
                    className={`font-mono tabular-nums font-medium ${
                      item.difference === 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {item.difference === 0 ? 'Cocok (Rp 0)' : `Selisih ${formatIDR(item.difference)}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Batalkan
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
          >
            {isSubmitting ? 'Menyimpan...' : 'Simpan Rekonsiliasi'}
          </button>
        </div>
      </form>
    </ModalBackdrop>
  );
}

export function ActiveModalsHost() {
  const { activeModal } = useFinance();
  if (!activeModal) return null;

  switch (activeModal.type) {
    case 'expense':
      return <ExpenseModal defaultAccount={activeModal.defaultAccount} editing={activeModal.editing} />;
    case 'deposit':
      return (
        <DepositModal
          defaultAccount={activeModal.defaultAccount}
          defaultFromAccount={activeModal.defaultFromAccount}
          editing={activeModal.editing}
        />
      );
    case 'transfer':
      return (
        <TransferModal
          defaultFromAccount={activeModal.defaultFromAccount}
          defaultToAccount={activeModal.defaultToAccount}
          editing={activeModal.editing}
        />
      );
    case 'bank-account':
      return <BankAccountModal editing={activeModal.editing} />;
    case 'reconcile':
      return <ReconciliationModal accountName={activeModal.accountName} />;
    default:
      return null;
  }
}
