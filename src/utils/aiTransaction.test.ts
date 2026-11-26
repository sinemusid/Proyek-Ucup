import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoDataset } from '../data/demoData';
import {
  buildAccountContextForAI,
  draftToDepositPayload,
  draftToExpensePayload,
  draftToJournalPayload,
  draftToTransferPayload,
  normalizeAIDrafts,
  resolveClosestAccountName,
  validateDraftTransaction,
  type DraftDepositTransaction,
  type DraftExpenseTransaction,
  type DraftJournalTransaction,
  type DraftTransferTransaction,
} from './aiTransaction';

test('resolveClosestAccountName matches exact, punctuation-stripped, and fuzzy names', () => {
  const accounts = ['BSI - Pribadi', 'BSI - Tabungan', 'Gopay', 'Dana', 'Cash'];

  assert.equal(resolveClosestAccountName('gopay', accounts), 'Gopay');
  assert.equal(resolveClosestAccountName('BSI Pribadi', accounts), 'BSI - Pribadi');
  assert.equal(resolveClosestAccountName('bsi tabungan', accounts), 'BSI - Tabungan');
  assert.equal(resolveClosestAccountName('', accounts, 'Cash'), 'Cash');
});

test('buildAccountContextForAI extracts active banks, expenses, and incomes from dataset', () => {
  const ds = createDemoDataset();
  const ctx = buildAccountContextForAI(ds, '2026-11-25');

  assert.equal(ctx.todayISO, '2026-11-25');
  assert.ok(ctx.bankAccounts.includes('BSI - Pribadi'));
  assert.ok(ctx.bankAccounts.includes('Gopay'));
  assert.ok(ctx.expenseAccounts.length > 0);
  assert.ok(ctx.incomeAccounts.length > 0);
});

test('normalizeAIDrafts resolves expense, deposit, transfer, and journal drafts cleanly', () => {
  const ds = createDemoDataset();
  const drafts = normalizeAIDrafts(
    [
      {
        kind: 'expense',
        date: '2026-11-25',
        paidThrough: 'gopay',
        expenseAccount: 'Makanan & Minuman',
        description: 'Beli kopi susu',
        vendor: 'Kopi Kenangan',
        amount: 28000,
      },
      {
        kind: 'deposit',
        date: '2026-11-24',
        toAccount: 'BSI Pribadi',
        fromAccount: 'Pendapatan Jasa',
        description: 'Pembayaran desain poster',
        paymentMode: 'Transfer Bank',
        amount: 1500000,
      },
      {
        kind: 'transfer',
        date: '2026-11-25',
        fromAccount: 'BSI Pribadi',
        toAccount: 'dana',
        description: 'Top up saldo Dana',
        amount: 200000,
      },
      {
        kind: 'journal',
        date: '2026-11-25',
        notes: 'Catat piutang jasa',
        journalLines: [
          { accountName: 'Piutang - Sinemus', lineDescription: 'Tagihan', debit: 500000, credit: 0 },
          { accountName: 'Pendapatan Jasa', lineDescription: 'Jasa', debit: 0, credit: 500000 },
        ],
      },
    ],
    ds,
    '2026-11-25',
    'test'
  );

  assert.equal(drafts.length, 4);

  const exp = drafts[0] as DraftExpenseTransaction;
  assert.equal(exp.kind, 'expense');
  assert.equal(exp.paidThrough, 'Gopay');
  assert.equal(exp.amount, 28000);
  assert.equal(validateDraftTransaction(exp).valid, true);
  const expPayload = draftToExpensePayload(exp);
  assert.equal(expPayload.items[0].expenseAmount, 28000);
  assert.equal(expPayload.paidThrough, 'Gopay');

  const dep = drafts[1] as DraftDepositTransaction;
  assert.equal(dep.kind, 'deposit');
  assert.equal(dep.toAccount, 'BSI - Pribadi');
  assert.equal(validateDraftTransaction(dep).valid, true);
  assert.equal(draftToDepositPayload(dep).total, 1500000);

  const tr = drafts[2] as DraftTransferTransaction;
  assert.equal(tr.kind, 'transfer');
  assert.equal(tr.fromAccount, 'BSI - Pribadi');
  assert.equal(tr.toAccount, 'Dana');
  assert.equal(validateDraftTransaction(tr).valid, true);
  assert.equal(draftToTransferPayload(tr).total, 200000);

  const jrn = drafts[3] as DraftJournalTransaction;
  assert.equal(jrn.kind, 'journal');
  assert.equal(validateDraftTransaction(jrn).valid, true);
  assert.equal(draftToJournalPayload(jrn).status, 'Published');
});

test('validateDraftTransaction catches invalid amounts, identical transfer accounts, and unbalanced journals', () => {
  const badExpense: DraftExpenseTransaction = {
    id: 'e1',
    kind: 'expense',
    date: '2026-11-25',
    paidThrough: 'Cash',
    expenseAccount: 'Makanan',
    description: 'Jajan',
    vendor: '',
    reference: '',
    amount: 0,
  };
  assert.equal(validateDraftTransaction(badExpense).valid, false);

  const badTransfer: DraftTransferTransaction = {
    id: 't1',
    kind: 'transfer',
    date: '2026-11-25',
    fromAccount: 'BSI - Pribadi',
    toAccount: 'BSI - Pribadi',
    reference: '',
    description: 'Transfer sendiri',
    amount: 100000,
  };
  assert.equal(validateDraftTransaction(badTransfer).valid, false);

  const badJournal: DraftJournalTransaction = {
    id: 'j1',
    kind: 'journal',
    date: '2026-11-25',
    reference: '',
    notes: 'Tidak seimbang',
    lines: [
      { accountName: 'Cash', lineDescription: 'A', debit: 100000, credit: 0 },
      { accountName: 'Pendapatan', lineDescription: 'B', debit: 0, credit: 50000 },
    ],
  };
  assert.equal(validateDraftTransaction(badJournal).valid, false);
});
