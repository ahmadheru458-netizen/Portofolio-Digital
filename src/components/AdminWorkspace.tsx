import React, { useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Inbox,
  LogOut,
  Moon,
  Newspaper,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sun,
  Trash2,
  UploadCloud,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { useHumas } from '../context/HumasContext';
import {
  ActivityGallery,
  AdminTab,
  GalleryCategory,
  InquiryStatus,
  MouPartner,
  MouStatus,
  PartnerCategory,
  PartnershipInquiry,
  PublicationProof,
} from '../types/humas';
import { GAS_CODE_GS_TEMPLATE } from '../data/gasTemplate';
import {
  isGasConfigured,
  normalizeExternalImageUrl,
  normalizeExternalPdfUrl,
} from '../utils/driveUploader';
import { SetupIntegrationPanel } from './SetupIntegrationPanel';
import { RoleManagementPanel } from './RoleManagementPanel';
import { SpreadsheetRecapPanel } from './SpreadsheetRecapPanel';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

const PARTNER_CATEGORIES: PartnerCategory[] = [
  'DUDI / Perusahaan',
  'Instansi Pemerintah',
  'Perguruan Tinggi',
  'Komunitas',
];

const MOU_STATUSES: MouStatus[] = ['Aktif', 'Segera Berakhir', 'Berakhir'];

const GALLERY_CATEGORIES: GalleryCategory[] = [
  'Penandatanganan MoU',
  'Kunjungan Industri',
  'Expo & Karier',
  'Pengabdian Masyarakat',
  'Lainnya',
];

const INQUIRY_STATUSES: InquiryStatus[] = ['Baru', 'Ditinjau', 'Ditindaklanjuti', 'Selesai'];

type DeleteTarget =
  | { kind: 'mou'; item: MouPartner; title: string; label: string; description: string }
  | { kind: 'galeri'; item: ActivityGallery; title: string; label: string; description: string }
  | { kind: 'publikasi'; item: PublicationProof; title: string; label: string; description: string }
  | { kind: 'inbox'; item: PartnershipInquiry; title: string; label: string; description: string };

export const AdminWorkspace: React.FC<{ onBackToPublic: () => void }> = ({
  onBackToPublic,
}) => {
  const {
    user,
    authSource,
    staffRole,
    isAdmin,
    isAuthorizedStaff,
    isDark,
    toggleDark,
    logout,
    mouList,
    galleryList,
    publicationList,
    inquiryList,
    roleRequests,
    firestoreIssue,
    firebaseLinked,
    firebaseSyncing,
    connectFirebaseWithGoogle,
    syncSpreadsheetToFirebase,
    sheetRefreshing,
    lastSheetRefreshAt,
    refreshSpreadsheetNow,
    driveConnected,
    driveConnectedEmail,
    connectGoogleDrive,
    uploadAssetToDrive,
    saveMouPartner,
    removeMouPartner,
    addActivityGallery,
    removeActivityGallery,
    addPublicationProof,
    removePublicationProof,
    updateInquiryStatus,
    removeInquiry,
  } = useHumas();

  const [activeTab, setActiveTab] = useState<AdminTab>('mou');
  const [loggingOut, setLoggingOut] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [firebaseConnecting, setFirebaseConnecting] = useState(false);
  const [firebaseBanner, setFirebaseBanner] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [connectingDrive, setConnectingDrive] = useState(false);

  // --- Confirm Delete State ---
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // --- MoU Modal State ---
  const [mouModalOpen, setMouModalOpen] = useState(false);
  const [editingMou, setEditingMou] = useState<MouPartner | null>(null);
  const [partnerName, setPartnerName] = useState('');
  const [mouCategory, setMouCategory] = useState<PartnerCategory>('DUDI / Perusahaan');
  const [mouNumber, setMouNumber] = useState('');
  const [scope, setScope] = useState('');
  const [startDate, setStartDate] = useState('2026-01-01');
  const [endDate, setEndDate] = useState('2029-01-01');
  const [mouStatus, setMouStatus] = useState<MouStatus>('Aktif');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [pdfUrlInput, setPdfUrlInput] = useState('');

  // --- Gallery Modal State ---
  const [galModalOpen, setGalModalOpen] = useState(false);
  const [galTitle, setGalTitle] = useState('');
  const [galCategory, setGalCategory] = useState<GalleryCategory>('Penandatanganan MoU');
  const [galDate, setGalDate] = useState('2026-11-15');
  const [galLocation, setGalLocation] = useState('');
  const [galDesc, setGalDesc] = useState('');
  const [galFiles, setGalFiles] = useState<File[]>([]);
  const [galUrlInput, setGalUrlInput] = useState('');

  // --- Publication Modal State ---
  const [pubModalOpen, setPubModalOpen] = useState(false);
  const [pubTitle, setPubTitle] = useState('');
  const [pubMedia, setPubMedia] = useState('');
  const [pubDate, setPubDate] = useState('2026-11-18');
  const [pubUrl, setPubUrl] = useState('');
  const [pubFile, setPubFile] = useState<File | null>(null);
  const [pubScreenshotUrlInput, setPubScreenshotUrlInput] = useState('');

  // Shared upload progress state
  const [uploading, setUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadStep, setUploadStep] = useState('');
  const [formError, setFormError] = useState('');
  const [copiedCodeFromModal, setCopiedCodeFromModal] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      onBackToPublic();
    } finally {
      setLoggingOut(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      if (deleteTarget.kind === 'mou') {
        await removeMouPartner(deleteTarget.item);
      } else if (deleteTarget.kind === 'galeri') {
        await removeActivityGallery(deleteTarget.item);
      } else if (deleteTarget.kind === 'publikasi') {
        await removePublicationProof(deleteTarget.item);
      } else if (deleteTarget.kind === 'inbox') {
        await removeInquiry(deleteTarget.item.id);
      }
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setDeleting(false);
    }
  };

  if (!isAuthorizedStaff) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h2 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white">
          Akses Terbatas Admin &amp; Staf HUMAS
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
          Silakan masuk dengan akun yang telah ditetapkan role-nya oleh Admin Sekolah.
        </p>
        <button
          type="button"
          onClick={onBackToPublic}
          className="mt-6 px-4 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-sm font-semibold cursor-pointer"
        >
          Kembali ke Portal Publik
        </button>
      </div>
    );
  }

  const handleConnectFirebase = async () => {
    setFirebaseBanner(null);
    setFirebaseConnecting(true);
    try {
      await connectFirebaseWithGoogle();
      setFirebaseBanner({
        type: 'ok',
        text: 'Firebase Auth & Cloud Firestore terhubung. Perubahan data otomatis tersimpan ganda ke Firebase (Free Tier) & Spreadsheet.',
      });
    } catch (err) {
      setFirebaseBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghubungkan Firebase Google Auth.',
      });
    } finally {
      setFirebaseConnecting(false);
    }
  };

  const handleSyncToFirebase = async () => {
    setFirebaseBanner(null);
    try {
      const res = await syncSpreadsheetToFirebase();
      setFirebaseBanner({ type: 'ok', text: res.message });
    } catch (err) {
      setFirebaseBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyinkronkan data ke Firebase Firestore.',
      });
    }
  };

  const handleCopyGasCodeFromModal = async () => {
    try {
      await navigator.clipboard.writeText(GAS_CODE_GS_TEMPLATE);
      setCopiedCodeFromModal(true);
      setTimeout(() => setCopiedCodeFromModal(false), 2200);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleConnectDriveHeader = async () => {
    setFirebaseBanner(null);
    setConnectingDrive(true);
    try {
      const res = await connectGoogleDrive();
      setFirebaseBanner({
        type: 'ok',
        text: `Google Drive Langsung terhubung (${res.email || 'Aktif'}). Semua unggahan gambar & PDF kini langsung masuk ke Google Drive Anda.`,
      });
    } catch (err) {
      setFirebaseBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghubungkan izin Google Drive.',
      });
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleConnectDriveInModal = async (retryKind?: 'mou' | 'galeri' | 'publikasi') => {
    setFormError('');
    setConnectingDrive(true);
    try {
      await connectGoogleDrive();
      if (retryKind === 'mou') {
        await executeSaveMou();
      } else if (retryKind === 'galeri') {
        await executeSaveGallery();
      } else if (retryKind === 'publikasi') {
        await executeSavePublication();
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Gagal menghubungkan izin akses Google Drive.'
      );
    } finally {
      setConnectingDrive(false);
    }
  };

  const openNewMouModal = () => {
    setEditingMou(null);
    setPartnerName('');
    setMouCategory('DUDI / Perusahaan');
    setMouNumber('');
    setScope('');
    setStartDate('2026-01-01');
    setEndDate('2029-01-01');
    setMouStatus('Aktif');
    setLogoFile(null);
    setPdfFile(null);
    setLogoUrlInput('');
    setPdfUrlInput('');
    setFormError('');
    setUploadPercent(0);
    setUploadStep('');
    setMouModalOpen(true);
  };

  const openEditMouModal = (item: MouPartner) => {
    setEditingMou(item);
    setPartnerName(item.partnerName);
    setMouCategory(item.category);
    setMouNumber(item.mouNumber);
    setScope(item.scope);
    setStartDate(item.startDate);
    setEndDate(item.endDate);
    setMouStatus(item.status);
    setLogoFile(null);
    setPdfFile(null);
    setLogoUrlInput(item.logoUrl || '');
    setPdfUrlInput(item.pdfPreviewUrl || '');
    setFormError('');
    setUploadPercent(0);
    setUploadStep('');
    setMouModalOpen(true);
  };

  const validateOptionalHttps = (raw: string, label: string) => {
    const clean = raw.trim();
    if (clean && !/^https?:\/\/.+/i.test(clean)) {
      throw new Error(`${label} harus berupa tautan URL yang valid diawali https://`);
    }
  };

  const executeSaveMou = async () => {
    setFormError('');
    setUploading(true);
    setUploadPercent(5);
    setUploadStep('Mempersiapkan dokumen MoU...');

    try {
      validateOptionalHttps(logoUrlInput, 'URL Logo Mitra');
      validateOptionalHttps(pdfUrlInput, 'URL PDF MoU');

      let logoDriveId = editingMou?.logoDriveId || '';
      let logoUrl = editingMou?.logoUrl || '';
      let pdfDriveId = editingMou?.pdfDriveId || '';
      let pdfPreviewUrl = editingMou?.pdfPreviewUrl || '';

      if (logoUrlInput.trim() && logoUrlInput.trim() !== (editingMou?.logoUrl || '').trim()) {
        const normalized = normalizeExternalImageUrl(logoUrlInput);
        logoDriveId = normalized.driveId;
        logoUrl = normalized.url;
      } else if (!logoUrlInput.trim() && !logoFile) {
        logoDriveId = '';
        logoUrl = '';
      }

      if (pdfUrlInput.trim() && pdfUrlInput.trim() !== (editingMou?.pdfPreviewUrl || '').trim()) {
        const normalized = normalizeExternalPdfUrl(pdfUrlInput);
        pdfDriveId = normalized.driveId;
        pdfPreviewUrl = normalized.url;
      } else if (!pdfUrlInput.trim() && !pdfFile) {
        pdfDriveId = '';
        pdfPreviewUrl = '';
      }

      if (logoFile) {
        const resLogo = await uploadAssetToDrive(logoFile, 'partner_logos', (p, msg) => {
          setUploadPercent(Math.round(p * 0.45));
          setUploadStep(msg);
        });
        logoDriveId = resLogo.fileId;
        logoUrl = resLogo.imageUrl;
      }

      if (pdfFile) {
        const resPdf = await uploadAssetToDrive(pdfFile, 'mou_pdf', (p, msg) => {
          setUploadPercent(45 + Math.round(p * 0.45));
          setUploadStep(msg);
        });
        pdfDriveId = resPdf.fileId;
        pdfPreviewUrl = resPdf.previewUrl;
      }

      setUploadPercent(95);
      setUploadStep(
        firebaseLinked
          ? 'Menyimpan metadata MoU ke Firebase Firestore & Spreadsheet...'
          : 'Menyimpan metadata MoU ke Google Spreadsheet...'
      );
      await saveMouPartner(
        {
          partnerName,
          category: mouCategory,
          mouNumber,
          scope,
          startDate,
          endDate,
          status: mouStatus,
          logoDriveId,
          logoUrl,
          pdfDriveId,
          pdfPreviewUrl,
        },
        editingMou?.id
      );

      setUploadPercent(100);
      setMouModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data MoU.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveMou = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSaveMou();
  };

  const executeSaveGallery = async () => {
    setFormError('');
    const manualGalUrl = galUrlInput.trim();
    if (galFiles.length === 0 && !manualGalUrl) {
      setFormError('Pilih minimal 1 foto atau masukkan tautan URL gambar (https://...).');
      return;
    }

    setUploading(true);
    setUploadPercent(5);
    setUploadStep('Memulai unggahan foto...');

    try {
      validateOptionalHttps(manualGalUrl, 'URL Foto Dokumentasi');
      const uploadedImages: Array<{ driveId: string; url: string }> = [];

      if (manualGalUrl) {
        const normalized = normalizeExternalImageUrl(manualGalUrl);
        uploadedImages.push({ driveId: normalized.driveId, url: normalized.url });
      }

      for (let i = 0; i < galFiles.length; i++) {
        const file = galFiles[i];
        const res = await uploadAssetToDrive(file, 'activity_gallery', (p, msg) => {
          const base = (i / galFiles.length) * 90;
          const span = (1 / galFiles.length) * 90;
          setUploadPercent(Math.round(base + (p / 100) * span));
          setUploadStep(`(${i + 1}/${galFiles.length}) ${msg}`);
        });
        const finalUrl =
          res.imageUrl || res.previewUrl || `${window.location.origin}/src/assets/images/gallery_mou_signing_1797340941374.jpg`;
        uploadedImages.push({
          driveId: res.fileId,
          url: finalUrl,
        });
      }

      setUploadPercent(95);
      setUploadStep(
        firebaseLinked
          ? 'Menyimpan metadata galeri ke Firebase Firestore & Spreadsheet...'
          : 'Menyimpan metadata galeri ke Google Spreadsheet...'
      );
      await addActivityGallery({
        title: galTitle,
        category: galCategory,
        eventDate: galDate,
        location: galLocation,
        description: galDesc,
        images: uploadedImages,
      });

      setGalTitle('');
      setGalLocation('');
      setGalDesc('');
      setGalFiles([]);
      setGalUrlInput('');
      setGalModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal mengunggah foto kegiatan.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSaveGallery();
  };

  const executeSavePublication = async () => {
    setFormError('');
    setUploading(true);
    setUploadPercent(5);
    setUploadStep('Memproses bukti publikasi...');

    try {
      validateOptionalHttps(pubScreenshotUrlInput, 'URL Screenshot Bukti Tayang');
      let screenshotDriveId = '';
      let screenshotUrl = '';

      if (pubScreenshotUrlInput.trim()) {
        const normalized = normalizeExternalImageUrl(pubScreenshotUrlInput);
        screenshotDriveId = normalized.driveId;
        screenshotUrl = normalized.url;
      }

      if (pubFile) {
        const res = await uploadAssetToDrive(pubFile, 'publication_proofs', (p, msg) => {
          setUploadPercent(Math.round(p * 0.9));
          setUploadStep(msg);
        });
        screenshotDriveId = res.fileId;
        screenshotUrl = res.imageUrl || res.previewUrl;
      }

      setUploadPercent(95);
      setUploadStep(
        firebaseLinked
          ? 'Menyimpan metadata publikasi ke Firebase Firestore & Spreadsheet...'
          : 'Menyimpan metadata publikasi ke Google Spreadsheet...'
      );
      await addPublicationProof({
        title: pubTitle,
        mediaName: pubMedia,
        publishedDate: pubDate,
        articleUrl: pubUrl,
        screenshotDriveId,
        screenshotUrl,
      });

      setPubTitle('');
      setPubMedia('');
      setPubUrl('');
      setPubFile(null);
      setPubScreenshotUrlInput('');
      setPubModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan bukti publikasi.');
    } finally {
      setUploading(false);
    }
  };

  const handleSavePublication = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSavePublication();
  };

  const pendingRoleCount = roleRequests.filter((r) => r.status === 'Menunggu').length;

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'mou', label: 'Kelola MoU', icon: FileText },
    { id: 'galeri', label: 'Kelola Galeri', icon: Camera },
    { id: 'publikasi', label: 'Kelola Publikasi', icon: Newspaper },
    { id: 'inbox', label: `Kotak Masuk Mitra (${inquiryList.length})`, icon: Inbox },
    { id: 'rekap', label: 'Rekap & Spreadsheet', icon: FileSpreadsheet },
    ...(isAdmin
      ? [
          {
            id: 'roles' as AdminTab,
            label:
              pendingRoleCount > 0
                ? `Tambah & Kelola User (${pendingRoleCount})`
                : 'Tambah & Kelola User',
            icon: UserCog,
          },
          { id: 'integrasi' as AdminTab, label: 'Pengaturan & Integrasi', icon: Settings },
        ]
      : []),
  ];

  const resolvedTab: AdminTab =
    !isAdmin && (activeTab === 'roles' || activeTab === 'integrasi') ? 'mou' : activeTab;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10 min-h-[80vh]">
      {/* Workspace Header Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#0284C7] dark:text-sky-400">
            {staffRole === 'admin' ? 'Dashboard Admin Sekolah' : 'Dashboard Staf HUMAS Sekolah'}
          </p>
          <h1 className="font-display text-2xl font-bold text-[#0F172A] dark:text-white mt-0.5">
            Manajemen Kemitraan &amp; Arsip Google Drive
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-1.5">
            <span>Akun: {user?.email}</span>
            <span aria-hidden="true">·</span>
            <span>Role: {staffRole === 'admin' ? 'Admin Sekolah' : 'Staf HUMAS'}</span>
            <span aria-hidden="true">·</span>
            <span>
              Database:{' '}
              {firebaseLinked
                ? 'Firebase Firestore (Free Tier) + Spreadsheet'
                : authSource === 'spreadsheet'
                  ? 'Google Spreadsheet (Firebase belum tertaut)'
                  : 'Cloud Firestore'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Penyimpanan Drive:{' '}
              {driveConnected
                ? `Google Drive Langsung (${driveConnectedEmail || 'Aktif'})`
                : isGasConfigured()
                  ? 'Apps Script'
                  : 'Mode Simulasi'}
            </span>
            {lastSheetRefreshAt && (
              <>
                <span aria-hidden="true">·</span>
                <span>Sinkron: {lastSheetRefreshAt}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!driveConnected && (
            <button
              type="button"
              disabled={connectingDrive}
              onClick={handleConnectDriveHeader}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs font-semibold text-[#0284C7] dark:text-sky-300 hover:opacity-90 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>{connectingDrive ? 'Menghubungkan Drive...' : 'Hubungkan Google Drive'}</span>
            </button>
          )}

          {!firebaseLinked ? (
            <button
              type="button"
              disabled={firebaseConnecting}
              onClick={handleConnectFirebase}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-xs font-semibold text-[#0284C7] dark:text-sky-300 hover:opacity-90 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{firebaseConnecting ? 'Menghubungkan...' : 'Hubungkan Firebase'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={firebaseSyncing}
              onClick={handleSyncToFirebase}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:opacity-90 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{firebaseSyncing ? 'Menyinkronkan Firebase...' : 'Sinkron ke Firebase'}</span>
            </button>
          )}

          {isAdmin && resolvedTab !== 'roles' && (
            <button
              type="button"
              onClick={() => setActiveTab('roles')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Tambah User</span>
            </button>
          )}

          {isGasConfigured() && (
            <button
              type="button"
              disabled={sheetRefreshing}
              onClick={() => {
                refreshSpreadsheetNow().catch(() => {});
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${sheetRefreshing ? 'animate-spin text-[#0284C7]' : ''}`} />
              <span>{sheetRefreshing ? 'Menyinkronkan...' : 'Segarkan Data'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onBackToPublic}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Lihat Portal Publik</span>
          </button>

          <button
            type="button"
            onClick={toggleDark}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{isDark ? 'Mode Terang' : 'Mode Gelap'}</span>
          </button>

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/50 cursor-pointer disabled:opacity-60"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{loggingOut ? 'Sedang Keluar...' : 'Keluar Akun'}</span>
          </button>
        </div>
      </div>

      {firebaseBanner && (
        <div
          className={`mb-6 rounded-2xl border p-4 flex items-start justify-between gap-3 text-xs ${
            firebaseBanner.type === 'error'
              ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
              : 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <span className="leading-relaxed font-medium">{firebaseBanner.text}</span>
          <button
            type="button"
            onClick={() => setFirebaseBanner(null)}
            aria-label="Tutup pemberitahuan"
            className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Firestore Diagnostic Notice (if custom project missing rules or offline) */}
      {firestoreIssue && (
        <div className="mb-6 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span className="leading-relaxed">{firestoreIssue}</span>
          </div>
          {isAdmin && resolvedTab !== 'integrasi' && (
            <button
              type="button"
              onClick={() => setActiveTab('integrasi')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold shrink-0 cursor-pointer"
            >
              Buka Pengaturan Firebase
            </button>
          )}
        </div>
      )}

      {/* Admin Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit mb-8">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = resolvedTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-900 text-[#0F172A] dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#0F172A] dark:hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: KELOLA MOU */}
      {resolvedTab === 'mou' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
              Daftar Dokumen MoU Kemitraan
            </h2>
            <button
              type="button"
              onClick={openNewMouModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Dokumen MoU</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5 font-semibold">Mitra &amp; Nomor MoU</th>
                  <th className="px-5 py-3.5 font-semibold">Kategori</th>
                  <th className="px-5 py-3.5 font-semibold">Masa Berlaku</th>
                  <th className="px-5 py-3.5 font-semibold">Status</th>
                  <th className="px-5 py-3.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {mouList.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-[#0F172A] dark:text-white">
                        {m.partnerName}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {m.mouNumber}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
                      {m.category}
                    </td>
                    <td className="px-5 py-4 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {m.startDate} — {m.endDate}
                    </td>
                    <td className="px-5 py-4 text-xs font-semibold text-[#0F172A] dark:text-slate-200">
                      {m.status}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditMouModal(m)}
                          aria-label={`Ubah ${m.partnerName}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#0284C7] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError('');
                            setDeleteTarget({
                              kind: 'mou',
                              item: m,
                              title: 'Hapus Dokumen MoU?',
                              label: `${m.partnerName} (${m.mouNumber})`,
                              description: m.isDemo
                                ? 'Data pratinjau demo ini akan disembunyikan dari daftar kerja Anda.'
                                : 'Metadata MoU akan dihapus dari Firestore beserta arsip berkasnya di Google Drive.',
                            });
                          }}
                          aria-label={`Hapus ${m.partnerName}`}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: KELOLA GALERI */}
      {resolvedTab === 'galeri' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
              Dokumentasi Foto Kegiatan
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setUploadPercent(0);
                setUploadStep('');
                setGalModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Unggah Dokumentasi</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {galleryList.map((g) => {
              const safeImages = Array.isArray(g.images) ? g.images : [];
              const firstImgUrl = safeImages[0]?.url || '';
              return (
              <div
                key={g.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[16/10] bg-slate-100 dark:bg-slate-800">
                    {firstImgUrl && (
                      <img
                        src={firstImgUrl}
                        alt={g.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="p-4">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {g.category} · <span className="font-mono tabular-nums">{g.eventDate}</span>
                    </p>
                    <h3 className="font-display font-bold text-sm text-[#0F172A] dark:text-white mt-1">
                      {g.title}
                    </h3>
                  </div>
                </div>
                <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                  <span>{safeImages.length} foto</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError('');
                      setDeleteTarget({
                        kind: 'galeri',
                        item: g,
                        title: 'Hapus Dokumentasi Kegiatan?',
                        label: g.title,
                        description: g.isDemo
                          ? 'Album pratinjau demo ini akan disembunyikan dari daftar.'
                          : 'Album foto dan berkas dokumentasi di Google Drive akan dihapus.',
                      });
                    }}
                    className="inline-flex items-center gap-1 text-rose-600 hover:underline cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: KELOLA PUBLIKASI */}
      {resolvedTab === 'publikasi' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
              Arsip Bukti Publikasi Media
            </h2>
            <button
              type="button"
              onClick={() => {
                setFormError('');
                setUploadPercent(0);
                setUploadStep('');
                setPubModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Bukti Publikasi</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {publicationList.map((p) => (
              <div
                key={p.id}
                className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold text-[#0284C7] dark:text-sky-400">
                      {p.mediaName}
                    </span>{' '}
                    · <span className="font-mono tabular-nums">{p.publishedDate}</span>
                  </div>
                  <p className="font-display font-bold text-sm text-[#0F172A] dark:text-white mt-1">
                    {p.title}
                  </p>
                  <a
                    href={p.articleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-slate-500 hover:underline truncate block mt-0.5"
                  >
                    {p.articleUrl}
                  </a>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError('');
                    setDeleteTarget({
                      kind: 'publikasi',
                      item: p,
                      title: 'Hapus Bukti Publikasi?',
                      label: `${p.title} (${p.mediaName})`,
                      description: p.isDemo
                        ? 'Contoh publikasi demo ini akan disembunyikan dari daftar.'
                        : 'Arsip bukti publikasi beserta tangkapan layar di Google Drive akan dihapus.',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: KOTAK MASUK MITRA */}
      {resolvedTab === 'inbox' && (
        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
            Kotak Masuk Pengajuan Kerja Sama Mitra
          </h2>

          {inboxError && (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{inboxError}</p>
          )}

          <div className="space-y-4">
            {inquiryList.map((inq) => (
              <div
                key={inq.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-[#0284C7] dark:text-sky-400">
                        {inq.collaborationType}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>PIC: {inq.picName}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white mt-1">
                      {inq.organizationName}
                    </h3>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-1">
                      {inq.email} · {inq.phone}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={inq.status}
                      disabled={Boolean(inq.isDemo)}
                      onChange={async (e) => {
                        setInboxError('');
                        try {
                          await updateInquiryStatus(inq.id, e.target.value as InquiryStatus);
                        } catch (err) {
                          setInboxError(
                            err instanceof Error
                              ? err.message
                              : 'Gagal memperbarui status pengajuan.'
                          );
                        }
                      }}
                      aria-label={`Status pengajuan ${inq.organizationName}`}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold text-[#0F172A] dark:text-white cursor-pointer"
                    >
                      {INQUIRY_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError('');
                        setDeleteTarget({
                          kind: 'inbox',
                          item: inq,
                          title: 'Hapus Pengajuan Kerja Sama?',
                          label: `${inq.organizationName} (PIC: ${inq.picName})`,
                          description: inq.isDemo
                            ? 'Contoh pengajuan mitra demo ini akan disembunyikan.'
                            : 'Data pengajuan kemitraan akan dihapus permanen dari Kotak Masuk.',
                        });
                      }}
                      aria-label={`Hapus pengajuan ${inq.organizationName}`}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <p className="mt-4 text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-4 border-t border-slate-100 dark:border-slate-800">
                  {inq.message}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: REKAP & GOOGLE SPREADSHEET */}
      {resolvedTab === 'rekap' && (
        <SpreadsheetRecapPanel onOpenIntegrasi={() => setActiveTab('integrasi')} />
      )}

      {/* TAB 6: PENGATURAN ROLE (ADMIN ONLY) */}
      {resolvedTab === 'roles' && isAdmin && <RoleManagementPanel />}

      {/* TAB 7: PENGATURAN & INTEGRASI (ADMIN ONLY) */}
      {resolvedTab === 'integrasi' && isAdmin && <SetupIntegrationPanel />}

      {/* MODAL: TAMBAH / EDIT MOU */}
      {mouModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={() => !uploading && setMouModalOpen(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                {editingMou ? 'Perbarui Dokumen MoU' : 'Unggah Dokumen MoU Baru'}
              </h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setMouModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMou} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nama Mitra
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    value={partnerName}
                    onChange={(e) => setPartnerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nomor MoU
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={mouNumber}
                    onChange={(e) => setMouNumber(e.target.value)}
                    placeholder="421.5/MOU-HUMAS/..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Mitra
                  </label>
                  <select
                    value={mouCategory}
                    onChange={(e) => setMouCategory(e.target.value as PartnerCategory)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {PARTNER_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Status Perjanjian
                  </label>
                  <select
                    value={mouStatus}
                    onChange={(e) => setMouStatus(e.target.value as MouStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {MOU_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Mulai
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Berakhir
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ruang Lingkup Kerja Sama
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={600}
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Logo Mitra (PNG/JPG/WEBP)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setLogoFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold"
                  />
                  <input
                    type="url"
                    maxLength={500}
                    value={logoUrlInput}
                    onChange={(e) => setLogoUrlInput(e.target.value)}
                    placeholder="Atau tempel URL Logo (https://drive.google.com/...)"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Berkas Dokumen MoU (PDF)
                  </label>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold"
                  />
                  <input
                    type="url"
                    maxLength={500}
                    value={pdfUrlInput}
                    onChange={(e) => setPdfUrlInput(e.target.value)}
                    placeholder="Atau tempel URL PDF MoU (https://drive.google.com/...)"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Jalur unggahan:{' '}
                  <strong className={driveConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}>
                    {driveConnected
                      ? `Google Drive Langsung (${driveConnectedEmail || 'Aktif'})`
                      : 'Google Apps Script (disarankan Hubungkan Google Drive)'}
                  </strong>
                </span>
                {!driveConnected && (
                  <button
                    type="button"
                    disabled={connectingDrive || uploading}
                    onClick={() => handleConnectDriveInModal()}
                    className="font-semibold text-[#0284C7] dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {connectingDrive ? 'Menghubungkan...' : 'Hubungkan Google Drive'}
                  </button>
                )}
              </div>

              {uploading && (
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-[#0284C7] dark:text-sky-400">
                    <span>{uploadStep}</span>
                    <span className="font-mono tabular-nums">{uploadPercent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#0284C7] transition-all duration-200"
                      style={{ width: `${uploadPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 space-y-2.5 leading-relaxed">
                  <p className="font-medium">{formError}</p>
                  {/driveapp|akses.*ditolak|drive_access_denied|berakhir|hubungkan google drive|drive api gagal|izin untuk memanggil/i.test(formError) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={connectingDrive || uploading}
                        onClick={() => handleConnectDriveInModal('mou')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>
                          {connectingDrive
                            ? 'Menghubungkan...'
                            : 'Hubungkan Google Drive & Lanjutkan Unggah'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyGasCodeFromModal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {copiedCodeFromModal ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCodeFromModal ? 'Code.gs Tersalin' : 'Salin Code.gs Terbaru'}</span>
                      </button>
                      <span className="text-[11px] text-rose-600 dark:text-rose-300">
                        atau tempel link Drive/URL langsung di kolom URL di atas agar langsung tersimpan.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setMouModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{uploading ? 'Mengunggah...' : 'Simpan MoU'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: UNGGAH GALERI */}
      {galModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={() => !uploading && setGalModalOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                Unggah Foto Dokumentasi Kegiatan
              </h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setGalModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGallery} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Judul Kegiatan</label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={galTitle}
                  onChange={(e) => setGalTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Kategori</label>
                  <select
                    value={galCategory}
                    onChange={(e) => setGalCategory(e.target.value as GalleryCategory)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  >
                    {GALLERY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tanggal Kegiatan</label>
                  <input
                    type="date"
                    required
                    value={galDate}
                    onChange={(e) => setGalDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Lokasi</label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={galLocation}
                  onChange={(e) => setGalLocation(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Deskripsi Singkat</label>
                <textarea
                  rows={3}
                  required
                  maxLength={1000}
                  value={galDesc}
                  onChange={(e) => setGalDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold mb-1">
                  Pilih Foto Kegiatan (maks. 10 foto)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  required={!galUrlInput.trim()}
                  onChange={(e) => setGalFiles(Array.from(e.target.files || []).slice(0, 10))}
                  className="w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold"
                />
                <input
                  type="url"
                  maxLength={500}
                  value={galUrlInput}
                  onChange={(e) => setGalUrlInput(e.target.value)}
                  placeholder="Atau tempel URL Foto (https://drive.google.com/...)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Jalur unggahan:{' '}
                  <strong className={driveConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}>
                    {driveConnected
                      ? `Google Drive Langsung (${driveConnectedEmail || 'Aktif'})`
                      : 'Google Apps Script (disarankan Hubungkan Google Drive)'}
                  </strong>
                </span>
                {!driveConnected && (
                  <button
                    type="button"
                    disabled={connectingDrive || uploading}
                    onClick={() => handleConnectDriveInModal()}
                    className="font-semibold text-[#0284C7] dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {connectingDrive ? 'Menghubungkan...' : 'Hubungkan Google Drive'}
                  </button>
                )}
              </div>

              {uploading && (
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-[#0284C7] dark:text-sky-400">
                    <span>{uploadStep}</span>
                    <span className="font-mono tabular-nums">{uploadPercent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#0284C7] transition-all duration-200"
                      style={{ width: `${uploadPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 space-y-2.5 leading-relaxed">
                  <p className="font-medium">{formError}</p>
                  {/driveapp|akses.*ditolak|drive_access_denied|berakhir|hubungkan google drive|drive api gagal|izin untuk memanggil/i.test(formError) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={connectingDrive || uploading}
                        onClick={() => handleConnectDriveInModal('galeri')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>
                          {connectingDrive
                            ? 'Menghubungkan...'
                            : 'Hubungkan Google Drive & Lanjutkan Unggah'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyGasCodeFromModal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {copiedCodeFromModal ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCodeFromModal ? 'Code.gs Tersalin' : 'Salin Code.gs Terbaru'}</span>
                      </button>
                      <span className="text-[11px] text-rose-600 dark:text-rose-300">
                        atau tempel link Google Drive/URL foto langsung di atas.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setGalModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{uploading ? 'Mengunggah...' : 'Simpan Dokumentasi'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: TAMBAH PUBLIKASI */}
      {pubModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={() => !uploading && setPubModalOpen(false)}
        >
          <div
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-6">
              <h3 className="font-display text-lg font-bold text-[#0F172A] dark:text-white">
                Tambah Bukti Publikasi Media
              </h3>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setPubModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePublication} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Judul Berita / Liputan</label>
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={pubTitle}
                  onChange={(e) => setPubTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Nama Media</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={pubMedia}
                    onChange={(e) => setPubMedia(e.target.value)}
                    placeholder="Kompas / Antara / Web Sekolah"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tanggal Tayang</label>
                  <input
                    type="date"
                    required
                    value={pubDate}
                    onChange={(e) => setPubDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Tautan Berita Asli (URL)</label>
                <input
                  type="url"
                  required
                  maxLength={500}
                  value={pubUrl}
                  onChange={(e) => setPubUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold mb-1">
                  Tangkapan Layar Bukti Tayang (Screenshot)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setPubFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold"
                />
                <input
                  type="url"
                  maxLength={500}
                  value={pubScreenshotUrlInput}
                  onChange={(e) => setPubScreenshotUrlInput(e.target.value)}
                  placeholder="Atau tempel URL Screenshot (https://drive.google.com/...)"
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Jalur unggahan:{' '}
                  <strong className={driveConnected ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}>
                    {driveConnected
                      ? `Google Drive Langsung (${driveConnectedEmail || 'Aktif'})`
                      : 'Google Apps Script (disarankan Hubungkan Google Drive)'}
                  </strong>
                </span>
                {!driveConnected && (
                  <button
                    type="button"
                    disabled={connectingDrive || uploading}
                    onClick={() => handleConnectDriveInModal()}
                    className="font-semibold text-[#0284C7] dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {connectingDrive ? 'Menghubungkan...' : 'Hubungkan Google Drive'}
                  </button>
                )}
              </div>

              {uploading && (
                <div className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900/50 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium text-[#0284C7] dark:text-sky-400">
                    <span>{uploadStep}</span>
                    <span className="font-mono tabular-nums">{uploadPercent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#0284C7] transition-all duration-200"
                      style={{ width: `${uploadPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {formError && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-xs text-rose-700 dark:text-rose-300 space-y-2.5 leading-relaxed">
                  <p className="font-medium">{formError}</p>
                  {/driveapp|akses.*ditolak|drive_access_denied|berakhir|hubungkan google drive|drive api gagal|izin untuk memanggil/i.test(formError) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={connectingDrive || uploading}
                        onClick={() => handleConnectDriveInModal('publikasi')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0284C7] hover:bg-[#0369A1] text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-60"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>
                          {connectingDrive
                            ? 'Menghubungkan...'
                            : 'Hubungkan Google Drive & Lanjutkan Unggah'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyGasCodeFromModal}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0F172A] dark:text-slate-100 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {copiedCodeFromModal ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCodeFromModal ? 'Code.gs Tersalin' : 'Salin Code.gs Terbaru'}</span>
                      </button>
                      <span className="text-[11px] text-rose-600 dark:text-rose-300">
                        atau tempel link screenshot langsung di atas.
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setPubModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] dark:bg-[#0284C7] text-white text-xs font-semibold cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>{uploading ? 'Mengunggah...' : 'Simpan Publikasi'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(deleteTarget)}
        title={deleteTarget?.title || 'Konfirmasi Hapus'}
        itemName={deleteTarget?.label || ''}
        description={deleteTarget?.description}
        loading={deleting}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          if (!deleting) {
            setDeleteError('');
            setDeleteTarget(null);
          }
        }}
      />
    </main>
  );
};
