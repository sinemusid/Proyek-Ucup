import type {
  Account,
  BankDetail,
  ComparisonMode,
  DateRangePreset,
  FinanceDataset,
  JournalLine,
  ReportBasis,
  ReportFilter,
} from '../types/finance';
import { formatMonthShortID, parseISODate, toISODate } from './formatters';
import { sanitizeProofUrl } from './proofLink';
import { compareSameDayChronological, type TransactionOrderMap } from './transactionOrder';

export interface LedgerEntry {
  id: string;
  orderKey: string;
  sheetKey: 'deposits' | 'expenses' | 'transfers' | 'journals' | 'opening';
  rowIndex?: number;
  date: string; // YYYY-MM-DD
  reference: string;
  type: 'Setoran' | 'Pengeluaran' | 'Transfer Masuk' | 'Transfer Keluar' | 'Jurnal Manual' | 'Saldo Awal';
  counterpart: string;
  description: string;
  status: string;
  deposit: number; // Debit for asset accounts (money in)
  withdrawal: number; // Credit for asset accounts (money out)
  runningBalance: number;
  proofUrl?: string;
}

export interface GeneralLedgerEntry {
  id: string;
  date: string;
  source: 'Setoran' | 'Pengeluaran' | 'Transfer Dana' | 'Jurnal Manual' | 'Saldo Awal';
  reference: string;
  counterpart: string;
  description: string;
  debit: number;
  credit: number;
  runningBalance: number;
  proofUrl?: string;
}

export interface ReportLineItem {
  accountName: string;
  accountCode: string;
  accountType: string;
  parentAccount: string;
  amount: number;
  compareAmount?: number;
  children?: ReportLineItem[];
}

export interface ProfitAndLossReport {
  startDate: string;
  endDate: string;
  compareStartDate?: string;
  compareEndDate?: string;
  incomeGroups: ReportLineItem[];
  totalIncome: number;
  compareTotalIncome?: number;
  cogsGroups: ReportLineItem[];
  totalCogs: number;
  compareTotalCogs?: number;
  grossProfit: number;
  compareGrossProfit?: number;
  expenseGroups: ReportLineItem[];
  totalExpense: number;
  compareTotalExpense?: number;
  netProfit: number;
  compareNetProfit?: number;
}

export interface BalanceSheetReport {
  asOfDate: string;
  compareAsOfDate?: string;
  cashAndBank: ReportLineItem[];
  totalCashAndBank: number;
  compareTotalCashAndBank?: number;
  savingsAndReceivables: ReportLineItem[];
  totalSavingsAndReceivables: number;
  compareTotalSavingsAndReceivables?: number;
  otherAssets: ReportLineItem[];
  totalOtherAssets: number;
  compareTotalOtherAssets?: number;
  totalAssets: number;
  compareTotalAssets?: number;
  liabilities: ReportLineItem[];
  totalLiabilities: number;
  compareTotalLiabilities?: number;
  equityItems: ReportLineItem[];
  totalEquity: number;
  compareTotalEquity?: number;
  totalLiabilitiesAndEquity: number;
  compareTotalLiabilitiesAndEquity?: number;
}

export interface CashFlowLine {
  label: string;
  amount: number;
  compareAmount?: number;
}

export interface CashFlowReport {
  startDate: string;
  endDate: string;
  compareStartDate?: string;
  compareEndDate?: string;
  openingCash: number;
  compareOpeningCash?: number;
  operatingLines: CashFlowLine[];
  netOperating: number;
  compareNetOperating?: number;
  investingLines: CashFlowLine[];
  netInvesting: number;
  compareNetInvesting?: number;
  financingLines: CashFlowLine[];
  netFinancing: number;
  compareNetFinancing?: number;
  netChange: number;
  compareNetChange?: number;
  closingCash: number;
  compareClosingCash?: number;
}

export interface ArApAccountSummary {
  accountName: string;
  parentAccount: string;
  accountType: string;
  balance: number;
  transactionCount: number;
  lastDate: string;
}

export interface DashboardRecentTransaction {
  id: string;
  orderKey: string;
  sheetKey: 'deposits' | 'expenses' | 'transfers';
  rowIndex: number;
  date: string;
  kind: 'Setoran' | 'Pengeluaran' | 'Transfer';
  title: string;
  subtitle: string;
  accountName: string;
  amount: number; // positive for deposit, negative for expense, neutral for transfer
  proofUrl?: string;
}

// Helper: Normalize account lookup map
export function buildAccountMap(accounts: Account[]): Map<string, Account> {
  const map = new Map<string, Account>();
  for (const acc of accounts) {
    map.set(acc.accountName, acc);
  }
  return map;
}

export function isDebitNormalAccount(accountType: string): boolean {
  return (
    accountType === 'Cash' ||
    accountType === 'Bank' ||
    accountType === 'Accounts Receivable' ||
    accountType === 'Other Current Asset' ||
    accountType === 'Stock' ||
    accountType === 'Fixed Asset' ||
    accountType === 'Cost Of Goods Sold' ||
    accountType === 'Expense' ||
    accountType === 'Other Expense'
  );
}

export function isIncomeType(accountType: string): boolean {
  return accountType === 'Income' || accountType === 'Other Income';
}

export function isCogsType(accountType: string): boolean {
  return accountType === 'Cost Of Goods Sold';
}

export function isExpenseType(accountType: string): boolean {
  return accountType === 'Expense' || accountType === 'Other Expense';
}

export function isCashOrBankType(accountType: string): boolean {
  return accountType === 'Cash' || accountType === 'Bank';
}

export function isReceivableAccount(acc: Account | undefined, name: string): boolean {
  const lowerName = name.toLowerCase();
  const lowerParent = (acc?.parentAccount ?? '').toLowerCase();
  const type = acc?.accountType ?? '';
  return (
    lowerParent === 'piutang' ||
    lowerName === 'piutang' ||
    lowerName.startsWith('piutang') ||
    type === 'Accounts Receivable'
  );
}

export function isPayableAccount(acc: Account | undefined, name: string): boolean {
  const lowerName = name.toLowerCase();
  const lowerParent = (acc?.parentAccount ?? '').toLowerCase();
  const type = acc?.accountType ?? '';
  return (
    lowerParent === 'utang' ||
    lowerName === 'utang' ||
    lowerName.startsWith('utang') ||
    type === 'Accounts Payable' ||
    type === 'Other Current Liability' ||
    type === 'Other Liability' ||
    type === 'Long Term Liability'
  );
}

export function isSavingsAccount(acc: Account | undefined, name: string): boolean {
  const lowerName = name.toLowerCase();
  const lowerParent = (acc?.parentAccount ?? '').toLowerCase();
  return lowerParent === 'tabungan' || lowerName === 'tabungan' || lowerName.startsWith('tabungan');
}

function journalMatchesBasis(line: JournalLine, basis?: ReportBasis): boolean {
  if (line.status !== 'Published') return false;
  if (!basis) return true;
  if (line.reportingMethod === 'Akrual maupun Kas' || !line.reportingMethod) return true;
  if (basis === 'Akrual') return line.reportingMethod === 'Hanya Akrual';
  if (basis === 'Kas') return line.reportingMethod === 'Hanya Kas';
  return true;
}

function inDateRange(date: string, startDate?: string, endDate?: string): boolean {
  if (!date) return false;
  const d = date.slice(0, 10);
  if (startDate && d < startDate) return false;
  if (endDate && d > endDate) return false;
  return true;
}

/**
 * Resolve date range presets cleanly given a reference date (defaults to today).
 */
export function getDateRangeFromPreset(
  preset: DateRangePreset,
  refDate: Date = new Date(),
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string } {
  const y = refDate.getFullYear();
  const m = refDate.getMonth();
  const d = refDate.getDate();
  const today = toISODate(refDate);

  switch (preset) {
    case 'today':
      return { startDate: today, endDate: today };
    case 'this-week': {
      const dayOfWeek = refDate.getDay(); // 0=Sun
      const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const monday = new Date(y, m, d - diffToMonday);
      const sunday = new Date(y, m, d - diffToMonday + 6);
      return { startDate: toISODate(monday), endDate: toISODate(sunday) };
    }
    case 'this-month': {
      const start = new Date(y, m, 1);
      const end = new Date(y, m + 1, 0);
      return { startDate: toISODate(start), endDate: toISODate(end) };
    }
    case 'month-to-date': {
      const start = new Date(y, m, 1);
      return { startDate: toISODate(start), endDate: today };
    }
    case 'previous-month': {
      const start = new Date(y, m - 1, 1);
      const end = new Date(y, m, 0);
      return { startDate: toISODate(start), endDate: toISODate(end) };
    }
    case 'this-quarter': {
      const qStartMonth = Math.floor(m / 3) * 3;
      const start = new Date(y, qStartMonth, 1);
      const end = new Date(y, qStartMonth + 3, 0);
      return { startDate: toISODate(start), endDate: toISODate(end) };
    }
    case 'quarter-to-date': {
      const qStartMonth = Math.floor(m / 3) * 3;
      const start = new Date(y, qStartMonth, 1);
      return { startDate: toISODate(start), endDate: today };
    }
    case 'this-year': {
      return { startDate: `${y}-01-01`, endDate: `${y}-12-31` };
    }
    case 'all-time': {
      return { startDate: '2000-01-01', endDate: '2099-12-31' };
    }
    case 'custom': {
      return {
        startDate: customStart || toISODate(new Date(y, m, 1)),
        endDate: customEnd || today,
      };
    }
  }
}

export function getComparisonDateRange(
  startDate: string,
  endDate: string,
  mode: ComparisonMode
): { startDate: string; endDate: string } | null {
  if (mode === 'none') return null;
  const start = parseISODate(startDate);
  const end = parseISODate(endDate);

  if (mode === 'previous-year') {
    const prevStart = new Date(start.getFullYear() - 1, start.getMonth(), start.getDate());
    const prevEnd = new Date(end.getFullYear() - 1, end.getMonth(), end.getDate());
    return { startDate: toISODate(prevStart), endDate: toISODate(prevEnd) };
  }

  // previous-period: check if full calendar month(s)
  const isFirstOfMonth = start.getDate() === 1;
  const nextDayAfterEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  const isEndOfMonth = nextDayAfterEnd.getDate() === 1;

  if (isFirstOfMonth && isEndOfMonth) {
    const monthsDiff =
      (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1;
    const prevStart = new Date(start.getFullYear(), start.getMonth() - monthsDiff, 1);
    const prevEnd = new Date(start.getFullYear(), start.getMonth(), 0);
    return { startDate: toISODate(prevStart), endDate: toISODate(prevEnd) };
  }

  const msPerDay = 86_400_000;
  const spanDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / msPerDay) + 1);
  const prevEnd = new Date(start.getTime() - msPerDay);
  const prevStart = new Date(prevEnd.getTime() - (spanDays - 1) * msPerDay);
  return { startDate: toISODate(prevStart), endDate: toISODate(prevEnd) };
}

/**
 * Exact Bank / Cash account balance formula per specification:
 * Opening Balance + Deposits (toAccount) + Transfers In (toAccount)
 * - Expenses (paidThrough) - Transfers Out (fromAccount)
 * + Net Published Manual Journals (Debit - Credit)
 */
export function calculateBankAccountBalance(
  dataset: FinanceDataset,
  accountName: string,
  asOfDate?: string
): number {
  const detail = dataset.bankDetails.find((b) => b.accountName === accountName);
  let balance = 0;

  if (detail) {
    const openDate = detail.openingBalanceDate?.slice(0, 10) || '1900-01-01';
    if (!asOfDate || openDate <= asOfDate) {
      balance += Number(detail.openingBalance) || 0;
    }
  }

  for (const dep of dataset.deposits) {
    if (dep.toAccount === accountName && inDateRange(dep.transactionDate, undefined, asOfDate)) {
      balance += Number(dep.total) || 0;
    }
  }

  for (const tr of dataset.transfers) {
    if (!inDateRange(tr.transactionDate, undefined, asOfDate)) continue;
    if (tr.toAccount === accountName) {
      balance += Number(tr.total) || 0;
    }
    if (tr.fromAccount === accountName) {
      balance -= Number(tr.total) || 0;
    }
  }

  for (const exp of dataset.expenses) {
    if (exp.paidThrough === accountName && inDateRange(exp.expenseDate, undefined, asOfDate)) {
      balance -= Number(exp.expenseAmount) || 0;
    }
  }

  for (const jl of dataset.journals) {
    if (
      jl.status === 'Published' &&
      jl.accountName === accountName &&
      inDateRange(jl.journalDate, undefined, asOfDate)
    ) {
      balance += (Number(jl.debit) || 0) - (Number(jl.credit) || 0);
    }
  }

  return balance;
}

/**
 * Build chronological running ledger for a Bank/Cash account.
 */
export function getBankAccountLedger(
  dataset: FinanceDataset,
  accountName: string,
  orderMap: TransactionOrderMap = {}
): LedgerEntry[] {
  const detail = dataset.bankDetails.find((b) => b.accountName === accountName);
  const raw: Array<Omit<LedgerEntry, 'runningBalance'> & { sortOrder: number }> = [];

  if (detail && (detail.openingBalance !== 0 || detail.openingBalanceDate)) {
    raw.push({
      id: `opening-${detail.accountId || accountName}`,
      orderKey: `opening-${detail.accountId || accountName}`,
      sheetKey: 'opening',
      date: detail.openingBalanceDate || '2026-01-01',
      reference: '-',
      type: 'Saldo Awal',
      counterpart: 'Saldo Awal Ekuitas',
      description: 'Saldo awal rekening',
      status: 'Manual',
      deposit: detail.openingBalance >= 0 ? detail.openingBalance : 0,
      withdrawal: detail.openingBalance < 0 ? Math.abs(detail.openingBalance) : 0,
      sortOrder: 0,
    });
  }

  for (const dep of dataset.deposits) {
    if (dep.toAccount === accountName) {
      raw.push({
        id: `dep-${dep.rowIndex}`,
        orderKey: `dep-${dep.rowIndex}`,
        sheetKey: 'deposits',
        rowIndex: dep.rowIndex,
        date: dep.transactionDate,
        reference: dep.reference || '-',
        type: 'Setoran',
        counterpart: dep.fromAccount,
        description: dep.description || `Setoran dari ${dep.fromAccount}`,
        status: 'Manual',
        deposit: Number(dep.total) || 0,
        withdrawal: 0,
        proofUrl: sanitizeProofUrl(dep.proofUrl) || undefined,
        sortOrder: 1,
      });
    }
  }

  for (const exp of dataset.expenses) {
    if (exp.paidThrough === accountName) {
      raw.push({
        id: `exp-${exp.rowIndex}`,
        orderKey: `exp-${exp.rowIndex}`,
        sheetKey: 'expenses',
        rowIndex: exp.rowIndex,
        date: exp.expenseDate,
        reference: exp.reference || (exp.entryNumber ? `EXP-${exp.entryNumber}` : '-'),
        type: 'Pengeluaran',
        counterpart: exp.expenseAccount,
        description: exp.expenseDescription || exp.expenseAccount,
        status: 'Manual',
        deposit: 0,
        withdrawal: Number(exp.expenseAmount) || 0,
        proofUrl: sanitizeProofUrl(exp.proofUrl) || undefined,
        sortOrder: 2,
      });
    }
  }

  for (const tr of dataset.transfers) {
    if (tr.toAccount === accountName) {
      raw.push({
        id: `tr-in-${tr.rowIndex}`,
        orderKey: `tr-${tr.rowIndex}`,
        sheetKey: 'transfers',
        rowIndex: tr.rowIndex,
        date: tr.transactionDate,
        reference: tr.reference || '-',
        type: 'Transfer Masuk',
        counterpart: `Dari Rekening: ${tr.fromAccount}`,
        description: tr.description || `Transfer dari ${tr.fromAccount}`,
        status: 'Manual',
        deposit: Number(tr.total) || 0,
        withdrawal: 0,
        proofUrl: sanitizeProofUrl(tr.proofUrl) || undefined,
        sortOrder: 3,
      });
    }
    if (tr.fromAccount === accountName) {
      raw.push({
        id: `tr-out-${tr.rowIndex}`,
        orderKey: `tr-${tr.rowIndex}`,
        sheetKey: 'transfers',
        rowIndex: tr.rowIndex,
        date: tr.transactionDate,
        reference: tr.reference || '-',
        type: 'Transfer Keluar',
        counterpart: `Ke Rekening: ${tr.toAccount}`,
        description: tr.description || `Transfer ke ${tr.toAccount}`,
        status: 'Manual',
        deposit: 0,
        withdrawal: Number(tr.total) || 0,
        proofUrl: sanitizeProofUrl(tr.proofUrl) || undefined,
        sortOrder: 4,
      });
    }
  }

  for (const jl of dataset.journals) {
    if (jl.status === 'Published' && jl.accountName === accountName) {
      raw.push({
        id: `jrn-${jl.journalId}-${jl.rowIndex ?? jl.journalNumber}-${jl.debit}-${jl.credit}`,
        orderKey: `jrn-${jl.journalId}`,
        sheetKey: 'journals',
        rowIndex: jl.rowIndex,
        date: jl.journalDate,
        reference: jl.referenceNumber || `JRN-${jl.journalNumber}`,
        type: 'Jurnal Manual',
        counterpart: `Jurnal #${jl.journalNumber}`,
        description: jl.lineDescription || jl.notes || 'Jurnal Manual',
        status: 'Diterbitkan',
        deposit: Number(jl.debit) || 0,
        withdrawal: Number(jl.credit) || 0,
        proofUrl: sanitizeProofUrl(jl.proofUrl) || undefined,
        sortOrder: 5,
      });
    }
  }

  // Sort chronologically to compute accurate cumulative running balance
  raw.sort((a, b) => {
    const cmpDate = a.date.localeCompare(b.date);
    if (cmpDate !== 0) return cmpDate;
    if (a.sheetKey === 'opening' && b.sheetKey !== 'opening') return -1;
    if (b.sheetKey === 'opening' && a.sheetKey !== 'opening') return 1;
    return compareSameDayChronological(
      a.date.slice(0, 10),
      a.orderKey,
      b.orderKey,
      a.sortOrder,
      b.sortOrder,
      a.rowIndex ?? 0,
      b.rowIndex ?? 0,
      orderMap
    );
  });

  let running = 0;
  return raw.map(({ sortOrder: _s, ...entry }) => {
    running += entry.deposit - entry.withdrawal;
    return {
      ...entry,
      runningBalance: running,
    };
  });
}

/**
 * Compute daily balance trend for Cash vs Bank over a date range.
 */
export function getBankingTrendSeries(
  dataset: FinanceDataset,
  startDate: string,
  endDate: string,
  selectedAccount: string = 'ALL'
): Array<{ date: string; label: string; kas: number; bank: number }> {
  const start = parseISODate(startDate);
  const end = parseISODate(endDate);
  const msPerDay = 86_400_000;
  const totalDays = Math.max(1, Math.round((end.getTime() - start.getTime()) / msPerDay));
  // Sample up to 31 evenly spaced points for crisp smooth curves
  const step = totalDays > 35 ? Math.ceil(totalDays / 30) : 1;

  const targetBanks = dataset.bankDetails.filter((b) =>
    selectedAccount === 'ALL' ? b.status === 'Active' : b.accountName === selectedAccount
  );
  const cashAccounts = targetBanks.filter((b) => b.accountType === 'Cash');
  const bankAccounts = targetBanks.filter((b) => b.accountType !== 'Cash');

  const points: Array<{ date: string; label: string; kas: number; bank: number }> = [];
  for (let offset = 0; offset <= totalDays; offset += step) {
    const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + offset);
    const iso = toISODate(dt);
    const kas = cashAccounts.reduce(
      (sum, acc) => sum + calculateBankAccountBalance(dataset, acc.accountName, iso),
      0
    );
    const bank = bankAccounts.reduce(
      (sum, acc) => sum + calculateBankAccountBalance(dataset, acc.accountName, iso),
      0
    );
    points.push({
      date: iso,
      label: `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`,
      kas,
      bank,
    });
  }

  // Ensure exact endDate is always the final point
  if (points.length === 0 || points[points.length - 1].date !== endDate) {
    const dt = parseISODate(endDate);
    const kas = cashAccounts.reduce(
      (sum, acc) => sum + calculateBankAccountBalance(dataset, acc.accountName, endDate),
      0
    );
    const bank = bankAccounts.reduce(
      (sum, acc) => sum + calculateBankAccountBalance(dataset, acc.accountName, endDate),
      0
    );
    points.push({
      date: endDate,
      label: `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`,
      kas,
      bank,
    });
  }

  return points;
}

/**
 * Compute double-entry Debit and Credit totals for EVERY account in a date window.
 */
function computeAccountDebitsCredits(
  dataset: FinanceDataset,
  startDate?: string,
  endDate?: string,
  includeOpeningBalances: boolean = false,
  basis?: ReportBasis
): { debits: Map<string, number>; credits: Map<string, number>; openingEquity: number } {
  const debits = new Map<string, number>();
  const credits = new Map<string, number>();
  let openingEquity = 0;

  const addDebit = (acc: string, val: number) => {
    if (!acc || !val) return;
    debits.set(acc, (debits.get(acc) ?? 0) + val);
  };
  const addCredit = (acc: string, val: number) => {
    if (!acc || !val) return;
    credits.set(acc, (credits.get(acc) ?? 0) + val);
  };

  if (includeOpeningBalances) {
    for (const bd of dataset.bankDetails) {
      const openDate = bd.openingBalanceDate?.slice(0, 10) || '1900-01-01';
      if (!endDate || openDate <= endDate) {
        const amt = Number(bd.openingBalance) || 0;
        if (amt >= 0) {
          addDebit(bd.accountName, amt);
          openingEquity += amt;
        } else {
          addCredit(bd.accountName, Math.abs(amt));
          openingEquity += amt;
        }
      }
    }
  }

  for (const dep of dataset.deposits) {
    if (!inDateRange(dep.transactionDate, startDate, endDate)) continue;
    const amt = Number(dep.total) || 0;
    addDebit(dep.toAccount, amt);
    addCredit(dep.fromAccount, amt);
  }

  for (const exp of dataset.expenses) {
    if (!inDateRange(exp.expenseDate, startDate, endDate)) continue;
    const amt = Number(exp.expenseAmount) || 0;
    addDebit(exp.expenseAccount, amt);
    addCredit(exp.paidThrough, amt);
  }

  for (const tr of dataset.transfers) {
    if (!inDateRange(tr.transactionDate, startDate, endDate)) continue;
    const amt = Number(tr.total) || 0;
    addDebit(tr.toAccount, amt);
    addCredit(tr.fromAccount, amt);
  }

  for (const jl of dataset.journals) {
    if (!journalMatchesBasis(jl, basis)) continue;
    if (!inDateRange(jl.journalDate, startDate, endDate)) continue;
    addDebit(jl.accountName, Number(jl.debit) || 0);
    addCredit(jl.accountName, Number(jl.credit) || 0);
  }

  return { debits, credits, openingEquity };
}

/**
 * Group line items hierarchically by parentAccount, supporting collapseSubAccounts and nonZeroOnly.
 */
function buildHierarchicalReportGroups(
  accounts: Account[],
  amountMap: Map<string, number>,
  compareAmountMap: Map<string, number> | null,
  collapseSubAccounts: boolean,
  nonZeroOnly: boolean
): ReportLineItem[] {
  const accountByName = new Map(accounts.map((a) => [a.accountName, a]));
  const topLevelAccounts = accounts.filter((a) => !a.parentAccount || !accountByName.has(a.parentAccount));
  const childrenByParent = new Map<string, Account[]>();

  for (const acc of accounts) {
    if (acc.parentAccount && accountByName.has(acc.parentAccount)) {
      const list = childrenByParent.get(acc.parentAccount) ?? [];
      list.push(acc);
      childrenByParent.set(acc.parentAccount, list);
    }
  }

  const buildNode = (acc: Account): ReportLineItem | null => {
    const directAmount = amountMap.get(acc.accountName) ?? 0;
    const directCompare = compareAmountMap ? (compareAmountMap.get(acc.accountName) ?? 0) : undefined;
    const childAccs = childrenByParent.get(acc.accountName) ?? [];

    const childNodes: ReportLineItem[] = [];
    for (const c of childAccs) {
      const node = buildNode(c);
      if (node) childNodes.push(node);
    }

    const childrenSum = childNodes.reduce((s, c) => s + c.amount, 0);
    const totalAmount = directAmount + childrenSum;

    const childrenCompareSum = compareAmountMap
      ? childNodes.reduce((s, c) => s + (c.compareAmount ?? 0), 0)
      : undefined;
    const totalCompare =
      compareAmountMap !== null ? (directCompare ?? 0) + (childrenCompareSum ?? 0) : undefined;

    if (
      nonZeroOnly &&
      totalAmount === 0 &&
      (totalCompare === undefined || totalCompare === 0)
    ) {
      return null;
    }

    return {
      accountName: acc.accountName,
      accountCode: acc.accountCode,
      accountType: acc.accountType,
      parentAccount: acc.parentAccount,
      amount: totalAmount,
      compareAmount: totalCompare,
      children: collapseSubAccounts ? [] : childNodes,
    };
  };

  const result: ReportLineItem[] = [];
  for (const top of topLevelAccounts) {
    const node = buildNode(top);
    if (node) result.push(node);
  }
  return result;
}

/**
 * Profit & Loss (Laba-Rugi) report calculation.
 * Transfers and Asset/Liability expenses are strictly excluded from P&L.
 */
export function calculateProfitAndLoss(
  dataset: FinanceDataset,
  filter: Pick<
    ReportFilter,
    'startDate' | 'endDate' | 'basis' | 'nonZeroOnly' | 'collapseSubAccounts' | 'compareWith'
  >
): ProfitAndLossReport {
  const computePeriod = (startDate: string, endDate: string) => {
    const accMap = buildAccountMap(dataset.accounts);
    const incomeAmounts = new Map<string, number>();
    const cogsAmounts = new Map<string, number>();
    const expenseAmounts = new Map<string, number>();

    const addTo = (map: Map<string, number>, key: string, delta: number) => {
      if (!delta) return;
      map.set(key, (map.get(key) ?? 0) + delta);
    };

    // Deposits from Income accounts -> Revenue
    for (const dep of dataset.deposits) {
      if (!inDateRange(dep.transactionDate, startDate, endDate)) continue;
      const fromAcc = accMap.get(dep.fromAccount);
      if (fromAcc && isIncomeType(fromAcc.accountType)) {
        addTo(incomeAmounts, dep.fromAccount, Number(dep.total) || 0);
      }
    }

    // Expenses to Expense / Other Expense / COGS accounts -> Costs/Expenses
    // Expenses to Asset accounts (e.g. Pembelian Marketplace Produk) are excluded!
    for (const exp of dataset.expenses) {
      if (!inDateRange(exp.expenseDate, startDate, endDate)) continue;
      const expAcc = accMap.get(exp.expenseAccount);
      if (!expAcc) continue;
      const amt = Number(exp.expenseAmount) || 0;
      if (isCogsType(expAcc.accountType)) {
        addTo(cogsAmounts, exp.expenseAccount, amt);
      } else if (isExpenseType(expAcc.accountType)) {
        addTo(expenseAmounts, exp.expenseAccount, amt);
      }
    }

    // Published manual journals matching basis
    for (const jl of dataset.journals) {
      if (!journalMatchesBasis(jl, filter.basis)) continue;
      if (!inDateRange(jl.journalDate, startDate, endDate)) continue;
      const acc = accMap.get(jl.accountName);
      if (!acc) continue;
      const debit = Number(jl.debit) || 0;
      const credit = Number(jl.credit) || 0;
      if (isIncomeType(acc.accountType)) {
        addTo(incomeAmounts, jl.accountName, credit - debit);
      } else if (isCogsType(acc.accountType)) {
        addTo(cogsAmounts, jl.accountName, debit - credit);
      } else if (isExpenseType(acc.accountType)) {
        addTo(expenseAmounts, jl.accountName, debit - credit);
      }
    }

    const totalIncome = Array.from(incomeAmounts.values()).reduce((s, v) => s + v, 0);
    const totalCogs = Array.from(cogsAmounts.values()).reduce((s, v) => s + v, 0);
    const totalExpense = Array.from(expenseAmounts.values()).reduce((s, v) => s + v, 0);

    return {
      incomeAmounts,
      cogsAmounts,
      expenseAmounts,
      totalIncome,
      totalCogs,
      grossProfit: totalIncome - totalCogs,
      totalExpense,
      netProfit: totalIncome - totalCogs - totalExpense,
    };
  };

  const current = computePeriod(filter.startDate, filter.endDate);
  const compRange = getComparisonDateRange(filter.startDate, filter.endDate, filter.compareWith);
  const comp = compRange ? computePeriod(compRange.startDate, compRange.endDate) : null;

  const incomeAccs = dataset.accounts.filter((a) => isIncomeType(a.accountType));
  const cogsAccs = dataset.accounts.filter((a) => isCogsType(a.accountType));
  const expenseAccs = dataset.accounts.filter((a) => isExpenseType(a.accountType));

  return {
    startDate: filter.startDate,
    endDate: filter.endDate,
    compareStartDate: compRange?.startDate,
    compareEndDate: compRange?.endDate,
    incomeGroups: buildHierarchicalReportGroups(
      incomeAccs,
      current.incomeAmounts,
      comp ? comp.incomeAmounts : null,
      filter.collapseSubAccounts,
      filter.nonZeroOnly
    ),
    totalIncome: current.totalIncome,
    compareTotalIncome: comp?.totalIncome,
    cogsGroups: buildHierarchicalReportGroups(
      cogsAccs,
      current.cogsAmounts,
      comp ? comp.cogsAmounts : null,
      filter.collapseSubAccounts,
      filter.nonZeroOnly
    ),
    totalCogs: current.totalCogs,
    compareTotalCogs: comp?.totalCogs,
    grossProfit: current.grossProfit,
    compareGrossProfit: comp?.grossProfit,
    expenseGroups: buildHierarchicalReportGroups(
      expenseAccs,
      current.expenseAmounts,
      comp ? comp.expenseAmounts : null,
      filter.collapseSubAccounts,
      filter.nonZeroOnly
    ),
    totalExpense: current.totalExpense,
    compareTotalExpense: comp?.totalExpense,
    netProfit: current.netProfit,
    compareNetProfit: comp?.netProfit,
  };
}

/**
 * Balance Sheet (Neraca) as of endDate.
 */
export function calculateBalanceSheet(
  dataset: FinanceDataset,
  filter: Pick<
    ReportFilter,
    'startDate' | 'endDate' | 'basis' | 'nonZeroOnly' | 'collapseSubAccounts' | 'compareWith'
  >
): BalanceSheetReport {
  const computeAsOf = (asOfDate: string, periodStart: string) => {
    const { debits, credits, openingEquity } = computeAccountDebitsCredits(
      dataset,
      undefined,
      asOfDate,
      true,
      filter.basis
    );

    const assetBalances = new Map<string, number>();
    const liabilityBalances = new Map<string, number>();
    const equityBalances = new Map<string, number>();

    let totalCumulativeNetProfit = 0;

    for (const acc of dataset.accounts) {
      const dr = debits.get(acc.accountName) ?? 0;
      const cr = credits.get(acc.accountName) ?? 0;

      if (
        acc.accountType === 'Cash' ||
        acc.accountType === 'Bank' ||
        acc.accountType === 'Accounts Receivable' ||
        acc.accountType === 'Other Current Asset' ||
        acc.accountType === 'Stock' ||
        acc.accountType === 'Fixed Asset'
      ) {
        assetBalances.set(acc.accountName, dr - cr);
      } else if (
        acc.accountType === 'Credit Card' ||
        acc.accountType === 'Accounts Payable' ||
        acc.accountType === 'Other Current Liability' ||
        acc.accountType === 'Other Liability' ||
        acc.accountType === 'Long Term Liability'
      ) {
        liabilityBalances.set(acc.accountName, cr - dr);
      } else if (acc.accountType === 'Equity') {
        equityBalances.set(acc.accountName, cr - dr);
      } else if (isIncomeType(acc.accountType)) {
        totalCumulativeNetProfit += cr - dr;
      } else if (isCogsType(acc.accountType) || isExpenseType(acc.accountType)) {
        totalCumulativeNetProfit -= dr - cr;
      }
    }

    // Split cumulative net profit into Laba Ditahan (prior to periodStart) and Laba Periode Berjalan
    const periodPnL = calculateProfitAndLoss(dataset, {
      startDate: periodStart,
      endDate: asOfDate,
      basis: filter.basis,
      nonZeroOnly: false,
      collapseSubAccounts: true,
      compareWith: 'none',
    });
    const currentPeriodProfit = periodPnL.netProfit;
    const retainedEarnings = totalCumulativeNetProfit - currentPeriodProfit;

    return {
      assetBalances,
      liabilityBalances,
      equityBalances,
      openingEquity,
      retainedEarnings,
      currentPeriodProfit,
    };
  };

  const current = computeAsOf(filter.endDate, filter.startDate);
  const compRange = getComparisonDateRange(filter.startDate, filter.endDate, filter.compareWith);
  const comp = compRange ? computeAsOf(compRange.endDate, compRange.startDate) : null;

  const cashBankAccs = dataset.accounts.filter(
    (a) => a.accountType === 'Cash' || a.accountType === 'Bank'
  );
  const savingsAndRecAccs = dataset.accounts.filter(
    (a) =>
      a.accountType === 'Accounts Receivable' ||
      (a.accountType === 'Other Current Asset' &&
        (isSavingsAccount(a, a.accountName) || isReceivableAccount(a, a.accountName)))
  );
  const otherAssetAccs = dataset.accounts.filter(
    (a) =>
      a.accountType === 'Fixed Asset' ||
      a.accountType === 'Stock' ||
      (a.accountType === 'Other Current Asset' &&
        !isSavingsAccount(a, a.accountName) &&
        !isReceivableAccount(a, a.accountName))
  );
  const liabilityAccs = dataset.accounts.filter(
    (a) =>
      a.accountType === 'Credit Card' ||
      a.accountType === 'Accounts Payable' ||
      a.accountType === 'Other Current Liability' ||
      a.accountType === 'Other Liability' ||
      a.accountType === 'Long Term Liability'
  );
  const explicitEquityAccs = dataset.accounts.filter((a) => a.accountType === 'Equity');

  const cashAndBank = buildHierarchicalReportGroups(
    cashBankAccs,
    current.assetBalances,
    comp ? comp.assetBalances : null,
    filter.collapseSubAccounts,
    filter.nonZeroOnly
  );
  const savingsAndReceivables = buildHierarchicalReportGroups(
    savingsAndRecAccs,
    current.assetBalances,
    comp ? comp.assetBalances : null,
    filter.collapseSubAccounts,
    filter.nonZeroOnly
  );
  const otherAssets = buildHierarchicalReportGroups(
    otherAssetAccs,
    current.assetBalances,
    comp ? comp.assetBalances : null,
    filter.collapseSubAccounts,
    filter.nonZeroOnly
  );
  const liabilities = buildHierarchicalReportGroups(
    liabilityAccs,
    current.liabilityBalances,
    comp ? comp.liabilityBalances : null,
    filter.collapseSubAccounts,
    filter.nonZeroOnly
  );

  const equityItems: ReportLineItem[] = [
    ...buildHierarchicalReportGroups(
      explicitEquityAccs,
      current.equityBalances,
      comp ? comp.equityBalances : null,
      filter.collapseSubAccounts,
      filter.nonZeroOnly
    ),
  ];

  // Add synthetic equity lines: Saldo Awal Ekuitas, Laba Ditahan, Laba Periode Berjalan
  const pushEquityLine = (name: string, val: number, compVal?: number) => {
    if (filter.nonZeroOnly && val === 0 && (compVal === undefined || compVal === 0)) return;
    equityItems.push({
      accountName: name,
      accountCode: '',
      accountType: 'Equity',
      parentAccount: '',
      amount: val,
      compareAmount: compVal,
      children: [],
    });
  };

  pushEquityLine('Saldo Awal Ekuitas', current.openingEquity, comp?.openingEquity);
  pushEquityLine('Laba Ditahan', current.retainedEarnings, comp?.retainedEarnings);
  pushEquityLine(
    'Laba / Rugi Periode Berjalan',
    current.currentPeriodProfit,
    comp?.currentPeriodProfit
  );

  const sumGroup = (items: ReportLineItem[]) => items.reduce((s, i) => s + i.amount, 0);
  const sumCompare = (items: ReportLineItem[]) =>
    comp ? items.reduce((s, i) => s + (i.compareAmount ?? 0), 0) : undefined;

  const totalCashAndBank = sumGroup(cashAndBank);
  const totalSavingsAndReceivables = sumGroup(savingsAndReceivables);
  const totalOtherAssets = sumGroup(otherAssets);
  const totalAssets = totalCashAndBank + totalSavingsAndReceivables + totalOtherAssets;

  const compareTotalCashAndBank = sumCompare(cashAndBank);
  const compareTotalSavingsAndReceivables = sumCompare(savingsAndReceivables);
  const compareTotalOtherAssets = sumCompare(otherAssets);
  const compareTotalAssets = comp
    ? (compareTotalCashAndBank ?? 0) +
      (compareTotalSavingsAndReceivables ?? 0) +
      (compareTotalOtherAssets ?? 0)
    : undefined;

  const totalLiabilities = sumGroup(liabilities);
  const compareTotalLiabilities = sumCompare(liabilities);

  const totalEquity = sumGroup(equityItems);
  const compareTotalEquity = sumCompare(equityItems);

  return {
    asOfDate: filter.endDate,
    compareAsOfDate: compRange?.endDate,
    cashAndBank,
    totalCashAndBank,
    compareTotalCashAndBank,
    savingsAndReceivables,
    totalSavingsAndReceivables,
    compareTotalSavingsAndReceivables,
    otherAssets,
    totalOtherAssets,
    compareTotalOtherAssets,
    totalAssets,
    compareTotalAssets,
    liabilities,
    totalLiabilities,
    compareTotalLiabilities,
    equityItems,
    totalEquity,
    compareTotalEquity,
    totalLiabilitiesAndEquity: totalLiabilities + totalEquity,
    compareTotalLiabilitiesAndEquity: comp
      ? (compareTotalLiabilities ?? 0) + (compareTotalEquity ?? 0)
      : undefined,
  };
}

/**
 * Cash Flow Statement (Laporan Arus Kas) for [startDate, endDate].
 */
export function calculateCashFlow(
  dataset: FinanceDataset,
  filter: Pick<ReportFilter, 'startDate' | 'endDate' | 'basis' | 'compareWith'>
): CashFlowReport {
  const accMap = buildAccountMap(dataset.accounts);
  const cashBankNames = new Set(
    dataset.bankDetails
      .filter((b) => b.accountType === 'Cash' || b.accountType === 'Bank')
      .map((b) => b.accountName)
  );
  for (const a of dataset.accounts) {
    if (isCashOrBankType(a.accountType)) cashBankNames.add(a.accountName);
  }

  const computePeriod = (startDate: string, endDate: string) => {
    // Opening cash = sum of cash+bank balances strictly before startDate
    const dayBefore = new Date(parseISODate(startDate).getTime() - 86_400_000);
    const dayBeforeISO = toISODate(dayBefore);
    let openingCash = 0;
    for (const name of cashBankNames) {
      openingCash += calculateBankAccountBalance(dataset, name, dayBeforeISO);
    }

    // Opening balances dated inside [startDate, endDate] count as initial capital injection
    let openingInjectionsInPeriod = 0;
    for (const bd of dataset.bankDetails) {
      if (!cashBankNames.has(bd.accountName)) continue;
      const openDate = bd.openingBalanceDate?.slice(0, 10) || '1900-01-01';
      if (openDate >= startDate && openDate <= endDate) {
        openingInjectionsInPeriod += Number(bd.openingBalance) || 0;
      }
    }

    let opInflowIncome = 0;
    let opOutflowExpense = 0;
    let invSavingsOut = 0;
    let invSavingsIn = 0;
    let invAssetPurchase = 0;
    let finReceivableOut = 0;
    let finReceivableIn = 0;
    let finPayableIn = 0;
    let finPayableOut = 0;
    let finEquityNet = openingInjectionsInPeriod;
    let opJournalNet = 0;

    // 1. Deposits into Cash/Bank
    for (const dep of dataset.deposits) {
      if (!inDateRange(dep.transactionDate, startDate, endDate)) continue;
      if (!cashBankNames.has(dep.toAccount)) continue;
      const amt = Number(dep.total) || 0;
      const fromAcc = accMap.get(dep.fromAccount);
      const fromType = fromAcc?.accountType ?? '';

      if (isIncomeType(fromType)) {
        opInflowIncome += amt;
      } else if (isReceivableAccount(fromAcc, dep.fromAccount)) {
        finReceivableIn += amt;
      } else if (isPayableAccount(fromAcc, dep.fromAccount)) {
        finPayableIn += amt;
      } else if (isSavingsAccount(fromAcc, dep.fromAccount)) {
        invSavingsIn += amt;
      } else if (fromType === 'Equity') {
        finEquityNet += amt;
      } else {
        opInflowIncome += amt;
      }
    }

    // 2. Expenses paid from Cash/Bank
    for (const exp of dataset.expenses) {
      if (!inDateRange(exp.expenseDate, startDate, endDate)) continue;
      if (!cashBankNames.has(exp.paidThrough)) continue;
      const amt = Number(exp.expenseAmount) || 0;
      const expAcc = accMap.get(exp.expenseAccount);
      const expType = expAcc?.accountType ?? '';

      if (isExpenseType(expType) || isCogsType(expType)) {
        opOutflowExpense -= amt;
      } else if (isReceivableAccount(expAcc, exp.expenseAccount)) {
        finReceivableOut -= amt;
      } else if (isPayableAccount(expAcc, exp.expenseAccount)) {
        finPayableOut -= amt;
      } else if (isSavingsAccount(expAcc, exp.expenseAccount)) {
        invSavingsOut -= amt;
      } else if (
        expType === 'Other Current Asset' ||
        expType === 'Fixed Asset' ||
        expType === 'Stock'
      ) {
        invAssetPurchase -= amt;
      } else if (expType === 'Equity') {
        finEquityNet -= amt;
      } else {
        opOutflowExpense -= amt;
      }
    }

    // 3. Transfers touching Cash/Bank (internal Cash/Bank <-> Cash/Bank net to 0!)
    for (const tr of dataset.transfers) {
      if (!inDateRange(tr.transactionDate, startDate, endDate)) continue;
      const fromIsCash = cashBankNames.has(tr.fromAccount);
      const toIsCash = cashBankNames.has(tr.toAccount);
      if (fromIsCash && toIsCash) continue; // Internal transfer
      if (!fromIsCash && !toIsCash) continue;

      const amt = Number(tr.total) || 0;
      if (fromIsCash && !toIsCash) {
        // Cash leaving bank/cash to another account
        const toAcc = accMap.get(tr.toAccount);
        if (isSavingsAccount(toAcc, tr.toAccount)) {
          invSavingsOut -= amt;
        } else if (isReceivableAccount(toAcc, tr.toAccount)) {
          finReceivableOut -= amt;
        } else if (isPayableAccount(toAcc, tr.toAccount)) {
          finPayableOut -= amt;
        } else if (toAcc?.accountType === 'Equity') {
          finEquityNet -= amt;
        } else {
          invAssetPurchase -= amt;
        }
      } else if (!fromIsCash && toIsCash) {
        // Cash entering bank/cash from another account
        const fromAcc = accMap.get(tr.fromAccount);
        if (isSavingsAccount(fromAcc, tr.fromAccount)) {
          invSavingsIn += amt;
        } else if (isReceivableAccount(fromAcc, tr.fromAccount)) {
          finReceivableIn += amt;
        } else if (isPayableAccount(fromAcc, tr.fromAccount)) {
          finPayableIn += amt;
        } else if (fromAcc?.accountType === 'Equity') {
          finEquityNet += amt;
        } else {
          invSavingsIn += amt;
        }
      }
    }

    // 4. Published Manual Journals touching Cash/Bank
    for (const jl of dataset.journals) {
      if (!journalMatchesBasis(jl, filter.basis)) continue;
      if (!inDateRange(jl.journalDate, startDate, endDate)) continue;
      if (cashBankNames.has(jl.accountName)) {
        opJournalNet += (Number(jl.debit) || 0) - (Number(jl.credit) || 0);
      }
    }

    const operatingMap = [
      { label: 'Penerimaan Kas dari Pendapatan', amount: opInflowIncome },
      { label: 'Pembayaran Kas untuk Beban & HPP', amount: opOutflowExpense },
      ...(opJournalNet !== 0
        ? [{ label: 'Penyesuaian Jurnal Manual Kas', amount: opJournalNet }]
        : []),
    ];
    const netOperating = operatingMap.reduce((s, l) => s + l.amount, 0);

    const investingMap = [
      { label: 'Penempatan Dana ke Tabungan', amount: invSavingsOut },
      { label: 'Pencairan Dana dari Tabungan', amount: invSavingsIn },
      { label: 'Pembelian Aset & Produk Marketplace', amount: invAssetPurchase },
    ];
    const netInvesting = investingMap.reduce((s, l) => s + l.amount, 0);

    const financingMap = [
      { label: 'Pemberian Piutang (Pinjaman Keluar)', amount: finReceivableOut },
      { label: 'Pengembalian Piutang Diterima', amount: finReceivableIn },
      { label: 'Penerimaan Utang / Pinjaman Masuk', amount: finPayableIn },
      { label: 'Pembayaran / Pelunasan Utang', amount: finPayableOut },
      ...(finEquityNet !== 0
        ? [{ label: 'Modal / Saldo Awal Ekuitas Periode Ini', amount: finEquityNet }]
        : []),
    ];
    const netFinancing = financingMap.reduce((s, l) => s + l.amount, 0);

    const netChange = netOperating + netInvesting + netFinancing;
    const closingCash = openingCash + netChange;

    return {
      openingCash,
      operatingMap,
      netOperating,
      investingMap,
      netInvesting,
      financingMap,
      netFinancing,
      netChange,
      closingCash,
    };
  };

  const current = computePeriod(filter.startDate, filter.endDate);
  const compRange = getComparisonDateRange(filter.startDate, filter.endDate, filter.compareWith);
  const comp = compRange ? computePeriod(compRange.startDate, compRange.endDate) : null;

  const mergeLines = (
    currLines: Array<{ label: string; amount: number }>,
    compLines?: Array<{ label: string; amount: number }>
  ): CashFlowLine[] => {
    const compByLabel = new Map((compLines ?? []).map((l) => [l.label, l.amount]));
    const labels = new Set([...currLines.map((l) => l.label), ...(compLines ?? []).map((l) => l.label)]);
    const currByLabel = new Map(currLines.map((l) => [l.label, l.amount]));
    return Array.from(labels).map((label) => ({
      label,
      amount: currByLabel.get(label) ?? 0,
      compareAmount: comp ? (compByLabel.get(label) ?? 0) : undefined,
    }));
  };

  return {
    startDate: filter.startDate,
    endDate: filter.endDate,
    compareStartDate: compRange?.startDate,
    compareEndDate: compRange?.endDate,
    openingCash: current.openingCash,
    compareOpeningCash: comp?.openingCash,
    operatingLines: mergeLines(current.operatingMap, comp?.operatingMap),
    netOperating: current.netOperating,
    compareNetOperating: comp?.netOperating,
    investingLines: mergeLines(current.investingMap, comp?.investingMap),
    netInvesting: current.netInvesting,
    compareNetInvesting: comp?.netInvesting,
    financingLines: mergeLines(current.financingMap, comp?.financingMap),
    netFinancing: current.netFinancing,
    compareNetFinancing: comp?.netFinancing,
    netChange: current.netChange,
    compareNetChange: comp?.netChange,
    closingCash: current.closingCash,
    compareClosingCash: comp?.closingCash,
  };
}

/**
 * Receivables (Piutang) & Payables (Utang) active summary for Dashboard & Report.
 */
export function calculateArApSummary(
  dataset: FinanceDataset,
  asOfDate?: string
): {
  receivables: ArApAccountSummary[];
  payables: ArApAccountSummary[];
  totalReceivables: number;
  totalPayables: number;
} {
  const { debits, credits } = computeAccountDebitsCredits(dataset, undefined, asOfDate, true);

  const countAndLastDate = (accountName: string) => {
    let count = 0;
    let lastDate = '';
    const touch = (dt: string) => {
      count += 1;
      if (dt > lastDate) lastDate = dt;
    };

    for (const dep of dataset.deposits) {
      if ((dep.fromAccount === accountName || dep.toAccount === accountName) && inDateRange(dep.transactionDate, undefined, asOfDate)) {
        touch(dep.transactionDate);
      }
    }
    for (const exp of dataset.expenses) {
      if ((exp.expenseAccount === accountName || exp.paidThrough === accountName) && inDateRange(exp.expenseDate, undefined, asOfDate)) {
        touch(exp.expenseDate);
      }
    }
    for (const tr of dataset.transfers) {
      if ((tr.fromAccount === accountName || tr.toAccount === accountName) && inDateRange(tr.transactionDate, undefined, asOfDate)) {
        touch(tr.transactionDate);
      }
    }
    for (const jl of dataset.journals) {
      if (jl.status === 'Published' && jl.accountName === accountName && inDateRange(jl.journalDate, undefined, asOfDate)) {
        touch(jl.journalDate);
      }
    }
    return { count, lastDate };
  };

  const receivables: ArApAccountSummary[] = [];
  const payables: ArApAccountSummary[] = [];

  for (const acc of dataset.accounts) {
    // Only include sub-accounts (or standalone accounts without children) to avoid double counting
    const hasChildren = dataset.accounts.some((other) => other.parentAccount === acc.accountName);
    if (hasChildren) continue;

    const dr = debits.get(acc.accountName) ?? 0;
    const cr = credits.get(acc.accountName) ?? 0;

    if (isReceivableAccount(acc, acc.accountName)) {
      const bal = dr - cr;
      const meta = countAndLastDate(acc.accountName);
      receivables.push({
        accountName: acc.accountName,
        parentAccount: acc.parentAccount || 'Piutang',
        accountType: acc.accountType,
        balance: bal,
        transactionCount: meta.count,
        lastDate: meta.lastDate,
      });
    } else if (isPayableAccount(acc, acc.accountName)) {
      const bal = cr - dr;
      const meta = countAndLastDate(acc.accountName);
      payables.push({
        accountName: acc.accountName,
        parentAccount: acc.parentAccount || 'Utang',
        accountType: acc.accountType,
        balance: bal,
        transactionCount: meta.count,
        lastDate: meta.lastDate,
      });
    }
  }

  receivables.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));
  payables.sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance));

  return {
    receivables,
    payables,
    totalReceivables: receivables.reduce((s, r) => s + r.balance, 0),
    totalPayables: payables.reduce((s, p) => s + p.balance, 0),
  };
}

/**
 * General Ledger (Buku Besar) for ANY account in Chart of Accounts.
 */
export function getGeneralLedgerForAccount(
  dataset: FinanceDataset,
  accountName: string,
  startDate?: string,
  endDate?: string,
  basis?: ReportBasis
): { openingBalance: number; entries: GeneralLedgerEntry[]; closingBalance: number; totalDebit: number; totalCredit: number } {
  const accMap = buildAccountMap(dataset.accounts);
  const acc = accMap.get(accountName);
  const debitNormal = isDebitNormalAccount(acc?.accountType ?? 'Other Current Asset');

  const allEntries: Array<Omit<GeneralLedgerEntry, 'runningBalance'>> = [];

  // Opening balance from bankDetails if this is a Bank/Cash account
  const bd = dataset.bankDetails.find((b) => b.accountName === accountName);
  if (bd && bd.openingBalance !== 0) {
    allEntries.push({
      id: `open-${bd.accountId}`,
      date: bd.openingBalanceDate || '2026-01-01',
      source: 'Saldo Awal',
      reference: '-',
      counterpart: 'Saldo Awal Ekuitas',
      description: 'Saldo Awal Rekening',
      debit: bd.openingBalance >= 0 ? bd.openingBalance : 0,
      credit: bd.openingBalance < 0 ? Math.abs(bd.openingBalance) : 0,
    });
  }

  for (const dep of dataset.deposits) {
    const amt = Number(dep.total) || 0;
    const proof = sanitizeProofUrl(dep.proofUrl) || undefined;
    if (dep.toAccount === accountName) {
      allEntries.push({
        id: `gl-dep-to-${dep.rowIndex}`,
        date: dep.transactionDate,
        source: 'Setoran',
        reference: dep.reference || '-',
        counterpart: dep.fromAccount,
        description: dep.description || `Setoran dari ${dep.fromAccount}`,
        debit: amt,
        credit: 0,
        proofUrl: proof,
      });
    }
    if (dep.fromAccount === accountName) {
      allEntries.push({
        id: `gl-dep-from-${dep.rowIndex}`,
        date: dep.transactionDate,
        source: 'Setoran',
        reference: dep.reference || '-',
        counterpart: dep.toAccount,
        description: dep.description || `Setoran ke ${dep.toAccount}`,
        debit: 0,
        credit: amt,
        proofUrl: proof,
      });
    }
  }

  for (const exp of dataset.expenses) {
    const amt = Number(exp.expenseAmount) || 0;
    const proof = sanitizeProofUrl(exp.proofUrl) || undefined;
    if (exp.expenseAccount === accountName) {
      allEntries.push({
        id: `gl-exp-acc-${exp.rowIndex}`,
        date: exp.expenseDate,
        source: 'Pengeluaran',
        reference: exp.reference || `EXP-${exp.entryNumber}`,
        counterpart: exp.paidThrough,
        description: exp.expenseDescription || exp.expenseAccount,
        debit: amt,
        credit: 0,
        proofUrl: proof,
      });
    }
    if (exp.paidThrough === accountName) {
      allEntries.push({
        id: `gl-exp-paid-${exp.rowIndex}`,
        date: exp.expenseDate,
        source: 'Pengeluaran',
        reference: exp.reference || `EXP-${exp.entryNumber}`,
        counterpart: exp.expenseAccount,
        description: exp.expenseDescription || exp.expenseAccount,
        debit: 0,
        credit: amt,
        proofUrl: proof,
      });
    }
  }

  for (const tr of dataset.transfers) {
    const amt = Number(tr.total) || 0;
    const proof = sanitizeProofUrl(tr.proofUrl) || undefined;
    if (tr.toAccount === accountName) {
      allEntries.push({
        id: `gl-tr-to-${tr.rowIndex}`,
        date: tr.transactionDate,
        source: 'Transfer Dana',
        reference: tr.reference || '-',
        counterpart: tr.fromAccount,
        description: tr.description || `Transfer dari ${tr.fromAccount}`,
        debit: amt,
        credit: 0,
        proofUrl: proof,
      });
    }
    if (tr.fromAccount === accountName) {
      allEntries.push({
        id: `gl-tr-from-${tr.rowIndex}`,
        date: tr.transactionDate,
        source: 'Transfer Dana',
        reference: tr.reference || '-',
        counterpart: tr.toAccount,
        description: tr.description || `Transfer ke ${tr.toAccount}`,
        debit: 0,
        credit: amt,
        proofUrl: proof,
      });
    }
  }

  for (const jl of dataset.journals) {
    if (!journalMatchesBasis(jl, basis)) continue;
    if (jl.accountName === accountName) {
      allEntries.push({
        id: `gl-jrn-${jl.journalId}-${jl.rowIndex ?? jl.journalNumber}-${jl.debit}-${jl.credit}`,
        date: jl.journalDate,
        source: 'Jurnal Manual',
        reference: jl.referenceNumber || `JRN-${jl.journalNumber}`,
        counterpart: `Jurnal #${jl.journalNumber}`,
        description: jl.lineDescription || jl.notes || 'Jurnal Manual',
        debit: Number(jl.debit) || 0,
        credit: Number(jl.credit) || 0,
        proofUrl: sanitizeProofUrl(jl.proofUrl) || undefined,
      });
    }
  }

  allEntries.sort((a, b) => a.date.localeCompare(b.date));

  let openingBalance = 0;
  const periodEntries: GeneralLedgerEntry[] = [];
  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;

  for (const e of allEntries) {
    const delta = debitNormal ? e.debit - e.credit : e.credit - e.debit;
    if (startDate && e.date < startDate) {
      openingBalance += delta;
      running = openingBalance;
      continue;
    }
    if (endDate && e.date > endDate) {
      continue;
    }
    running += delta;
    totalDebit += e.debit;
    totalCredit += e.credit;
    periodEntries.push({
      ...e,
      runningBalance: running,
    });
  }

  return {
    openingBalance,
    entries: periodEntries,
    closingBalance: running,
    totalDebit,
    totalCredit,
  };
}

export type DashboardPeriodPreset = '1d' | '1w' | '1m' | '3m' | '1y' | 'custom';

export interface DashboardDateRangeInput {
  preset: DashboardPeriodPreset;
  customStart?: string;
  customEnd?: string;
}

export interface DashboardResolvedPeriod {
  preset: DashboardPeriodPreset;
  startDate: string;
  endDate: string;
  prevStartDate: string;
  prevEndDate: string;
  spanDays: number;
  shortLabel: string;
  comparisonLabel: string;
  granularity: 'day' | 'week' | 'month';
}

export interface DashboardChartPoint {
  label: string;
  tooltipLabel: string;
  pemasukan: number;
  pengeluaran: number;
  bersih: number;
}

function addCalendarDays(baseDate: Date, days: number): Date {
  return new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + days);
}

function diffCalendarDaysInclusive(startISO: string, endISO: string): number {
  const s = parseISODate(startISO);
  const e = parseISODate(endISO);
  const utcStart = Date.UTC(s.getFullYear(), s.getMonth(), s.getDate());
  const utcEnd = Date.UTC(e.getFullYear(), e.getMonth(), e.getDate());
  return Math.max(1, Math.round((utcEnd - utcStart) / 86_400_000) + 1);
}

function formatDayMonthID(iso: string): string {
  const dt = parseISODate(iso);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

function formatDayMonthYearID(iso: string): string {
  const dt = parseISODate(iso);
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
}

/**
 * Resolve dashboard period presets (1 Hari, 1 Minggu, 1 Bulan, 3 Bulan, 1 Tahun, Kustom)
 * along with an exact equal-length prior comparison period and adaptive chart granularity.
 */
export function resolveDashboardDateRange(
  preset: DashboardPeriodPreset,
  refDate: Date = new Date(),
  customStart?: string,
  customEnd?: string
): DashboardResolvedPeriod {
  const todayDate = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
  const todayISO = toISODate(todayDate);

  let startDate = todayISO;
  let endDate = todayISO;
  let shortLabel = '1 Bulan';
  let comparisonLabel = 'vs periode sebelumnya';
  let granularity: 'day' | 'week' | 'month' = 'day';

  switch (preset) {
    case '1d': {
      startDate = todayISO;
      endDate = todayISO;
      shortLabel = 'Hari Ini';
      comparisonLabel = 'vs kemarin';
      granularity = 'day';
      break;
    }
    case '1w': {
      startDate = toISODate(addCalendarDays(todayDate, -6));
      endDate = todayISO;
      shortLabel = '1 Minggu';
      comparisonLabel = 'vs periode sebelumnya';
      granularity = 'day';
      break;
    }
    case '1m': {
      startDate = toISODate(addCalendarDays(todayDate, -29));
      endDate = todayISO;
      shortLabel = '1 Bulan';
      comparisonLabel = 'vs periode sebelumnya';
      granularity = 'day';
      break;
    }
    case '3m': {
      startDate = toISODate(addCalendarDays(todayDate, -89));
      endDate = todayISO;
      shortLabel = '3 Bulan';
      comparisonLabel = 'vs periode sebelumnya';
      granularity = 'week';
      break;
    }
    case '1y': {
      const start1Y = new Date(todayDate.getFullYear(), todayDate.getMonth() - 11, 1);
      startDate = toISODate(start1Y);
      endDate = todayISO;
      shortLabel = '1 Tahun';
      comparisonLabel = 'vs periode sebelumnya';
      granularity = 'month';
      break;
    }
    case 'custom': {
      const fallbackStart = toISODate(addCalendarDays(todayDate, -29));
      let s = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : fallbackStart;
      let e = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : todayISO;
      if (s > e) {
        const tmp = s;
        s = e;
        e = tmp;
      }
      startDate = s;
      endDate = e;
      const customSpan = diffCalendarDaysInclusive(startDate, endDate);
      granularity = customSpan <= 31 ? 'day' : customSpan <= 120 ? 'week' : 'month';
      shortLabel =
        startDate === endDate
          ? formatDayMonthYearID(startDate)
          : `${formatDayMonthID(startDate)} – ${formatDayMonthID(endDate)}`;
      comparisonLabel = 'vs periode sebelumnya';
      break;
    }
  }

  const spanDays = diffCalendarDaysInclusive(startDate, endDate);
  const startDt = parseISODate(startDate);
  const prevEndDt = addCalendarDays(startDt, -1);
  const prevStartDt = addCalendarDays(prevEndDt, -(spanDays - 1));

  return {
    preset,
    startDate,
    endDate,
    prevStartDate: toISODate(prevStartDt),
    prevEndDate: toISODate(prevEndDt),
    spanDays,
    shortLabel,
    comparisonLabel,
    granularity,
  };
}

/**
 * Build adaptive cash flow bar chart buckets (daily, weekly, or monthly) in a single pass.
 */
function buildDashboardCashFlowSeries(
  dataset: FinanceDataset,
  period: DashboardResolvedPeriod,
  accMap: Map<string, Account>
): DashboardChartPoint[] {
  interface BucketDef {
    start: string;
    end: string;
    label: string;
    tooltipLabel: string;
    pemasukan: number;
    pengeluaran: number;
  }

  const buckets: BucketDef[] = [];
  const startDt = parseISODate(period.startDate);
  const endDt = parseISODate(period.endDate);

  if (period.granularity === 'day') {
    for (let i = 0; i < period.spanDays; i++) {
      const dt = addCalendarDays(startDt, i);
      const iso = toISODate(dt);
      buckets.push({
        start: iso,
        end: iso,
        label: formatDayMonthID(iso),
        tooltipLabel: formatDayMonthYearID(iso),
        pemasukan: 0,
        pengeluaran: 0,
      });
    }
  } else if (period.granularity === 'week') {
    let cursor = startDt;
    while (toISODate(cursor) <= period.endDate) {
      const bucketStart = toISODate(cursor);
      const rawEnd = addCalendarDays(cursor, 6);
      const bucketEnd = toISODate(rawEnd) > period.endDate ? period.endDate : toISODate(rawEnd);
      buckets.push({
        start: bucketStart,
        end: bucketEnd,
        label: formatDayMonthID(bucketStart),
        tooltipLabel:
          bucketStart === bucketEnd
            ? formatDayMonthYearID(bucketStart)
            : `${formatDayMonthID(bucketStart)} – ${formatDayMonthYearID(bucketEnd)}`,
        pemasukan: 0,
        pengeluaran: 0,
      });
      cursor = addCalendarDays(cursor, 7);
    }
  } else {
    let y = startDt.getFullYear();
    let m = startDt.getMonth();
    const endY = endDt.getFullYear();
    const endM = endDt.getMonth();
    while (y < endY || (y === endY && m <= endM)) {
      const monthFirst = toISODate(new Date(y, m, 1));
      const monthLast = toISODate(new Date(y, m + 1, 0));
      const bucketStart = monthFirst < period.startDate ? period.startDate : monthFirst;
      const bucketEnd = monthLast > period.endDate ? period.endDate : monthLast;
      const monthLabel = formatMonthShortID(y, m);
      buckets.push({
        start: bucketStart,
        end: bucketEnd,
        label: monthLabel,
        tooltipLabel: monthLabel,
        pemasukan: 0,
        pengeluaran: 0,
      });
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
    }
  }

  const findBucket = (iso: string): BucketDef | undefined => {
    const d = iso.slice(0, 10);
    if (d < period.startDate || d > period.endDate) return undefined;
    // Binary search over sorted non-overlapping buckets
    let lo = 0;
    let hi = buckets.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const b = buckets[mid];
      if (d < b.start) {
        hi = mid - 1;
      } else if (d > b.end) {
        lo = mid + 1;
      } else {
        return b;
      }
    }
    return undefined;
  };

  for (const dep of dataset.deposits) {
    const bucket = findBucket(dep.transactionDate);
    if (!bucket) continue;
    const fromAcc = accMap.get(dep.fromAccount);
    if (fromAcc && isIncomeType(fromAcc.accountType)) {
      bucket.pemasukan += Number(dep.total) || 0;
    }
  }

  for (const exp of dataset.expenses) {
    const bucket = findBucket(exp.expenseDate);
    if (!bucket) continue;
    const expAcc = accMap.get(exp.expenseAccount);
    if (!expAcc) continue;
    if (isCogsType(expAcc.accountType) || isExpenseType(expAcc.accountType)) {
      bucket.pengeluaran += Number(exp.expenseAmount) || 0;
    }
  }

  for (const jl of dataset.journals) {
    if (!journalMatchesBasis(jl, 'Akrual')) continue;
    const bucket = findBucket(jl.journalDate);
    if (!bucket) continue;
    const acc = accMap.get(jl.accountName);
    if (!acc) continue;
    const debit = Number(jl.debit) || 0;
    const credit = Number(jl.credit) || 0;
    if (isIncomeType(acc.accountType)) {
      bucket.pemasukan += credit - debit;
    } else if (isCogsType(acc.accountType) || isExpenseType(acc.accountType)) {
      bucket.pengeluaran += debit - credit;
    }
  }

  return buckets.map((b) => ({
    label: b.label,
    tooltipLabel: b.tooltipLabel,
    pemasukan: b.pemasukan,
    pengeluaran: b.pengeluaran,
    bersih: b.pemasukan - b.pengeluaran,
  }));
}

/**
 * Dashboard KPIs, adaptive Cash Flow series, Expense Composition donut,
 * AR/AP summary as of endDate, and Recent Transactions filtered by the selected period.
 */
export function getDashboardMetrics(
  dataset: FinanceDataset,
  refDate: Date = new Date(),
  periodInput: DashboardDateRangeInput = { preset: '1m' },
  orderMap: TransactionOrderMap = {}
) {
  const period = resolveDashboardDateRange(
    periodInput.preset,
    refDate,
    periodInput.customStart,
    periodInput.customEnd
  );

  const activeBanks = dataset.bankDetails.filter((b) => b.status === 'Active');
  const totalCash = activeBanks
    .filter((b) => b.accountType === 'Cash')
    .reduce((s, b) => s + calculateBankAccountBalance(dataset, b.accountName, period.endDate), 0);
  const totalBank = activeBanks
    .filter((b) => b.accountType === 'Bank')
    .reduce((s, b) => s + calculateBankAccountBalance(dataset, b.accountName, period.endDate), 0);
  const totalCashAndBank = totalCash + totalBank;

  const prevCashAndBank = activeBanks
    .filter((b) => b.accountType === 'Cash' || b.accountType === 'Bank')
    .reduce((s, b) => s + calculateBankAccountBalance(dataset, b.accountName, period.prevEndDate), 0);

  const currPnL = calculateProfitAndLoss(dataset, {
    startDate: period.startDate,
    endDate: period.endDate,
    basis: 'Akrual',
    nonZeroOnly: false,
    collapseSubAccounts: false,
    compareWith: 'none',
  });
  const prevPnL = calculateProfitAndLoss(dataset, {
    startDate: period.prevStartDate,
    endDate: period.prevEndDate,
    basis: 'Akrual',
    nonZeroOnly: false,
    collapseSubAccounts: false,
    compareWith: 'none',
  });

  const currIncome = currPnL.totalIncome;
  const prevIncome = prevPnL.totalIncome;
  const currExpense = currPnL.totalCogs + currPnL.totalExpense;
  const prevExpense = prevPnL.totalCogs + prevPnL.totalExpense;
  const currNetCashFlow = currIncome - currExpense;
  const prevNetCashFlow = prevIncome - prevExpense;

  const calcPct = (curr: number, prev: number): number | null => {
    if (prev === 0) return curr === 0 ? 0 : null;
    return ((curr - prev) / Math.abs(prev)) * 100;
  };

  const accMap = buildAccountMap(dataset.accounts);

  // Adaptive Cash Flow series
  const cashFlowSeries = buildDashboardCashFlowSeries(dataset, period, accMap);

  // Expense composition by top-level parent category within selected range
  const categoryTotals = new Map<string, number>();

  for (const exp of dataset.expenses) {
    if (!inDateRange(exp.expenseDate, period.startDate, period.endDate)) continue;
    const acc = accMap.get(exp.expenseAccount);
    if (!acc || (!isExpenseType(acc.accountType) && !isCogsType(acc.accountType))) continue;
    const topCategory = acc.parentAccount || acc.accountName;
    categoryTotals.set(
      topCategory,
      (categoryTotals.get(topCategory) ?? 0) + (Number(exp.expenseAmount) || 0)
    );
  }

  const expenseComposition = Array.from(categoryTotals.entries())
    .map(([name, value]) => ({ name, value }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  // Recent transactions filtered strictly within selected date range
  const combined: DashboardRecentTransaction[] = [
    ...dataset.deposits
      .filter((d) => inDateRange(d.transactionDate, period.startDate, period.endDate))
      .map((d) => ({
        id: `dep-${d.rowIndex}`,
        orderKey: `dep-${d.rowIndex}`,
        sheetKey: 'deposits' as const,
        rowIndex: d.rowIndex,
        date: d.transactionDate,
        kind: 'Setoran' as const,
        title: d.description || d.fromAccount,
        subtitle: `${d.fromAccount} → ${d.toAccount}`,
        accountName: d.toAccount,
        amount: Number(d.total) || 0,
        proofUrl: sanitizeProofUrl(d.proofUrl) || undefined,
      })),
    ...dataset.expenses
      .filter((e) => inDateRange(e.expenseDate, period.startDate, period.endDate))
      .map((e) => ({
        id: `exp-${e.rowIndex}`,
        orderKey: `exp-${e.rowIndex}`,
        sheetKey: 'expenses' as const,
        rowIndex: e.rowIndex,
        date: e.expenseDate,
        kind: 'Pengeluaran' as const,
        title: e.expenseDescription || e.expenseAccount,
        subtitle: `${e.expenseAccount} · ${e.paidThrough}`,
        accountName: e.paidThrough,
        amount: -(Number(e.expenseAmount) || 0),
        proofUrl: sanitizeProofUrl(e.proofUrl) || undefined,
      })),
    ...dataset.transfers
      .filter((t) => inDateRange(t.transactionDate, period.startDate, period.endDate))
      .map((t) => ({
        id: `tr-${t.rowIndex}`,
        orderKey: `tr-${t.rowIndex}`,
        sheetKey: 'transfers' as const,
        rowIndex: t.rowIndex,
        date: t.transactionDate,
        kind: 'Transfer' as const,
        title: t.description || `Transfer Dana`,
        subtitle: `${t.fromAccount} → ${t.toAccount}`,
        accountName: t.fromAccount,
        amount: Number(t.total) || 0,
        proofUrl: sanitizeProofUrl(t.proofUrl) || undefined,
      })),
  ];

  combined.sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return compareSameDayChronological(
      b.date.slice(0, 10),
      b.orderKey,
      a.orderKey,
      0,
      0,
      b.rowIndex,
      a.rowIndex,
      orderMap
    );
  });

  // AR/AP summary as of period endDate
  const arAp = calculateArApSummary(dataset, period.endDate);

  return {
    period,
    totalCash,
    totalBank,
    totalCashAndBank,
    cashAndBankChangePct: calcPct(totalCashAndBank, prevCashAndBank),
    currIncome,
    incomeChangePct: calcPct(currIncome, prevIncome),
    currExpense,
    expenseChangePct: calcPct(currExpense, prevExpense),
    currNetCashFlow,
    netCashFlowChangePct: calcPct(currNetCashFlow, prevNetCashFlow),
    cashFlowSeries,
    expenseComposition,
    recentTransactions: combined.slice(0, 12),
    totalTransactionsInRange: combined.length,
    arAp,
  };
}

/**
 * Filter manual journal lines related to Opening Balances (e.g. JRN-OPENING-001 or notes containing "Saldo Awal").
 */
export function filterOpeningBalanceJournals(journals: JournalLine[]): {
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
} {
  const lines = journals.filter((j) => {
    const id = (j.journalId || '').toUpperCase();
    const ref = (j.referenceNumber || '').toUpperCase();
    const notes = (j.notes || '').toLowerCase();
    const desc = (j.lineDescription || '').toLowerCase();
    return (
      id.includes('OPENING') ||
      ref.includes('OPENING') ||
      notes.includes('saldo awal') ||
      desc.includes('saldo awal')
    );
  });

  const totalDebit = lines.reduce((sum, l) => sum + (Number(l.debit) || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (Number(l.credit) || 0), 0);

  return {
    lines,
    totalDebit,
    totalCredit,
    isBalanced: Math.round(totalDebit - totalCredit) === 0,
  };
}

const LIABILITY_TYPES = new Set([
  'Accounts Payable',
  'Other Current Liability',
  'Other Liability',
  'Long Term Liability',
]);

const RECEIVABLE_AND_CURRENT_ASSET_TYPES = new Set([
  'Accounts Receivable',
  'Other Current Asset',
]);

function filterLeafAccounts(accounts: Account[]): Account[] {
  const parentNames = new Set(accounts.map((a) => a.parentAccount).filter(Boolean));
  return accounts.filter((a) => !parentNames.has(a.accountName));
}

/**
 * Eligible target accounts for Pengeluaran (Expenses, COGS, Assets, Piutang, and Utang/Liabilities).
 */
export function getEligibleExpenseAccounts(accounts: Account[]): Account[] {
  const eligible = accounts.filter(
    (a) =>
      a.accountStatus === 'Active' &&
      (a.accountType === 'Expense' ||
        a.accountType === 'Other Expense' ||
        a.accountType === 'Cost Of Goods Sold' ||
        a.accountType === 'Fixed Asset' ||
        a.accountType === 'Stock' ||
        RECEIVABLE_AND_CURRENT_ASSET_TYPES.has(a.accountType) ||
        LIABILITY_TYPES.has(a.accountType))
  );
  return filterLeafAccounts(eligible);
}

/**
 * Eligible source accounts ("Dari Akun") for Setoran (Income, Piutang, Utang/Pinjaman Masuk, Aset, Ekuitas).
 */
export function getEligibleDepositSourceAccounts(accounts: Account[]): Account[] {
  const eligible = accounts.filter(
    (a) =>
      a.accountStatus === 'Active' &&
      (a.accountType === 'Income' ||
        a.accountType === 'Other Income' ||
        a.accountType === 'Equity' ||
        RECEIVABLE_AND_CURRENT_ASSET_TYPES.has(a.accountType) ||
        LIABILITY_TYPES.has(a.accountType))
  );
  return filterLeafAccounts(eligible);
}

/**
 * Eligible accounts ("Dari Akun" & "Ke Akun") for Transfer Dana (Bank, Kas, Kartu Kredit, Tabungan, Piutang, Utang).
 */
export function getEligibleTransferAccounts(accounts: Account[]): Account[] {
  const eligible = accounts.filter(
    (a) =>
      a.accountStatus === 'Active' &&
      (a.accountType === 'Bank' ||
        a.accountType === 'Cash' ||
        a.accountType === 'Credit Card' ||
        RECEIVABLE_AND_CURRENT_ASSET_TYPES.has(a.accountType) ||
        LIABILITY_TYPES.has(a.accountType))
  );
  return filterLeafAccounts(eligible);
}

