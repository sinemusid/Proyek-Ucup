export type AccountType =
  | 'Cash'
  | 'Bank'
  | 'Credit Card'
  | 'Accounts Receivable'
  | 'Other Current Asset'
  | 'Stock'
  | 'Fixed Asset'
  | 'Accounts Payable'
  | 'Other Current Liability'
  | 'Other Liability'
  | 'Long Term Liability'
  | 'Equity'
  | 'Income'
  | 'Other Income'
  | 'Cost Of Goods Sold'
  | 'Expense'
  | 'Other Expense';

export type AccountStatus = 'Active' | 'Inactive';

export interface Account {
  accountId: string;
  accountName: string;
  accountCode: string;
  description: string;
  accountType: AccountType | string;
  accountStatus: AccountStatus;
  currency: string;
  parentAccount: string;
}

export interface Deposit {
  rowIndex: number;
  transactionDate: string; // YYYY-MM-DD
  transactionType: string; // "Deposit"
  fromAccount: string;
  toAccount: string;
  reference: string;
  description: string;
  paymentMode: string;
  total: number;
  proofUrl?: string;
}

export interface Expense {
  rowIndex: number;
  expenseDate: string; // YYYY-MM-DD
  expenseDescription: string;
  expenseAccount: string;
  paidThrough: string;
  vendor: string;
  entryNumber: number;
  expenseAmount: number;
  total: number;
  reference: string;
  proofUrl?: string;
}

export interface Transfer {
  rowIndex: number;
  transactionDate: string; // YYYY-MM-DD
  transactionType: string; // "Funds Transfer"
  fromAccount: string;
  toAccount: string;
  reference: string;
  description: string;
  total: number;
  proofUrl?: string;
}

export type JournalStatus = 'Published' | 'Draft';
export type ReportingMethod = 'Akrual maupun Kas' | 'Hanya Akrual' | 'Hanya Kas';

export interface JournalLine {
  rowIndex?: number;
  journalId: string;
  journalNumber: number;
  journalDate: string; // YYYY-MM-DD
  reversingDate: string;
  referenceNumber: string;
  notes: string;
  reportingMethod: ReportingMethod | string;
  currency: string;
  status: JournalStatus;
  accountName: string;
  lineDescription: string;
  debit: number;
  credit: number;
  proofUrl?: string;
}

export interface BankDetail {
  accountId: string;
  accountName: string;
  accountType: 'Bank' | 'Cash' | 'Credit Card';
  bankName: string;
  accountNumber: string;
  bankIdentifierCode: string;
  openingBalance: number;
  openingBalanceDate: string; // YYYY-MM-DD
  isPrimary: boolean;
  status: AccountStatus;
  description: string;
}

export interface Reconciliation {
  reconciliationId: string;
  accountName: string;
  statementDate: string; // YYYY-MM-DD
  closingBalanceBank: number;
  bookBalance: number;
  difference: number;
  status: 'Reconciled' | 'Discrepancy';
  notes: string;
}

export interface FinanceDataset {
  accounts: Account[];
  deposits: Deposit[];
  expenses: Expense[];
  transfers: Transfer[];
  journals: JournalLine[];
  bankDetails: BankDetail[];
  reconciliations: Reconciliation[];
}

export interface SheetsApiConfig {
  appsScriptUrl: string;
  apiToken: string;
  spreadsheetName?: string;
}

export type ConnectionMode = 'local' | 'connecting' | 'connected' | 'error';

export type NavPage =
  | 'dashboard'
  | 'banking'
  | 'banking-detail'
  | 'budgeting'
  | 'journals'
  | 'chart-of-accounts'
  | 'reports'
  | 'settings';

export type ReportId =
  | 'profit-loss'
  | 'balance-sheet'
  | 'cash-flow'
  | 'ar-ap-summary'
  | 'general-ledger';

export type DateRangePreset =
  | 'today'
  | 'this-week'
  | 'this-month'
  | 'month-to-date'
  | 'this-quarter'
  | 'quarter-to-date'
  | 'this-year'
  | 'previous-month'
  | 'all-time'
  | 'custom';

export type ComparisonMode = 'none' | 'previous-period' | 'previous-year';

export type ReportBasis = 'Akrual' | 'Kas';

export interface ReportFilter {
  preset: DateRangePreset;
  startDate: string;
  endDate: string;
  basis: ReportBasis;
  nonZeroOnly: boolean;
  collapseSubAccounts: boolean;
  compareWith: ComparisonMode;
  selectedAccount?: string;
}

export interface AddExpensePayload {
  expenseDate: string;
  paidThrough: string;
  vendor: string;
  reference: string;
  proofUrl?: string;
  items: Array<{
    expenseAccount: string;
    expenseDescription: string;
    expenseAmount: number;
  }>;
}

export interface UpdateExpensePayload {
  rowIndex: number;
  expenseDate: string;
  paidThrough: string;
  vendor: string;
  reference: string;
  proofUrl?: string;
  expenseAccount: string;
  expenseDescription: string;
  expenseAmount: number;
}

export interface AddDepositPayload {
  transactionDate: string;
  fromAccount: string;
  toAccount: string;
  paymentMode: string;
  reference: string;
  description: string;
  total: number;
  proofUrl?: string;
}

export interface UpdateDepositPayload extends AddDepositPayload {
  rowIndex: number;
}

export interface AddTransferPayload {
  transactionDate: string;
  fromAccount: string;
  toAccount: string;
  reference: string;
  description: string;
  total: number;
  proofUrl?: string;
}

export interface UpdateTransferPayload extends AddTransferPayload {
  rowIndex: number;
}

export interface AddJournalPayload {
  journalDate: string;
  reversingDate: string;
  referenceNumber: string;
  notes: string;
  reportingMethod: ReportingMethod;
  status: JournalStatus;
  proofUrl?: string;
  lines: Array<{
    accountName: string;
    lineDescription: string;
    debit: number;
    credit: number;
  }>;
}

export interface UpdateJournalPayload extends AddJournalPayload {
  journalId: string;
  journalNumber: number;
  oldRowIndices: number[];
}

export interface AddAccountPayload {
  accountId?: string;
  accountName: string;
  accountCode: string;
  description: string;
  accountType: AccountType;
  parentAccount: string;
  accountStatus?: AccountStatus;
}

export interface SaveBankDetailPayload {
  accountId: string;
  accountName: string;
  accountType: 'Bank' | 'Cash' | 'Credit Card';
  bankName: string;
  accountNumber: string;
  bankIdentifierCode: string;
  openingBalance: number;
  openingBalanceDate: string;
  isPrimary: boolean;
  status: AccountStatus;
  description: string;
}

export interface AddReconciliationPayload {
  accountName: string;
  statementDate: string;
  closingBalanceBank: number;
  bookBalance: number;
  difference: number;
  notes: string;
}

export type SheetKey = 'expenses' | 'deposits' | 'transfers' | 'journals';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface BudgetItem {
  id: string;
  accountName: string;
  monthKey: string; // YYYY-MM
  amount: number;
  alertThresholdPct: number; // e.g., 80
  notes: string;
  updatedAt: string;
}

export interface BudgetItemPayload {
  id?: string;
  accountName: string;
  monthKey: string;
  amount: number;
  alertThresholdPct: number;
  notes: string;
}
