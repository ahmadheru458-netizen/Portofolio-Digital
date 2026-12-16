import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  HelpCircle,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Send,
  Shield,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useHumas } from '../context/HumasContext';
import { GAS_CODE_GS_TEMPLATE } from '../data/gasTemplate';
import {
  OFFICIAL_APP_URL,
  PRIMARY_ADMIN_EMAIL,
  activeFirebaseConfig,
  isGoogleHostedStarterProject,
} from '../firebase';
import { StaffRole } from '../types/humas';

interface AdminLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type SavedProvider = 'google' | 'facebook' | 'email' | 'spreadsheet';

interface SavedAccountProfile {
  email: string;
  name: string;
  photoURL?: string;
  provider: SavedProvider;
  roleLabel?: string;
  lastUsedAt: number;
}

const LOCKOUT_KEY = 'humasloka_login_lockout_until';
const FAIL_COUNT_KEY = 'humasloka_login_fail_count';
const REMEMBER_EMAIL_KEY = 'humasloka_remembered_email';
const SAVED_PROFILES_KEY = 'humasloka_saved_profiles';
const PENDING_REQUEST_KEY = 'humasloka_pending_role_request';

const GoogleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const FacebookIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
    <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116c.73 0 1.323-.593 1.323-1.325V1.325C24 .593 23.407 0 22.675 0Z" />
  </svg>
);

function getInitials(name: string, email: string): string {
  const source = (name || email || 'HL').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function loadSavedProfiles(): SavedAccountProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SAVED_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.email === 'string')
      .slice(0, 4);
  } catch {
    return [];
  }
}

function saveProfileToDevice(profile: SavedAccountProfile): SavedAccountProfile[] {
  if (typeof window === 'undefined') return [];
  const current = loadSavedProfiles().filter(
    (p) => p.email.toLowerCase() !== profile.email.toLowerCase()
  );
  const next = [profile, ...current].slice(0, 4);
  window.localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(next));
  return next;
}

function removeProfileFromDevice(email: string): SavedAccountProfile[] {
  if (typeof window === 'undefined') return [];
  const next = loadSavedProfiles().filter(
    (p) => p.email.toLowerCase() !== email.toLowerCase()
  );
  window.localStorage.setItem(SAVED_PROFILES_KEY, JSON.stringify(next));
  return next;
}

export const AdminLoginModal: React.FC<AdminLoginModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const {
    user,
    authSource,
    staffRole,
    isAuthorizedStaff,
    isAccountDisabled,
    needsVerification,
    myRoleRequest,
    sessionNotice,
    clearSessionNotice,
    firestoreIssue,
    gasAuthStatus,
    refreshGasAuthStatus,
    loginWithEmail,
    registerWithEmail,
    loginWithGoogle,
    loginWithFacebook,
    loginWithSpreadsheet,
    claimPrimaryAdminSpreadsheet,
    registerWithSpreadsheet,
    resendVerification,
    refreshUserStatus,
    requestPasswordReset,
    submitRoleRequest,
    logout,
  } = useHumas();

  const [savedProfiles, setSavedProfiles] = useState<SavedAccountProfile[]>(() =>
    loadSavedProfiles()
  );
  const [selectedQuickProfile, setSelectedQuickProfile] = useState<SavedAccountProfile | null>(null);
  const [useOtherAccount, setUseOtherAccount] = useState(false);
  const [loginSourceChoice, setLoginSourceChoice] = useState<'spreadsheet' | 'firebase'>(() => {
    const saved = loadSavedProfiles();
    if (saved[0]?.provider === 'spreadsheet') return 'spreadsheet';
    if (
      isGoogleHostedStarterProject &&
      typeof window !== 'undefined' &&
      !window.location.hostname.endsWith('.run.app') &&
      window.location.hostname !== 'localhost' &&
      window.location.hostname !== '127.0.0.1'
    ) {
      return 'spreadsheet';
    }
    return 'firebase';
  });
  const userToggledSourceRef = useRef(false);

  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
  });
  const [rememberEmail, setRememberEmail] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.localStorage.getItem(REMEMBER_EMAIL_KEY) !== null;
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [desiredRole, setDesiredRole] = useState<StaffRole>('humas');
  const [signupUnitNote, setSignupUnitNote] = useState('');

  // Primary admin first-run Spreadsheet claim state
  const [claimPassword, setClaimPassword] = useState('');
  const [showClaimPassword, setShowClaimPassword] = useState(false);
  const [claimingPrimary, setClaimingPrimary] = useState(false);
  const [showClaimBox, setShowClaimBox] = useState(false);
  const [copiedGasCode, setCopiedGasCode] = useState(false);
  const [recheckingGas, setRecheckingGas] = useState(false);

  const [loading, setLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [errorKind, setErrorKind] = useState<
    | 'none'
    | 'unauthorized-domain'
    | 'popup-blocked'
    | 'email-disabled'
    | 'facebook-disabled'
    | 'different-credential'
    | 'gas-update-needed'
  >('none');
  const [showDomainHelp, setShowDomainHelp] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [copiedVercelEnv, setCopiedVercelEnv] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');

  // Access request form for signed-in verified users without assigned role
  const [reqName, setReqName] = useState('');
  const [reqRoleChoice, setReqRoleChoice] = useState<StaffRole>('humas');
  const [reqNote, setReqNote] = useState('');

  // Brute-force cooldown state
  const [lockSeconds, setLockSeconds] = useState(0);

  // Live check whether current hostname is in Firebase Auth authorizedDomains
  const [domainAllowed, setDomainAllowed] = useState<boolean | null>(null);
  const [suggestedPreviewUrl, setSuggestedPreviewUrl] = useState<string>(OFFICIAL_APP_URL);
  const lastAutoCheckRef = useRef<number>(0);
  const autoSubmittedPendingRef = useRef<boolean>(false);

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
    setSavedProfiles(loadSavedProfiles());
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

  // Save authenticated user profile safely to device for Facebook/Gmail-style "Masuk Cepat"
  useEffect(() => {
    if (!user || !resolvedUserEmail) return;
    const providerId = user.providerData?.[0]?.providerId || 'password';
    const provider: SavedProvider =
      authSource === 'spreadsheet' || providerId === 'spreadsheet'
        ? 'spreadsheet'
        : providerId.includes('google')
          ? 'google'
          : providerId.includes('facebook')
            ? 'facebook'
            : 'email';
    const roleLabel = isAuthorizedStaff
      ? staffRole === 'admin'
        ? 'Admin Sekolah'
        : 'Staf HUMAS'
      : undefined;
    const updated = saveProfileToDevice({
      email: resolvedUserEmail.toLowerCase(),
      name: user.displayName || resolvedUserEmail.split('@')[0] || 'Pengguna Sekolah',
      photoURL: user.photoURL || undefined,
      provider,
      roleLabel,
      lastUsedAt: Date.now(),
    });
    setSavedProfiles(updated);
  }, [user, authSource, resolvedUserEmail, isAuthorizedStaff, staffRole]);

  // Auto-check email verification when user switches back to this tab
  useEffect(() => {
    if (!isOpen || !needsVerification) return;
    const onFocus = () => {
      const now = Date.now();
      if (now - lastAutoCheckRef.current < 4000) return;
      lastAutoCheckRef.current = now;
      refreshUserStatus().then((authorized) => {
        if (authorized) {
          onSuccess();
          onClose();
        }
      });
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [isOpen, needsVerification, refreshUserStatus, onSuccess, onClose]);

  // Auto-submit role request if user selected desired role during registration and just verified email
  useEffect(() => {
    if (
      !isOpen ||
      !user ||
      !user.emailVerified ||
      isAuthorizedStaff ||
      isAccountDisabled ||
      myRoleRequest ||
      autoSubmittedPendingRef.current
    ) {
      return;
    }
    try {
      const raw = window.localStorage.getItem(PENDING_REQUEST_KEY);
      if (!raw) return;
      const pending = JSON.parse(raw) as {
        email?: string;
        name?: string;
        requestedNote?: string;
      };
      if (
        pending?.email &&
        pending.email.toLowerCase() === resolvedUserEmail.toLowerCase()
      ) {
        autoSubmittedPendingRef.current = true;
        window.localStorage.removeItem(PENDING_REQUEST_KEY);
        submitRoleRequest(
          pending.name || user.displayName || resolvedUserEmail.split('@')[0] || 'Staf Sekolah',
          pending.requestedNote || 'Pengajuan akses Staf HUMAS'
        )
          .then(() => {
            setInfoMsg(
              'Email terverifikasi dan permintaan akses Anda langsung dikirim ke Admin Sekolah.'
            );
          })
          .catch(() => {
            autoSubmittedPendingRef.current = false;
          });
      }
    } catch {
      // Ignore parse error
    }
  }, [
    isOpen,
    user,
    resolvedUserEmail,
    isAuthorizedStaff,
    isAccountDisabled,
    myRoleRequest,
    submitRoleRequest,
  ]);

  useEffect(() => {
    if (!isOpen || user || !activeFirebaseConfig.apiKey) return;
    let cancelled = false;
    const host = window.location.hostname;
    fetch(`https://identitytoolkit.googleapis.com/v1/projects?key=${activeFirebaseConfig.apiKey}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { authorizedDomains?: string[] } | null) => {
        if (cancelled || !data?.authorizedDomains) return;
        const list = data.authorizedDomains;
        const allowed = list.some((d) => host === d || host.endsWith(`.${d}`));
        setDomainAllowed(allowed);
        if (!allowed && !userToggledSourceRef.current) {
          setLoginSourceChoice('spreadsheet');
        }
        if (!allowed) {
          let officialHost = '';
          if (OFFICIAL_APP_URL) {
            try {
              const parsed = new URL(OFFICIAL_APP_URL).hostname;
              if (list.some((d) => parsed === d || parsed.endsWith(`.${d}`))) {
                officialHost = parsed;
              }
            } catch {
              // Ignore invalid URL
            }
          }
          if (!officialHost) {
            const reversed = [...list].reverse();
            officialHost =
              reversed.find((d) => d.startsWith('ais-dev-') && d.endsWith('.run.app')) ||
              reversed.find((d) => d.startsWith('ais-pre-') && d.endsWith('.run.app')) ||
              '';
          }
          setSuggestedPreviewUrl(
            officialHost ? `https://${officialHost}` : OFFICIAL_APP_URL
          );
        }
      })
      .catch(() => {
        // Ignore network check error
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, user]);

  useEffect(() => {
    if (user?.displayName && !reqName) {
      setReqName(user.displayName);
    }
  }, [user, reqName]);

  const currentHostname =
    typeof window !== 'undefined' ? window.location.hostname : '';

  const copyHostname = useCallback(async () => {
    if (!currentHostname) return;
    try {
      await navigator.clipboard.writeText(currentHostname);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }, [currentHostname]);

  const copyVercelEnvTemplate = useCallback(async () => {
    const snippet = [
      'VITE_FIREBASE_API_KEY="YOUR_FIREBASE_API_KEY"',
      'VITE_FIREBASE_AUTH_DOMAIN="YOUR_PROJECT.firebaseapp.com"',
      'VITE_FIREBASE_PROJECT_ID="YOUR_PROJECT_ID"',
      'VITE_FIREBASE_STORAGE_BUCKET="YOUR_PROJECT.firebasestorage.app"',
      'VITE_FIREBASE_MESSAGING_SENDER_ID="YOUR_SENDER_ID"',
      'VITE_FIREBASE_APP_ID="YOUR_APP_ID"',
      'VITE_FIREBASE_DATABASE_ID="(default)"',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedVercelEnv(true);
      setTimeout(() => setCopiedVercelEnv(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }, []);

  if (!isOpen) return null;

  const passwordStrength = (() => {
    if (!password) return { label: '', score: 0, color: 'bg-slate-200 dark:bg-slate-700' };
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 10 || /[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
    if (score <= 1) return { label: 'Lemah', score: 1, color: 'bg-rose-500' };
    if (score === 2) return { label: 'Cukup Kuat', score: 2, color: 'bg-amber-500' };
    return { label: 'Kuat', score: 3, color: 'bg-emerald-500' };
  })();

  const persistRememberedEmail = (targetEmail: string) => {
    if (rememberEmail && targetEmail.trim()) {
      window.localStorage.setItem(REMEMBER_EMAIL_KEY, targetEmail.trim());
    } else {
      window.localStorage.removeItem(REMEMBER_EMAIL_KEY);
    }
  };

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

  const mapAuthError = (err: unknown, providerHint?: 'google' | 'facebook' | 'email'): string => {
    const msg = err instanceof Error ? err.message : String(err);
    setErrorKind('none');

    if (msg.includes('auth/unauthorized-domain')) {
      setErrorKind('unauthorized-domain');
      return `Domain "${currentHostname || 'saat ini'}" belum terdaftar di Authorized Domains Firebase untuk login ${providerHint === 'facebook' ? 'Facebook' : providerHint === 'google' ? 'Google' : 'ini'}.`;
    }
    if (msg.includes('auth/operation-not-allowed')) {
      if (providerHint === 'facebook') {
        setErrorKind('facebook-disabled');
        return isGoogleHostedStarterProject
          ? 'Login Facebook belum aktif pada proyek Firebase bawaan AI Studio. Hubungkan proyek Firebase Anda sendiri lalu aktifkan provider Facebook.'
          : 'Login Facebook belum diaktifkan di Firebase Console (Authentication → Sign-in method → Facebook).';
      }
      setErrorKind('email-disabled');
      return isGoogleHostedStarterProject
        ? 'Login/daftar Email & Kata Sandi belum aktif pada proyek Firebase bawaan AI Studio. Gunakan "Lanjutkan Google" atau hubungkan proyek Firebase Anda sendiri.'
        : 'Login/daftar Email & Kata Sandi belum diaktifkan di Firebase Console Anda (Authentication → Sign-in method → Email/Password).';
    }
    if (msg.includes('auth/account-exists-with-different-credential')) {
      setErrorKind('different-credential');
      return 'Email akun ini sudah terhubung dengan metode masuk lain (misalnya Google atau Email & Sandi). Gunakan metode sebelumnya di bawah.';
    }
    if (
      msg.includes('auth/popup-blocked') ||
      msg.includes('auth/cancelled-popup-request') ||
      msg.includes('auth/internal-error')
    ) {
      setErrorKind('popup-blocked');
      return 'Jendela pop-up login diblokir atau tertahan oleh browser/iframe. Klik "Buka Halaman di Tab Baru" di bawah lalu coba masuk lagi.';
    }
    if (msg.includes('auth/network-request-failed')) {
      return 'Koneksi jaringan ke server Firebase Auth gagal. Periksa internet Anda atau nonaktifkan pemblokir skrip/VPN lalu coba lagi.';
    }
    if (msg.includes('auth/invalid-api-key') || msg.includes('auth/api-key-not-valid')) {
      return 'API Key Firebase tidak valid. Periksa variabel VITE_FIREBASE_API_KEY pada konfigurasi deployment Anda.';
    }
    if (msg.includes('auth/user-disabled')) {
      return 'Akun ini telah dinonaktifkan pada sistem Firebase Authentication.';
    }
    if (msg.includes('auth/missing-email')) {
      return 'Akun ini tidak menyediakan alamat email. Silakan masuk dengan Google atau Email & Kata Sandi.';
    }
    if (
      msg.includes('auth/invalid-credential') ||
      msg.includes('auth/wrong-password') ||
      msg.includes('auth/invalid-email')
    ) {
      return 'Email atau kata sandi belum sesuai. Periksa kembali atau klik "Lupa kata sandi?".';
    }
    if (msg.includes('auth/user-not-found')) {
      return 'Akun email ini belum terdaftar. Klik "Buat Akun Baru" di bawah untuk mendaftar.';
    }
    if (msg.includes('auth/email-already-in-use')) {
      return 'Email ini sudah terdaftar. Silakan langsung masuk dengan kata sandi atau Google.';
    }
    if (msg.includes('auth/weak-password')) {
      return 'Kata sandi minimal harus 6 karakter.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      const inIframe = typeof window !== 'undefined' && window.self !== window.top;
      if (inIframe) {
        setErrorKind('popup-blocked');
        return 'Jendela masuk tertutup sebelum selesai. Jika pop-up terhalang pratinjau iframe, klik "Buka Halaman di Tab Baru" di bawah.';
      }
      return 'Jendela masuk ditutup sebelum selesai.';
    }
    return `Terjadi kendala saat masuk: ${msg}`;
  };

  const switchMode = (mode: 'login' | 'register' | 'reset') => {
    setAuthMode(mode);
    setSelectedQuickProfile(null);
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
  };

  const copyGasCode = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(GAS_CODE_GS_TEMPLATE);
      setCopiedGasCode(true);
      setTimeout(() => setCopiedGasCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }, []);

  const handleRecheckGas = async () => {
    setRecheckingGas(true);
    setErrorMsg('');
    setErrorKind('none');
    try {
      const status = await refreshGasAuthStatus();
      if (status.supportsAuth) {
        setInfoMsg('Google Apps Script terhubung dan fitur Login Spreadsheet sudah aktif!');
      } else if (status.reachable) {
        setErrorKind('gas-update-needed');
        setErrorMsg(
          'Web App Apps Script merespons, namun masih memakai Code.gs versi lama (belum mendukung Login Spreadsheet).'
        );
      } else {
        setErrorMsg(status.error || 'Belum dapat menghubungi endpoint Google Apps Script.');
      }
    } finally {
      setRecheckingGas(false);
    }
  };

  const handleClaimPrimaryAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimPassword.length < 6) {
      setErrorMsg('Kata sandi Admin Utama minimal 6 karakter.');
      return;
    }
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    clearSessionNotice();
    setClaimingPrimary(true);
    try {
      persistRememberedEmail(PRIMARY_ADMIN_EMAIL);
      await claimPrimaryAdminSpreadsheet(claimPassword);
      resetFailedAttempts();
      setClaimPassword('');
      onSuccess();
      onClose();
    } catch (err) {
      const code = (err as Error & { code?: string })?.code;
      if (code === 'needs_code_update') setErrorKind('gas-update-needed');
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengaktifkan sandi Admin Utama.');
    } finally {
      setClaimingPrimary(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockSeconds > 0) return;
    const targetEmail = selectedQuickProfile ? selectedQuickProfile.email : email;
    const useSpreadsheet =
      loginSourceChoice === 'spreadsheet' || selectedQuickProfile?.provider === 'spreadsheet';
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    clearSessionNotice();
    setLoading(true);
    try {
      persistRememberedEmail(targetEmail);
      if (useSpreadsheet) {
        const authorized = await loginWithSpreadsheet(targetEmail, password);
        resetFailedAttempts();
        if (authorized) {
          onSuccess();
          onClose();
        }
        return;
      }

      try {
        const authorized = await loginWithEmail(targetEmail, password);
        resetFailedAttempts();
        if (authorized) {
          onSuccess();
          onClose();
        }
      } catch (fbErr) {
        const fbMsg = fbErr instanceof Error ? fbErr.message : String(fbErr);
        if (
          (fbMsg.includes('auth/unauthorized-domain') || fbMsg.includes('auth/operation-not-allowed')) &&
          gasAuthStatus.supportsAuth
        ) {
          const authorized = await loginWithSpreadsheet(targetEmail, password);
          resetFailedAttempts();
          if (authorized) {
            onSuccess();
            onClose();
          }
          return;
        }
        throw fbErr;
      }
    } catch (err) {
      const code = (err as Error & { code?: string })?.code;
      if (code === 'primary_unclaimed') {
        setShowClaimBox(true);
        setErrorMsg(err instanceof Error ? err.message : 'Sandi Admin Utama belum diaktifkan.');
      } else if (code === 'needs_code_update') {
        setErrorKind('gas-update-needed');
        setErrorMsg(err instanceof Error ? err.message : 'Perlu pembaruan Code.gs.');
      } else {
        recordFailedAttempt();
        setErrorMsg(
          useSpreadsheet
            ? err instanceof Error
              ? err.message
              : 'Gagal masuk melalui Data Spreadsheet.'
            : mapAuthError(err, 'email')
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    if (password.length < 6) {
      setErrorMsg('Kata sandi minimal harus 6 karakter.');
      return;
    }
    setLoading(true);
    try {
      const cleanEmail = email.trim().toLowerCase();
      const cleanName = name.trim();
      persistRememberedEmail(cleanEmail);

      if (loginSourceChoice === 'spreadsheet') {
        const msg = await registerWithSpreadsheet(cleanName, cleanEmail, password);
        setInfoMsg(msg);
        setPassword('');
        setAuthMode('login');
        return;
      }

      const rolePrefix = desiredRole === 'admin' ? 'Pengajuan Role Admin Sekolah' : 'Pengajuan Role Staf HUMAS';
      const combinedNote = signupUnitNote.trim()
        ? `${rolePrefix} — ${signupUnitNote.trim()}`
        : rolePrefix;

      window.localStorage.setItem(
        PENDING_REQUEST_KEY,
        JSON.stringify({
          email: cleanEmail,
          name: cleanName,
          requestedNote: combinedNote,
        })
      );

      try {
        await registerWithEmail(cleanName, cleanEmail, password);
        setInfoMsg(
          'Akun berhasil dibuat! Klik tautan verifikasi yang baru dikirim ke kotak masuk email Anda.'
        );
      } catch (fbErr) {
        const fbMsg = fbErr instanceof Error ? fbErr.message : String(fbErr);
        if (
          (fbMsg.includes('auth/unauthorized-domain') || fbMsg.includes('auth/operation-not-allowed')) &&
          gasAuthStatus.supportsAuth
        ) {
          const msg = await registerWithSpreadsheet(cleanName, cleanEmail, password);
          setInfoMsg(msg);
          setPassword('');
          setAuthMode('login');
          return;
        }
        throw fbErr;
      }
    } catch (err) {
      const code = (err as Error & { code?: string })?.code;
      if (code === 'needs_code_update') {
        setErrorKind('gas-update-needed');
        setErrorMsg(err instanceof Error ? err.message : 'Perlu pembaruan Code.gs.');
      } else if (loginSourceChoice === 'spreadsheet') {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal mendaftarkan akun ke Spreadsheet.');
      } else {
        setErrorMsg(mapAuthError(err, 'email'));
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    setLoading(true);
    try {
      await requestPasswordReset(email);
      setInfoMsg(
        'Tautan atur ulang kata sandi telah dikirim ke email Anda. Periksa kotak masuk atau folder spam.'
      );
    } catch (err) {
      setErrorMsg(mapAuthError(err, 'email'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async (loginHint?: string) => {
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    setLoading(true);
    try {
      const authorized = await loginWithGoogle(loginHint);
      resetFailedAttempts();
      if (authorized) {
        onSuccess();
        onClose();
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err, 'google'));
    } finally {
      setLoading(false);
    }
  };

  const handleFacebookLogin = async () => {
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    setLoading(true);
    try {
      const authorized = await loginWithFacebook();
      resetFailedAttempts();
      if (authorized) {
        onSuccess();
        onClose();
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err, 'facebook'));
    } finally {
      setLoading(false);
    }
  };

  const handleQuickProfileClick = (profile: SavedAccountProfile) => {
    setErrorMsg('');
    setErrorKind('none');
    setInfoMsg('');
    if (profile.provider === 'google') {
      handleGoogleLogin(profile.email);
    } else if (profile.provider === 'facebook') {
      handleFacebookLogin();
    } else {
      if (profile.provider === 'spreadsheet') {
        setLoginSourceChoice('spreadsheet');
      }
      setEmail(profile.email);
      setPassword('');
      setSelectedQuickProfile(profile);
    }
  };

  const handleForgetProfile = (e: React.MouseEvent, targetEmail: string) => {
    e.stopPropagation();
    const updated = removeProfileFromDevice(targetEmail);
    setSavedProfiles(updated);
    if (selectedQuickProfile?.email.toLowerCase() === targetEmail.toLowerCase()) {
      setSelectedQuickProfile(null);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      await resendVerification();
      setInfoMsg('Email verifikasi baru telah dikirim. Silakan cek kotak masuk email Anda.');
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRefreshStatus = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const authorized = await refreshUserStatus();
      if (authorized) {
        onSuccess();
        onClose();
      } else {
        setInfoMsg('Status akun dan role berhasil diperbarui.');
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      const rolePrefix = reqRoleChoice === 'admin' ? 'Pengajuan Role Admin Sekolah' : 'Pengajuan Role Staf HUMAS';
      const fullNote = reqNote.trim() ? `${rolePrefix} — ${reqNote.trim()}` : rolePrefix;
      await submitRoleRequest(
        reqName || resolvedUserEmail.split('@')[0] || 'Staf Sekolah',
        fullNote
      );
      setInfoMsg(
        'Pengajuan role berhasil dikirim ke Admin Sekolah. Anda akan langsung dapat masuk setelah disetujui.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengirim pengajuan akses.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoggingOut(true);
    try {
      await logout();
      setPassword('');
      setSelectedQuickProfile(null);
      autoSubmittedPendingRef.current = false;
    } finally {
      setLoggingOut(false);
    }
  };

  const statusText = isAuthorizedStaff
    ? staffRole === 'admin'
      ? 'Admin Sekolah (Akses Penuh)'
      : 'Staf HUMAS (Kelola Kemitraan)'
    : needsVerification
      ? 'Menunggu Verifikasi Email'
      : isAccountDisabled
        ? 'Akun Dinonaktifkan'
        : 'Menunggu Penetapan Role oleh Admin';

  const showQuickSwitcher =
    !user &&
    authMode === 'login' &&
    !useOtherAccount &&
    !selectedQuickProfile &&
    savedProfiles.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Portal Masuk HumasLoka"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[92vh] overflow-y-auto ${
          user ? 'max-w-lg p-6 sm:p-8' : 'max-w-4xl overflow-hidden'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {user ? (
          /* SIGNED-IN ACCOUNT & VERIFICATION / ROLE REQUEST VIEW */
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Foto Profil'}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#0284C7] text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                    {getInitials(user.displayName || '', resolvedUserEmail)}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white leading-snug truncate">
                    {user.displayName || resolvedUserEmail.split('@')[0] || 'Pengguna Sekolah'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {resolvedUserEmail || 'Akun tanpa email'}
                  </p>
                  <p className="text-xs font-semibold text-[#0284C7] dark:text-sky-400 mt-0.5">
                    {statusText}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup dialog login"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {needsVerification && !resolvedUserEmail && (
              <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 space-y-1.5">
                <p className="font-semibold">Akun Tidak Membagikan Alamat Email</p>
                <p className="leading-relaxed">
                  Akun Facebook ini tidak membagikan alamat email. Silakan keluar lalu masuk menggunakan Google Sekolah atau Email &amp; Kata Sandi.
                </p>
              </div>
            )}

            {needsVerification && Boolean(resolvedUserEmail) && (
              <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Mail className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                  <div>
                    <p className="font-semibold">Verifikasi Alamat Email Anda</p>
                    <p className="leading-relaxed mt-1">
                      Klik tautan konfirmasi yang dikirim ke <strong>{resolvedUserEmail}</strong> (cek kotak masuk atau folder Spam), lalu klik <strong>Saya Sudah Verifikasi</strong> — atau verifikasi instan dengan tombol Google jika memakai email Google/belajar.id.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleRefreshStatus}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white font-semibold hover:opacity-90 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Saya Sudah Verifikasi</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={handleResendVerification}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-400 dark:border-amber-700 font-semibold hover:bg-amber-100/60 dark:hover:bg-amber-900/40 cursor-pointer disabled:opacity-60"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Kirim Ulang Tautan</span>
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleGoogleLogin(resolvedUserEmail)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[#0F172A] dark:text-white font-semibold hover:bg-amber-100/40 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                  >
                    <GoogleIcon className="w-3.5 h-3.5" />
                    <span>Verifikasi via Google</span>
                  </button>
                </div>
              </div>
            )}

            {user.emailVerified && isAccountDisabled && (
              <div className="p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-300 space-y-1.5">
                <p className="font-semibold">Akses Akun Dinonaktifkan</p>
                <p className="leading-relaxed">
                  Admin Sekolah sedang menonaktifkan akun Anda. Hubungi Admin Utama sekolah untuk mengaktifkannya kembali.
                </p>
              </div>
            )}

            {user.emailVerified && !isAuthorizedStaff && !isAccountDisabled && (
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-4">
                {myRoleRequest ? (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-[#0F172A] dark:text-white">
                          Permintaan Akses Terkirim
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          {myRoleRequest.status === 'Menunggu'
                            ? 'Admin Sekolah sedang meninjau akun Anda. Begitu disetujui, Anda dapat langsung masuk ke workspace.'
                            : myRoleRequest.status === 'Ditolak'
                              ? 'Permintaan sebelumnya ditolak oleh Admin Sekolah.'
                              : 'Permintaan Anda sudah disetujui! Klik Periksa Status di bawah.'}
                        </p>
                      </div>
                      <span className="text-xs font-semibold text-[#0284C7] dark:text-sky-400 shrink-0">
                        {myRoleRequest.status}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={handleRefreshStatus}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0284C7] text-white text-xs font-semibold hover:bg-[#0369A1] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Periksa Status Terbaru</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleRequestAccess} className="space-y-3.5">
                    <div>
                      <p className="text-sm font-bold text-[#0F172A] dark:text-white">
                        Ajukan Role Akses ke Admin
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                        Akun Anda belum memiliki role. Pilih role yang dibutuhkan agar Admin Sekolah dapat menyetujuinya dalam 1 klik.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setReqRoleChoice('humas')}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          reqRoleChoice === 'humas'
                            ? 'border-[#0284C7] bg-sky-50 dark:bg-sky-950/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A] dark:text-white">
                          <UserCheck className="w-3.5 h-3.5 text-[#0284C7]" />
                          <span>Staf HUMAS</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Kelola MoU &amp; publikasi
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setReqRoleChoice('admin')}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          reqRoleChoice === 'admin'
                            ? 'border-[#0284C7] bg-sky-50 dark:bg-sky-950/40'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A] dark:text-white">
                          <Shield className="w-3.5 h-3.5 text-[#0284C7]" />
                          <span>Admin Sekolah</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Kelola user &amp; sistem
                        </p>
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Nama Lengkap
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={100}
                        value={reqName}
                        onChange={(e) => setReqName(e.target.value)}
                        placeholder="Contoh: Ibu Siti Rahmawati, S.Pd"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Jabatan / Keterangan Singkat
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={250}
                        value={reqNote}
                        onChange={(e) => setReqNote(e.target.value)}
                        placeholder="Contoh: Koordinator Kemitraan DUDI"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#0284C7] text-white text-xs font-semibold hover:bg-[#0369A1] cursor-pointer disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{loading ? 'Mengirim Pengajuan...' : 'Kirim Permintaan Role'}</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            {isAuthorizedStaff && (
              <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  Akses aktif sebagai{' '}
                  <strong>{staffRole === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS'}</strong>. Siap mengelola data kemitraan.
                </span>
              </div>
            )}

            {firestoreIssue && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{firestoreIssue}</span>
              </div>
            )}

            {errorMsg && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
            {infoMsg && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={loggingOut || loading}
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer disabled:opacity-60"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{loggingOut ? 'Sedang Keluar...' : 'Keluar Akun'}</span>
                </button>

                {!isAuthorizedStaff && (
                  <button
                    type="button"
                    disabled={loggingOut || loading}
                    onClick={() => handleGoogleLogin()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                  >
                    <GoogleIcon className="w-3.5 h-3.5" />
                    <span>Ganti Akun Google</span>
                  </button>
                )}
              </div>

              {isAuthorizedStaff && (
                <button
                  type="button"
                  onClick={() => {
                    onSuccess();
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
                >
                  {staffRole === 'admin' ? 'Buka Panel Admin' : 'Buka Panel HUMAS'}
                </button>
              )}
            </div>
          </div>
        ) : (
          /* MODERN SPLIT-PANEL LOGIN & SIGNUP (FACEBOOK / MODERN EMAIL APP STYLE) */
          <div className="grid grid-cols-1 md:grid-cols-12">
            {/* Left Institutional Brand Showcase */}
            <div className="hidden md:flex md:col-span-5 flex-col justify-between bg-[#0F172A] text-white p-8 relative overflow-hidden">
              <div className="relative z-10 space-y-6">
                <div>
                  <span className="font-display text-2xl font-extrabold tracking-tight text-white">
                    HumasLoka
                  </span>
                  <p className="text-sm text-slate-300 mt-2 leading-relaxed">
                    Portal kolaborasi &amp; transparansi kemitraan sekolah yang menghubungkan Tim HUMAS, Admin, dan mitra industri.
                  </p>
                </div>

                <div className="space-y-4 pt-4 border-t border-slate-800">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/20 flex items-center justify-center text-sky-400 shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white">Masuk Cepat &amp; Aman</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                        Gunakan akun tersimpan, Google, Facebook, atau Email &amp; Sandi yang dibuat Admin.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/20 flex items-center justify-center text-sky-400 shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-white">Role Otomatis Aktif</p>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                        Akun yang sudah didaftarkan Admin langsung memperoleh akses HUMAS atau Admin Sekolah.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="relative z-10 pt-6 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
                <p>Admin Utama Terdaftar</p>
                <p className="font-mono text-slate-200 truncate">{PRIMARY_ADMIN_EMAIL}</p>
              </div>
            </div>

            {/* Right Clean Login / Account Creation Card */}
            <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between bg-white dark:bg-slate-900">
              <div>
                <div className="flex items-start justify-between gap-4 mb-6">
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#0F172A] dark:text-white leading-snug">
                      {selectedQuickProfile
                        ? `Halo kembali, ${selectedQuickProfile.name.split(' ')[0]}`
                        : showQuickSwitcher
                          ? 'Pilih Akun untuk Masuk'
                          : authMode === 'register'
                            ? 'Buat Akun Baru'
                            : authMode === 'reset'
                              ? 'Atur Ulang Kata Sandi'
                              : 'Masuk ke HumasLoka'}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      {selectedQuickProfile
                        ? 'Masukkan kata sandi akun Anda untuk melanjutkan.'
                        : showQuickSwitcher
                          ? 'Klik kartu akun tersimpan untuk masuk dalam 1 sentuhan.'
                          : authMode === 'register'
                            ? 'Daftar cepat dengan email lalu pilih peran yang diajukan.'
                            : authMode === 'reset'
                              ? 'Kami akan mengirimkan tautan pemulihan ke email Anda.'
                              : 'Masuk dengan Email & Kata Sandi, Google, atau Facebook.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Tutup dialog login"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* MODE 1: FACEBOOK / GMAIL STYLE SAVED ACCOUNT PICKER */}
                {showQuickSwitcher && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {savedProfiles.map((profile) => (
                        <div
                          key={profile.email}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleQuickProfileClick(profile)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleQuickProfileClick(profile);
                            }
                          }}
                          className="group relative rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 hover:border-[#0284C7] hover:bg-sky-50/40 dark:hover:bg-sky-950/20 p-3.5 text-left transition-colors cursor-pointer"
                        >
                          <button
                            type="button"
                            onClick={(e) => handleForgetProfile(e, profile.email)}
                            aria-label={`Hapus ${profile.email} dari perangkat ini`}
                            className="absolute top-2 right-2 p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-white dark:hover:bg-slate-800 opacity-70 group-hover:opacity-100 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>

                          <div className="flex items-center gap-3 pr-5">
                            {profile.photoURL ? (
                              <img
                                src={profile.photoURL}
                                alt={profile.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-full bg-[#0F172A] dark:bg-[#0284C7] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                                {getInitials(profile.name, profile.email)}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-[#0F172A] dark:text-white truncate">
                                {profile.name}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {profile.email}
                              </p>
                              <p className="text-[11px] font-medium text-[#0284C7] dark:text-sky-400 mt-0.5">
                                {profile.provider === 'spreadsheet'
                                  ? 'Data Spreadsheet'
                                  : profile.provider === 'google'
                                    ? 'Google'
                                    : profile.provider === 'facebook'
                                      ? 'Facebook'
                                      : 'Email & Sandi'}
                                {profile.roleLabel ? ` · ${profile.roleLabel}` : ''}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                      <button
                        type="button"
                        onClick={() => setUseOtherAccount(true)}
                        className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Masuk dengan Akun Lain
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUseOtherAccount(true);
                          switchMode('register');
                        }}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Buat Akun Baru</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* MODE 2: GMAIL-STYLE PASSWORD STEP FOR SAVED EMAIL ACCOUNT */}
                {selectedQuickProfile && authMode === 'login' && (
                  <form onSubmit={handleEmailSubmit} className="space-y-4">
                    <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-[#0F172A] dark:bg-[#0284C7] text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
                          {getInitials(selectedQuickProfile.name, selectedQuickProfile.email)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#0F172A] dark:text-white truncate">
                            {selectedQuickProfile.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {selectedQuickProfile.email}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedQuickProfile(null);
                          setUseOtherAccount(true);
                        }}
                        className="text-xs font-semibold text-[#0284C7] hover:underline shrink-0 cursor-pointer"
                      >
                        Ganti akun
                      </button>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="quick-password"
                          className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                        >
                          Kata Sandi
                        </label>
                        <button
                          type="button"
                          onClick={() => switchMode('reset')}
                          className="text-xs font-medium text-[#0284C7] dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          Lupa kata sandi?
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          id="quick-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoFocus
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Masukkan kata sandi Anda"
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0284C7]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading || lockSeconds > 0}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] hover:opacity-95 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                    >
                      {loading ? 'Memeriksa Akun...' : 'Masuk'}
                    </button>

                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleGoogleLogin(selectedQuickProfile.email)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
                    >
                      <GoogleIcon className="w-4 h-4 shrink-0" />
                      <span>Atau Lanjutkan dengan Google</span>
                    </button>
                  </form>
                )}

                {/* MODE 3: CLEAN FACEBOOK / MODERN EMAIL & SPREADSHEET LOGIN FORM */}
                {!showQuickSwitcher && !selectedQuickProfile && authMode === 'login' && (
                  <div className="space-y-4">
                    {savedProfiles.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setUseOtherAccount(false)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0284C7] hover:underline cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Pilih dari akun tersimpan</span>
                      </button>
                    )}

                    {/* Source Toggle: Data Spreadsheet (berfungsi di Vercel) vs Firebase */}
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          userToggledSourceRef.current = true;
                          setLoginSourceChoice('spreadsheet');
                          setErrorMsg('');
                          setErrorKind('none');
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          loginSourceChoice === 'spreadsheet'
                            ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Data Spreadsheet</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          userToggledSourceRef.current = true;
                          setLoginSourceChoice('firebase');
                          setErrorMsg('');
                          setErrorKind('none');
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          loginSourceChoice === 'firebase'
                            ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-xs'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <GoogleIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>Google / Firebase</span>
                      </button>
                    </div>

                    {loginSourceChoice === 'spreadsheet' && (
                      <div className="space-y-3">
                        {gasAuthStatus.checked && !gasAuthStatus.supportsAuth && (
                          <div className="p-3.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 space-y-2.5">
                            <p className="font-bold">
                              Perbarui Code.gs untuk Mengaktifkan Login Data Spreadsheet di Vercel
                            </p>
                            <p className="text-[11px] leading-relaxed">
                              Web App Spreadsheet Anda sudah terhubung, tetapi masih memakai kode versi lama. Tempel <code className="font-mono">Code.gs</code> terbaru di <code className="font-mono">script.google.com</code> lalu pilih <strong>Deploy → Manage deployments → Edit → New version</strong>.
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={copyGasCode}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                {copiedGasCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{copiedGasCode ? 'Code.gs Disalin' : 'Salin Code.gs Terbaru'}</span>
                              </button>
                              <a
                                href="https://script.google.com/"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-[11px] font-semibold"
                              >
                                <span>Buka Apps Script</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                              <button
                                type="button"
                                disabled={recheckingGas}
                                onClick={handleRecheckGas}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                              >
                                <RefreshCw className={`w-3 h-3 ${recheckingGas ? 'animate-spin' : ''}`} />
                                <span>{recheckingGas ? 'Memeriksa...' : 'Cek Ulang Koneksi'}</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {gasAuthStatus.supportsAuth && (
                          <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-[11px] text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-2">
                            <span>
                              Login Spreadsheet aktif (berfungsi di Vercel &amp; semua domain).
                            </span>
                            {!gasAuthStatus.primaryAdminClaimed && (
                              <button
                                type="button"
                                onClick={() => setShowClaimBox((prev) => !prev)}
                                className="font-bold underline shrink-0 cursor-pointer"
                              >
                                {showClaimBox ? 'Tutup Aktivasi' : 'Aktivasi Admin Perdana'}
                              </button>
                            )}
                          </div>
                        )}

                        {gasAuthStatus.supportsAuth &&
                          (!gasAuthStatus.primaryAdminClaimed || showClaimBox) && (
                            <form
                              onSubmit={handleClaimPrimaryAdmin}
                              className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 space-y-2.5"
                            >
                              <div>
                                <p className="text-xs font-bold text-[#0F172A] dark:text-white">
                                  Aktivasi Sandi Admin Utama (Pertama Kali)
                                </p>
                                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                                  Buat kata sandi untuk <span className="font-mono">{PRIMARY_ADMIN_EMAIL}</span> di sheet <code className="font-mono">05_Daftar_Staf_Role</code>.
                                </p>
                              </div>
                              <div className="flex flex-col sm:flex-row gap-2">
                                <div className="relative flex-1">
                                  <input
                                    type={showClaimPassword ? 'text' : 'password'}
                                    required
                                    minLength={6}
                                    value={claimPassword}
                                    onChange={(e) => setClaimPassword(e.target.value)}
                                    placeholder="Buat kata sandi admin (min. 6 karakter)"
                                    className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowClaimPassword((p) => !p)}
                                    aria-label={showClaimPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 cursor-pointer"
                                  >
                                    {showClaimPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                                <button
                                  type="submit"
                                  disabled={claimingPrimary}
                                  className="px-3.5 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold hover:opacity-95 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                                >
                                  {claimingPrimary ? 'Mengaktifkan...' : 'Aktifkan & Masuk'}
                                </button>
                              </div>
                            </form>
                          )}
                      </div>
                    )}

                    {loginSourceChoice === 'firebase' && isGoogleHostedStarterProject && (
                      <div className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-[#0F172A] dark:text-white">
                            Masuk Cepat Admin &amp; Staf Sekolah
                          </p>
                          <span className="text-[11px] font-semibold text-[#0284C7] dark:text-sky-400">
                            {domainAllowed === false ? 'Domain Preview AI Studio' : 'Aktif di AI Studio'}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleGoogleLogin()}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] hover:opacity-95 text-white text-xs font-semibold transition-opacity cursor-pointer disabled:opacity-60"
                        >
                          <GoogleIcon className="w-4 h-4 shrink-0" />
                          <span>Lanjutkan dengan Google</span>
                        </button>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          Pilih akun Google Admin (<span className="font-mono">{PRIMARY_ADMIN_EMAIL}</span>) atau email staf yang sudah diundang Admin.
                        </p>
                      </div>
                    )}

                    <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                      <div>
                        <label
                          htmlFor="admin-email"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                        >
                          Email
                        </label>
                        <input
                          id="admin-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="nama@sekolah.sch.id"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0284C7]"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="admin-password"
                            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
                          >
                            Kata Sandi
                          </label>
                          <button
                            type="button"
                            onClick={() => switchMode('reset')}
                            className="text-xs font-medium text-[#0284C7] dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            Lupa kata sandi?
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            id="admin-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Masukkan kata sandi"
                            className="w-full pl-3.5 pr-10 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0284C7]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rememberEmail}
                          onChange={(e) => setRememberEmail(e.target.checked)}
                          className="rounded border-slate-300 text-[#0284C7] focus:ring-[#0284C7]"
                        />
                        <span>Ingat email di perangkat ini</span>
                      </label>

                      {lockSeconds > 0 && (
                        <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                          Terlalu banyak percobaan gagal. Tunggu {lockSeconds} detik sebelum mencoba lagi.
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={loading || lockSeconds > 0}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] hover:opacity-95 disabled:opacity-60 text-white text-sm font-semibold transition-opacity cursor-pointer"
                      >
                        {loading
                          ? 'Sedang Masuk...'
                          : loginSourceChoice === 'spreadsheet'
                            ? 'Masuk dengan Data Spreadsheet'
                            : 'Masuk dengan Email & Sandi'}
                      </button>
                    </form>

                    {loginSourceChoice === 'firebase' && (
                      <>
                        <div className="relative flex items-center py-0.5">
                          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                          <span className="shrink mx-3 text-[11px] text-slate-400">atau</span>
                          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => handleGoogleLogin()}
                            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 text-[#0F172A] dark:text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <GoogleIcon className="w-4 h-4 shrink-0" />
                            <span>Lanjutkan Google</span>
                          </button>

                          <button
                            type="button"
                            disabled={loading}
                            onClick={handleFacebookLogin}
                            className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <FacebookIcon className="w-4 h-4 shrink-0" />
                            <span>Lanjutkan Facebook</span>
                          </button>
                        </div>
                      </>
                    )}

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-center">
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>
                          {loginSourceChoice === 'spreadsheet'
                            ? 'Daftar Akun Baru ke Spreadsheet'
                            : 'Buat Akun Baru'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* MODE 4: MODERN SIGNUP ("BUAT AKUN BARU") WITH ROLE SELECTION */}
                {authMode === 'register' && (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0284C7] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Sudah punya akun? Masuk</span>
                    </button>

                    <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Nama Lengkap
                          </label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={100}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Nama lengkap Anda"
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                            Alamat Email
                          </label>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="nama@sekolah.sch.id"
                            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Kata Sandi Baru
                          </label>
                          {passwordStrength.label && (
                            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                              Kekuatan: {passwordStrength.label}
                            </span>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Minimal 6 karakter"
                            className="w-full pl-3.5 pr-10 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                        {password.length > 0 && (
                          <div className="grid grid-cols-3 gap-1 mt-1.5">
                            {[1, 2, 3].map((step) => (
                              <div
                                key={step}
                                className={`h-1 rounded-full ${
                                  passwordStrength.score >= step
                                    ? passwordStrength.color
                                    : 'bg-slate-200 dark:bg-slate-800'
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      {loginSourceChoice === 'spreadsheet' ? (
                        <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-[11px] text-emerald-800 dark:text-emerald-200 leading-relaxed">
                          Pendaftaran akan langsung tercatat di sheet{' '}
                          <code className="font-mono font-semibold">05_Daftar_Staf_Role</code> sebagai{' '}
                          <strong>Menunggu Persetujuan</strong>. Setelah disetujui Admin Sekolah, Anda dapat langsung masuk dengan email dan kata sandi ini.
                        </div>
                      ) : (
                        <>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                              Peran yang Diajukan
                            </label>
                            <div className="grid grid-cols-2 gap-2.5">
                              <button
                                type="button"
                                onClick={() => setDesiredRole('humas')}
                                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                                  desiredRole === 'humas'
                                    ? 'border-[#0284C7] bg-sky-50 dark:bg-sky-950/40'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                                }`}
                              >
                                <p className="text-xs font-bold text-[#0F172A] dark:text-white">
                                  Staf HUMAS
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  Kelola MoU &amp; dokumentasi
                                </p>
                              </button>
                              <button
                                type="button"
                                onClick={() => setDesiredRole('admin')}
                                className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                                  desiredRole === 'admin'
                                    ? 'border-[#0284C7] bg-sky-50 dark:bg-sky-950/40'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950'
                                }`}
                              >
                                <p className="text-xs font-bold text-[#0F172A] dark:text-white">
                                  Admin Sekolah
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  Kelola tim &amp; pengaturan
                                </p>
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                              Jabatan / Catatan (Opsional)
                            </label>
                            <input
                              type="text"
                              maxLength={150}
                              value={signupUnitNote}
                              onChange={(e) => setSignupUnitNote(e.target.value)}
                              placeholder="Contoh: Guru Pendamping Prakerin"
                              className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                            />
                          </div>
                        </>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>{loading ? 'Mendaftarkan Akun...' : 'Daftar Sekarang'}</span>
                      </button>
                    </form>
                  </div>
                )}

                {/* MODE 5: RESET PASSWORD */}
                {authMode === 'reset' && (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0284C7] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Kembali ke Halaman Masuk</span>
                    </button>

                    {loginSourceChoice === 'spreadsheet' ||
                    selectedQuickProfile?.provider === 'spreadsheet' ? (
                      <div className="p-4 rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 text-xs text-slate-700 dark:text-slate-200 space-y-3 leading-relaxed">
                        <p className="font-bold text-[#0F172A] dark:text-white">
                          Atur Ulang Kata Sandi Akun Data Spreadsheet
                        </p>
                        <p>
                          Untuk keamanan, kata sandi di Spreadsheet disimpan terenkripsi dan hanya dapat diatur ulang langsung oleh Admin Sekolah (<span className="font-mono">{PRIMARY_ADMIN_EMAIL}</span>) melalui <strong>Panel Admin → Tambah &amp; Kelola User → Atur Sandi Baru</strong>.
                        </p>
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                          <span>Kembali ke Halaman Masuk</span>
                        </button>
                      </div>
                    ) : (
                      <form onSubmit={handleResetPassword} className="space-y-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                            Email Akun Terdaftar
                          </label>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="Masukkan email akun Anda"
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F172A] dark:bg-[#0284C7] hover:opacity-95 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
                        >
                          <KeyRound className="w-4 h-4" />
                          <span>{loading ? 'Mengirim Tautan...' : 'Kirim Tautan Atur Ulang Sandi'}</span>
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* INLINE FEEDBACK & CONTEXTUAL ACTIONABLE ERRORS */}
                {errorMsg && (
                  <div className="mt-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 leading-relaxed space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>

                    {errorKind === 'gas-update-needed' && (
                      <div className="pt-2 border-t border-rose-200/80 dark:border-rose-900/60 flex flex-wrap gap-2">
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
                          <span>Cek Ulang Koneksi</span>
                        </button>
                      </div>
                    )}

                    {(errorKind === 'unauthorized-domain' ||
                      errorKind === 'email-disabled' ||
                      errorKind === 'facebook-disabled') && (
                      <div className="pt-2 border-t border-rose-200/80 dark:border-rose-900/60 space-y-2 text-[11px] text-rose-800 dark:text-rose-200">
                        <p className="leading-relaxed">
                          {isGoogleHostedStarterProject
                            ? `Aplikasi saat ini memakai proyek Firebase bawaan AI Studio. Gunakan tab "Data Spreadsheet" untuk masuk dari domain ${currentHostname}, atau hubungkan proyek Firebase milik sekolah Anda sendiri.`
                            : `Buka Firebase Console Anda untuk mengaktifkan provider login ini dan menambahkan "${currentHostname}" ke Authorized domains.`}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              userToggledSourceRef.current = true;
                              setLoginSourceChoice('spreadsheet');
                              setErrorMsg('');
                              setErrorKind('none');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5" />
                            <span>Gunakan Login Data Spreadsheet</span>
                          </button>
                          {(errorKind === 'email-disabled' || errorKind === 'facebook-disabled') && (
                            <button
                              type="button"
                              disabled={loading}
                              onClick={() => handleGoogleLogin(email || selectedQuickProfile?.email)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white font-semibold cursor-pointer disabled:opacity-60"
                            >
                              <GoogleIcon className="w-3.5 h-3.5" />
                              <span>Masuk dengan Google Sekarang</span>
                            </button>
                          )}
                          {currentHostname && (
                            <button
                              type="button"
                              onClick={copyHostname}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 font-semibold cursor-pointer"
                            >
                              {copiedDomain ? (
                                <Check className="w-3 h-3 text-emerald-600" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{copiedDomain ? 'Domain Disalin' : 'Salin Domain'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={copyVercelEnvTemplate}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 font-semibold cursor-pointer"
                          >
                            {copiedVercelEnv ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedVercelEnv ? 'Env Vercel Disalin' : 'Salin Env Vercel'}</span>
                          </button>
                          <a
                            href={
                              !isGoogleHostedStarterProject && activeFirebaseConfig.projectId
                                ? `https://console.firebase.google.com/project/${activeFirebaseConfig.projectId}/authentication/providers`
                                : 'https://console.firebase.google.com/'
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-700 text-white font-semibold hover:bg-rose-800"
                          >
                            <span>Buka Firebase Console</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          {(suggestedPreviewUrl || OFFICIAL_APP_URL) &&
                            !(suggestedPreviewUrl || OFFICIAL_APP_URL).includes(currentHostname) && (
                              <a
                                href={suggestedPreviewUrl || OFFICIAL_APP_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0284C7] text-white font-semibold hover:bg-[#0369A1]"
                              >
                                <span>Pratinjau AI Studio</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                        </div>
                      </div>
                    )}

                    {errorKind === 'popup-blocked' && typeof window !== 'undefined' && (
                      <div className="pt-2 border-t border-rose-200/80 dark:border-rose-900/60 flex flex-wrap gap-2">
                        <a
                          href={window.location.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0284C7] text-white text-[11px] font-semibold hover:bg-[#0369A1]"
                        >
                          <span>Buka Halaman di Tab Baru</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    )}

                    {errorKind === 'different-credential' && (
                      <div className="pt-2 border-t border-rose-200/80 dark:border-rose-900/60 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => handleGoogleLogin()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-[#0F172A] dark:text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <GoogleIcon className="w-3.5 h-3.5" />
                          <span>Lanjutkan dengan Google</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {infoMsg && (
                  <div className="mt-4 flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                {sessionNotice && !errorMsg && (
                  <div className="mt-4 flex items-start justify-between gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{sessionNotice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={clearSessionNotice}
                      aria-label="Tutup pemberitahuan sesi"
                      className="p-0.5 rounded text-amber-600 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Quiet Unobtrusive Footer Help Toggle */}
              {domainAllowed === false && errorKind === 'none' && (
                <div className="mt-6 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowDomainHelp((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-[#0284C7] cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    <span>Kendala login di domain {currentHostname}?</span>
                  </button>
                  {showDomainHelp && (
                    <div className="mt-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 space-y-2">
                      <p className="leading-relaxed">
                        {isGoogleHostedStarterProject
                          ? `Domain "${currentHostname}" memerlukan proyek Firebase milik Anda sendiri (via Environment Variables Vercel) dengan Email/Password, Google, atau Facebook aktif dan "${currentHostname}" terdaftar di Authorized domains.`
                          : `Pastikan "${currentHostname}" sudah ditambahkan di Firebase Console → Authentication → Settings → Authorized domains.`}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={copyHostname}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                        >
                          {copiedDomain ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedDomain ? 'Domain Disalin' : 'Salin Domain'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={copyVercelEnvTemplate}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-semibold cursor-pointer"
                        >
                          {copiedVercelEnv ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedVercelEnv ? 'Env Vercel Disalin' : 'Salin Env Vercel'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
