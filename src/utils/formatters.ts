import type { AccountType } from '../types/finance';

/**
 * Format numeric amount to Indonesian Rupiah with dot thousands separator.
 * Example: 48101 -> "Rp 48.101", -15000 -> "-Rp 15.000"
 */
export function formatIDR(amount: number, prefix: 'Rp' | 'IDR' | '' = 'Rp'): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (!prefix) {
    return isNegative ? `-${formatted}` : formatted;
  }
  return isNegative ? `-${prefix} ${formatted}` : `${prefix} ${formatted}`;
}

/**
 * Format compact IDR for chart axes (e.g. 2.500.000 -> "2,5 jt", 500.000 -> "500 rb")
 */
export function formatCompactIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    const val = abs / 1_000_000;
    return `${sign}${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1).replace('.', ',')} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000)} rb`;
  }
  return `${sign}${Math.round(abs)}`;
}

/**
 * Format YYYY-MM-DD to DD/MM/YYYY for Indonesian UI display.
 */
export function formatDateID(isoDate: string): string {
  if (!isoDate) return '-';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
}

/**
 * Format YYYY-MM-DD to Indonesian month short name (e.g., "Nov 2026")
 */
const MONTHS_SHORT_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const MONTHS_LONG_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

export function formatMonthShortID(year: number, monthIndex0: number): string {
  return `${MONTHS_SHORT_ID[monthIndex0] ?? ''} ${year}`;
}

export function formatDateLongID(isoDate: string): string {
  if (!isoDate) return '-';
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${d} ${MONTHS_LONG_ID[m - 1] ?? ''} ${y}`;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseISODate(isoDate: string): Date {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  return new Date(y || 2026, (m || 1) - 1, d || 1);
}

export function getTodayISO(): string {
  return toISODate(new Date());
}

export function translateAccountType(type: string): string {
  const map: Record<string, string> = {
    Cash: 'Kas',
    Bank: 'Bank',
    'Credit Card': 'Kartu Kredit',
    'Accounts Receivable': 'Piutang Usaha',
    'Other Current Asset': 'Aset Lancar Lain-Lain',
    Stock: 'Persediaan / Stok',
    'Fixed Asset': 'Aset Tetap',
    'Accounts Payable': 'Utang Usaha',
    'Other Current Liability': 'Utang / Liabilitas Lancar',
    'Other Liability': 'Liabilitas Lain-Lain',
    'Long Term Liability': 'Liabilitas Jangka Panjang',
    Equity: 'Ekuitas',
    Income: 'Pendapatan',
    'Other Income': 'Pendapatan Lain-Lain',
    'Cost Of Goods Sold': 'HPP (Harga Pokok Penjualan)',
    Expense: 'Beban',
    'Other Expense': 'Beban Lain-Lain',
  };
  return map[type] ?? type;
}

export const ACCOUNT_TYPE_OPTIONS: Array<{ value: AccountType; label: string; group: string }> = [
  { value: 'Cash', label: 'Kas', group: 'Aset' },
  { value: 'Bank', label: 'Bank', group: 'Aset' },
  { value: 'Accounts Receivable', label: 'Piutang Usaha', group: 'Aset' },
  { value: 'Other Current Asset', label: 'Aset Lancar Lain-Lain', group: 'Aset' },
  { value: 'Stock', label: 'Persediaan / Stok', group: 'Aset' },
  { value: 'Fixed Asset', label: 'Aset Tetap', group: 'Aset' },
  { value: 'Credit Card', label: 'Kartu Kredit', group: 'Liabilitas' },
  { value: 'Accounts Payable', label: 'Utang Usaha', group: 'Liabilitas' },
  { value: 'Other Current Liability', label: 'Utang / Liabilitas Lancar', group: 'Liabilitas' },
  { value: 'Other Liability', label: 'Liabilitas Lain-Lain', group: 'Liabilitas' },
  { value: 'Long Term Liability', label: 'Liabilitas Jangka Panjang', group: 'Liabilitas' },
  { value: 'Equity', label: 'Ekuitas', group: 'Ekuitas' },
  { value: 'Income', label: 'Pendapatan', group: 'Pendapatan' },
  { value: 'Other Income', label: 'Pendapatan Lain-Lain', group: 'Pendapatan' },
  { value: 'Cost Of Goods Sold', label: 'HPP (Harga Pokok Penjualan)', group: 'Beban' },
  { value: 'Expense', label: 'Beban', group: 'Beban' },
  { value: 'Other Expense', label: 'Beban Lain-Lain', group: 'Beban' },
];

export function getAccountCategoryGroup(type: string): 'Aset' | 'Liabilitas' | 'Ekuitas' | 'Pendapatan' | 'Beban' {
  switch (type) {
    case 'Cash':
    case 'Bank':
    case 'Accounts Receivable':
    case 'Other Current Asset':
    case 'Stock':
    case 'Fixed Asset':
      return 'Aset';
    case 'Credit Card':
    case 'Accounts Payable':
    case 'Other Current Liability':
    case 'Other Liability':
    case 'Long Term Liability':
      return 'Liabilitas';
    case 'Equity':
      return 'Ekuitas';
    case 'Income':
    case 'Other Income':
      return 'Pendapatan';
    case 'Cost Of Goods Sold':
    case 'Expense':
    case 'Other Expense':
    default:
      return 'Beban';
  }
}

/**
 * Download rows as UTF-8 BOM CSV file ready for Excel / Google Sheets.
 */
export function downloadCSV(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
