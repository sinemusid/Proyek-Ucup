import React, { useMemo, useState } from 'react';
import { AlertCircle, CornerDownRight, Pencil, Plus, Power, Search, X } from 'lucide-react';
import { useFinance } from '../context/FinanceContext';
import type { Account, AccountStatus, AccountType } from '../types/finance';
import {
  ACCOUNT_TYPE_OPTIONS,
  getAccountCategoryGroup,
  translateAccountType,
} from '../utils/formatters';

type CoaFilter = 'Active' | 'All' | 'Aset' | 'Liabilitas' | 'Ekuitas' | 'Pendapatan' | 'Beban';

interface TreeRow {
  account: Account;
  depth: number;
}

export function ChartOfAccountsView() {
  const { dataset, addAccount, updateAccountStatus, openReport, isSubmitting } = useFinance();

  const [filter, setFilter] = useState<CoaFilter>('Active');
  const [searchTerm, setSearchTerm] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  // Modal Form State
  const [accountType, setAccountType] = useState<AccountType>('Expense');
  const [accountName, setAccountName] = useState('');
  const [isSubAccount, setIsSubAccount] = useState(false);
  const [parentAccount, setParentAccount] = useState('');
  const [accountCode, setAccountCode] = useState('');
  const [description, setDescription] = useState('');
  const [accountStatus, setAccountStatus] = useState<AccountStatus>('Active');
  const [formError, setFormError] = useState('');

  // Build hierarchical Parent-Child tree ordered neatly by accountCode / name
  const treeRows = useMemo<TreeRow[]>(() => {
    const q = searchTerm.trim().toLowerCase();

    const matchesFilter = (a: Account) => {
      if (filter === 'Active' && a.accountStatus !== 'Active') return false;
      if (
        filter !== 'Active' &&
        filter !== 'All' &&
        getAccountCategoryGroup(a.accountType) !== filter
      ) {
        return false;
      }
      return true;
    };

    const filtered = dataset.accounts.filter(matchesFilter);
    const byName = new Map(filtered.map((a) => [a.accountName, a]));
    const childrenMap = new Map<string, Account[]>();

    for (const acc of filtered) {
      if (acc.parentAccount && byName.has(acc.parentAccount)) {
        const list = childrenMap.get(acc.parentAccount) ?? [];
        list.push(acc);
        childrenMap.set(acc.parentAccount, list);
      }
    }

    const sortFn = (a: Account, b: Account) => {
      const codeCmp = (a.accountCode || '9999').localeCompare(b.accountCode || '9999');
      return codeCmp !== 0 ? codeCmp : a.accountName.localeCompare(b.accountName);
    };

    const roots = filtered
      .filter((a) => !a.parentAccount || !byName.has(a.parentAccount))
      .sort(sortFn);

    const flat: TreeRow[] = [];
    const visited = new Set<string>();

    const walk = (acc: Account, depth: number) => {
      if (visited.has(acc.accountName)) return;
      visited.add(acc.accountName);
      flat.push({ account: acc, depth });
      const kids = (childrenMap.get(acc.accountName) ?? []).sort(sortFn);
      for (const k of kids) {
        walk(k, depth + 1);
      }
    };

    for (const root of roots) {
      walk(root, 0);
    }

    if (!q) return flat;
    return flat.filter(
      ({ account: a }) =>
        a.accountName.toLowerCase().includes(q) ||
        a.accountCode.toLowerCase().includes(q) ||
        a.parentAccount.toLowerCase().includes(q) ||
        translateAccountType(a.accountType).toLowerCase().includes(q)
    );
  }, [dataset.accounts, filter, searchTerm]);

  const parentCandidates = useMemo(
    () =>
      dataset.accounts.filter(
        (a) =>
          a.accountType === accountType &&
          a.accountName !== editingAccount?.accountName &&
          !a.parentAccount
      ),
    [dataset.accounts, accountType, editingAccount]
  );

  const openCreateModal = () => {
    setEditingAccount(null);
    setAccountType('Expense');
    setAccountName('');
    setIsSubAccount(false);
    setParentAccount('');
    setAccountCode('');
    setDescription('');
    setAccountStatus('Active');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (acc: Account) => {
    setEditingAccount(acc);
    setAccountType((acc.accountType as AccountType) || 'Expense');
    setAccountName(acc.accountName);
    setIsSubAccount(Boolean(acc.parentAccount));
    setParentAccount(acc.parentAccount || '');
    setAccountCode(acc.accountCode || '');
    setDescription(acc.description || '');
    setAccountStatus(acc.accountStatus);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!accountName.trim()) {
      setFormError('Nama Akun wajib diisi.');
      return;
    }
    if (isSubAccount && !parentAccount) {
      setFormError('Pilih Akun Induk untuk sub-akun ini.');
      return;
    }
    const duplicate = dataset.accounts.some(
      (a) =>
        a.accountName.toLowerCase() === accountName.trim().toLowerCase() &&
        a.accountId !== editingAccount?.accountId
    );
    if (duplicate) {
      setFormError('Nama akun sudah terdaftar di Bagan Akun.');
      return;
    }

    const ok = await addAccount({
      accountId: editingAccount?.accountId,
      accountName: accountName.trim(),
      accountCode: accountCode.trim(),
      description: description.trim(),
      accountType,
      parentAccount: isSubAccount ? parentAccount : '',
      accountStatus,
    });
    if (ok) setModalOpen(false);
  };

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">Bagan Akun</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Struktur akun hierarkis (induk dan sub-akun) untuk pencatatan akuntansi Financial Manager Tools.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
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
              aria-label="Filter kategori Bagan Akun"
              value={filter}
              onChange={(e) => setFilter(e.target.value as CoaFilter)}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 focus:border-[#2F80ED] focus:outline-none"
            >
              <option value="Active">Akun Aktif</option>
              <option value="All">Semua Akun</option>
              <option value="Aset">Aset</option>
              <option value="Liabilitas">Liabilitas</option>
              <option value="Ekuitas">Ekuitas</option>
              <option value="Pendapatan">Pendapatan</option>
              <option value="Beban">Beban</option>
            </select>
            <span className="text-xs text-slate-500">{treeRows.length} akun</span>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="search"
              placeholder="Cari nama akun, kode, atau jenis..."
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
                <th className="py-2.5 px-5">Nama Akun</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Kode Akun</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Jenis Akun</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Nama Akun Induk</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-5 text-right whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {treeRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-400">
                    Tidak ada akun yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                treeRows.map(({ account: acc, depth }) => (
                  <tr
                    key={acc.accountId || acc.accountName}
                    className={`hover:bg-slate-50/70 transition-colors ${
                      acc.accountStatus === 'Inactive' ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="py-3 px-5">
                      <div
                        className="flex items-center gap-2"
                        style={{ paddingLeft: `${depth * 24}px` }}
                      >
                        {depth > 0 && (
                          <CornerDownRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        )}
                        <button
                          type="button"
                          onClick={() => openReport('general-ledger', acc.accountName)}
                          className={`text-left hover:text-[#2F80ED] hover:underline transition-colors ${
                            depth === 0 ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'
                          }`}
                        >
                          {acc.accountName}
                        </button>
                      </div>
                      {acc.description && (
                        <p
                          className="text-xs text-slate-400 mt-0.5 truncate max-w-md"
                          style={{ paddingLeft: `${depth * 24 + (depth > 0 ? 22 : 0)}px` }}
                        >
                          {acc.description}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {acc.accountCode || '-'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                      {translateAccountType(acc.accountType)}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
                      {acc.parentAccount || '-'}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          acc.accountStatus === 'Active' ? 'text-emerald-600' : 'text-slate-400'
                        }`}
                      >
                        {acc.accountStatus === 'Active' ? 'Aktif' : 'Tidak Aktif'}
                      </span>
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(acc)}
                          aria-label={`Edit akun ${acc.accountName}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void updateAccountStatus(
                              acc.accountId,
                              acc.accountStatus === 'Active' ? 'Inactive' : 'Active'
                            )
                          }
                          aria-label={`${
                            acc.accountStatus === 'Active' ? 'Nonaktifkan' : 'Aktifkan'
                          } akun ${acc.accountName}`}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          <Power className="h-3 w-3" />
                          {acc.accountStatus === 'Active' ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Create / Edit Account Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingAccount ? 'Edit Akun' : 'Buat Akun Baru'}
        >
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-slate-900">
                {editingAccount ? `Edit Akun — ${editingAccount.accountName}` : 'Buat Akun Baru'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Tutup modal akun"
                className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {formError && (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label htmlFor="coa-type" className="block text-xs font-medium text-slate-700 mb-1">
                  Jenis Akun <span className="text-red-500">*</span>
                </label>
                <select
                  id="coa-type"
                  required
                  value={accountType}
                  onChange={(e) => {
                    setAccountType(e.target.value as AccountType);
                    setParentAccount('');
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                >
                  {ACCOUNT_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.group} — {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="coa-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Akun <span className="text-red-500">*</span>
                </label>
                <input
                  id="coa-name"
                  type="text"
                  required
                  placeholder="Contoh: Piutang - Klien Baru, Konsumsi..."
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSubAccount}
                  onChange={(e) => {
                    setIsSubAccount(e.target.checked);
                    if (!e.target.checked) setParentAccount('');
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-[#2F80ED]"
                />
                <span>Jadikan ini sebagai sub-akun</span>
              </label>

              {isSubAccount && (
                <div>
                  <label htmlFor="coa-parent" className="block text-xs font-medium text-slate-700 mb-1">
                    Akun Induk <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="coa-parent"
                    required
                    value={parentAccount}
                    onChange={(e) => setParentAccount(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                  >
                    <option value="">-- Pilih Akun Induk --</option>
                    {parentCandidates.map((p) => (
                      <option key={p.accountId || p.accountName} value={p.accountName}>
                        {p.accountName}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label htmlFor="coa-code" className="block text-xs font-medium text-slate-700 mb-1">
                    Kode Akun
                  </label>
                  <input
                    id="coa-code"
                    type="text"
                    placeholder="Contoh: 6107"
                    value={accountCode}
                    onChange={(e) => setAccountCode(e.target.value)}
                    className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 px-3 font-mono text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor="coa-status" className="block text-xs font-medium text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    id="coa-status"
                    value={accountStatus}
                    onChange={(e) => setAccountStatus(e.target.value as AccountStatus)}
                    className="block w-full min-w-0 max-w-full box-border h-10 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                  >
                    <option value="Active">Aktif</option>
                    <option value="Inactive">Tidak Aktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="coa-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  Deskripsi
                </label>
                <textarea
                  id="coa-desc"
                  rows={2}
                  placeholder="Penjelasan singkat penggunaan akun ini..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-[#2F80ED] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batalkan
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
