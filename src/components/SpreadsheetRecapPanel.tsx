import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  RefreshCw,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useHumas } from '../context/HumasContext';
import { activeFirebaseConfig } from '../firebase';
import {
  GalleryCategory,
  InquiryStatus,
  PartnerCategory,
} from '../types/humas';
import { getGasWebAppUrl, isGasConfigured } from '../utils/driveUploader';

const PARTNER_CATEGORIES: PartnerCategory[] = [
  'DUDI / Perusahaan',
  'Instansi Pemerintah',
  'Perguruan Tinggi',
  'Komunitas',
];

const GALLERY_CATEGORIES: GalleryCategory[] = [
  'Penandatanganan MoU',
  'Kunjungan Industri',
  'Expo & Karier',
  'Pengabdian Masyarakat',
  'Lainnya',
];

const INQUIRY_STATUSES: InquiryStatus[] = ['Baru', 'Ditinjau', 'Ditindaklanjuti', 'Selesai'];

function csvCell(value: unknown): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

export const SpreadsheetRecapPanel: React.FC<{
  onOpenIntegrasi?: () => void;
}> = ({ onOpenIntegrasi }) => {
  const {
    isAdmin,
    mouList,
    galleryList,
    publicationList,
    inquiryList,
    staffAccounts,
    spreadsheetUrl,
    lastSheetSyncAt,
    sheetSyncing,
    syncDatabaseToSpreadsheet,
    firestoreConnected,
    firebaseLinked,
    firebaseSyncing,
    lastFirebaseSyncAt,
    firebaseCounts,
    connectFirebaseWithGoogle,
    syncSpreadsheetToFirebase,
  } = useHumas();

  const [syncResult, setSyncResult] = useState<{
    type: 'idle' | 'ok' | 'error';
    message: string;
    needsCodeUpdate?: boolean;
  }>({ type: 'idle', message: '' });

  const [fbResult, setFbResult] = useState<{
    type: 'idle' | 'ok' | 'error';
    message: string;
  }>({ type: 'idle', message: '' });
  const [fbConnecting, setFbConnecting] = useState(false);

  const stats = useMemo(() => {
    const mouAktif = mouList.filter((m) => m.status === 'Aktif').length;
    const mouSegera = mouList.filter((m) => m.status === 'Segera Berakhir').length;
    const mouBerakhir = mouList.filter((m) => m.status === 'Berakhir').length;
    const totalFoto = galleryList.reduce(
      (sum, g) => sum + (Array.isArray(g.images) ? g.images.length : 0),
      0
    );
    const inquiryBaru = inquiryList.filter((q) => q.status === 'Baru').length;

    const mouByCategory = PARTNER_CATEGORIES.map((cat) => {
      const count = mouList.filter((m) => m.category === cat).length;
      const pct = mouList.length > 0 ? Math.round((count / mouList.length) * 1000) / 10 : 0;
      return { category: cat, count, pct };
    });

    const galleryByCategory = GALLERY_CATEGORIES.map((cat) => {
      const items = galleryList.filter((g) => g.category === cat);
      const photos = items.reduce(
        (sum, g) => sum + (Array.isArray(g.images) ? g.images.length : 0),
        0
      );
      return { category: cat, count: items.length, photos };
    });

    const inquiryByStatus = INQUIRY_STATUSES.map((status) => ({
      status,
      count: inquiryList.filter((q) => q.status === status).length,
    }));

    return {
      mouAktif,
      mouSegera,
      mouBerakhir,
      totalFoto,
      inquiryBaru,
      mouByCategory,
      galleryByCategory,
      inquiryByStatus,
    };
  }, [mouList, galleryList, inquiryList]);

  const handleSyncNow = async () => {
    setSyncResult({ type: 'idle', message: '' });
    const res = await syncDatabaseToSpreadsheet();
    if (res.ok) {
      setSyncResult({
        type: 'ok',
        message: res.message,
      });
    } else {
      setSyncResult({
        type: 'error',
        message: res.message,
        needsCodeUpdate: res.needsCodeUpdate,
      });
    }
  };

  const handleConnectFirebase = async () => {
    setFbResult({ type: 'idle', message: '' });
    setFbConnecting(true);
    try {
      await connectFirebaseWithGoogle();
      setFbResult({
        type: 'ok',
        message: 'Akun Google Firebase Sekolah berhasil ditautkan. Anda kini dapat menyinkronkan data ke Cloud Firestore.',
      });
    } catch (err) {
      setFbResult({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menghubungkan Firebase Auth.',
      });
    } finally {
      setFbConnecting(false);
    }
  };

  const handleSyncToFirebase = async () => {
    setFbResult({ type: 'idle', message: '' });
    try {
      const res = await syncSpreadsheetToFirebase();
      setFbResult({ type: 'ok', message: res.message });
    } catch (err) {
      setFbResult({
        type: 'error',
        message: err instanceof Error ? err.message : 'Gagal menyinkronkan ke Firebase Firestore.',
      });
    }
  };

  const handleDownloadCsv = () => {
    const lines: string[] = [];
    const nowLabel = new Date().toLocaleString('id-ID');

    lines.push(['REKAPITULASI DATABASE KEMITRAAN HUMASLOKA', `Diekspor: ${nowLabel}`].map(csvCell).join(','));
    lines.push('');
    lines.push(['RINGKASAN UTAMA', 'Jumlah'].map(csvCell).join(','));
    lines.push(['Total Mitra Kemitraan (MoU)', mouList.length].map(csvCell).join(','));
    lines.push(['MoU Status Aktif', stats.mouAktif].map(csvCell).join(','));
    lines.push(['MoU Segera Berakhir', stats.mouSegera].map(csvCell).join(','));
    lines.push(['MoU Berakhir', stats.mouBerakhir].map(csvCell).join(','));
    lines.push(['Total Kegiatan Dokumentasi', galleryList.length].map(csvCell).join(','));
    lines.push(['Total Foto Dokumentasi', stats.totalFoto].map(csvCell).join(','));
    lines.push(['Total Bukti Publikasi Media', publicationList.length].map(csvCell).join(','));
    lines.push(['Total Pengajuan Kerja Sama', inquiryList.length].map(csvCell).join(','));
    lines.push(['Pengajuan Status Baru', stats.inquiryBaru].map(csvCell).join(','));
    if (isAdmin) {
      lines.push(['Total Staf & Admin Terdaftar', staffAccounts.length].map(csvCell).join(','));
    }

    lines.push('');
    lines.push(['REKAP MITRA PER KATEGORI', 'Jumlah Mitra', 'Persentase (%)'].map(csvCell).join(','));
    stats.mouByCategory.forEach((row) => {
      lines.push([row.category, row.count, `${row.pct}%`].map(csvCell).join(','));
    });

    lines.push('');
    lines.push(
      ['DATA MOU MITRA', 'Kategori', 'Nomor MoU', 'Mulai', 'Berakhir', 'Status', 'URL PDF']
        .map(csvCell)
        .join(',')
    );
    mouList.forEach((m) => {
      lines.push(
        [m.partnerName, m.category, m.mouNumber, m.startDate, m.endDate, m.status, m.pdfPreviewUrl]
          .map(csvCell)
          .join(',')
      );
    });

    lines.push('');
    lines.push(
      ['DATA GALERI KEGIATAN', 'Kategori', 'Tanggal', 'Lokasi', 'Jumlah Foto', 'Deskripsi']
        .map(csvCell)
        .join(',')
    );
    galleryList.forEach((g) => {
      const imgCount = Array.isArray(g.images) ? g.images.length : 0;
      lines.push(
        [g.title, g.category, g.eventDate, g.location, imgCount, g.description]
          .map(csvCell)
          .join(',')
      );
    });

    lines.push('');
    lines.push(
      ['DATA BUKTI PUBLIKASI', 'Nama Media', 'Tanggal Terbit', 'Link Artikel', 'URL Screenshot']
        .map(csvCell)
        .join(',')
    );
    publicationList.forEach((p) => {
      lines.push(
        [p.title, p.mediaName, p.publishedDate, p.articleUrl, p.screenshotUrl]
          .map(csvCell)
          .join(',')
      );
    });

    lines.push('');
    lines.push(
      ['DATA PENGAJUAN MITRA', 'PIC', 'Email', 'Telepon', 'Kerja Sama', 'Status', 'Pesan']
        .map(csvCell)
        .join(',')
    );
    inquiryList.forEach((q) => {
      lines.push(
        [
          q.organizationName,
          q.picName,
          q.email,
          q.phone,
          q.collaborationType,
          q.status,
          q.message,
        ]
          .map(csvCell)
          .join(',')
      );
    });

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap_HumasLoka_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Sync Controls */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                Rekap &amp; Sinkronisasi Google Spreadsheet
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Setiap perubahan MoU, galeri, publikasi, dan pengajuan mitra otomatis terekap ke Spreadsheet sekolah (<code className="font-mono">00_REKAP_DASHBOARD</code> + 5 sheet data).
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Endpoint GAS:{' '}
                  <strong className={isGasConfigured() ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {isGasConfigured() ? 'Siap' : 'Belum Diatur'}
                  </strong>
                </span>
                {lastSheetSyncAt && (
                  <span>
                    Sinkron terakhir: <strong className="font-mono">{lastSheetSyncAt}</strong>
                  </span>
                )}
              </div>
              {getGasWebAppUrl() && (
                <p className="mt-1 text-[11px] font-mono text-slate-400 truncate max-w-xl">
                  {getGasWebAppUrl()}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={sheetSyncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${sheetSyncing ? 'animate-spin' : ''}`} />
              <span>
                {sheetSyncing ? 'Menyinkronkan...' : 'Sinkron & Buat Rekap ke Spreadsheet'}
              </span>
            </button>

            {spreadsheetUrl && (
              <a
                href={spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:opacity-90"
              >
                <span>Buka Google Spreadsheet</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-[#0F172A] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Rekap CSV</span>
            </button>
          </div>
        </div>

        {syncResult.message && (
          <div
            className={`mt-4 rounded-xl border p-4 text-xs ${
              syncResult.type === 'error'
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-start gap-2.5 font-semibold">
              {syncResult.type === 'error' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              )}
              <div className="space-y-2">
                <p>{syncResult.message}</p>
                {syncResult.type === 'ok' && spreadsheetUrl && (
                  <a
                    href={spreadsheetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-current/20 font-semibold hover:opacity-85"
                  >
                    <span>Lihat Hasil Rekap di Google Spreadsheet</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
                {syncResult.needsCodeUpdate && onOpenIntegrasi && isAdmin && (
                  <button
                    type="button"
                    onClick={onOpenIntegrasi}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-current/20 font-semibold hover:opacity-85 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Salin Code.gs Terbaru di Pengaturan &amp; Integrasi</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Integrasi Firebase Cloud Firestore (Spark Free Tier & Keamanan Data) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/40 text-[#0284C7] dark:text-sky-400 flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                  Database Firebase Firestore (Spark Free Tier)
                </h2>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900/50">
                  Gratis · Aman &amp; Terenkripsi
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                Hanya menyimpan metadata teks &amp; tautan URL (tanpa file biner/gambar di Firestore), pembacaan publik 1x via <code className="font-mono">getDocs(limit 50)</code>, dan sinkronisasi idempoten (melewati data identik) agar sangat hemat di batas gratis Firebase Spark (1 GiB, 50rb baca/hari, 20rb tulis/hari).
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Proyek:{' '}
                  <strong className="font-mono">{activeFirebaseConfig.projectId || '-'}</strong>
                </span>
                <span>
                  Server Firestore:{' '}
                  <strong className={firestoreConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {firestoreConnected ? 'Terhubung' : 'Offline'}
                  </strong>
                </span>
                <span>
                  Status Tulis:{' '}
                  <strong className={firebaseLinked ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600'}>
                    {firebaseLinked ? 'Dual-Sync Aktif (Terverifikasi)' : 'Perlu Hubungkan Google Sekolah'}
                  </strong>
                </span>
                {lastFirebaseSyncAt && (
                  <span>
                    Sinkron Firebase: <strong className="font-mono">{lastFirebaseSyncAt}</strong>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 font-mono">
                Tersimpan di Firestore: {firebaseCounts.mou} MoU · {firebaseCounts.gallery} Galeri · {firebaseCounts.publications} Publikasi · {firebaseCounts.inquiries} Pengajuan
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!firebaseLinked ? (
              <button
                type="button"
                disabled={fbConnecting}
                onClick={handleConnectFirebase}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{fbConnecting ? 'Menghubungkan...' : 'Hubungkan Akun Google Firebase'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={firebaseSyncing}
                onClick={handleSyncToFirebase}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${firebaseSyncing ? 'animate-spin' : ''}`} />
                <span>
                  {firebaseSyncing ? 'Menyinkronkan...' : 'Sinkronkan Spreadsheet → Firebase'}
                </span>
              </button>
            )}
          </div>
        </div>

        {fbResult.message && (
          <div
            className={`mt-4 rounded-xl border p-3.5 text-xs flex items-start gap-2 font-medium ${
              fbResult.type === 'error'
                ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            {fbResult.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span className="leading-relaxed">{fbResult.message}</span>
          </div>
        )}
      </div>

      {/* Ringkasan Angka Utama */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Total Mitra MoU
          </p>
          <p className="font-display text-3xl font-bold text-[#0F172A] dark:text-white mt-1 tabular-nums">
            {mouList.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {stats.mouAktif} Aktif · {stats.mouSegera} Segera Berakhir · {stats.mouBerakhir} Berakhir
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Galeri Dokumentasi
          </p>
          <p className="font-display text-3xl font-bold text-[#0F172A] dark:text-white mt-1 tabular-nums">
            {galleryList.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Total {stats.totalFoto} foto tersimpan di Google Drive
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Bukti Publikasi Media
          </p>
          <p className="font-display text-3xl font-bold text-[#0F172A] dark:text-white mt-1 tabular-nums">
            {publicationList.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Terekap lengkap dengan tautan &amp; arsip tangkapan layar
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            Pengajuan Kerja Sama
          </p>
          <p className="font-display text-3xl font-bold text-[#0F172A] dark:text-white mt-1 tabular-nums">
            {inquiryList.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {stats.inquiryBaru} pengajuan berstatus Baru
          </p>
        </div>
      </div>

      {/* Tabel Rekap Kategori */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0284C7]" />
            <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
              Rekap Mitra per Kategori
            </h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Kategori</th>
                <th className="px-4 py-2.5 font-semibold text-right">Jumlah</th>
                <th className="px-5 py-2.5 font-semibold text-right">Porsi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.mouByCategory.map((row) => (
                <tr key={row.category}>
                  <td className="px-5 py-3 font-medium text-[#0F172A] dark:text-slate-200">
                    {row.category}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{row.count}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-500">
                    {row.pct}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0284C7]" />
            <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
              Rekap Galeri Kegiatan
            </h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Kategori</th>
                <th className="px-4 py-2.5 font-semibold text-right">Acara</th>
                <th className="px-5 py-2.5 font-semibold text-right">Foto</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.galleryByCategory.map((row) => (
                <tr key={row.category}>
                  <td className="px-5 py-3 font-medium text-[#0F172A] dark:text-slate-200">
                    {row.category}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums">{row.count}</td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-500">
                    {row.photos}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0284C7]" />
            <h3 className="font-display text-sm font-bold text-[#0F172A] dark:text-white">
              Rekap Status Pengajuan Mitra
            </h3>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-2.5 font-semibold">Status</th>
                <th className="px-5 py-2.5 font-semibold text-right">Jumlah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.inquiryByStatus.map((row) => (
                <tr key={row.status}>
                  <td className="px-5 py-3 font-medium text-[#0F172A] dark:text-slate-200">
                    {row.status}
                  </td>
                  <td className="px-5 py-3 text-right font-mono tabular-nums">{row.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Daftar Sheet yang dibuat di Google Spreadsheet */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-5">
        <p className="text-xs font-bold text-[#0F172A] dark:text-white mb-2">
          Struktur Tab Otomatis di Google Spreadsheet (<code className="font-mono">HumasLoka_Database_Rekap</code>):
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300">
          <div>
            <code className="font-mono font-semibold text-[#0284C7]">00_REKAP_DASHBOARD</code> — Ringkasan &amp; rumus otomatis
          </div>
          <div>
            <code className="font-mono font-semibold text-[#0284C7]">01_Data_MoU_Mitra</code> — Seluruh arsip MoU &amp; tautan PDF
          </div>
          <div>
            <code className="font-mono font-semibold text-[#0284C7]">02_Galeri_Kegiatan</code> — Dokumentasi acara &amp; jumlah foto
          </div>
          <div>
            <code className="font-mono font-semibold text-[#0284C7]">03_Bukti_Publikasi</code> — Liputan media &amp; screenshot
          </div>
          <div>
            <code className="font-mono font-semibold text-[#0284C7]">04_Pengajuan_Mitra</code> — Kotak masuk &amp; status tindak lanjut
          </div>
          <div>
            <code className="font-mono font-semibold text-[#0284C7]">05_Daftar_Staf_Role</code> — Daftar admin &amp; staf HUMAS aktif
          </div>
        </div>
      </div>
    </div>
  );
};
