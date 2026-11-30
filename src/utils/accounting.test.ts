import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoData';
import {
  calculateArApSummary,
  calculateBalanceSheet,
  calculateBankAccountBalance,
  calculateCashFlow,
  calculateProfitAndLoss,
  getBankAccountLedger,
  getGeneralLedgerForAccount,
} from './accounting';
import { formatDateID, formatIDR } from './formatters';
import type { FinanceDataset } from '../types/finance';

test('formatIDR formats Indonesian Rupiah with dot thousands separators', () => {
  assert.equal(formatIDR(48101), 'Rp 48.101');
  assert.equal(formatIDR(48101, 'IDR'), 'IDR 48.101');
  assert.equal(formatIDR(-1250000), '-Rp 1.250.000');
  assert.equal(formatIDR(0), 'Rp 0');
});

test('formatDateID converts YYYY-MM-DD to DD/MM/YYYY', () => {
  assert.equal(formatDateID('2026-11-25'), '25/11/2026');
  assert.equal(formatDateID('2026-07-05'), '05/07/2026');
});

test('calculateBankAccountBalance matches running ledger ending balance and ignores Draft journals', () => {
  const ds = createDemoDataset();
  // Add a draft journal touching BSI - Pribadi (must be ignored!)
  ds.journals.push({
    journalId: 'jrn-draft',
    journalNumber: 99,
    journalDate: '2026-11-25',
    reversingDate: '',
    referenceNumber: 'DRF-1',
    notes: 'Draft entry',
    reportingMethod: 'Akrual maupun Kas',
    currency: 'IDR',
    status: 'Draft',
    accountName: 'BSI - Pribadi',
    lineDescription: 'Should not affect balance',
    debit: 9999999,
    credit: 0,
  });

  for (const bank of ds.bankDetails) {
    const balance = calculateBankAccountBalance(ds, bank.accountName);
    const ledger = getBankAccountLedger(ds, bank.accountName);
    assert.ok(ledger.length > 0, `Ledger should not be empty for ${bank.accountName}`);
    assert.equal(
      ledger[ledger.length - 1].runningBalance,
      balance,
      `Running ledger final balance must equal calculateBankAccountBalance for ${bank.accountName}`
    );
  }
});

test('Profit & Loss excludes Transfers and Asset-account expenses (e.g. Pembelian Marketplace Produk)', () => {
  const minimal: FinanceDataset = {
    accounts: [
      { accountId: '1', accountName: 'BSI - Pribadi', accountCode: '1110', description: '', accountType: 'Bank', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
      { accountId: '2', accountName: 'Tabungan - UKT', accountCode: '1201', description: '', accountType: 'Other Current Asset', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
      { accountId: '3', accountName: 'Pembelian Marketplace Produk', accountCode: '1400', description: '', accountType: 'Other Current Asset', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
      { accountId: '4', accountName: 'Piutang - Sinemus', accountCode: '1301', description: '', accountType: 'Other Current Asset', accountStatus: 'Active', currency: 'IDR', parentAccount: 'Piutang' },
      { accountId: '5', accountName: 'Gaji.', accountCode: '4101', description: '', accountType: 'Income', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
      { accountId: '6', accountName: 'Konsumsi', accountCode: '6101', description: '', accountType: 'Expense', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
    ],
    bankDetails: [
      { accountId: '1', accountName: 'BSI - Pribadi', accountType: 'Bank', bankName: 'BSI', accountNumber: '123', bankIdentifierCode: '', openingBalance: 1000000, openingBalanceDate: '2026-11-01', isPrimary: true, status: 'Active', description: '' },
    ],
    deposits: [
      { rowIndex: 2, transactionDate: '2026-11-05', transactionType: 'Deposit', fromAccount: 'Gaji.', toAccount: 'BSI - Pribadi', reference: '', description: 'Gaji', paymentMode: 'Transfer Bank', total: 5000000 },
      // Repayment of receivable should NOT count as income in P&L
      { rowIndex: 3, transactionDate: '2026-11-10', transactionType: 'Deposit', fromAccount: 'Piutang - Sinemus', toAccount: 'BSI - Pribadi', reference: '', description: 'Bayar piutang', paymentMode: 'Transfer Bank', total: 200000 },
    ],
    expenses: [
      { rowIndex: 2, expenseDate: '2026-11-06', expenseDescription: 'Makan', expenseAccount: 'Konsumsi', paidThrough: 'BSI - Pribadi', vendor: '', entryNumber: 1, expenseAmount: 300000, total: 300000, reference: '' },
      // Expense to Other Current Asset should NOT count as expense in P&L
      { rowIndex: 3, expenseDate: '2026-11-07', expenseDescription: 'Beli stok', expenseAccount: 'Pembelian Marketplace Produk', paidThrough: 'BSI - Pribadi', vendor: '', entryNumber: 2, expenseAmount: 700000, total: 700000, reference: '' },
    ],
    transfers: [
      // Transfer to Tabungan should NOT count in P&L
      { rowIndex: 2, transactionDate: '2026-11-08', transactionType: 'Funds Transfer', fromAccount: 'BSI - Pribadi', toAccount: 'Tabungan - UKT', reference: '', description: 'Nabung', total: 1000000 },
      // Transfer to Piutang should NOT count in P&L
      { rowIndex: 3, transactionDate: '2026-11-09', transactionType: 'Funds Transfer', fromAccount: 'BSI - Pribadi', toAccount: 'Piutang - Sinemus', reference: '', description: 'Pinjam', total: 500000 },
    ],
    journals: [],
    reconciliations: [],
  };

  const pnl = calculateProfitAndLoss(minimal, {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    basis: 'Akrual',
    nonZeroOnly: true,
    collapseSubAccounts: false,
    compareWith: 'none',
  });

  assert.equal(pnl.totalIncome, 5000000);
  assert.equal(pnl.totalExpense, 300000);
  assert.equal(pnl.netProfit, 4700000);

  // Verify BSI balance = 1,000,000 + 5,000,000 + 200,000 - 300,000 - 700,000 - 1,000,000 - 500,000 = 3,700,000
  assert.equal(calculateBankAccountBalance(minimal, 'BSI - Pribadi', '2026-11-30'), 3700000);

  // Verify Balance Sheet balances exactly: Assets == Liabilities + Equity
  const bs = calculateBalanceSheet(minimal, {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    basis: 'Akrual',
    nonZeroOnly: true,
    collapseSubAccounts: false,
    compareWith: 'none',
  });
  assert.equal(bs.totalAssets, bs.totalLiabilitiesAndEquity);
  assert.equal(bs.totalAssets, 3700000 + 1000000 + 300000 + 700000); // Bank + Tabungan + Net Piutang + Marketplace

  // Verify Cash Flow Closing Cash equals actual Bank balance
  const cf = calculateCashFlow(minimal, {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    basis: 'Akrual',
    compareWith: 'none',
  });
  assert.equal(cf.closingCash, 3700000);
});

test('Demo dataset Balance Sheet equation holds (Total Assets === Total Liabilities + Equity) and Cash Flow ties out', () => {
  const ds = createDemoDataset();
  const bs = calculateBalanceSheet(ds, {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    basis: 'Akrual',
    nonZeroOnly: true,
    collapseSubAccounts: false,
    compareWith: 'previous-period',
  });

  assert.equal(bs.totalAssets, bs.totalLiabilitiesAndEquity);
  assert.equal(bs.compareTotalAssets, bs.compareTotalLiabilitiesAndEquity);

  const cf = calculateCashFlow(ds, {
    startDate: '2026-11-01',
    endDate: '2026-11-30',
    basis: 'Akrual',
    compareWith: 'previous-period',
  });

  const actualNovEndCash = ds.bankDetails
    .filter((b) => b.accountType === 'Cash' || b.accountType === 'Bank')
    .reduce((sum, b) => sum + calculateBankAccountBalance(ds, b.accountName, '2026-11-30'), 0);

  assert.equal(cf.closingCash, actualNovEndCash);
  for (const bank of ds.bankDetails) {
    assert.ok(
      calculateBankAccountBalance(ds, bank.accountName) > 0,
      `Demo account ${bank.accountName} should have a realistic positive balance`
    );
  }
});

test('AR/AP Summary and General Ledger match for Piutang - Arif and Utang - Ibu', () => {
  const ds = createDemoDataset();
  const summary = calculateArApSummary(ds, '2026-11-30');

  const arif = summary.receivables.find((r) => r.accountName === 'Piutang - Arif');
  assert.ok(arif);
  // Lent 900,000 on Oct 20, repaid 400,000 on Nov 18 => 500,000
  assert.equal(arif.balance, 500000);

  const ibu = summary.payables.find((p) => p.accountName === 'Utang - Ibu');
  assert.ok(ibu);
  // Borrowed 2,500,000 on Aug 10, repaid 1,000,000 on Oct 27 => 1,500,000
  assert.equal(ibu.balance, 1500000);

  const glIbu = getGeneralLedgerForAccount(ds, 'Utang - Ibu', '2026-01-01', '2026-11-30');
  assert.equal(glIbu.closingBalance, 1500000);
});

test('sheetsApi defaults to permanent Apps Script URL and token when localStorage is empty and supports overrides', async () => {
  const store = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => {
      store.clear();
    },
    key: () => null,
    length: 0,
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: fakeStorage,
    configurable: true,
    writable: true,
  });

  const api = await import('../services/sheetsApi');

  // 1. Empty localStorage automatically returns permanent default config
  const initial = api.loadSheetsConfig();
  assert.equal(initial.appsScriptUrl, api.DEFAULT_APPS_SCRIPT_URL);
  assert.equal(initial.apiToken, api.DEFAULT_API_TOKEN);
  assert.equal(api.isLiveConfigured(initial), true);
  assert.equal(api.isUsingDefaultConfig(initial), true);

  // 2. Saving custom URL & token overrides default
  api.saveSheetsConfig({
    appsScriptUrl: 'https://script.google.com/macros/s/CUSTOM_URL/exec',
    apiToken: 'custom-secret',
  });
  const custom = api.loadSheetsConfig();
  assert.equal(custom.appsScriptUrl, 'https://script.google.com/macros/s/CUSTOM_URL/exec');
  assert.equal(custom.apiToken, 'custom-secret');
  assert.equal(api.isUsingDefaultConfig(custom), false);

  // 3. Explicit disconnect switches to local mode until restored
  api.setExplicitLocalConfig();
  const disconnected = api.loadSheetsConfig();
  assert.equal(disconnected.appsScriptUrl, '');
  assert.equal(api.isLiveConfigured(disconnected), false);

  // 4. Clearing config restores permanent default immediately
  api.clearSheetsConfig();
  const restored = api.loadSheetsConfig();
  assert.equal(restored.appsScriptUrl, api.DEFAULT_APPS_SCRIPT_URL);
  assert.equal(restored.apiToken, api.DEFAULT_API_TOKEN);
});

test('filterOpeningBalanceJournals extracts JRN-OPENING and Saldo Awal entries and totals Debit/Credit accurately', async () => {
  const { filterOpeningBalanceJournals } = await import('./accounting');
  const result = filterOpeningBalanceJournals([
    {
      journalId: 'JRN-OPENING-001',
      journalNumber: 1,
      journalDate: '2026-07-01',
      reversingDate: '',
      referenceNumber: 'OPENING-2026',
      notes: 'Saldo Awal Non-Kas/Bank (Migrasi Zoho Books)',
      reportingMethod: 'Akrual maupun Kas',
      currency: 'IDR',
      status: 'Published',
      accountName: 'Piutang - Sinemus',
      lineDescription: 'Saldo Awal Piutang - Sinemus',
      debit: 7175144,
      credit: 0,
    },
    {
      journalId: 'JRN-OPENING-001',
      journalNumber: 1,
      journalDate: '2026-07-01',
      reversingDate: '',
      referenceNumber: 'OPENING-2026',
      notes: 'Saldo Awal Non-Kas/Bank (Migrasi Zoho Books)',
      reportingMethod: 'Akrual maupun Kas',
      currency: 'IDR',
      status: 'Published',
      accountName: 'Penyesuaian Saldo Awal',
      lineDescription: 'Penyeimbang Saldo Awal Non-Kas/Bank',
      debit: 0,
      credit: 7175144,
    },
    {
      journalId: 'jrn-regular-002',
      journalNumber: 2,
      journalDate: '2026-08-15',
      reversingDate: '',
      referenceNumber: 'ADJ-08',
      notes: 'Reklasifikasi biaya bulanan',
      reportingMethod: 'Akrual maupun Kas',
      currency: 'IDR',
      status: 'Published',
      accountName: 'Konsumsi',
      lineDescription: 'Koreksi makan siang',
      debit: 50000,
      credit: 0,
    },
  ]);

  assert.equal(result.lines.length, 2);
  assert.equal(result.totalDebit, 7175144);
  assert.equal(result.totalCredit, 7175144);
  assert.equal(result.isBalanced, true);
});

test('resolveDashboardDateRange computes exact ranges, prior equal-length periods, and adaptive granularities', async () => {
  const { resolveDashboardDateRange } = await import('./accounting');
  const ref = new Date(2026, 10, 26); // 2026-11-26

  const d1 = resolveDashboardDateRange('1d', ref);
  assert.equal(d1.startDate, '2026-11-26');
  assert.equal(d1.endDate, '2026-11-26');
  assert.equal(d1.prevStartDate, '2026-11-25');
  assert.equal(d1.prevEndDate, '2026-11-25');
  assert.equal(d1.spanDays, 1);
  assert.equal(d1.granularity, 'day');

  const w1 = resolveDashboardDateRange('1w', ref);
  assert.equal(w1.startDate, '2026-11-20');
  assert.equal(w1.endDate, '2026-11-26');
  assert.equal(w1.prevStartDate, '2026-11-13');
  assert.equal(w1.prevEndDate, '2026-11-19');
  assert.equal(w1.spanDays, 7);
  assert.equal(w1.granularity, 'day');

  const m1 = resolveDashboardDateRange('1m', ref);
  assert.equal(m1.startDate, '2026-10-28');
  assert.equal(m1.endDate, '2026-11-26');
  assert.equal(m1.prevStartDate, '2026-09-28');
  assert.equal(m1.prevEndDate, '2026-10-27');
  assert.equal(m1.spanDays, 30);
  assert.equal(m1.granularity, 'day');

  const m3 = resolveDashboardDateRange('3m', ref);
  assert.equal(m3.spanDays, 90);
  assert.equal(m3.granularity, 'week');

  const y1 = resolveDashboardDateRange('1y', ref);
  assert.equal(y1.startDate, '2025-12-01');
  assert.equal(y1.endDate, '2026-11-26');
  assert.equal(y1.granularity, 'month');

  // Reversed custom dates are automatically normalized
  const customSwapped = resolveDashboardDateRange('custom', ref, '2026-11-20', '2026-11-10');
  assert.equal(customSwapped.startDate, '2026-11-10');
  assert.equal(customSwapped.endDate, '2026-11-20');
  assert.equal(customSwapped.spanDays, 11);
  assert.equal(customSwapped.prevStartDate, '2026-10-30');
  assert.equal(customSwapped.prevEndDate, '2026-11-09');
  assert.equal(customSwapped.granularity, 'day');

  const customMid = resolveDashboardDateRange('custom', ref, '2026-09-01', '2026-11-15');
  assert.equal(customMid.granularity, 'week');

  const customLong = resolveDashboardDateRange('custom', ref, '2026-01-01', '2026-11-26');
  assert.equal(customLong.granularity, 'month');
});

test('getDashboardMetrics filters KPIs, charts, AR/AP as-of endDate, and recent transactions accurately', async () => {
  const { getDashboardMetrics } = await import('./accounting');
  const ds = createDemoDataset();
  const ref = new Date(2026, 10, 26); // 2026-11-26

  // Custom range ending Oct 31 (before Nov transactions)
  const octMetrics = getDashboardMetrics(ds, ref, {
    preset: 'custom',
    customStart: '2026-10-01',
    customEnd: '2026-10-31',
  });

  // Series bucket sums must match KPI totals exactly
  const seriesIncome = octMetrics.cashFlowSeries.reduce((s, p) => s + p.pemasukan, 0);
  const seriesExpense = octMetrics.cashFlowSeries.reduce((s, p) => s + p.pengeluaran, 0);
  assert.equal(seriesIncome, octMetrics.currIncome);
  assert.equal(seriesExpense, octMetrics.currExpense);

  // Every recent transaction must lie strictly inside [2026-10-01, 2026-10-31]
  for (const tx of octMetrics.recentTransactions) {
    assert.ok(tx.date >= '2026-10-01' && tx.date <= '2026-10-31', `Tx ${tx.id} date ${tx.date} out of range`);
  }

  // AR/AP as of Oct 31: Arif was lent 900,000 on Oct 20 and didn't repay 400,000 until Nov 18!
  const arifOct = octMetrics.arAp.receivables.find((r) => r.accountName === 'Piutang - Arif');
  assert.ok(arifOct);
  assert.equal(arifOct.balance, 900000);

  // Compare with 1m ending Nov 26: Arif balance should drop to 500,000 after Nov 18 repayment
  const novMetrics = getDashboardMetrics(ds, ref, { preset: '1m' });
  const arifNov = novMetrics.arAp.receivables.find((r) => r.accountName === 'Piutang - Arif');
  assert.ok(arifNov);
  assert.equal(arifNov.balance, 500000);
});

test('dashboardPrivacy toggles global/individual cards and persists in localStorage', async () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => {
        store.clear();
      },
      key: () => null,
      length: 0,
    },
    configurable: true,
    writable: true,
  });

  const privacy = await import('./dashboardPrivacy');

  let state = privacy.loadKpiPrivacyState();
  assert.equal(privacy.isAllKpiHidden(state), false);

  // Global hide
  state = privacy.toggleAllKpiPrivacy(state);
  assert.equal(privacy.isAllKpiHidden(state), true);

  // Peek a single card while others stay hidden
  state = privacy.toggleSingleKpiPrivacy(state, 'cashAndBank');
  assert.equal(state.cashAndBank, false);
  assert.equal(state.income, true);
  assert.equal(state.expense, true);
  assert.equal(state.netCashFlow, true);
  assert.equal(privacy.isAllKpiHidden(state), false);

  // Save & reload from localStorage
  privacy.saveKpiPrivacyState(state);
  const reloaded = privacy.loadKpiPrivacyState();
  assert.deepEqual(reloaded, state);

  // Global toggle when partially hidden hides all again; toggling once more reveals all
  const allHiddenAgain = privacy.toggleAllKpiPrivacy(reloaded);
  assert.equal(privacy.isAllKpiHidden(allHiddenAgain), true);
  const allVisibleAgain = privacy.toggleAllKpiPrivacy(allHiddenAgain);
  assert.deepEqual(allVisibleAgain, privacy.DEFAULT_KPI_PRIVACY);
});

test('getEligibleExpenseAccounts, DepositSourceAccounts, and TransferAccounts include Other Liability Utang and Piutang leaf accounts', async () => {
  const {
    getEligibleExpenseAccounts,
    getEligibleDepositSourceAccounts,
    getEligibleTransferAccounts,
  } = await import('./accounting');

  const sampleAccounts = [
    { accountId: '1', accountName: 'BSI - Pribadi', accountCode: '', description: '', accountType: 'Bank' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: '' },
    { accountId: '2', accountName: 'Konsumsi', accountCode: '', description: '', accountType: 'Expense' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: '' },
    { accountId: '3', accountName: 'Gaji.', accountCode: '', description: '', accountType: 'Income' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: '' },
    { accountId: '4', accountName: 'Piutang', accountCode: '', description: '', accountType: 'Other Current Asset' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: '' },
    { accountId: '5', accountName: 'Piutang - Arif', accountCode: '', description: '', accountType: 'Other Current Asset' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: 'Piutang' },
    { accountId: '6', accountName: 'Piutang Dagang', accountCode: '', description: '', accountType: 'Accounts Receivable' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: '' },
    { accountId: '7', accountName: 'Utang', accountCode: '', description: '', accountType: 'Other Liability' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: '' },
    { accountId: '8', accountName: 'Utang - Ibu', accountCode: '', description: '', accountType: 'Other Liability' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: 'Utang' },
    { accountId: '9', accountName: 'Utang - Sinemus', accountCode: '', description: '', accountType: 'Other Liability' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: 'Utang' },
    { accountId: '10', accountName: 'Utang Dagang', accountCode: '', description: '', accountType: 'Accounts Payable' as const, accountStatus: 'Active' as const, currency: 'IDR', parentAccount: '' },
  ];

  const expNames = getEligibleExpenseAccounts(sampleAccounts).map((a) => a.accountName);
  const depNames = getEligibleDepositSourceAccounts(sampleAccounts).map((a) => a.accountName);
  const trNames = getEligibleTransferAccounts(sampleAccounts).map((a) => a.accountName);

  for (const list of [expNames, depNames, trNames]) {
    assert.ok(list.includes('Utang - Ibu'), 'Must include Utang - Ibu (Other Liability)');
    assert.ok(list.includes('Utang - Sinemus'), 'Must include Utang - Sinemus (Other Liability)');
    assert.ok(list.includes('Utang Dagang'), 'Must include Utang Dagang (Accounts Payable)');
    assert.ok(list.includes('Piutang - Arif'), 'Must include Piutang - Arif');
    assert.ok(list.includes('Piutang Dagang'), 'Must include Piutang Dagang (Accounts Receivable)');
    assert.ok(!list.includes('Utang'), 'Must exclude parent container Utang when children exist');
    assert.ok(!list.includes('Piutang'), 'Must exclude parent container Piutang when children exist');
  }
});


