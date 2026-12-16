export type DriveFileFolder = 'mou_pdf' | 'partner_logos' | 'activity_gallery' | 'publication_proofs';

export interface DriveUploadResult {
  success: boolean;
  fileId: string;
  fileName: string;
  mimeType: string;
  previewUrl: string;
  imageUrl: string;
  simulated?: boolean;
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
    // ignore invalid JSON
  }
  return null;
}

export function saveStoredSpreadsheetMeta(meta: SpreadsheetSyncMeta): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SPREADSHEET_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

export function getGasWebAppUrl(): string {
  const fromEnv = (import.meta.env.VITE_GAS_WEBAPP_URL as string | undefined)?.trim() || '';
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined') {
    const stored = window.localStorage.getItem(GAS_STORAGE_KEY);
    if (stored === GAS_DISABLED_SENTINEL) return '';
    if (stored && stored.trim()) return stored.trim();
  }
  return DEFAULT_GAS_WEBAPP_URL;
}

export function setCustomGasWebAppUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = url.trim();
  if (trimmed) {
    window.localStorage.setItem(GAS_STORAGE_KEY, trimmed);
  } else {
    window.localStorage.setItem(GAS_STORAGE_KEY, GAS_DISABLED_SENTINEL);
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

  if (/script\.google\.com\/(?:home\/projects|d\/).*(?:\/edit)?$/i.test(cleaned) || /\/edit$/i.test(cleaned)) {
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
    const res = await fetch(target, {
      method: 'GET',
      redirect: 'follow',
      cache: 'no-store',
    });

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
      return {
        ok: true,
        reason: 'ok',
        normalizedUrl: target,
        isWorkspaceScoped: validation.isWorkspaceScoped,
        service: data.service || 'HumasLoka Google Drive & Spreadsheet Bridge',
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
    // Probe sekunder dengan mode no-cors untuk membedakan blokir CORS/redirect login vs jaringan putus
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

/**
 * Mengubah Google Drive File ID menjadi URL pratinjau PDF yang valid untuk <iframe>.
 */
export function getDrivePdfPreviewUrl(fileId: string): string {
  if (!fileId) return '';
  return `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`;
}

/**
 * Mengubah Google Drive File ID menjadi URL gambar langsung via lh3.googleusercontent.com
 * untuk menghindari blokir CORS / ORB pada tag <img> di browser modern.
 */
export function getDriveImageViewUrl(fileId: string): string {
  if (!fileId) return '';
  return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;
}

/**
 * Membaca berkas lokal (File) menjadi string Base64 murni (tanpa prefix data URI).
 */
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

/**
 * Mengunggah berkas ke Google Drive melalui Google Apps Script Web App.
 * Menggunakan mode simulasi aman jika VITE_GAS_WEBAPP_URL belum dikonfigurasi
 * sehingga aplikasi tetap dapat diuji coba secara penuh di lingkungan pratinjau.
 */
export async function uploadFileToDrive(
  file: File,
  folder: DriveFileFolder,
  onProgress?: (percent: number, label: string) => void
): Promise<DriveUploadResult> {
  const maxBytes = 15 * 1024 * 1024; // 15 MB batas aman payload Base64 GAS
  if (file.size > maxBytes) {
    throw new Error(`Ukuran berkas "${file.name}" melebihi batas maksimal 15 MB.`);
  }

  onProgress?.(15, `Mengonversi ${file.name} ke Base64...`);
  const base64Data = await fileToBase64(file);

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
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      previewUrl: '',
      imageUrl: fallbackImageUrl,
      simulated: true,
    };
  }

  const validation = validateGasWebAppUrl(gasUrl);
  if (!validation.valid) {
    throw new Error(validation.error || 'URL Web App Google Apps Script tidak valid.');
  }

  onProgress?.(45, `Mengirim ${file.name} ke Google Drive Sekolah...`);

  const payload = {
    action: 'upload',
    folder,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    base64Data,
  };

  let response: Response;
  try {
    response = await fetch(validation.normalizedUrl, {
      method: 'POST',
      headers: {
        // Menggunakan text/plain agar terhindar dari CORS preflight OPTIONS pada Google Apps Script
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Koneksi jaringan terputus';
    if (/failed to fetch|networkerror|load failed/i.test(rawMsg)) {
      throw new Error(
        'Gagal menghubungi Google Apps Script (diblokir CORS/izin akses). Buka Pengaturan & Integrasi -> pastikan deployment Web App berakhiran /exec dengan akses "Anyone" (atau deploy via @gmail.com jika akun belajar.id membatasi akses publik).'
      );
    }
    throw new Error(`Gagal menghubungi endpoint Google Apps Script: ${rawMsg}`);
  }

  if (!response.ok) {
    throw new Error(`Server Google Apps Script mengembalikan status HTTP ${response.status}.`);
  }

  onProgress?.(85, 'Memverifikasi izin akses publik Google Drive...');

  let json: {
    status?: string;
    fileId?: string;
    fileName?: string;
    mimeType?: string;
    error?: string;
  };
  try {
    json = await response.json();
  } catch {
    throw new Error('Respons Google Apps Script bukan JSON yang valid. Pastikan Web App di-deploy dengan akses "Anyone".');
  }

  if (json.status !== 'success' || !json.fileId) {
    throw new Error(json.error || 'Google Apps Script gagal menyimpan berkas ke Google Drive.');
  }

  onProgress?.(100, 'Berhasil diunggah ke Google Drive.');

  return {
    success: true,
    fileId: json.fileId,
    fileName: json.fileName || file.name,
    mimeType: json.mimeType || file.type,
    previewUrl: getDrivePdfPreviewUrl(json.fileId),
    imageUrl: getDriveImageViewUrl(json.fileId),
    simulated: false,
  };
}

/**
 * Menghapus berkas di Google Drive via Google Apps Script (opsional saat admin menghapus entri).
 */
export async function deleteDriveFile(fileId: string): Promise<void> {
  if (!fileId || fileId.startsWith('sim_')) return;
  const gasUrl = getGasWebAppUrl();
  if (!gasUrl) return;

  try {
    await fetch(gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'delete', fileId }),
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

// Antrean sekuensial agar permintaan sinkronisasi ke Apps Script tidak saling berebut LockService
let sheetSyncQueue: Promise<unknown> = Promise.resolve();

function enqueueSheetSync<T>(task: () => Promise<T>): Promise<T> {
  const run = sheetSyncQueue.then(task, task);
  sheetSyncQueue = run.catch(() => undefined);
  return run;
}

async function postGasJson(url: string, bodyObj: unknown): Promise<Response> {
  const payloadStr = JSON.stringify(sanitizeSheetPayload(bodyObj));
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payloadStr,
    });
  } catch (err) {
    // Satu kali coba ulang singkat bila koneksi jaringan sementara terganggu
    await new Promise((r) => setTimeout(r, 450));
    try {
      return await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: payloadStr,
      });
    } catch {
      throw err;
    }
  }
}

export async function syncAllToSpreadsheet(
  payload: FullSpreadsheetSyncPayload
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
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Failed to fetch';
      return {
        ok: false,
        message:
          /failed to fetch|networkerror|load failed/i.test(rawMsg)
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
  staffRows: SpreadsheetStaffRowPayload[]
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
  data: { record?: Record<string, unknown>; id?: string }
): Promise<SpreadsheetSyncMeta | null> {
  return enqueueSheetSync(async () => {
    const gasUrl = getGasWebAppUrl();
    if (!gasUrl) return null;

    const validation = validateGasWebAppUrl(gasUrl);
    if (!validation.valid) return null;

    try {
      const res = await postGasJson(
        validation.normalizedUrl,
        operation === 'upsert'
          ? { action: 'upsert_record', collection, record: data.record }
          : { action: 'delete_record', collection, id: data.id }
      );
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
