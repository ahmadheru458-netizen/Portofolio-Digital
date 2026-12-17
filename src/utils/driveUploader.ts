import {
  ActivityGallery,
  MouPartner,
  PartnershipInquiry,
  PublicationProof,
  RoleInvite,
  RoleRequest,
  StaffAccount,
  StaffRole,
} from '../types/humas';

export type DriveFileFolder = 'mou_pdf' | 'partner_logos' | 'activity_gallery' | 'publication_proofs';

export interface DriveUploadResult {
  success: boolean;
  fileId: string;
  fileName: string;
  mimeType: string;
  previewUrl: string;
  imageUrl: string;
  sharingMode?: string;
  sharingWarning?: string;
  simulated?: boolean;
}

export interface GasAuthContext {
  sessionToken?: string;
  firebaseIdToken?: string;
  firebaseApiKey?: string;
}

export const DEFAULT_GAS_WEBAPP_URL =
  'https://script.google.com/macros/s/AKfycbzt6YdZordQrKnKwhNehLVNKc5LqyyAz0EEfzXwwqNc9qwGxPztD3LLjJAAM5Ck2E9zcQ/exec';

const GAS_STORAGE_KEY = 'humasloka_gas_webapp_url';
const GAS_DISABLED_SENTINEL = '__disabled__';
const SPREADSHEET_META_KEY = 'humasloka_spreadsheet_meta';

export interface SpreadsheetSyncMeta {
  spreadsheetId: string;
  spreadsheetUrl: string;
  lastSyncedAt: string;
}

export function getStoredSpreadsheetMeta(): SpreadsheetSyncMeta | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SPREADSHEET_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SpreadsheetSyncMeta;
    if (parsed && parsed.spreadsheetUrl) return parsed;
  } catch {
    // ignore invalid JSON or blocked storage
  }
  return null;
}

export function saveStoredSpreadsheetMeta(meta: SpreadsheetSyncMeta): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SPREADSHEET_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota or blocked storage errors
  }
}

export function getGasWebAppUrl(): string {
  const fromEnv = (import.meta.env.VITE_GAS_WEBAPP_URL as string | undefined)?.trim() || '';
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(GAS_STORAGE_KEY);
      if (stored === GAS_DISABLED_SENTINEL) {
        window.localStorage.removeItem(GAS_STORAGE_KEY);
      } else if (stored && stored.trim() && validateGasWebAppUrl(stored).valid) {
        return stored.trim();
      }
    } catch {
      // Ignore blocked storage
    }
  }
  return DEFAULT_GAS_WEBAPP_URL;
}

export function hasCustomGasWebAppUrl(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = window.localStorage.getItem(GAS_STORAGE_KEY);
    return Boolean(
      stored &&
        stored.trim() &&
        stored !== GAS_DISABLED_SENTINEL &&
        stored.trim() !== DEFAULT_GAS_WEBAPP_URL
    );
  } catch {
    return false;
  }
}

export function setCustomGasWebAppUrl(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = url.trim();
    if (trimmed) {
      window.localStorage.setItem(GAS_STORAGE_KEY, trimmed);
    } else {
      window.localStorage.removeItem(GAS_STORAGE_KEY);
    }
  } catch {
    // Ignore blocked storage
  }
}

export interface GasUrlValidationResult {
  valid: boolean;
  normalizedUrl: string;
  isWorkspaceScoped: boolean;
  error?: string;
}

export type GasDiagnosticReason =
  | 'ok'
  | 'invalid_url'
  | 'cors_or_auth_blocked'
  | 'network_blocked'
  | 'unexpected_response'
  | 'http_error';

export interface GasConnectionTestResult {
  ok: boolean;
  reason: GasDiagnosticReason;
  normalizedUrl: string;
  isWorkspaceScoped: boolean;
  message: string;
  hints: string[];
  service?: string;
  features?: string[];
  supportsAuth?: boolean;
  primaryAdminClaimed?: boolean;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
}

const GAS_EXEC_URL_REGEX =
  /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/s|macros\/s)\/[A-Za-z0-9_-]+\/exec$/i;

export function validateGasWebAppUrl(rawUrl: string): GasUrlValidationResult {
  const cleaned = rawUrl.trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  const isWorkspaceScoped = /script\.google\.com\/a\/macros\//i.test(cleaned);

  if (!cleaned) {
    return {
      valid: false,
      normalizedUrl: '',
      isWorkspaceScoped: false,
      error: 'Masukkan URL Web App Google Apps Script terlebih dahulu.',
    };
  }

  if (!/^https:\/\//i.test(cleaned)) {
    return {
      valid: false,
      normalizedUrl: cleaned,
      isWorkspaceScoped,
      error: 'URL Web App wajib menggunakan awalan https://.',
    };
  }

  if (/drive\.google\.com/i.test(cleaned)) {
    return {
      valid: false,
      normalizedUrl: cleaned,
      isWorkspaceScoped: false,
      error:
        'URL tersebut adalah tautan Google Drive, bukan URL Web App Google Apps Script. Ambil URL dari menu Deploy -> Web app di script.google.com.',
    };
  }

  if (
    /script\.google\.com\/(?:home\/projects|d\/).*(?:\/edit)?$/i.test(cleaned) ||
    /\/edit$/i.test(cleaned)
  ) {
    return {
      valid: false,
      normalizedUrl: cleaned,
      isWorkspaceScoped,
      error:
        'URL tersebut adalah tautan editor skrip (/edit). Klik "Deploy" -> "New deployment" -> pilih tipe "Web app", lalu salin URL yang berakhiran /exec.',
    };
  }

  if (/\/dev$/i.test(cleaned)) {
    return {
      valid: false,
      normalizedUrl: cleaned,
      isWorkspaceScoped,
      error:
        'URL berakhiran /dev adalah URL uji privat dan selalu diblokir browser (Failed to fetch). Gunakan URL produksi yang berakhiran /exec.',
    };
  }

  if (!GAS_EXEC_URL_REGEX.test(cleaned)) {
    return {
      valid: false,
      normalizedUrl: cleaned,
      isWorkspaceScoped,
      error:
        'Format URL Web App tidak valid. Contoh yang benar: https://script.google.com/macros/s/AKfycb.../exec',
    };
  }

  return {
    valid: true,
    normalizedUrl: cleaned,
    isWorkspaceScoped,
  };
}

export function isGasConfigured(): boolean {
  return validateGasWebAppUrl(getGasWebAppUrl()).valid;
}

export async function testGasConnection(rawUrl: string): Promise<GasConnectionTestResult> {
  const validation = validateGasWebAppUrl(rawUrl);
  if (!validation.valid) {
    return {
      ok: false,
      reason: 'invalid_url',
      normalizedUrl: validation.normalizedUrl,
      isWorkspaceScoped: validation.isWorkspaceScoped,
      message: validation.error || 'URL Web App tidak valid.',
      hints: [
        'Buka proyek Anda di script.google.com -> klik Deploy -> New deployment -> pilih Web app.',
        'Salin URL Web App yang berakhiran /exec.',
      ],
    };
  }

  const target = validation.normalizedUrl;

  try {
    const res = await fetchWithTimeout(
      target,
      {
        method: 'GET',
        redirect: 'follow',
        cache: 'no-store',
      },
      18000
    );

    if (!res.ok) {
      return {
        ok: false,
        reason: 'http_error',
        normalizedUrl: target,
        isWorkspaceScoped: validation.isWorkspaceScoped,
        message: `Endpoint merespons dengan status HTTP ${res.status}.`,
        hints: [
          'Buka ulang URL /exec di tab baru untuk memastikan skrip tidak mengalami error.',
          'Jika baru mengubah Code.gs, lakukan Deploy -> Manage deployments -> Edit -> pilih Version: New version -> Deploy.',
        ],
      };
    }

    const rawText = await res.text();
    let data: {
      status?: string;
      service?: string;
      features?: string[];
      primaryAdminClaimed?: boolean;
      spreadsheetId?: string;
      spreadsheetUrl?: string;
    } | null = null;
    try {
      data = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        reason: 'unexpected_response',
        normalizedUrl: target,
        isWorkspaceScoped: validation.isWorkspaceScoped,
        message:
          'Endpoint tidak mengembalikan JSON (kemungkinan menampilkan halaman login atau halaman error Google).',
        hints: [
          'Pastikan saat Deploy Web App: Execute as = "Me" dan Who has access = "Anyone".',
          'Pastikan kode doGet() dari template Code.gs sudah ditempel dan di-deploy dengan New version.',
        ],
      };
    }

    if (data?.status === 'ready') {
      if (data.spreadsheetUrl && data.spreadsheetId) {
        saveStoredSpreadsheetMeta({
          spreadsheetId: data.spreadsheetId,
          spreadsheetUrl: data.spreadsheetUrl,
          lastSyncedAt: getStoredSpreadsheetMeta()?.lastSyncedAt || '',
        });
      }
      const features = Array.isArray(data.features) ? data.features : [];
      const supportsAuth = features.includes('spreadsheet_auth');
      return {
        ok: true,
        reason: 'ok',
        normalizedUrl: target,
        isWorkspaceScoped: validation.isWorkspaceScoped,
        service: data.service || 'HumasLoka Google Drive & Spreadsheet Bridge',
        features,
        supportsAuth,
        primaryAdminClaimed: Boolean(data.primaryAdminClaimed),
        spreadsheetId: data.spreadsheetId,
        spreadsheetUrl: data.spreadsheetUrl,
        message: `Terhubung: ${data.service || 'Google Apps Script Bridge'} siap menerima unggahan & sinkronisasi Spreadsheet.`,
        hints: [],
      };
    }

    return {
      ok: false,
      reason: 'unexpected_response',
      normalizedUrl: target,
      isWorkspaceScoped: validation.isWorkspaceScoped,
      message: 'Endpoint merespons JSON tetapi format tidak sesuai dengan template HumasLoka.',
      hints: [
        'Salin ulang kode Code.gs dari panel di bawah, lalu lakukan Deploy -> Manage deployments -> Edit -> New version.',
      ],
    };
  } catch (err) {
    let serverReachableOpaque = false;
    try {
      await fetch(target, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
      });
      serverReachableOpaque = true;
    } catch {
      serverReachableOpaque = false;
    }

    if (serverReachableOpaque) {
      const hints = [
        'Di editor script.google.com, buka Deploy -> Manage deployments -> Edit, lalu pastikan "Who has access" dipilih "Anyone" (bukan "Only myself" atau "Anyone within sekolah").',
        'Klik tombol "Cek URL di Tab Baru" di bawah: jika browser meminta login Google atau menolak akses, berarti Web App belum terbuka untuk publik.',
        'Jika Anda memakai akun sekolah (@guru.sma.belajar.id) dan opsi "Anyone" dikunci admin Workspace, deploy Code.gs menggunakan akun @gmail.com pribadi (akses: Anyone), lalu bagikan (Share) folder Google Drive sekolah sebagai Editor ke akun @gmail.com tersebut.',
        'Setelah menyalin/mengedit Code.gs, jalankan sekali fungsi doGet di editor Apps Script atau pilih Version: New version saat Deploy agar izin Review Permissions selesai diberikan.',
      ];

      if (validation.isWorkspaceScoped) {
        hints.unshift(
          'Terdeteksi URL domain Workspace (/a/macros/...). Sebagian domain pendidikan (seperti belajar.id) memblokir akses publik Web App dari aplikasi web eksternal.'
        );
      }

      return {
        ok: false,
        reason: 'cors_or_auth_blocked',
        normalizedUrl: target,
        isWorkspaceScoped: validation.isWorkspaceScoped,
        message:
          'Server Google Apps Script merespons, tetapi browser memblokir koneksi (CORS / Redirect ke Login Google).',
        hints,
      };
    }

    return {
      ok: false,
      reason: 'network_blocked',
      normalizedUrl: target,
      isWorkspaceScoped: validation.isWorkspaceScoped,
      message: `Gagal menjangkau server Google Apps Script (${err instanceof Error ? err.message : 'Failed to fetch'}).`,
      hints: [
        'Periksa koneksi internet Anda atau coba matikan sementara ekstensi pemblokir skrip/iklan (AdBlock/Privacy Badger) pada browser.',
        'Pastikan URL /exec disalin utuh tanpa spasi atau karakter tambahan.',
      ],
    };
  }
}

export function extractDriveIdFromUrl(url: string): string {
  const s = url.trim();
  if (!s) return '';
  const match = s.match(/\/d\/([a-zA-Z0-9_-]+)/) || s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return match ? match[1] : '';
}

export function normalizeExternalImageUrl(rawUrl: string): { driveId: string; url: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { driveId: '', url: '' };
  if (/drive\.google\.com/i.test(trimmed)) {
    const driveId = extractDriveIdFromUrl(trimmed);
    if (driveId) {
      return { driveId, url: getDriveImageViewUrl(driveId) };
    }
  }
  return { driveId: '', url: trimmed };
}

export function normalizeExternalPdfUrl(rawUrl: string): { driveId: string; url: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { driveId: '', url: '' };
  if (/drive\.google\.com/i.test(trimmed)) {
    const driveId = extractDriveIdFromUrl(trimmed);
    if (driveId) {
      return { driveId, url: getDrivePdfPreviewUrl(driveId) };
    }
  }
  return { driveId: '', url: trimmed };
}

export function getDrivePdfPreviewUrl(fileId: string): string {
  if (!fileId) return '';
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

export function getDriveImageViewUrl(fileId: string): string {
  if (!fileId) return '';
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;
}

async function compressImageForDrive(file: File): Promise<{
  base64Data: string;
  mimeType: string;
  fileName: string;
}> {
  const isCompressibleImage =
    /^image\/(jpeg|jpg|png|webp)$/i.test(file.type) && file.size > 380 * 1024;

  if (!isCompressibleImage || typeof document === 'undefined') {
    const base64Data = await fileToBase64(file);
    return {
      base64Data,
      mimeType: file.type || 'application/octet-stream',
      fileName: file.name,
    };
  }

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('Gagal membaca gambar.'));
      };
      reader.onerror = () => reject(new Error('Gagal memuat gambar.'));
      reader.readAsDataURL(file);
    });

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Gambar tidak dapat dirender.'));
      image.src = dataUrl;
    });

    const maxDim = 1280;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const targetWidth = Math.max(1, Math.round(img.width * scale));
    const targetHeight = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia');

    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    const keepPng = file.type === 'image/png' && file.size < 900 * 1024;
    const outMime = keepPng ? 'image/png' : 'image/jpeg';
    const outDataUrl = canvas.toDataURL(outMime, 0.82);
    const commaIdx = outDataUrl.indexOf(',');
    if (commaIdx === -1) throw new Error('Output kompresi tidak valid');
    const compressedBase64 = outDataUrl.slice(commaIdx + 1);
    const outName =
      outMime === 'image/jpeg'
        ? file.name.replace(/\.(png|webp)$/i, '.jpg')
        : file.name;

    return {
      base64Data: compressedBase64,
      mimeType: outMime,
      fileName: outName,
    };
  } catch {
    const base64Data = await fileToBase64(file);
    return {
      base64Data,
      mimeType: file.type || 'application/octet-stream',
      fileName: file.name,
    };
  }
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Gagal membaca berkas sebagai data URL.'));
        return;
      }
      const commaIndex = result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Format Base64 berkas tidak valid.'));
        return;
      }
      resolve(result.slice(commaIndex + 1));
    };
    reader.onerror = () => {
      reject(new Error(`Tidak dapat membaca berkas "${file.name}".`));
    };
    reader.readAsDataURL(file);
  });
}

const DRIVE_SUBFOLDER_LABELS: Record<DriveFileFolder, string> = {
  mou_pdf: '01_Dokumen_MoU_PDF',
  partner_logos: '02_Logo_Mitra',
  activity_gallery: '03_Galeri_Kegiatan',
  publication_proofs: '04_Bukti_Publikasi',
};

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function ensureDriveApiFolder(
  folderName: string,
  accessToken: string,
  parentId?: string
): Promise<string> {
  const safeName = folderName.replace(/'/g, "\\'");
  const qParts = [
    `name='${safeName}'`,
    `mimeType='application/vnd.google-apps.folder'`,
    'trashed=false',
  ];
  if (parentId) {
    qParts.push(`'${parentId}' in parents`);
  }
  const searchUrl =
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}` +
    `&fields=files(id,name)&pageSize=1`;

  const listRes = await fetchWithTimeout(
    searchUrl,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    15000
  );

  if (listRes.status === 401) {
    const err = new Error('Sesi akses Google Drive telah berakhir. Hubungkan kembali Google Drive.');
    (err as Error & { code?: string }).code = 'drive_token_expired';
    throw err;
  }

  if (listRes.ok) {
    const listJson = (await listRes.json()) as { files?: Array<{ id?: string }> };
    const existingId = listJson.files?.[0]?.id;
    if (existingId) return existingId;
  }

  const createRes = await fetchWithTimeout(
    'https://www.googleapis.com/drive/v3/files?fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    },
    15000
  );

  if (createRes.status === 401) {
    const err = new Error('Sesi akses Google Drive telah berakhir. Hubungkan kembali Google Drive.');
    (err as Error & { code?: string }).code = 'drive_token_expired';
    throw err;
  }

  if (!createRes.ok) {
    const errBody = await createRes.text().catch(() => '');
    throw new Error(`Gagal membuat folder Drive (${createRes.status}): ${errBody.slice(0, 160)}`);
  }

  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('Google Drive API tidak mengembalikan ID folder.');
  }
  return created.id;
}

async function uploadDirectlyToGoogleDriveApi(
  prepared: { base64Data: string; mimeType: string; fileName: string },
  folder: DriveFileFolder,
  accessToken: string,
  onProgress?: (percent: number, label: string) => void
): Promise<DriveUploadResult> {
  onProgress?.(35, 'Menyiapkan folder HumasLoka_Arsip di Google Drive...');

  let parentFolderId: string | undefined;
  try {
    const rootId = await ensureDriveApiFolder('HumasLoka_Arsip', accessToken);
    const subName = DRIVE_SUBFOLDER_LABELS[folder] || '99_Lainnya_HumasLoka';
    parentFolderId = await ensureDriveApiFolder(subName, accessToken, rootId);
  } catch (err) {
    const code = (err as Error & { code?: string })?.code;
    if (code === 'drive_token_expired') throw err;
    // Fallback gracefully to My Drive root if subfolder creation fails
    parentFolderId = undefined;
  }

  onProgress?.(60, `Mengunggah ${prepared.fileName} langsung ke Google Drive...`);

  const metadata = {
    name: prepared.fileName,
    ...(parentFolderId ? { parents: [parentFolderId] } : {}),
  };

  const boundary = `-------HumasLokaBoundary${Date.now().toString(36)}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${prepared.mimeType || 'application/octet-stream'}\r\n\r\n`;
  const endPart = `\r\n--${boundary}--`;

  const fileBytes = base64ToUint8Array(prepared.base64Data);
  const fileBuffer = new Uint8Array(fileBytes).buffer;
  const multipartBlob = new Blob([metaPart, fileBuffer, endPart], {
    type: `multipart/related; boundary=${boundary}`,
  });

  const uploadRes = await fetchWithTimeout(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: multipartBlob,
    },
    45000
  );

  if (uploadRes.status === 401) {
    const err = new Error('Sesi akses Google Drive telah berakhir. Hubungkan kembali Google Drive.');
    (err as Error & { code?: string }).code = 'drive_token_expired';
    throw err;
  }

  if (!uploadRes.ok) {
    const rawText = await uploadRes.text().catch(() => '');
    let msg = rawText;
    try {
      const parsedErr = JSON.parse(rawText) as { error?: { message?: string } };
      if (parsedErr?.error?.message) msg = parsedErr.error.message;
    } catch {
      // keep rawText
    }
    const apiErr = new Error(
      `Unggah Google Drive API gagal (${uploadRes.status}): ${msg || 'Akses ditolak'}`
    );
    if (uploadRes.status === 403) {
      (apiErr as Error & { code?: string }).code = 'drive_oauth_denied';
    }
    throw apiErr;
  }

  const uploaded = (await uploadRes.json()) as {
    id?: string;
    name?: string;
    mimeType?: string;
  };
  if (!uploaded.id) {
    throw new Error('Google Drive tidak mengembalikan ID berkas setelah unggahan.');
  }

  onProgress?.(88, 'Mengatur akses pratinjau Google Drive...');

  let sharingMode = 'owner_only';
  let sharingWarning = '';
  try {
    const permRes = await fetchWithTimeout(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}/permissions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'reader', type: 'anyone' }),
      },
      12000
    );
    if (permRes.ok) {
      sharingMode = 'anyone_with_link';
    } else {
      sharingWarning =
        'Berkas tersimpan di Google Drive Anda; kebijakan domain mungkin membatasi pratinjau publik otomatis.';
    }
  } catch {
    sharingWarning =
      'Berkas tersimpan di Google Drive Anda; pengaturan berbagi publik tidak dapat diterapkan otomatis.';
  }

  onProgress?.(100, 'Berhasil diunggah langsung ke Google Drive.');

  return {
    success: true,
    fileId: uploaded.id,
    fileName: uploaded.name || prepared.fileName,
    mimeType: uploaded.mimeType || prepared.mimeType,
    previewUrl: getDrivePdfPreviewUrl(uploaded.id),
    imageUrl: getDriveImageViewUrl(uploaded.id),
    sharingMode,
    sharingWarning,
    simulated: false,
  };
}

export async function uploadFileToDrive(
  file: File,
  folder: DriveFileFolder,
  onProgress?: (percent: number, label: string) => void,
  authCtx?: GasAuthContext,
  driveAccessToken?: string | null,
  onDriveTokenExpired?: () => void
): Promise<DriveUploadResult> {
  const maxBytes = 15 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`Ukuran berkas "${file.name}" melebihi batas maksimal 15 MB.`);
  }

  onProgress?.(15, `Mengoptimalkan ${file.name} untuk unggahan Drive...`);
  const prepared = await compressImageForDrive(file);

  // Jalur Utama 1: Google Drive REST API langsung jika user sudah menghubungkan izin Google Drive
  if (driveAccessToken && driveAccessToken.trim()) {
    try {
      return await uploadDirectlyToGoogleDriveApi(
        prepared,
        folder,
        driveAccessToken.trim(),
        onProgress
      );
    } catch (directErr) {
      const code = (directErr as Error & { code?: string })?.code;
      if (code === 'drive_token_expired') {
        onDriveTokenExpired?.();
        const gasUrlFallback = getGasWebAppUrl();
        if (!gasUrlFallback) {
          throw directErr;
        }
        onProgress?.(40, 'Token Drive perlu diperbarui; mencoba via Google Apps Script...');
      } else {
        throw directErr;
      }
    }
  }

  const gasUrl = getGasWebAppUrl();
  if (!gasUrl) {
    onProgress?.(60, 'Mode simulasi: Menyiapkan referensi berkas pratinjau...');
    const simulatedId = `sim_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const fallbackImageUrl =
      folder === 'activity_gallery'
        ? `${origin}/src/assets/images/gallery_mou_signing_1797340941374.jpg`
        : folder === 'publication_proofs'
          ? `${origin}/src/assets/images/press_archive_cover_1797340943994.jpg`
          : '';
    onProgress?.(100, 'Berkas siap (Mode Simulasi Lokal).');
    return {
      success: true,
      fileId: simulatedId,
      fileName: prepared.fileName,
      mimeType: prepared.mimeType,
      previewUrl: '',
      imageUrl: fallbackImageUrl,
      simulated: true,
    };
  }

  const validation = validateGasWebAppUrl(gasUrl);
  if (!validation.valid) {
    throw new Error(validation.error || 'URL Web App Google Apps Script tidak valid.');
  }

  onProgress?.(45, `Mengirim ${prepared.fileName} ke Google Drive Sekolah...`);

  const payload = {
    action: 'upload',
    folder,
    fileName: prepared.fileName,
    mimeType: prepared.mimeType,
    base64Data: prepared.base64Data,
    ...(authCtx || {}),
  };

  let response: Response;
  try {
    response = await fetch(validation.normalizedUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Koneksi jaringan terputus';
    if (/failed to fetch|networkerror|load failed/i.test(rawMsg)) {
      throw new Error(
        'Gagal menghubungi Google Apps Script (diblokir CORS/izin akses). Buka Pengaturan & Integrasi -> pastikan deployment Web App berakhiran /exec dengan akses "Anyone".'
      );
    }
    throw new Error(`Gagal menghubungi endpoint Google Apps Script: ${rawMsg}`);
  }

  if (!response.ok) {
    throw new Error(`Server Google Apps Script mengembalikan status HTTP ${response.status}.`);
  }

  onProgress?.(85, 'Memverifikasi izin akses Google Drive...');

  let json: {
    status?: string;
    fileId?: string;
    fileName?: string;
    mimeType?: string;
    sharingMode?: string;
    sharingWarning?: string;
    error?: string;
  };
  try {
    json = await response.json();
  } catch {
    throw new Error(
      'Respons Google Apps Script bukan JSON yang valid. Pastikan Web App di-deploy dengan akses "Anyone".'
    );
  }

  if (json.status !== 'success' || !json.fileId) {
    const rawErr = json.error || 'Google Apps Script gagal menyimpan berkas ke Google Drive.';
    if (/driveapp|akses ditolak|access denied|permission|izin untuk memanggil/i.test(rawErr)) {
      const driveErr = new Error(
        `Google Apps Script menolak akses Drive (${rawErr}). Klik tombol "Hubungkan Google Drive & Lanjutkan Unggah" di bawah untuk mengunggah langsung ke Google Drive Anda tanpa melalui Apps Script.`
      );
      (driveErr as Error & { code?: string }).code = 'drive_access_denied';
      throw driveErr;
    }
    throw new Error(rawErr);
  }

  onProgress?.(100, 'Berhasil diunggah ke Google Drive.');

  return {
    success: true,
    fileId: json.fileId,
    fileName: json.fileName || prepared.fileName,
    mimeType: json.mimeType || prepared.mimeType,
    previewUrl: getDrivePdfPreviewUrl(json.fileId),
    imageUrl: getDriveImageViewUrl(json.fileId),
    sharingMode: json.sharingMode,
    sharingWarning: json.sharingWarning,
    simulated: false,
  };
}

export async function testGasDrivePermission(
  rawUrl: string,
  authCtx?: GasAuthContext
): Promise<{ ok: boolean; message: string }> {
  const validation = validateGasWebAppUrl(rawUrl);
  if (!validation.valid) {
    return { ok: false, message: validation.error || 'URL Web App tidak valid.' };
  }
  try {
    const res = await postGasJson(validation.normalizedUrl, {
      action: 'test_drive',
      ...(authCtx || {}),
    });
    if (!res.ok) {
      return { ok: false, message: `Endpoint mengembalikan HTTP ${res.status}.` };
    }
    const json = (await res.json()) as {
      status?: string;
      driveReady?: boolean;
      folderName?: string;
      sharingMode?: string;
      error?: string;
    };
    if (json.status === 'success' && json.driveReady) {
      return {
        ok: true,
        message: `Izin DriveApp pada Google Apps Script aktif (folder: ${json.folderName || '01_Dokumen_MoU_PDF'}).`,
      };
    }
    if (json.error && /Data Base64 berkas tidak ditemukan/i.test(json.error)) {
      return {
        ok: false,
        message: 'Code.gs pada script.google.com masih versi lama. Salin Code.gs terbaru & Deploy New version.',
      };
    }
    return {
      ok: false,
      message: json.error || 'Izin DriveApp pada Apps Script belum aktif.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menguji izin Drive Apps Script.',
    };
  }
}

export async function deleteDriveFile(
  fileId: string,
  authCtx?: GasAuthContext,
  driveAccessToken?: string | null
): Promise<void> {
  if (!fileId || fileId.startsWith('sim_')) return;

  if (driveAccessToken && driveAccessToken.trim()) {
    try {
      const res = await fetchWithTimeout(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${driveAccessToken.trim()}` },
        },
        12000
      );
      if (res.ok || res.status === 404) return;
    } catch {
      // Fallback to GAS delete
    }
  }

  const gasUrl = getGasWebAppUrl();
  if (!gasUrl) return;

  try {
    await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'delete', fileId, ...(authCtx || {}) }),
    });
  } catch (err) {
    console.warn('Gagal menghapus file fisik di Drive (non-blocking):', err);
  }
}

export type SpreadsheetSyncCollection =
  | 'mou_partners'
  | 'activity_gallery'
  | 'publication_proofs'
  | 'partnership_inquiries'
  | 'admins';

export interface SpreadsheetStaffRowPayload {
  uid: string;
  name: string;
  email: string;
  role: string;
  isActive?: boolean;
  statusLabel?: string;
  password?: string;
}

export interface FullSpreadsheetSyncPayload {
  mouPartners: unknown[];
  activityGallery: unknown[];
  publicationProofs: unknown[];
  partnershipInquiries: unknown[];
  staffAccounts?: SpreadsheetStaffRowPayload[];
}

export interface SpreadsheetSyncResult {
  ok: boolean;
  spreadsheetId?: string;
  spreadsheetUrl?: string;
  syncedAt?: string;
  needsCodeUpdate?: boolean;
  message: string;
}

function sanitizeSheetPayload<T>(value: T): T {
  const seen = new WeakSet<object>();
  const json = JSON.stringify(value, (_key, val) => {
    if (val && typeof val === 'object') {
      if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
        try {
          return (val as { toDate: () => Date }).toDate().toISOString();
        } catch {
          return '';
        }
      }
      if (seen.has(val)) return undefined;
      seen.add(val);
    }
    return val;
  });
  return json ? (JSON.parse(json) as T) : value;
}

let sheetSyncQueue: Promise<unknown> = Promise.resolve();

function enqueueSheetSync<T>(task: () => Promise<T>): Promise<T> {
  const run = sheetSyncQueue.then(task, task);
  sheetSyncQueue = run.catch(() => undefined);
  return run;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = 25000
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, options);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function postGasJson(url: string, bodyObj: unknown, timeoutMs = 25000): Promise<Response> {
  const payloadStr = JSON.stringify(sanitizeSheetPayload(bodyObj));
  try {
    return await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: payloadStr,
      },
      timeoutMs
    );
  } catch (err) {
    await new Promise((r) => setTimeout(r, 450));
    try {
      return await fetchWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payloadStr,
        },
        timeoutMs
      );
    } catch {
      throw err;
    }
  }
}

async function callGasPost<T = Record<string, unknown>>(bodyObj: unknown): Promise<T> {
  const gasUrl = getGasWebAppUrl();
  if (!gasUrl) {
    throw new Error('URL Web App Google Apps Script belum dikonfigurasi.');
  }
  const validation = validateGasWebAppUrl(gasUrl);
  if (!validation.valid) {
    throw new Error(validation.error || 'URL Web App Google Apps Script tidak valid.');
  }

  let res: Response;
  try {
    res = await postGasJson(validation.normalizedUrl, bodyObj);
  } catch (err) {
    const raw = err instanceof Error ? err.message : 'Failed to fetch';
    if (/failed to fetch|networkerror|load failed/i.test(raw)) {
      throw new Error(
        'Gagal terhubung ke Google Apps Script. Pastikan deployment Web App aktif dengan akses "Anyone".'
      );
    }
    throw new Error(`Koneksi Apps Script gagal: ${raw}`);
  }

  if (!res.ok) {
    throw new Error(`Google Apps Script mengembalikan HTTP ${res.status}.`);
  }

  let parsed: T & { status?: string; error?: string; code?: string; spreadsheetId?: string; spreadsheetUrl?: string };
  try {
    parsed = await res.json();
  } catch {
    throw new Error(
      'Respons Google Apps Script bukan JSON valid. Pastikan Code.gs terbaru sudah di-deploy dengan akses "Anyone".'
    );
  }

  if (parsed.spreadsheetId && parsed.spreadsheetUrl) {
    saveStoredSpreadsheetMeta({
      spreadsheetId: parsed.spreadsheetId,
      spreadsheetUrl: parsed.spreadsheetUrl,
      lastSyncedAt: getStoredSpreadsheetMeta()?.lastSyncedAt || '',
    });
  }

  if (parsed.status === 'error') {
    const errText = parsed.error || 'Operasi Spreadsheet gagal.';
    if (/Data Base64 berkas tidak ditemukan/i.test(errText)) {
      const upgradeErr = new Error(
        'Web App Apps Script Anda masih memakai Code.gs versi lama (belum mendukung Login Spreadsheet). Salin Code.gs terbaru lalu Deploy -> Manage deployments -> Edit -> Version: New version.'
      );
      (upgradeErr as Error & { code?: string }).code = 'needs_code_update';
      throw upgradeErr;
    }
    const err = new Error(errText);
    (err as Error & { code?: string }).code = parsed.code;
    throw err;
  }

  return parsed;
}

// ==================== SPREADSHEET AUTH & DATA APIS ====================

export interface SpreadsheetUserSession {
  uid: string;
  email: string;
  name: string;
  role: StaffRole;
  isActive: boolean;
}

export interface GasAuthStatusInfo {
  checked: boolean;
  reachable: boolean;
  supportsAuth: boolean;
  primaryAdminClaimed: boolean;
  spreadsheetUrl: string;
  error?: string;
}

export async function fetchGasAuthStatus(): Promise<GasAuthStatusInfo> {
  const gasUrl = getGasWebAppUrl();
  if (!gasUrl) {
    return {
      checked: true,
      reachable: false,
      supportsAuth: false,
      primaryAdminClaimed: false,
      spreadsheetUrl: '',
      error: 'URL Google Apps Script belum diisi.',
    };
  }
  const conn = await testGasConnection(gasUrl);
  if (!conn.ok) {
    return {
      checked: true,
      reachable: false,
      supportsAuth: false,
      primaryAdminClaimed: false,
      spreadsheetUrl: getStoredSpreadsheetMeta()?.spreadsheetUrl || '',
      error: conn.message,
    };
  }
  return {
    checked: true,
    reachable: true,
    supportsAuth: Boolean(conn.supportsAuth),
    primaryAdminClaimed: Boolean(conn.primaryAdminClaimed),
    spreadsheetUrl: conn.spreadsheetUrl || getStoredSpreadsheetMeta()?.spreadsheetUrl || '',
  };
}

export async function loginViaSpreadsheet(
  email: string,
  password: string
): Promise<{ sessionToken: string; user: SpreadsheetUserSession; spreadsheetUrl?: string }> {
  const res = await callGasPost<{
    status: string;
    sessionToken: string;
    user: SpreadsheetUserSession;
    spreadsheetUrl?: string;
  }>({
    action: 'auth_login',
    email: email.trim().toLowerCase(),
    password,
  });
  return {
    sessionToken: res.sessionToken,
    user: res.user,
    spreadsheetUrl: res.spreadsheetUrl,
  };
}

export async function claimPrimaryAdminViaSpreadsheet(params: {
  email: string;
  password: string;
  name?: string;
}): Promise<{ sessionToken: string; user: SpreadsheetUserSession; spreadsheetUrl?: string }> {
  const res = await callGasPost<{
    status: string;
    sessionToken: string;
    user: SpreadsheetUserSession;
    spreadsheetUrl?: string;
  }>({
    action: 'auth_claim_primary',
    email: params.email.trim().toLowerCase(),
    password: params.password,
    name: params.name?.trim() || 'Admin Utama Sekolah',
  });
  return {
    sessionToken: res.sessionToken,
    user: res.user,
    spreadsheetUrl: res.spreadsheetUrl,
  };
}

export async function registerViaSpreadsheet(params: {
  name: string;
  email: string;
  password: string;
}): Promise<{ message: string; spreadsheetUrl?: string }> {
  const res = await callGasPost<{
    status: string;
    message?: string;
    spreadsheetUrl?: string;
  }>({
    action: 'auth_register',
    name: params.name.trim(),
    email: params.email.trim().toLowerCase(),
    password: params.password,
  });
  return {
    message:
      res.message ||
      'Akun berhasil dicatat ke Spreadsheet. Silakan hubungi Admin Sekolah untuk mengaktifkan role Anda.',
    spreadsheetUrl: res.spreadsheetUrl,
  };
}

export async function logoutViaSpreadsheet(sessionToken: string): Promise<void> {
  if (!sessionToken) return;
  try {
    await callGasPost({ action: 'auth_logout', sessionToken });
  } catch {
    // Non-blocking
  }
}

export interface SpreadsheetDataSnapshot {
  sessionChecked?: boolean;
  sessionValid?: boolean;
  currentUser?: SpreadsheetUserSession | null;
  mouPartners: MouPartner[];
  activityGallery: ActivityGallery[];
  publicationProofs: PublicationProof[];
  partnershipInquiries: PartnershipInquiry[];
  spreadsheetUrl?: string;
}

export async function readAllFromSpreadsheet(
  sessionToken?: string
): Promise<SpreadsheetDataSnapshot | null> {
  const gasUrl = getGasWebAppUrl();
  if (!gasUrl || !validateGasWebAppUrl(gasUrl).valid) return null;
  try {
    const res = await callGasPost<{
      status: string;
      sessionChecked?: boolean;
      sessionValid?: boolean;
      currentUser?: SpreadsheetUserSession | null;
      mouPartners?: MouPartner[];
      activityGallery?: ActivityGallery[];
      publicationProofs?: PublicationProof[];
      partnershipInquiries?: PartnershipInquiry[];
      spreadsheetUrl?: string;
    }>({
      action: 'read_all',
      ...(sessionToken ? { sessionToken } : {}),
    });
    return {
      sessionChecked: Boolean(res.sessionChecked),
      sessionValid: res.sessionValid,
      currentUser: res.currentUser ?? null,
      mouPartners: Array.isArray(res.mouPartners) ? res.mouPartners : [],
      activityGallery: Array.isArray(res.activityGallery) ? res.activityGallery : [],
      publicationProofs: Array.isArray(res.publicationProofs) ? res.publicationProofs : [],
      partnershipInquiries: Array.isArray(res.partnershipInquiries) ? res.partnershipInquiries : [],
      spreadsheetUrl: res.spreadsheetUrl,
    };
  } catch {
    return null;
  }
}

export interface SpreadsheetStaffLists {
  staffAccounts: StaffAccount[];
  roleInvites: RoleInvite[];
  roleRequests: RoleRequest[];
  spreadsheetUrl?: string;
}

export async function fetchSpreadsheetStaffUsers(
  sessionToken: string
): Promise<SpreadsheetStaffLists> {
  const res = await callGasPost<{
    status: string;
    staffAccounts?: StaffAccount[];
    roleInvites?: RoleInvite[];
    roleRequests?: RoleRequest[];
    spreadsheetUrl?: string;
  }>({
    action: 'auth_list_users',
    sessionToken,
  });
  return {
    staffAccounts: Array.isArray(res.staffAccounts) ? res.staffAccounts : [],
    roleInvites: Array.isArray(res.roleInvites) ? res.roleInvites : [],
    roleRequests: Array.isArray(res.roleRequests) ? res.roleRequests : [],
    spreadsheetUrl: res.spreadsheetUrl,
  };
}

export async function upsertSpreadsheetStaffUser(
  sessionToken: string,
  payload: {
    uid?: string;
    name: string;
    email: string;
    role: StaffRole;
    password?: string;
    isActive?: boolean;
  }
): Promise<SpreadsheetStaffLists & { uid?: string }> {
  return callGasPost({
    action: 'auth_upsert_user',
    sessionToken,
    ...payload,
  });
}

export async function updateSpreadsheetStaffUser(
  sessionToken: string,
  payload: {
    uid: string;
    email?: string;
    name?: string;
    role?: StaffRole;
    isActive?: boolean;
    password?: string;
  }
): Promise<SpreadsheetStaffLists> {
  return callGasPost({
    action: 'auth_update_user',
    sessionToken,
    ...payload,
  });
}

export async function approveSpreadsheetRoleRequest(
  sessionToken: string,
  payload: { uid: string; email?: string; role: StaffRole }
): Promise<SpreadsheetStaffLists> {
  return callGasPost({
    action: 'auth_approve_request',
    sessionToken,
    ...payload,
  });
}

export async function rejectSpreadsheetRoleRequest(
  sessionToken: string,
  uid: string
): Promise<SpreadsheetStaffLists> {
  return callGasPost({
    action: 'auth_reject_request',
    sessionToken,
    uid,
  });
}

export async function deleteSpreadsheetStaffUser(
  sessionToken: string,
  payload: { uid?: string; email?: string }
): Promise<SpreadsheetStaffLists> {
  return callGasPost({
    action: 'auth_delete_user',
    sessionToken,
    ...payload,
  });
}

// ==================== SYNC & RECORD MUTATIONS ====================

export async function syncAllToSpreadsheet(
  payload: FullSpreadsheetSyncPayload,
  authCtx?: GasAuthContext
): Promise<SpreadsheetSyncResult> {
  return enqueueSheetSync(async () => {
    const gasUrl = getGasWebAppUrl();
    if (!gasUrl) {
      return {
        ok: false,
        message:
          'URL Web App Google Apps Script belum diisi. Buka tab Pengaturan & Integrasi terlebih dahulu.',
      };
    }

    const validation = validateGasWebAppUrl(gasUrl);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.error || 'URL Web App Google Apps Script tidak valid.',
      };
    }

    let response: Response;
    try {
      response = await postGasJson(validation.normalizedUrl, {
        action: 'sync_all',
        ...payload,
        ...(authCtx || {}),
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Failed to fetch';
      return {
        ok: false,
        message: /failed to fetch|networkerror|load failed/i.test(rawMsg)
          ? 'Gagal terhubung ke Google Apps Script (blokir CORS / akses belum "Anyone"). Cek pengaturan Web App di script.google.com.'
          : `Gagal menghubungi endpoint Google Apps Script: ${rawMsg}`,
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        message: `Server Google Apps Script mengembalikan status HTTP ${response.status}.`,
      };
    }

    let json: {
      status?: string;
      spreadsheetId?: string;
      spreadsheetUrl?: string;
      syncedAt?: string;
      error?: string;
    };
    try {
      json = await response.json();
    } catch {
      return {
        ok: false,
        message:
          'Respons Google Apps Script bukan JSON valid. Pastikan kode Code.gs terbaru sudah di-deploy dengan akses "Anyone".',
      };
    }

    if (json.status !== 'success') {
      const errText = json.error || 'Gagal menyinkronkan data ke Google Spreadsheet.';
      const isOldScript = /Data Base64 berkas tidak ditemukan/i.test(errText);
      return {
        ok: false,
        needsCodeUpdate: isOldScript,
        message: isOldScript
          ? 'Endpoint Apps Script Anda masih memakai Code.gs versi lama (belum mendukung Spreadsheet Rekap). Salin ulang Code.gs terbaru di tab Pengaturan & Integrasi, jalankan cekIzinDrive, lalu Deploy -> Manage deployments -> Edit -> Version: New version.'
          : errText,
      };
    }

    const syncedAt = json.syncedAt || new Date().toISOString();
    if (json.spreadsheetUrl && json.spreadsheetId) {
      saveStoredSpreadsheetMeta({
        spreadsheetId: json.spreadsheetId,
        spreadsheetUrl: json.spreadsheetUrl,
        lastSyncedAt: syncedAt,
      });
    }

    return {
      ok: true,
      spreadsheetId: json.spreadsheetId,
      spreadsheetUrl: json.spreadsheetUrl,
      syncedAt,
      message: 'Seluruh database & sheet 00_REKAP_DASHBOARD berhasil diperbarui di Google Spreadsheet.',
    };
  });
}

export async function syncStaffSheetToSpreadsheet(
  staffRows: SpreadsheetStaffRowPayload[],
  authCtx?: GasAuthContext
): Promise<SpreadsheetSyncMeta | null> {
  return enqueueSheetSync(async () => {
    const gasUrl = getGasWebAppUrl();
    if (!gasUrl) return null;
    const validation = validateGasWebAppUrl(gasUrl);
    if (!validation.valid) return null;

    try {
      const res = await postGasJson(validation.normalizedUrl, {
        action: 'sync_staff',
        staffAccounts: staffRows,
        ...(authCtx || {}),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        status?: string;
        spreadsheetId?: string;
        spreadsheetUrl?: string;
        syncedAt?: string;
      };
      if (json.status === 'success' && json.spreadsheetId && json.spreadsheetUrl) {
        const meta: SpreadsheetSyncMeta = {
          spreadsheetId: json.spreadsheetId,
          spreadsheetUrl: json.spreadsheetUrl,
          lastSyncedAt: json.syncedAt || new Date().toISOString(),
        };
        saveStoredSpreadsheetMeta(meta);
        return meta;
      }
    } catch {
      // Non-blocking background sync
    }
    return null;
  });
}

export async function syncRecordToSpreadsheet(
  collection: SpreadsheetSyncCollection,
  operation: 'upsert' | 'delete',
  data: { record?: Record<string, unknown>; id?: string; isPublicSubmit?: boolean },
  authCtx?: GasAuthContext,
  throwOnError = false
): Promise<SpreadsheetSyncMeta | null> {
  return enqueueSheetSync(async () => {
    const gasUrl = getGasWebAppUrl();
    if (!gasUrl) {
      if (throwOnError) throw new Error('URL Google Apps Script belum diatur.');
      return null;
    }

    const validation = validateGasWebAppUrl(gasUrl);
    if (!validation.valid) {
      if (throwOnError) throw new Error(validation.error || 'URL Apps Script tidak valid.');
      return null;
    }

    try {
      const res = await postGasJson(
        validation.normalizedUrl,
        operation === 'upsert'
          ? {
              action: 'upsert_record',
              collection,
              record: data.record,
              ...(data.isPublicSubmit ? { isPublicSubmit: true } : {}),
              ...(authCtx || {}),
            }
          : {
              action: 'delete_record',
              collection,
              id: data.id,
              ...(authCtx || {}),
            }
      );
      if (!res.ok) {
        if (throwOnError) throw new Error(`Apps Script merespons HTTP ${res.status}.`);
        return null;
      }
      const json = (await res.json()) as {
        status?: string;
        error?: string;
        spreadsheetId?: string;
        spreadsheetUrl?: string;
        syncedAt?: string;
      };
      if (json.status !== 'success') {
        if (throwOnError) throw new Error(json.error || 'Gagal menyimpan data ke Spreadsheet.');
        return null;
      }
      if (json.spreadsheetId && json.spreadsheetUrl) {
        const meta: SpreadsheetSyncMeta = {
          spreadsheetId: json.spreadsheetId,
          spreadsheetUrl: json.spreadsheetUrl,
          lastSyncedAt: json.syncedAt || new Date().toISOString(),
        };
        saveStoredSpreadsheetMeta(meta);
        return meta;
      }
    } catch (err) {
      if (throwOnError) throw err;
    }
    return null;
  });
}
