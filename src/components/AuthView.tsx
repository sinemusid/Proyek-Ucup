import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Loader2,
  LogIn,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { downloadSpreadsheetTemplateXlsx } from '../utils/spreadsheetTemplate';

type AuthMode = 'login' | 'register';

export function AuthView() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadedNotice, setDownloadedNotice] = useState(false);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError('Username dan kata sandi wajib diisi.');
      return;
    }

    if (mode === 'register') {
      if (!/^[a-zA-Z0-9._-]{3,32}$/.test(trimmedUsername)) {
        setError(
          'Username harus 3–32 karakter (hanya huruf, angka, titik, garis bawah, atau tanda hubung).'
        );
        return;
      }
      if (password.length < 6) {
        setError('Kata sandi minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      if (mode === 'login') {
        await login(trimmedUsername, password);
      } else {
        await register(trimmedUsername, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses akun.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickDownloadTemplate = () => {
    downloadSpreadsheetTemplateXlsx('starter');
    setDownloadedNotice(true);
    window.setTimeout(() => setDownloadedNotice(false), 3200);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Left Brand & Capabilities Panel */}
      <aside className="bg-[#1E2430] text-white lg:w-[44%] xl:w-[42%] px-6 py-8 sm:px-10 lg:px-12 lg:py-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="inline-flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2F80ED] text-white font-bold text-sm tracking-tight">
              FM
            </span>
            <div>
              <p className="text-base font-semibold tracking-tight text-white leading-tight">
                Financial Manager Tools
              </p>
              <p className="text-xs text-slate-400">
                Pembukuan Pribadi & Usaha Kecil
              </p>
            </div>
          </div>

          <div className="mt-10 lg:mt-14 space-y-4">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-snug">
              Kelola keuangan pribadi dan bisnis dengan spreadsheet milik Anda sendiri.
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md">
              Setiap akun terhubung ke Google Sheets masing-masing—lengkap dengan dasbor arus kas,
              buku besar, anggaran bulanan, jurnal manual, dan laporan keuangan siap cetak.
            </p>
          </div>

          <div className="mt-8 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 text-sky-300 mt-0.5">
                <FileSpreadsheet className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Spreadsheet Terpisah per Akun</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Tautkan URL Apps Script & Token API Google Sheets pribadi Anda secara terisolasi.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 text-emerald-300 mt-0.5">
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Template Spreadsheet Siap Pakai</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Unduh template Excel (.xlsx) berisi 7 tab pembukuan & panduan setup Google Sheets.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-white/10 text-amber-300 mt-0.5">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Login Praktis Username & Sandi</p>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Daftar cepat tanpa email. Kata sandi dienkripsi aman di server.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Template Quick Download Card */}
        <div className="mt-8 lg:mt-12 rounded-lg border border-slate-700/80 bg-[#262E3E] p-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-white">Belum punya file spreadsheet?</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Unduh template `.xlsx` untuk langsung diunggah ke Google Sheets Anda.
              </p>
            </div>
            <button
              type="button"
              onClick={handleQuickDownloadTemplate}
              className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-600 bg-[#1E2430] px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 hover:border-slate-500 transition-colors whitespace-nowrap shrink-0"
            >
              {downloadedNotice ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Template Diunduh</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5 text-sky-400" />
                  <span>Unduh Template</span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {/* Mode Switch Tabs */}
            <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/70">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`flex items-center justify-center gap-2 py-3.5 text-sm font-semibold border-b-2 transition-colors ${
                  mode === 'login'
                    ? 'border-[#2F80ED] bg-white text-[#2F80ED]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <LogIn className="h-4 w-4" />
                <span>Masuk</span>
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`flex items-center justify-center gap-2 py-3.5 text-sm font-semibold border-b-2 transition-colors ${
                  mode === 'register'
                    ? 'border-[#2F80ED] bg-white text-[#2F80ED]'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <UserPlus className="h-4 w-4" />
                <span>Daftar Akun</span>
              </button>
            </div>

            <div className="p-6 sm:p-7">
              <div className="mb-5">
                <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
                  {mode === 'login' ? 'Masuk ke Akun Anda' : 'Buat Akun Baru'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {mode === 'login'
                    ? 'Masukkan username dan kata sandi untuk membuka pembukuan Anda.'
                    : 'Cukup buat username dan kata sandi. Setelah masuk, Anda bisa menautkan spreadsheet sendiri.'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="auth-username"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Username
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="auth-username"
                      type="text"
                      autoComplete="username"
                      autoFocus
                      required
                      minLength={3}
                      maxLength={32}
                      placeholder="contoh: budi.santoso"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="block w-full h-10 rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                    />
                  </div>
                  {mode === 'register' && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      3–32 karakter. Boleh menggunakan huruf, angka, titik (.), garis bawah (_), atau tanda hubung (-).
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      required
                      minLength={6}
                      maxLength={128}
                      placeholder={mode === 'login' ? 'Masukkan kata sandi' : 'Minimal 6 karakter'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="block w-full h-10 rounded-md border border-slate-300 bg-white pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-confirm-password"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Konfirmasi Kata Sandi
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                      <input
                        id="auth-confirm-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={6}
                        maxLength={128}
                        placeholder="Ulangi kata sandi"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className="block w-full h-10 rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-md bg-[#2F80ED] px-4 text-sm font-semibold text-white hover:bg-[#1D6FD8] disabled:opacity-60 transition-colors"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{mode === 'login' ? 'Memeriksa...' : 'Mendaftarkan...'}</span>
                    </>
                  ) : mode === 'login' ? (
                    <>
                      <LogIn className="h-4 w-4" />
                      <span>Masuk</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" />
                      <span>Buat Akun & Masuk</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-5 pt-4 border-t border-slate-100 text-center">
                {mode === 'login' ? (
                  <p className="text-xs text-slate-500">
                    Belum punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-semibold text-[#2F80ED] hover:underline"
                    >
                      Daftar sekarang
                    </button>
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Sudah punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-[#2F80ED] hover:underline"
                    >
                      Masuk di sini
                    </button>
                  </p>
                )}
              </div>
            </div>
          </div>

          <p className="mt-4 text-center text-[11px] text-slate-400">
            Financial Manager Tools · Data spreadsheet Anda tetap berada di Google Drive Anda sendiri.
          </p>
        </div>
      </main>
    </div>
  );
}
