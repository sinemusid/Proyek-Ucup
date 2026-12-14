import React from 'react';
import { CloudOff, Loader2, RefreshCw, Settings } from 'lucide-react';
import { AddAccountModal } from './components/AddAccountModal';
import { AIChatDrawer } from './components/AIChatDrawer';
import { AuthView } from './components/AuthView';
import { BankingOverview, BankDetailView } from './components/BankingView';
import { BudgetingView } from './components/BudgetingView';
import { ChartOfAccountsView } from './components/ChartOfAccountsView';
import { DashboardView } from './components/DashboardView';
import { Layout } from './components/Layout';
import { ManualJournalsView } from './components/ManualJournalsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { ActiveModalsHost } from './components/TransactionModals';
import { AuthProvider, useAuth } from './context/AuthContext';
import { FinanceProvider, useFinance } from './context/FinanceContext';

function PageContent() {
  const {
    activePage,
    isInitialLoading,
    initialLoadError,
    connectionMode,
    dataset,
    isSyncing,
    syncData,
    navigate,
  } = useFinance();

  if (isInitialLoading && activePage !== 'settings') {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-[60vh] flex-col items-center justify-center text-center px-4"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 border border-sky-100 text-[#2F80ED] mb-4">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">
          Memuat Data Live Google Sheets...
        </h2>
        <p className="text-sm text-slate-500 mt-1 max-w-sm">
          Mengambil rekening, transaksi, jurnal manual, dan bagan akun terbaru dari spreadsheet Anda.
        </p>
      </div>
    );
  }

  if (
    connectionMode === 'error' &&
    initialLoadError &&
    dataset.accounts.length === 0 &&
    activePage !== 'settings'
  ) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center text-center px-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 border border-red-100 text-red-600 mb-4">
          <CloudOff className="h-6 w-6" />
        </div>
        <h2 className="text-base font-semibold text-slate-900">
          Gagal Memuat Data dari Google Sheets
        </h2>
        <p className="text-sm text-slate-500 mt-1 max-w-md">{initialLoadError}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => void syncData()}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2F80ED] px-4 py-2 text-sm font-medium text-white hover:bg-[#1D6FD8] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            Coba Lagi
          </button>
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Settings className="h-4 w-4" />
            Buka Pengaturan
          </button>
        </div>
      </div>
    );
  }

  switch (activePage) {
    case 'dashboard':
      return <DashboardView />;
    case 'banking':
      return <BankingOverview />;
    case 'banking-detail':
      return <BankDetailView />;
    case 'budgeting':
      return <BudgetingView />;
    case 'journals':
      return <ManualJournalsView />;
    case 'chart-of-accounts':
      return <ChartOfAccountsView />;
    case 'reports':
      return <ReportsView />;
    case 'settings':
      return <SettingsView />;
    default:
      return <DashboardView />;
  }
}

function AuthenticatedWorkspace() {
  const { user, isHydrating } = useAuth();

  if (isHydrating) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 text-center"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 border border-sky-100 text-[#2F80ED] mb-3">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
        <p className="text-sm font-medium text-slate-700">Memulihkan sesi akun...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  // Keyed by user.id so switching accounts always mounts a clean isolated workspace.
  return (
    <FinanceProvider key={user.id}>
      <Layout>
        <PageContent />
      </Layout>
      <ActiveModalsHost />
      <AIChatDrawer />
      <AddAccountModal />
    </FinanceProvider>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AuthenticatedWorkspace />
    </AuthProvider>
  );
}
