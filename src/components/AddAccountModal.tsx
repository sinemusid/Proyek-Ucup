import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  LogIn,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

type AddAccountMode = 'login' | 'register';

export function AddAccountModal() {
  const { addAccountModalOpen, setAddAccountModalOpen, login, register, sessions, switchAccount } =
    useAuth();

  const [mode, setMode] = useState<AddAccountMode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!addAccountModalOpen) return;
    setMode('login');
    setUsername('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError(null);
  }, [addAccountModalOpen]);

  useEffect(() => {
    if (!addAccountModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        setAddAccountModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addAccountModalOpen, submitting, setAddAccountModalOpen]);

  if (!addAccountModalOpen) return null;

  const handleClose = () => {
    if (submitting) return;
    setAddAccountModalOpen(false);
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

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(trimmedUsername, password);
      } else {
        await register(trimmedUsername, password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memproses akun.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-account-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E2430] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#2F80ED] text-white">
              <Users className="h-4 w-4" />
            </span>
            <div>
              <h2 id="add-account-modal-title" className="text-sm font-semibold leading-tight">
                Tambah atau Masuk Akun Lain
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {sessions.length} akun sedang aktif di sesi ini
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={submitting}
            aria-label="Tutup modal tambah akun"
            className="rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 leading-relaxed">
            Akun yang sedang masuk tetap aktif. Setelah masuk, Anda bisa berpindah antar akun dalam
            1 klik tanpa mengetik ulang username dan kata sandi.
          </p>

          <div className="grid grid-cols-2 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              Masuk Akun Lain
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition-colors ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              Buat Akun Baru
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="add-acc-username"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="add-acc-username"
                  type="text"
                  autoFocus
                  autoComplete="username"
                  placeholder="Contoh: keuangan_toko atau akun_pribadi"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={submitting}
                  className="block w-full h-10 rounded-md border border-slate-300 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                />
              </div>
              {mode === 'login' &&
                username.trim() &&
                sessions.some(
                  (s) => s.user.username.toLowerCase() === username.trim().toLowerCase()
                ) && (
                  <div className="mt-1.5 flex items-center justify-between rounded bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-emerald-800">
                    <span>Akun ini sudah masuk di sesi Anda.</span>
                    <button
                      type="button"
                      onClick={() => {
                        const existing = sessions.find(
                          (s) => s.user.username.toLowerCase() === username.trim().toLowerCase()
                        );
                        if (existing) {
                          void switchAccount(existing.user.id);
                          setAddAccountModalOpen(false);
                        }
                      }}
                      className="font-semibold text-emerald-700 underline hover:text-emerald-900"
                    >
                      Langsung Beralih
                    </button>
                  </div>
                )}
            </div>

            <div>
              <label
                htmlFor="add-acc-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="add-acc-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={mode === 'register' ? 'Minimal 6 karakter' : 'Masukkan kata sandi'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={submitting}
                  className="block w-full h-10 rounded-md border border-slate-300 pl-9 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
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
                  htmlFor="add-acc-confirm"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Konfirmasi Kata Sandi
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    id="add-acc-confirm"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Ulangi kata sandi"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={submitting}
                    className="block w-full h-10 rounded-md border border-slate-300 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#2F80ED] focus:outline-none focus:ring-2 focus:ring-[#2F80ED]/20"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#2F80ED] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D6FD8] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Memproses...
                  </>
                ) : mode === 'login' ? (
                  <>
                    <LogIn className="h-3.5 w-3.5" />
                    Masuk & Tambahkan Akun
                  </>
                ) : (
                  <>
                    <UserPlus className="h-3.5 w-3.5" />
                    Daftar & Tambahkan Akun
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
