import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  ExternalLink,
  Globe,
  HardDriveUpload,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { GAS_CODE_GS_TEMPLATE } from '../data/gasTemplate';
import {
  GasConnectionTestResult,
  getGasWebAppUrl,
  isGasConfigured,
  setCustomGasWebAppUrl,
  testGasConnection,
  validateGasWebAppUrl,
} from '../utils/driveUploader';
import { useHumas } from '../context/HumasContext';
import {
  activeFirebaseConfig,
  isGoogleHostedStarterProject,
  usingEnvFirebaseOverride,
} from '../firebase';

export const SetupIntegrationPanel: React.FC = () => {
  const {
    seedSampleDataToFirestore,
    spreadsheetUrl,
    firestoreConnected,
    firestoreHealth,
    driveConnected,
    driveConnectedEmail,
    connectGoogleDrive,
    testGasDriveAccess,
  } = useHumas();
  const [gasUrlInput, setGasUrlInput] = useState(getGasWebAppUrl());
  const [gasConfigured, setGasConfigured] = useState(isGasConfigured());
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveTestMsg, setDriveTestMsg] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [testingGasDrive, setTestingGasDrive] = useState(false);
  const [testStatus, setTestStatus] = useState<{
    type: 'idle' | 'loading' | 'ok' | 'error';
    message: string;
    hints: string[];
    checkUrl?: string;
  }>({ type: 'idle', message: '', hints: [] });
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');

  const envSnippet = `# URL Google Apps Script Web App untuk unggah berkas ke Google Drive
VITE_GAS_WEBAPP_URL="${gasUrlInput.trim() || 'https://script.google.com/macros/s/AKfycb.../exec'}"

# Variabel Firebase (opsional jika menggunakan firebase-applet-config.json)
VITE_FIREBASE_API_KEY="YOUR_FIREBASE_API_KEY"
VITE_FIREBASE_AUTH_DOMAIN="YOUR_PROJECT.firebaseapp.com"
VITE_FIREBASE_PROJECT_ID="YOUR_PROJECT_ID"
VITE_FIREBASE_STORAGE_BUCKET="YOUR_PROJECT.firebasestorage.app"
VITE_FIREBASE_MESSAGING_SENDER_ID="YOUR_SENDER_ID"
VITE_FIREBASE_APP_ID="YOUR_APP_ID"
VITE_FIREBASE_DATABASE_ID="(default)"`;

  const handleSaveGasUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = gasUrlInput.trim();
    if (!trimmed) {
      setCustomGasWebAppUrl('');
      setGasConfigured(isGasConfigured());
      setGasUrlInput(getGasWebAppUrl());
      setTestStatus({
        type: 'ok',
        message: 'URL kustom dihapus. Aplikasi kembali menggunakan URL Web App Google Apps Script bawaan sekolah.',
        hints: [],
      });
      return;
    }

    const validation = validateGasWebAppUrl(trimmed);
    if (!validation.valid) {
      setTestStatus({
        type: 'error',
        message: validation.error || 'Format URL Web App tidak valid.',
        hints: [
          'Pastikan Anda menyalin URL hasil Deploy Web App yang berakhiran /exec, bukan URL /dev atau /edit.',
        ],
      });
      return;
    }

    setGasUrlInput(validation.normalizedUrl);
    setCustomGasWebAppUrl(validation.normalizedUrl);
    setGasConfigured(isGasConfigured());
    setTestStatus({
      type: 'ok',
      message: 'URL Web App Google Apps Script disimpan. Klik "Uji Koneksi" untuk memverifikasi akses.',
      hints: [],
      checkUrl: validation.normalizedUrl,
    });
  };

  const handleTestGas = async () => {
    const target = gasUrlInput.trim() || getGasWebAppUrl();
    if (!target) {
      setTestStatus({
        type: 'error',
        message: 'Masukkan URL Web App Google Apps Script terlebih dahulu.',
        hints: [],
      });
      return;
    }

    setTestStatus({
      type: 'loading',
      message: 'Menguji koneksi & izin CORS ke endpoint Google Apps Script...',
      hints: [],
    });

    const result: GasConnectionTestResult = await testGasConnection(target);
    if (result.ok) {
      setGasUrlInput(result.normalizedUrl);
      setCustomGasWebAppUrl(result.normalizedUrl);
      setGasConfigured(true);
      setTestStatus({
        type: 'ok',
        message: result.supportsAuth
          ? `${result.message} Login & Database Spreadsheet aktif penuh untuk Vercel dan semua domain.`
          : `${result.message} Catatan: Versi Code.gs ini belum mendukung Login Spreadsheet (spreadsheet_auth). Salin Code.gs terbaru di bawah lalu Deploy New version.`,
        hints: result.supportsAuth
          ? []
          : [
              'Salin kode terbaru pada kotak "Kode Google Apps Script" di bawah ini.',
              'Tempel ke script.google.com, lalu klik Deploy → Manage deployments → Edit → New version → Deploy.',
            ],
        checkUrl: result.normalizedUrl,
      });
    } else {
      setTestStatus({
        type: 'error',
        message: result.message,
        hints: result.hints,
        checkUrl: /^https:\/\//i.test(result.normalizedUrl) ? result.normalizedUrl : undefined,
      });
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(GAS_CODE_GS_TEMPLATE);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCopyEnv = async () => {
    try {
      await navigator.clipboard.writeText(envSnippet);
      setCopiedEnv(true);
      setTimeout(() => setCopiedEnv(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleSeed = async () => {
    setSeeding(true);
    setSeedMessage('');
    try {
      const added = await seedSampleDataToFirestore();
      setSeedMessage(
        added > 0
          ? `Berhasil menambahkan ${added} dokumen contoh ke Cloud Firestore.`
          : 'Koleksi Firestore Anda sudah memiliki data aktif.'
      );
    } catch (err) {
      setSeedMessage(
        err instanceof Error ? err.message : 'Gagal memuat data contoh ke Firestore.'
      );
    } finally {
      setSeeding(false);
    }
  };

  const handleConnectDrive = async () => {
    setDriveTestMsg(null);
    setConnectingDrive(true);
    try {
      const res = await connectGoogleDrive();
      setDriveTestMsg({
        type: 'ok',
        text: `Google Drive Langsung terhubung (${res.email || 'Aktif'}). Semua unggahan foto & PDF akan langsung masuk ke Google Drive Anda.`,
      });
    } catch (err) {
      setDriveTestMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghubungkan akses Google Drive.',
      });
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleTestGasDrive = async () => {
    setDriveTestMsg(null);
    setTestingGasDrive(true);
    try {
      const res = await testGasDriveAccess(gasUrlInput.trim() || getGasWebAppUrl());
      setDriveTestMsg({
        type: res.ok ? 'ok' : 'error',
        text: res.message,
      });
    } catch (err) {
      setDriveTestMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menguji izin Drive pada Apps Script.',
      });
    } finally {
      setTestingGasDrive(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* 0. Direct Google Drive Storage Connection */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <HardDriveUpload className="w-5 h-5 text-[#0284C7] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                Penyimpanan Google Drive Langsung
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                Status:{' '}
                <strong
                  className={
                    driveConnected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {driveConnected
                    ? `Terhubung Langsung (${driveConnectedEmail || 'Aktif'})`
                    : 'Belum Terhubung Langsung (memakai Apps Script)'}
                </strong>
                . Gunakan koneksi langsung ini bila Google Apps Script menolak akses DriveApp.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleConnectDrive}
              disabled={connectingDrive}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <HardDriveUpload className="w-3.5 h-3.5" />
              <span>
                {connectingDrive
                  ? 'Menghubungkan...'
                  : driveConnected
                    ? 'Perbarui Izin Google Drive'
                    : 'Hubungkan Google Drive'}
              </span>
            </button>
          </div>
        </div>

        {driveTestMsg && (
          <div
            className={`mt-4 rounded-xl border p-3.5 text-xs flex items-start gap-2 font-medium ${
              driveTestMsg.type === 'error'
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {driveTestMsg.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="leading-relaxed">{driveTestMsg.text}</span>
          </div>
        )}
      </div>

      {/* 1. Endpoint Google Apps Script Configuration */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[#0284C7]" />
            <div>
              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                Koneksi Google Apps Script Web App
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Status saat ini:{' '}
                <span className="font-semibold text-[#0F172A] dark:text-slate-200">
                  {gasConfigured ? 'URL Tersimpan (Siap Diuji / Digunakan)' : 'Mode Simulasi Lokal'}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Database className="w-4 h-4 text-[#0284C7]" />
            <span>{seeding ? 'Memuat...' : 'Muat Data Contoh ke Database'}</span>
          </button>
        </div>

        {seedMessage && (
          <p className="mb-4 text-xs font-medium text-[#0284C7] dark:text-sky-400">
            {seedMessage}
          </p>
        )}

        <form onSubmit={handleSaveGasUrl} className="space-y-3">
          <label
            htmlFor="gas-url-input"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            URL Web App Google Apps Script (`VITE_GAS_WEBAPP_URL`) — wajib berakhiran <code className="font-mono">/exec</code>
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="gas-url-input"
              type="text"
              inputMode="url"
              value={gasUrlInput}
              onChange={(e) => setGasUrlInput(e.target.value)}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-[#0F172A] dark:text-white focus:outline-none focus:border-[#0284C7]"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap cursor-pointer"
            >
              Simpan URL
            </button>
            <button
              type="button"
              onClick={handleTestGas}
              disabled={testStatus.type === 'loading'}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testStatus.type === 'loading' ? 'animate-spin' : ''}`} />
              <span>{testStatus.type === 'loading' ? 'Menguji...' : 'Uji Koneksi'}</span>
            </button>
            <button
              type="button"
              onClick={handleTestGasDrive}
              disabled={testingGasDrive}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <HardDriveUpload className="w-3.5 h-3.5 text-[#0284C7]" />
              <span>{testingGasDrive ? 'Menguji Drive...' : 'Tes Izin Drive GAS'}</span>
            </button>
          </div>
        </form>

        {testStatus.message && (
          <div
            className={`mt-4 rounded-xl border p-4 text-xs ${
              testStatus.type === 'error'
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : testStatus.type === 'ok'
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
            }`}
          >
            <div className="flex items-start gap-2.5 font-semibold">
              {testStatus.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              ) : testStatus.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <RefreshCw className="w-4 h-4 shrink-0 mt-0.5 animate-spin text-[#0284C7]" />
              )}
              <span>{testStatus.message}</span>
            </div>

            {testStatus.hints.length > 0 && (
              <ol className="mt-2.5 ml-6 space-y-1.5 list-decimal text-xs leading-relaxed opacity-95">
                {testStatus.hints.map((hint, idx) => (
                  <li key={idx}>{hint}</li>
                ))}
              </ol>
            )}

            {(testStatus.checkUrl || spreadsheetUrl) && (
              <div className="mt-3 ml-6 flex flex-wrap items-center gap-2">
                {testStatus.checkUrl && (
                  <a
                    href={testStatus.checkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-current/20 font-semibold hover:opacity-85 transition"
                  >
                    <span>Cek URL di Tab Baru</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                {spreadsheetUrl && (
                  <a
                    href={spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-current/20 font-semibold hover:opacity-85 transition"
                  >
                    <span>Buka Google Spreadsheet Rekap</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 2. Code.gs Template */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
              Kode Google Apps Script (`Code.gs` — Drive &amp; Spreadsheet Rekap)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Salin skrip terbaru ini ke script.google.com, sesuaikan <code className="font-mono">ROOT_FOLDER_ID</code>, jalankan <code className="font-mono">cekIzinDrive</code> sekali (memberi izin Drive + Spreadsheet), lalu Deploy sebagai Web App (<strong>New version</strong>, Execute as: Me, Access: Anyone).
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold text-[#0F172A] dark:text-white whitespace-nowrap cursor-pointer"
          >
            {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copiedCode ? 'Tersalin' : 'Salin Code.gs'}</span>
          </button>
        </div>

        <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-96 leading-relaxed border border-slate-800">
          <code>{GAS_CODE_GS_TEMPLATE}</code>
        </pre>
      </div>

      {/* 3. .env & Firebase Auth Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white">
              Panduan Variabel `.env`
            </h3>
            <button
              type="button"
              onClick={handleCopyEnv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-[#0F172A] dark:text-white cursor-pointer"
            >
              {copiedEnv ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedEnv ? 'Tersalin' : 'Salin .env'}</span>
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed border border-slate-800">
            <code>{envSnippet}</code>
          </pre>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center gap-2 mb-3">
            <KeyRound className="w-4 h-4 text-[#0284C7]" />
            <h3 className="font-display text-base font-bold text-[#0F172A] dark:text-white">
              Aktivasi Login Email, Facebook &amp; Domain Vercel
            </h3>
          </div>

          <div className="mb-4 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-1">
            <p className="text-slate-500 dark:text-slate-400">
              Proyek Firebase Aktif:{' '}
              <strong className="font-mono text-[#0F172A] dark:text-white">
                {activeFirebaseConfig.projectId || 'Belum terpasang'}
              </strong>{' '}
              ({usingEnvFirebaseOverride ? 'Env Vercel / .env' : 'Bawaan AI Studio'})
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              Status Firestore:{' '}
              <strong
                className={
                  firestoreConnected
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }
              >
                {firestoreConnected
                  ? firestoreHealth.reason === 'rules_missing'
                    ? 'Terhubung (Aturan Rules Perlu Diterapkan)'
                    : 'Terhubung Normal'
                  : firestoreHealth.message || 'Offline / Belum Dikonfigurasi'}
              </strong>
            </p>
            {isGoogleHostedStarterProject && (
              <p className="text-amber-700 dark:text-amber-300 pt-1 leading-relaxed">
                Catatan: Proyek bawaan AI Studio hanya mengizinkan domain preview AI Studio dan Login Google. Untuk domain luar (Vercel), Email/Sandi, dan Facebook, hubungkan proyek Firebase milik sekolah Anda sendiri.
              </p>
            )}
          </div>

          <ol className="space-y-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
            <li>
              Jika deploy di luar AI Studio (misal <code className="font-mono">humas-snowy.vercel.app</code>), pakai proyek Firebase milik sendiri dan pasang 7 variabel <code className="font-mono">VITE_FIREBASE_*</code> di <strong>Vercel Environment Variables</strong> lalu lakukan Redeploy.
            </li>
            <li>
              Buka <strong>Firebase Console</strong> → <strong>Authentication</strong> → <strong>Sign-in method</strong>, lalu aktifkan <strong>Google</strong>, <strong>Email/Password</strong>, dan/atau <strong>Facebook</strong> (isi App ID &amp; App Secret dari Meta for Developers).
            </li>
            <li>
              Masuk ke <strong>Authentication</strong> → <strong>Settings</strong> → <strong>Authorized domains</strong>, lalu tambahkan domain Vercel Anda (contoh: <code className="font-mono">humas-snowy.vercel.app</code>).
            </li>
            <li>
              Pada proyek Firebase baru, buka <strong>Firestore Database</strong> → <strong>Rules</strong> lalu tempel isi berkas <code className="font-mono">firestore.rules</code> dari repositori dan klik <strong>Publish</strong>.
            </li>
            <li>
              Gunakan tab <strong>Tambah &amp; Kelola User</strong> di Panel Admin ini untuk menambah akun staf atau menyetujui permintaan akses menjadi <code className="font-mono">humas</code> atau <code className="font-mono">admin</code>.
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
};
