import type { Account, BudgetItem, BudgetItemPayload, FinanceDataset } from '../types/finance';
import { isCogsType, isExpenseType } from './accounting';

export const BUDGETS_STORAGE_KEY = 'fmt_budgets_v1';

function getBudgetStorageKey(scopeKey?: string): string {
  return scopeKey ? `${BUDGETS_STORAGE_KEY}:${scopeKey}` : BUDGETS_STORAGE_KEY;
}

export type BudgetStatus = 'aman' | 'mendekati' | 'melebihi';

export interface BudgetProgressRow {
  budget: BudgetItem;
  accountType: string;
  parentAccount: string;
  isParentCategory: boolean;
  childAccountCount: number;
  actual: number;
  remaining: number;
  pctUsed: number;
  status: BudgetStatus;
  txCount: number;
}

export interface UnbudgetedCategory {
  accountName: string;
  parentAccount: string;
  accountType: string;
  actual: number;
  txCount: number;
}

export interface BudgetMonthSummary {
  monthKey: string;
  startDate: string;
  endDate: string;
  rows: BudgetProgressRow[];
  unbudgeted: UnbudgetedCategory[];
  totals: {
    totalBudgeted: number;
    totalActual: number;
    totalRemaining: number;
    overallPct: number;
    amanCount: number;
    mendekatiCount: number;
    melebihiCount: number;
  };
}

export function loadBudgets(scopeKey?: string): BudgetItem[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(getBudgetStorageKey(scopeKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is BudgetItem => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        id: String(item.id || `bdg-${Date.now()}`),
        accountName: String(item.accountName || ''),
        monthKey: String(item.monthKey || ''),
        amount: Number(item.amount) || 0,
        alertThresholdPct: Math.min(100, Math.max(10, Number(item.alertThresholdPct) || 80)),
        notes: String(item.notes || ''),
        updatedAt: String(item.updatedAt || new Date().toISOString()),
      }))
      .filter((b) => b.accountName && /^\d{4}-\d{2}$/.test(b.monthKey) && b.amount > 0);
  } catch {
    return [];
  }
}

export function saveBudgets(items: BudgetItem[], scopeKey?: string): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(getBudgetStorageKey(scopeKey), JSON.stringify(items));
  } catch {
    // Ignore storage errors
  }
}

export function upsertBudgetItem(existing: BudgetItem[], payload: BudgetItemPayload): BudgetItem[] {
  const now = new Date().toISOString();
  const cleanAmount = Math.max(0, Math.round(Number(payload.amount) || 0));
  const cleanThreshold = Math.min(100, Math.max(10, Math.round(Number(payload.alertThresholdPct) || 80)));

  // If editing by id or matching same accountName + monthKey
  const matchIdx = existing.findIndex(
    (b) =>
      (payload.id && b.id === payload.id) ||
      (b.accountName === payload.accountName && b.monthKey === payload.monthKey)
  );

  if (matchIdx >= 0) {
    const next = [...existing];
    next[matchIdx] = {
      ...next[matchIdx],
      accountName: payload.accountName,
      monthKey: payload.monthKey,
      amount: cleanAmount,
      alertThresholdPct: cleanThreshold,
      notes: payload.notes.trim(),
      updatedAt: now,
    };
    return next;
  }

  return [
    ...existing,
    {
      id: `bdg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      accountName: payload.accountName,
      monthKey: payload.monthKey,
      amount: cleanAmount,
      alertThresholdPct: cleanThreshold,
      notes: payload.notes.trim(),
      updatedAt: now,
    },
  ];
}

export function copyBudgetsFromPreviousMonth(
  existing: BudgetItem[],
  fromMonthKey: string,
  toMonthKey: string
): { next: BudgetItem[]; copiedCount: number } {
  const source = existing.filter((b) => b.monthKey === fromMonthKey);
  if (source.length === 0) return { next: existing, copiedCount: 0 };

  let next = [...existing];
  let copiedCount = 0;

  for (const item of source) {
    const alreadyExists = next.some(
      (b) => b.monthKey === toMonthKey && b.accountName === item.accountName
    );
    if (!alreadyExists) {
      next = upsertBudgetItem(next, {
        accountName: item.accountName,
        monthKey: toMonthKey,
        amount: item.amount,
        alertThresholdPct: item.alertThresholdPct,
        notes: item.notes,
      });
      copiedCount += 1;
    }
  }

  return { next, copiedCount };
}

export function getMonthDateBounds(monthKey: string): { startDate: string; endDate: string } {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const lastDay = new Date(y, m, 0).getDate();
  return {
    startDate: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`,
    endDate: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr) || 2026;
  const m = (Number(mStr) || 1) - 1;
  const dt = new Date(y, m + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function getEligibleBudgetAccounts(accounts: Account[]): Account[] {
  return accounts
    .filter(
      (a) =>
        a.accountStatus === 'Active' &&
        (isExpenseType(a.accountType) || isCogsType(a.accountType))
    )
    .sort((a, b) => a.accountCode.localeCompare(b.accountCode) || a.accountName.localeCompare(b.accountName));
}

export function calculateBudgetSummary(
  dataset: FinanceDataset,
  budgets: BudgetItem[],
  monthKey: string
): BudgetMonthSummary {
  const { startDate, endDate } = getMonthDateBounds(monthKey);
  const accMap = new Map(dataset.accounts.map((a) => [a.accountName, a]));

  // Map parent -> direct/descendant child names
  const childrenByParent = new Map<string, string[]>();
  for (const acc of dataset.accounts) {
    if (acc.parentAccount) {
      const list = childrenByParent.get(acc.parentAccount) ?? [];
      list.push(acc.accountName);
      childrenByParent.set(acc.parentAccount, list);
    }
  }

  const collectAccountAndDescendants = (rootName: string): Set<string> => {
    const visited = new Set<string>([rootName]);
    const queue = [rootName];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const child of childrenByParent.get(curr) ?? []) {
        if (!visited.has(child)) {
          visited.add(child);
          queue.push(child);
        }
      }
    }
    return visited;
  };

  // Direct actual spending per account from expenses + published journals
  const directSpend = new Map<string, number>();
  const directCount = new Map<string, number>();

  for (const exp of dataset.expenses) {
    const d = (exp.expenseDate || '').slice(0, 10);
    if (!d || d < startDate || d > endDate) continue;
    const acc = accMap.get(exp.expenseAccount);
    if (!acc || (!isExpenseType(acc.accountType) && !isCogsType(acc.accountType))) continue;
    directSpend.set(
      exp.expenseAccount,
      (directSpend.get(exp.expenseAccount) ?? 0) + (Number(exp.expenseAmount) || 0)
    );
    directCount.set(exp.expenseAccount, (directCount.get(exp.expenseAccount) ?? 0) + 1);
  }

  for (const jl of dataset.journals) {
    if (jl.status !== 'Published') continue;
    const d = (jl.journalDate || '').slice(0, 10);
    if (!d || d < startDate || d > endDate) continue;
    const acc = accMap.get(jl.accountName);
    if (!acc || (!isExpenseType(acc.accountType) && !isCogsType(acc.accountType))) continue;
    const delta = (Number(jl.debit) || 0) - (Number(jl.credit) || 0);
    if (delta !== 0) {
      directSpend.set(jl.accountName, (directSpend.get(jl.accountName) ?? 0) + delta);
      directCount.set(jl.accountName, (directCount.get(jl.accountName) ?? 0) + 1);
    }
  }

  const monthBudgets = budgets.filter((b) => b.monthKey === monthKey);
  const coveredAccounts = new Set<string>();

  const rows: BudgetProgressRow[] = monthBudgets.map((budget) => {
    const acc = accMap.get(budget.accountName);
    const descendants = collectAccountAndDescendants(budget.accountName);
    const childAccountCount = Math.max(0, descendants.size - 1);
    let actual = 0;
    let txCount = 0;

    for (const name of descendants) {
      coveredAccounts.add(name);
      actual += directSpend.get(name) ?? 0;
      txCount += directCount.get(name) ?? 0;
    }

    const remaining = budget.amount - actual;
    const pctUsed = budget.amount > 0 ? (actual / budget.amount) * 100 : 0;
    const status: BudgetStatus =
      actual > budget.amount
        ? 'melebihi'
        : pctUsed >= budget.alertThresholdPct
        ? 'mendekati'
        : 'aman';

    return {
      budget,
      accountType: acc?.accountType ?? 'Expense',
      parentAccount: acc?.parentAccount ?? '',
      isParentCategory: childAccountCount > 0,
      childAccountCount,
      actual,
      remaining,
      pctUsed,
      status,
      txCount,
    };
  });

  rows.sort((a, b) => b.pctUsed - a.pctUsed || b.budget.amount - a.budget.amount);

  // Unbudgeted expense accounts with actual spend in this month
  const unbudgeted: UnbudgetedCategory[] = [];
  for (const [accName, actual] of directSpend.entries()) {
    if (actual <= 0 || coveredAccounts.has(accName)) continue;
    const acc = accMap.get(accName);
    unbudgeted.push({
      accountName: accName,
      parentAccount: acc?.parentAccount ?? '',
      accountType: acc?.accountType ?? 'Expense',
      actual,
      txCount: directCount.get(accName) ?? 0,
    });
  }
  unbudgeted.sort((a, b) => b.actual - a.actual);

  const totalBudgeted = rows.reduce((s, r) => s + r.budget.amount, 0);
  const totalActual = rows.reduce((s, r) => s + r.actual, 0);
  const totalRemaining = totalBudgeted - totalActual;
  const overallPct = totalBudgeted > 0 ? (totalActual / totalBudgeted) * 100 : 0;

  return {
    monthKey,
    startDate,
    endDate,
    rows,
    unbudgeted,
    totals: {
      totalBudgeted,
      totalActual,
      totalRemaining,
      overallPct,
      amanCount: rows.filter((r) => r.status === 'aman').length,
      mendekatiCount: rows.filter((r) => r.status === 'mendekati').length,
      melebihiCount: rows.filter((r) => r.status === 'melebihi').length,
    },
  };
}
