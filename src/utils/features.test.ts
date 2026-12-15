import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from './testFixtures';
import { applyLocalMutation, APPS_SCRIPT_TEMPLATE } from '../services/sheetsApi';
import type { BudgetItem, FinanceDataset } from '../types/finance';
import {
  calculateBankAccountBalance,
  getBankAccountLedger,
  getDashboardMetrics,
  getGeneralLedgerForAccount,
} from './accounting';
import {
  calculateBudgetSummary,
  copyBudgetsFromPreviousMonth,
  upsertBudgetItem,
} from './budgeting';
import { isSafeProofUrl, sanitizeProofUrl, validateProofUrlInput } from './proofLink';
import {
  formatDateDividerLabel,
  groupByDateSections,
  remapOrderKey,
  resolveTransactionReorder,
  type OrderableRowRef,
  type TransactionOrderMap,
} from './transactionOrder';

test('applyLocalMutation supports editing expense, deposit, transfer, and journal in place', () => {
  const ds = createDemoDataset();
  const targetExpense = ds.expenses[0];
  const updated1 = applyLocalMutation(ds, 'updateExpense', {
    rowIndex: targetExpense.rowIndex,
    expenseDate: '2026-11-24',
    paidThrough: targetExpense.paidThrough,
    vendor: 'Warung Mbah',
    reference: 'REF-EDIT-1',
    expenseAccount: targetExpense.expenseAccount,
    expenseDescription: 'Makan siang diedit',
    expenseAmount: 75000,
  });
  const editedExp = updated1.expenses.find((e) => e.rowIndex === targetExpense.rowIndex);
  assert.ok(editedExp);
  assert.equal(editedExp.expenseDate, '2026-11-24');
  assert.equal(editedExp.expenseDescription, 'Makan siang diedit');
  assert.equal(editedExp.expenseAmount, 75000);

  const targetDeposit = ds.deposits[0];
  const updated2 = applyLocalMutation(updated1, 'updateDeposit', {
    rowIndex: targetDeposit.rowIndex,
    transactionDate: '2026-11-22',
    fromAccount: targetDeposit.fromAccount,
    toAccount: targetDeposit.toAccount,
    paymentMode: 'Transfer Bank',
    reference: 'DEP-EDIT',
    description: 'Setoran diperbarui',
    total: 1250000,
  });
  const editedDep = updated2.deposits.find((d) => d.rowIndex === targetDeposit.rowIndex);
  assert.ok(editedDep);
  assert.equal(editedDep.description, 'Setoran diperbarui');
  assert.equal(editedDep.total, 1250000);

  const targetTransfer = ds.transfers[0];
  const updated3 = applyLocalMutation(updated2, 'updateTransfer', {
    rowIndex: targetTransfer.rowIndex,
    transactionDate: '2026-11-23',
    fromAccount: targetTransfer.fromAccount,
    toAccount: targetTransfer.toAccount,
    reference: 'TRF-EDIT',
    description: 'Transfer diperbarui',
    total: 500000,
  });
  const editedTr = updated3.transfers.find((t) => t.rowIndex === targetTransfer.rowIndex);
  assert.ok(editedTr);
  assert.equal(editedTr.description, 'Transfer diperbarui');
  assert.equal(editedTr.total, 500000);

  const firstJrn = ds.journals[0];
  const jrnLines = ds.journals.filter((j) => j.journalId === firstJrn.journalId);
  const updated4 = applyLocalMutation(updated3, 'updateJournal', {
    journalId: firstJrn.journalId,
    journalNumber: firstJrn.journalNumber,
    oldRowIndices: jrnLines.map((l) => l.rowIndex).filter((v): v is number => typeof v === 'number'),
    journalDate: '2026-11-21',
    reversingDate: '',
    referenceNumber: 'JRN-EDIT',
    notes: 'Jurnal manual telah diedit',
    reportingMethod: 'Akrual maupun Kas',
    status: 'Published',
    lines: [
      { accountName: 'Konsumsi', lineDescription: 'Koreksi makan', debit: 45000, credit: 0 },
      { accountName: 'Cash', lineDescription: 'Koreksi kas', debit: 0, credit: 45000 },
    ],
  });
  const editedJrnLines = updated4.journals.filter((j) => j.journalId === firstJrn.journalId);
  assert.equal(editedJrnLines.length, 2);
  assert.equal(editedJrnLines[0].journalDate, '2026-11-21');
  assert.equal(editedJrnLines[0].notes, 'Jurnal manual telah diedit');
  assert.equal(editedJrnLines[0].debit, 45000);
});

test('resolveTransactionReorder handles intra-day moves and auto-changes date when crossing date dividers', () => {
  // Visual desc list:
  // Section 2026-11-25: [exp-10, dep-11]
  // Section 2026-11-20: [exp-12]
  const visualDesc: OrderableRowRef[] = [
    { key: 'exp-10', date: '2026-11-25' },
    { key: 'dep-11', date: '2026-11-25' },
    { key: 'exp-12', date: '2026-11-20' },
  ];

  // 1. Step down exp-10 within same day -> swaps with dep-11, date does NOT change
  const res1 = resolveTransactionReorder(
    visualDesc,
    'exp-10',
    { type: 'step', direction: 'down' },
    'desc',
    {}
  );
  assert.equal(res1.moved, true);
  assert.equal(res1.dateChanged, false);
  assert.equal(res1.targetDate, '2026-11-25');
  // Chronological asc order stored in map: visual desc is [dep-11, exp-10], so asc is [exp-10, dep-11]
  assert.deepEqual(res1.nextOrderMap['2026-11-25'], ['exp-10', 'dep-11']);

  // 2. Step down dep-11 (last item of 2026-11-25) -> crosses divider into 2026-11-20!
  const res2 = resolveTransactionReorder(
    visualDesc,
    'dep-11',
    { type: 'step', direction: 'down' },
    'desc',
    res1.nextOrderMap
  );
  assert.equal(res2.moved, true);
  assert.equal(res2.dateChanged, true);
  assert.equal(res2.sourceDate, '2026-11-25');
  assert.equal(res2.targetDate, '2026-11-20');
  // Visual desc in 2026-11-20 becomes [dep-11, exp-12], so asc order is [exp-12, dep-11]
  assert.deepEqual(res2.nextOrderMap['2026-11-20'], ['exp-12', 'dep-11']);

  // 3. Step up exp-12 (top item of 2026-11-20) -> crosses divider upward into 2026-11-25
  const res3 = resolveTransactionReorder(
    visualDesc,
    'exp-12',
    { type: 'step', direction: 'up' },
    'desc',
    {}
  );
  assert.equal(res3.moved, true);
  assert.equal(res3.dateChanged, true);
  assert.equal(res3.targetDate, '2026-11-25');

  // 4. Direct drag-drop onto divider of 2026-11-20
  const res4 = resolveTransactionReorder(
    visualDesc,
    'exp-10',
    { type: 'divider', date: '2026-11-20' },
    'desc',
    {}
  );
  assert.equal(res4.moved, true);
  assert.equal(res4.dateChanged, true);
  assert.equal(res4.targetDate, '2026-11-20');
  assert.deepEqual(res4.nextOrderMap['2026-11-20'], ['exp-12', 'exp-10']);

  // 5. Asc mode step down across divider
  const visualAsc: OrderableRowRef[] = [
    { key: 'exp-12', date: '2026-11-20' },
    { key: 'dep-11', date: '2026-11-25' },
  ];
  const res5 = resolveTransactionReorder(
    visualAsc,
    'exp-12',
    { type: 'step', direction: 'down' },
    'asc',
    {}
  );
  assert.equal(res5.moved, true);
  assert.equal(res5.dateChanged, true);
  assert.equal(res5.targetDate, '2026-11-25');
  assert.deepEqual(res5.nextOrderMap['2026-11-25'], ['exp-12', 'dep-11']);
});

test('getBankAccountLedger recalculates runningBalance using custom intra-day order while keeping Saldo Awal first', () => {
  const minimal: FinanceDataset = {
    accounts: [
      { accountId: '1', accountName: 'BSI - Pribadi', accountCode: '1110', description: '', accountType: 'Bank', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
      { accountId: '2', accountName: 'Gaji.', accountCode: '4101', description: '', accountType: 'Income', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
      { accountId: '3', accountName: 'Konsumsi', accountCode: '6101', description: '', accountType: 'Expense', accountStatus: 'Active', currency: 'IDR', parentAccount: '' },
    ],
    bankDetails: [
      { accountId: '1', accountName: 'BSI - Pribadi', accountType: 'Bank', bankName: 'BSI', accountNumber: '123', bankIdentifierCode: '', openingBalance: 100000, openingBalanceDate: '2026-11-10', isPrimary: true, status: 'Active', description: '' },
    ],
    deposits: [
      { rowIndex: 2, transactionDate: '2026-11-10', transactionType: 'Deposit', fromAccount: 'Gaji.', toAccount: 'BSI - Pribadi', reference: '', description: 'Masuk 50rb', paymentMode: 'Transfer Bank', total: 50000 },
    ],
    expenses: [
      { rowIndex: 3, expenseDate: '2026-11-10', expenseDescription: 'Keluar 30rb', expenseAccount: 'Konsumsi', paidThrough: 'BSI - Pribadi', vendor: '', entryNumber: 1, expenseAmount: 30000, total: 30000, reference: '' },
    ],
    transfers: [],
    journals: [],
    reconciliations: [],
  };

  // Default order (Deposit before Expense): 100k -> 150k -> 120k
  const defaultLedger = getBankAccountLedger(minimal, 'BSI - Pribadi');
  assert.equal(defaultLedger[0].sheetKey, 'opening');
  assert.equal(defaultLedger[1].runningBalance, 150000);
  assert.equal(defaultLedger[2].runningBalance, 120000);

  // Custom order putting Expense before Deposit on 2026-11-10: 100k -> 70k -> 120k
  const orderMap: TransactionOrderMap = {
    '2026-11-10': ['exp-3', 'dep-2'],
  };
  const reorderedLedger = getBankAccountLedger(minimal, 'BSI - Pribadi', orderMap);
  assert.equal(reorderedLedger[0].sheetKey, 'opening');
  assert.equal(reorderedLedger[1].orderKey, 'exp-3');
  assert.equal(reorderedLedger[1].runningBalance, 70000);
  assert.equal(reorderedLedger[2].orderKey, 'dep-2');
  assert.equal(reorderedLedger[2].runningBalance, 120000);
  assert.equal(calculateBankAccountBalance(minimal, 'BSI - Pribadi'), 120000);

  // remapOrderKey preserves position when rowIndex changes
  const remapped = remapOrderKey(orderMap, 'exp-3', 'exp-99', '2026-11-10');
  assert.deepEqual(remapped['2026-11-10'], ['exp-99', 'dep-2']);
});

test('groupByDateSections & formatDateDividerLabel group transactions cleanly with Indonesian day headers', () => {
  const sections = groupByDateSections(
    [
      { id: '1', date: '2026-11-25' },
      { id: '2', date: '2026-11-25' },
      { id: '3', date: '2026-11-20' },
    ],
    (r) => r.date
  );
  assert.equal(sections.length, 2);
  assert.equal(sections[0].items.length, 2);
  assert.equal(sections[1].items.length, 1);
  assert.equal(formatDateDividerLabel('2026-11-25'), 'Rabu, 25/11/2026');
});

test('calculateBudgetSummary aggregates expenses + published journals, supports parent category rollup, statuses, and month copy', () => {
  const ds = createDemoDataset();
  // Inspect actual spending on demo dataset in 2026-11
  let budgets: BudgetItem[] = [];
  budgets = upsertBudgetItem(budgets, {
    accountName: 'Pengeluaran Pokok', // Parent category covering Konsumsi, Transportasi, Tagihan, etc.
    monthKey: '2026-11',
    amount: 500000, // Deliberately tight so it exceeds -> status 'melebihi'
    alertThresholdPct: 80,
    notes: 'Pagu kebutuhan pokok',
  });
  budgets = upsertBudgetItem(budgets, {
    accountName: 'Pendidikan',
    monthKey: '2026-11',
    amount: 10000000, // Large budget -> status 'aman'
    alertThresholdPct: 80,
    notes: '',
  });

  const summary = calculateBudgetSummary(ds, budgets, '2026-11');
  assert.equal(summary.rows.length, 2);

  const pokokRow = summary.rows.find((r) => r.budget.accountName === 'Pengeluaran Pokok');
  assert.ok(pokokRow);
  assert.equal(pokokRow.isParentCategory, true);
  assert.ok(pokokRow.childAccountCount > 0);
  assert.ok(pokokRow.actual > 0);
  assert.equal(pokokRow.status, 'melebihi');

  const eduRow = summary.rows.find((r) => r.budget.accountName === 'Pendidikan');
  assert.ok(eduRow);
  assert.equal(eduRow.status, 'aman');

  // Verify copyBudgetsFromPreviousMonth copies non-duplicates to 2026-12
  const copied = copyBudgetsFromPreviousMonth(budgets, '2026-11', '2026-12');
  assert.equal(copied.copiedCount, 2);
  assert.equal(copied.next.filter((b) => b.monthKey === '2026-12').length, 2);

  // Copying again should copy 0 because categories already exist
  const copiedAgain = copyBudgetsFromPreviousMonth(copied.next, '2026-11', '2026-12');
  assert.equal(copiedAgain.copiedCount, 0);
});

test('proofLink helpers sanitize and validate http/https URLs and block dangerous schemes', () => {
  assert.equal(validateProofUrlInput('').isValid, true);
  assert.equal(validateProofUrlInput('   ').normalizedUrl, '');
  assert.equal(
    validateProofUrlInput(' https://drive.google.com/file/d/abc123/view ').isValid,
    true
  );
  assert.equal(
    validateProofUrlInput('https://drive.google.com/file/d/abc123/view').normalizedUrl,
    'https://drive.google.com/file/d/abc123/view'
  );
  assert.equal(isSafeProofUrl('http://example.com/receipt.jpg'), true);
  assert.equal(validateProofUrlInput('javascript:alert(1)').isValid, false);
  assert.equal(validateProofUrlInput('data:text/html,<script>alert(1)</script>').isValid, false);
  assert.equal(validateProofUrlInput('bukan-url').isValid, false);
  assert.equal(sanitizeProofUrl('javascript:alert(1)'), '');
});

test('proofUrl persists through applyLocalMutation, ledgers, dashboard recent transactions, and Code.gs template', () => {
  const ds = createDemoDataset();
  const sampleProof = 'https://drive.google.com/file/d/struk-ok/view';

  const afterAddExp = applyLocalMutation(ds, 'addExpense', {
    expenseDate: '2026-11-26',
    paidThrough: 'BSI - Pribadi',
    vendor: 'Toko Alat Tulis',
    reference: 'INV-900',
    proofUrl: sampleProof,
    items: [
      {
        expenseAccount: 'Konsumsi',
        expenseDescription: 'Beli kebutuhan rapat',
        expenseAmount: 85000,
      },
    ],
  });
  const addedExp = afterAddExp.expenses.find((e) => e.reference === 'INV-900');
  assert.ok(addedExp);
  assert.equal(addedExp.proofUrl, sampleProof);

  const afterAddDep = applyLocalMutation(afterAddExp, 'addDeposit', {
    transactionDate: '2026-11-26',
    fromAccount: 'Gaji.',
    toAccount: 'BSI - Pribadi',
    paymentMode: 'Transfer Bank',
    reference: 'DEP-900',
    description: 'Setoran berbukti',
    total: 500000,
    proofUrl: 'https://example.com/bukti-setor.png',
  });
  const addedDep = afterAddDep.deposits.find((d) => d.reference === 'DEP-900');
  assert.equal(addedDep?.proofUrl, 'https://example.com/bukti-setor.png');

  const afterAddTr = applyLocalMutation(afterAddDep, 'addTransfer', {
    transactionDate: '2026-11-26',
    fromAccount: 'BSI - Pribadi',
    toAccount: 'Cash',
    reference: 'TRF-900',
    description: 'Tarik tunai berbukti',
    total: 200000,
    proofUrl: 'https://example.com/bukti-transfer',
  });
  const addedTr = afterAddTr.transfers.find((t) => t.reference === 'TRF-900');
  assert.equal(addedTr?.proofUrl, 'https://example.com/bukti-transfer');

  const afterAddJrn = applyLocalMutation(afterAddTr, 'addJournal', {
    journalDate: '2026-11-26',
    reversingDate: '',
    referenceNumber: 'JRN-900',
    notes: 'Jurnal dengan bukti',
    reportingMethod: 'Akrual maupun Kas',
    status: 'Published',
    proofUrl: 'https://example.com/bukti-jurnal.pdf',
    lines: [
      { accountName: 'Konsumsi', lineDescription: 'Penyesuaian', debit: 25000, credit: 0 },
      { accountName: 'BSI - Pribadi', lineDescription: 'Penyesuaian', debit: 0, credit: 25000 },
    ],
  });
  const addedJrn = afterAddJrn.journals.filter((j) => j.referenceNumber === 'JRN-900');
  assert.equal(addedJrn.length, 2);
  assert.equal(addedJrn[0].proofUrl, 'https://example.com/bukti-jurnal.pdf');

  // Corrupt one entry with javascript: scheme directly to confirm downstream stripping
  afterAddJrn.expenses.push({
    rowIndex: 9999,
    expenseDate: '2026-11-26',
    expenseDescription: 'XSS attempt',
    expenseAccount: 'Konsumsi',
    paidThrough: 'BSI - Pribadi',
    vendor: '',
    entryNumber: 999,
    expenseAmount: 1000,
    total: 1000,
    reference: 'XSS-1',
    proofUrl: 'javascript:alert(1)',
  });

  const bankLedger = getBankAccountLedger(afterAddJrn, 'BSI - Pribadi');
  assert.equal(bankLedger.find((r) => r.reference === 'INV-900')?.proofUrl, sampleProof);
  assert.equal(bankLedger.find((r) => r.reference === 'XSS-1')?.proofUrl, undefined);

  const gl = getGeneralLedgerForAccount(afterAddJrn, 'BSI - Pribadi');
  assert.equal(gl.entries.find((r) => r.reference === 'DEP-900')?.proofUrl, 'https://example.com/bukti-setor.png');

  const metrics = getDashboardMetrics(afterAddJrn, new Date('2026-11-27T12:00:00Z'), { preset: '1m' });
  assert.equal(
    metrics.recentTransactions.find((tx) => tx.title === 'Beli kebutuhan rapat')?.proofUrl,
    sampleProof
  );
  assert.equal(
    metrics.recentTransactions.find((tx) => tx.title === 'XSS attempt')?.proofUrl,
    undefined
  );

  // Code.gs includes proofUrl columns + automatic header provisioning
  assert.ok(APPS_SCRIPT_TEMPLATE.includes('ensureHeaderColumn'));
  assert.ok(APPS_SCRIPT_TEMPLATE.includes('sanitizeProofLink'));
  assert.ok(APPS_SCRIPT_TEMPLATE.includes('"proofUrl"'));
});

