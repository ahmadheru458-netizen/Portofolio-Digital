import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw,
  X,
} from 'lucide-react';
import { useHumas } from '../context/HumasContext';
import { GAS_CODE_GS_TEMPLATE } from '../data/gasTemplate';
import { PRIMARY_ADMIN_EMAIL } from '../firebase';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

const LOCKOUT_KEY = 'humasloka_login_lockout_until';
const FAIL_COUNT_KEY = 'humasloka_login_fail_count';
const REMEMBER_EMAIL_KEY = 'humasloka_remembered_email';

function getInitials(name: string, email: string): string {
  const source = (name || email || 'HL').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const {
    user,
    staffRole,
    isAuthorizedStaff,
    isAccountDisabled,
    sessionNotice,
    clearSessionNotice,
    refreshGasAuthStatus,
    loginWithSpreadsheet,
    claimPrimaryAdminSpreadsheet,
    logout,
  } = useHumas();

  const [email, setEmail] = useState(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [claimingPrimary, setClaimingPrimary] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [recheckingGas, setRecheckingGas] = useState(false);
  const [copiedGasCode, setCopiedGasCode] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [errorKind, setErrorKind] = useState<'none' | 'primary-unclaimed' | 'gas-update-needed'>('none');
  const [infoMsg, setInfoMsg] = useState('');
  const [lockSeconds, setLockSeconds] = useState(0);

  const resolvedUserEmail = useMemo(() => {
    if (!user) return '';
    return (
      user.email ||
      user.providerData?.find((p) => Boolean(p?.email))?.email ||
      ''
    ).trim();
  }, [user]);

  useEffect(() => {
    if (!isOpen) return;
    refreshGasAuthStatus().catch(() => {});
    const syncLock = () => {
      const until = Number(window.localStorage.getItem(LOCKOUT_KEY) || '0');
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setLockSeconds(remaining);
    };
    syncLock();
    const timer = window.setInterval(syncLock, 1000);
    return () => window.clearInterval(timer);
  }, [isOpen, refreshGasAuthStatus]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const copyGasCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(GAS_CODE_GS_TEMPLATE);
      setCopiedGasCode(true);
      setTimeout(() => setCopiedGasCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }, []);

  if (!isOpen) return null;

  const recordFailedAttempt = () => {
    const count = Number(window.localStorage.getItem(FAIL_COUNT_KEY) || '0') + 1;
    window.localStorage.setItem(FAIL_COUNT_KEY, String(count));
    if (count >= 5) {
      const lockUntil = Date.now() + 30_000;
      window.localStorage.setItem(LOCKOUT_KEY, String(lockUntil));
      window.localStorage.setItem(FAIL_COUNT_KEY, '0');
      setLockSeconds(30);
    }
  };

  const resetFailedAttempts = () => {
    window.localStorage.removeItem(FAIL_COUNT_KEY);
    window.localStorage.removeItem(LOCKOUT_KEY);
    setLockSeconds(0);
  };

  const handleSpreadsheetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockSeconds > 0) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) return;

    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    clearSessionNotice();
    setLoading(true);

    try {
      window.localStorage.setItem(REMEMBER_EMAIL_KEY, cleanEmail);
      const authorized = await loginWithSpreadsheet(cleanEmail, password);
      resetFailedAttempts();
      setPassword('');
      if (authorized) {
        onSuccess();
        onClose();
      }
    } catch (err) {
      const code = (err as Error & { code?: string })?.code;
      if (code === 'primary_unclaimed') {
        setErrorKind('primary-unclaimed');
        setErrorMsg(
          `Sandi Admin Utama (${PRIMARY_ADMIN_EMAIL}) di Spreadsheet belum diaktifkan. Gunakan sandi yang baru Anda masukkan untuk mengaktifkan akses sekarang.`
        );
      } else if (code === 'needs_code_update') {
        setErrorKind('gas-update-needed');
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Code.gs pada Google Apps Script perlu diperbarui untuk login Spreadsheet.'
        );
      } else {
        recordFailedAttempt();
        setErrorMsg(
          err instanceof Error ? err.message : 'Email atau kata sandi belum sesuai.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleActivatePrimaryAdmin = async () => {
    if (password.length < 6) {
      setErrorMsg('Kata sandi minimal 6 karakter untuk mengaktifkan Admin Utama.');
      return;
    }
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    clearSessionNotice();
    setClaimingPrimary(true);
    try {
      window.localStorage.setItem(REMEMBER_EMAIL_KEY, PRIMARY_ADMIN_EMAIL);
      await claimPrimaryAdminSpreadsheet(password);
      resetFailedAttempts();
      setPassword('');
      onSuccess();
      onClose();
    } catch (err) {
      const code = (err as Error & { code?: string })?.code;
      if (code === 'needs_code_update') setErrorKind('gas-update-needed');
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengaktifkan sandi Admin Utama.'
      );
    } finally {
      setClaimingPrimary(false);
    }
  };

  const handleRecheckGas = async () => {
    setRecheckingGas(true);
    setErrorMsg('');
    setErrorKind('none');
    try {
      const status = await refreshGasAuthStatus();
      if (status.supportsAuth) {
        setInfoMsg('Koneksi Data Spreadsheet siap. Silakan klik Masuk kembali.');
      } else if (status.reachable) {
        setErrorKind('gas-update-needed');
        setErrorMsg('Web App merespons, namun Code.gs masih versi lama.');
      } else {
        setErrorMsg(status.error || 'Belum dapat menghubungi endpoint Google Apps Script.');
      }
    } finally {
      setRecheckingGas(false);
    }
  };

  const handleLogout = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoggingOut(true);
    try {
      await logout();
      setPassword('');
    } finally {
      setLoggingOut(false);
    }
  };

  const statusText = isAuthorizedStaff
    ? staffRole === 'admin'
      ? 'Admin Sekolah'
      : 'Staf HUMAS'
    : isAccountDisabled
      ? 'Akun Dinonaktifkan'
      : 'Menunggu Persetujuan Admin';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Masuk HumasLoka"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[420px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {user ? (
          <div className="space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-full bg-[#0F172A] dark:bg-[#0284C7] text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {getInitials(user.displayName || '', resolvedUserEmail)}
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white leading-snug truncate">
                    {user.displayName || resolvedUserEmail.split('@')[0] || 'Pengguna'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {resolvedUserEmail}
                  </p>
                  <p className="text-xs font-medium text-[#0284C7] dark:text-sky-400 mt-0.5">
                    {statusText}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isAccountDisabled && (
              <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                Akun ini sedang dinonaktifkan oleh Admin Sekolah.
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer disabled:opacity-60 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{loggingOut ? 'Keluar...' : 'Keluar'}</span>
              </button>

              {isAuthorizedStaff && (
                <button
                  type="button"
                  onClick={() => {
                    onSuccess();
                    onClose();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold hover:opacity-95 cursor-pointer transition-opacity"
                >
                  {staffRole === 'admin' ? 'Buka Panel Admin' : 'Buka Panel HUMAS'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#0284C7] dark:text-sky-400">
                  HumasLoka
                </p>
                <h2 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white tracking-tight mt-1 text-balance">
                  Masuk ke Workspace
                </h2>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="p-2 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#0284C7]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSpreadsheetSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-user-email"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  User
                </label>
                <input
                  id="login-user-email"
                  type="email"
                  required
                  autoFocus
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@sekolah.sch.id"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7] focus:bg-white dark:focus:bg-slate-950 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="login-user-password"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Masukkan Sandi
                </label>
                <div className="relative">
                  <input
                    id="login-user-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan kata sandi"
                    className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0284C7] focus:bg-white dark:focus:bg-slate-950 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {lockSeconds > 0 && (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                  Terlalu banyak percobaan gagal. Coba lagi dalam {lockSeconds} detik.
                </p>
              )}

              <button
                type="submit"
                disabled={loading || claimingPrimary || lockSeconds > 0}
                className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] dark:bg-[#0284C7] dark:hover:bg-[#0369A1] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
              >
                {loading ? 'Memeriksa...' : 'Masuk'}
              </button>
            </form>

            {errorMsg && (
              <div className="mt-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 leading-relaxed space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>

                {errorKind === 'primary-unclaimed' && (
                  <button
                    type="button"
                    disabled={claimingPrimary}
                    onClick={handleActivatePrimaryAdmin}
                    className="w-full py-2 px-3 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  >
                    {claimingPrimary ? 'Mengaktifkan...' : 'Aktifkan Sandi Ini & Masuk'}
                  </button>
                )}

                {errorKind === 'gas-update-needed' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={copyGasCode}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {copiedGasCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedGasCode ? 'Code.gs Disalin' : 'Salin Code.gs Terbaru'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={recheckingGas}
                      onClick={handleRecheckGas}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-[11px] font-semibold cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${recheckingGas ? 'animate-spin' : ''}`} />
                      <span>Cek Ulang</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {infoMsg && (
              <div className="mt-4 flex items-start gap-2 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {sessionNotice && !errorMsg && (
              <div className="mt-4 flex items-start justify-between gap-2 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{sessionNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={clearSessionNotice}
                  aria-label="Tutup pemberitahuan"
                  className="p-0.5 rounded text-amber-600 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
