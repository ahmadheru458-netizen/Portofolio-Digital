export const GAS_CODE_GS_TEMPLATE = `/**
 * HumasLoka — Google Drive, Auth & Spreadsheet Database Bridge (Google Apps Script)
 *
 * Fitur:
 * 1. Upload & hapus berkas fisik (PDF MoU, Logo Mitra, Foto Galeri, Screenshot) ke Google Drive.
 * 2. Autentikasi & Manajemen Role langsung dari sheet "05_Daftar_Staf_Role" (berfungsi di Vercel & domain mana pun):
 *    - Kata sandi di-hash aman di sisi server (SHA-256 + salt acak, tidak pernah disimpan polos)
 *    - Token sesi berbatas waktu di PropertiesService
 *    - Aktivasi perdana Admin Utama (ahmad.heru458@guru.smk.belajar.id)
 * 3. Rekap & sinkronisasi dua arah seluruh data ke Google Spreadsheet ("HumasLoka_Database_Rekap"):
 *    - 00_REKAP_DASHBOARD (Ringkasan statistik & rekap otomatis dengan rumus Spreadsheet)
 *    - 01_Data_MoU_Mitra
 *    - 02_Galeri_Kegiatan
 *    - 03_Bukti_Publikasi
 *    - 04_Pengajuan_Mitra
 *    - 05_Daftar_Staf_Role
 *
 * Cara Deployment / Pembaruan:
 * 1. Buka https://script.google.com/ -> Proyek Anda.
 * 2. Tempel seluruh kode ini ke Code.gs, lalu sesuaikan ROOT_FOLDER_ID (opsional: SPREADSHEET_ID).
 * 3. Jalankan fungsi "cekIzinDrive" satu kali di editor untuk menyelesaikan "Review Permissions"
 *    (Drive + Spreadsheet).
 * 4. Klik "Deploy" -> "Manage deployments" -> klik ikon Edit (pensil) ->
 *    Version: "New version" -> Who has access: "Anyone" -> Deploy.
 *    (Atau "New deployment" -> Type: "Web app" -> Execute as: Me -> Who has access: Anyone).
 */

// Ganti dengan ID Folder Google Drive utama sekolah Anda (opsional, default: My Drive)
const ROOT_FOLDER_ID = 'GANTI_DENGAN_ID_FOLDER_GOOGLE_DRIVE_SEKOLAH';

// Opsional: Tempel ID Google Spreadsheet yang sudah ada, atau biarkan placeholder agar dibuat otomatis
const SPREADSHEET_ID = 'OPSIONAL_ID_SPREADSHEET_GOOGLE';
const SPREADSHEET_NAME = 'HumasLoka_Database_Rekap';
const PRIMARY_ADMIN_EMAIL = 'ahmad.heru458@guru.smk.belajar.id';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam

const SUBFOLDER_MAP = {
  mou_pdf: '01_Dokumen_MoU_PDF',
  partner_logos: '02_Logo_Mitra',
  activity_gallery: '03_Galeri_Kegiatan',
  publication_proofs: '04_Bukti_Publikasi',
};

const SHEETS = {
  REKAP: '00_REKAP_DASHBOARD',
  MOU: '01_Data_MoU_Mitra',
  GALLERY: '02_Galeri_Kegiatan',
  PUBLICATIONS: '03_Bukti_Publikasi',
  INQUIRIES: '04_Pengajuan_Mitra',
  STAFF: '05_Daftar_Staf_Role',
};

const HEADERS_MOU = [
  'ID', 'Nama Mitra', 'Kategori', 'Nomor MoU', 'Ruang Lingkup',
  'Tanggal Mulai', 'Tanggal Berakhir', 'Status', 'URL Logo', 'URL PDF Preview', 'Diperbarui'
];

const HEADERS_GALLERY = [
  'ID', 'Judul Kegiatan', 'Kategori', 'Tanggal Kegiatan', 'Lokasi',
  'Deskripsi', 'Jumlah Foto', 'URL Foto Utama', 'Diperbarui', 'JSON Foto'
];

const HEADERS_PUBLICATIONS = [
  'ID', 'Judul Berita', 'Nama Media', 'Tanggal Terbit', 'Link Artikel Asli',
  'URL Screenshot', 'Diperbarui'
];

const HEADERS_INQUIRIES = [
  'ID', 'Nama Instansi / DUDI', 'Nama PIC', 'Email', 'Telepon / WA',
  'Bentuk Kerja Sama', 'Pesan / Proposal', 'Status', 'Diperbarui'
];

const HEADERS_STAFF = [
  'UID', 'Nama Staf', 'Email', 'Role', 'Status Akun', 'Diperbarui', 'Sandi Hash'
];

function doGet() {
  var ss = getOrCreateSpreadsheet();
  ensureAllSheetsStructure(ss);
  return jsonResponse({
    status: 'ready',
    service: 'HumasLoka Drive & Spreadsheet Bridge',
    features: ['drive_upload', 'spreadsheet_sync', 'spreadsheet_rekap', 'spreadsheet_auth', 'spreadsheet_read'],
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    primaryAdminClaimed: hasPrimaryAdminPassword_(ss),
    timestamp: new Date().toISOString(),
  });
}

// Jalankan fungsi ini sekali di editor Apps Script untuk memberi izin Drive, Spreadsheet, & UrlFetch
function cekIzinDrive() {
  var root = DriveApp.getRootFolder();
  var folder = getOrCreateTargetFolder('mou_pdf');
  var probeBlob = Utilities.newBlob('HumasLoka Drive Probe ' + new Date().toISOString(), 'text/plain', '__humasloka_probe.txt');
  var probeFile = folder.createFile(probeBlob);
  probeFile.setTrashed(true);
  var ss = getOrCreateSpreadsheet();
  ensureAllSheetsStructure(ss);
  try {
    UrlFetchApp.getRequest('https://identitytoolkit.googleapis.com/');
  } catch (urlErr) {
    Logger.log('Peringatan UrlFetchApp: ' + urlErr);
  }
  Logger.log(
    'Akses Drive, Spreadsheet & UrlFetchApp aktif. Root: ' + root.getName() +
    ' | Folder target: ' + folder.getName() +
    ' | Sheet: ' + ss.getUrl()
  );
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('Payload request kosong.');
    }

    var body = JSON.parse(e.postData.contents);
    var action = body.action || 'upload';

    // --- Auth & User Management Endpoints (Spreadsheet-backed) ---
    if (action === 'auth_status') {
      return handleAuthStatus();
    }
    if (action === 'auth_claim_primary') {
      return handleAuthClaimPrimary(body);
    }
    if (action === 'auth_login') {
      return handleAuthLogin(body);
    }
    if (action === 'auth_register') {
      return handleAuthRegister(body);
    }
    if (action === 'auth_logout') {
      return handleAuthLogout(body);
    }
    if (action === 'auth_list_users') {
      return handleAuthListUsers(body);
    }
    if (action === 'auth_upsert_user') {
      return handleAuthUpsertUser(body);
    }
    if (action === 'auth_update_user') {
      return handleAuthUpdateUser(body);
    }
    if (action === 'auth_approve_request') {
      return handleAuthApproveRequest(body);
    }
    if (action === 'auth_reject_request') {
      return handleAuthRejectRequest(body);
    }
    if (action === 'auth_delete_user') {
      return handleAuthDeleteUser(body);
    }

    // --- Data Read & Sync Endpoints ---
    if (action === 'read_all') {
      return handleReadAll(body);
    }
    if (action === 'delete') {
      requireWriteAuthorization_(body, 'delete_file');
      return handleDelete(body.fileId);
    }
    if (action === 'sync_all') {
      requireWriteAuthorization_(body, 'sync_all');
      return handleSyncAll(body);
    }
    if (action === 'sync_staff') {
      requireWriteAuthorization_(body, 'sync_staff');
      return handleSyncStaff(body);
    }
    if (action === 'upsert_record') {
      var isPublicInquiry = body.collection === 'partnership_inquiries' && body.isPublicSubmit === true;
      if (!isPublicInquiry) {
        requireWriteAuthorization_(body, 'upsert_record');
      }
      return handleUpsertRecord(body);
    }
    if (action === 'delete_record') {
      requireWriteAuthorization_(body, 'delete_record');
      return handleDeleteRecord(body);
    }
    if (action === 'test_drive') {
      requireWriteAuthorization_(body, 'test_drive');
      return handleTestDrive();
    }

    requireWriteAuthorization_(body, 'upload');
    return handleUpload(body);
  } catch (err) {
    return jsonResponse({
      status: 'error',
      error: err && err.message ? err.message : String(err),
    });
  }
}

// ==================== SECURITY, HASHING & SESSION HELPERS ====================

function nowFormatted_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function sha256Hex_(input) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  return bytesToHex_(digest);
}

function hashPassword_(password, existingSalt) {
  var salt = existingSalt || sha256Hex_(Utilities.getUuid() + ':' + new Date().getTime()).slice(0, 24);
  var current = salt + ':' + String(password);
  for (var i = 0; i < 600; i++) {
    current = sha256Hex_(current + ':' + salt);
  }
  return 'sha256$' + salt + '$' + current;
}

function constantTimeEquals_(a, b) {
  var sa = String(a || '');
  var sb = String(b || '');
  if (sa.length !== sb.length) return false;
  var diff = 0;
  for (var i = 0; i < sa.length; i++) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function verifyPassword_(password, storedHash) {
  var raw = String(storedHash || '').trim();
  if (!raw) return false;
  var parts = raw.split('$');
  if (parts.length !== 3 || parts[0] !== 'sha256') {
    return false;
  }
  var computed = hashPassword_(String(password || ''), parts[1]);
  return constantTimeEquals_(computed, raw);
}

function createSessionToken_(userObj) {
  var props = PropertiesService.getScriptProperties();
  var rawToken = Utilities.getUuid().replace(/-/g, '') + sha256Hex_(Utilities.getUuid() + ':' + Math.random()).slice(0, 32);
  var tokenHash = sha256Hex_(rawToken);
  var sessionPayload = {
    uid: userObj.uid,
    email: userObj.email,
    name: userObj.name,
    role: userObj.role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  props.setProperty('SESSION_' + tokenHash, JSON.stringify(sessionPayload));
  pruneExpiredSessions_(props);
  return rawToken;
}

function pruneExpiredSessions_(props) {
  try {
    var all = props.getProperties();
    var now = Date.now();
    var keys = Object.keys(all);
    var count = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (k.indexOf('SESSION_') !== 0) continue;
      count++;
      try {
        var parsed = JSON.parse(all[k]);
        if (!parsed || !parsed.exp || parsed.exp < now) {
          props.deleteProperty(k);
        }
      } catch (e) {
        props.deleteProperty(k);
      }
      if (count > 60) break;
    }
  } catch (e) {
    // Non-blocking cleanup
  }
}

function validateSessionToken_(rawToken) {
  var token = String(rawToken || '').trim();
  if (!token) return null;
  var props = PropertiesService.getScriptProperties();
  var key = 'SESSION_' + sha256Hex_(token);
  var raw = props.getProperty(key);
  if (!raw) return null;
  try {
    var parsed = JSON.parse(raw);
    if (!parsed || !parsed.exp || parsed.exp < Date.now()) {
      props.deleteProperty(key);
      return null;
    }
    var ss = getOrCreateSpreadsheet();
    var staff = findStaffRowByEmail_(ss, parsed.email);
    if (staff) {
      if (staff.status !== 'Aktif' || (staff.role !== 'admin' && staff.role !== 'humas')) {
        return null;
      }
      return {
        uid: staff.uid || parsed.uid,
        email: staff.email,
        name: staff.name || parsed.name,
        role: staff.role,
      };
    }
    if (String(parsed.email || '').toLowerCase() === PRIMARY_ADMIN_EMAIL) {
      return {
        uid: parsed.uid,
        email: PRIMARY_ADMIN_EMAIL,
        name: parsed.name || 'Admin Utama Sekolah',
        role: 'admin',
      };
    }
    return null;
  } catch (e) {
    return null;
  }
}

function requireStaffSession_(body) {
  var session = validateSessionToken_(body.sessionToken);
  if (!session) {
    throw new Error('Sesi login Spreadsheet tidak valid atau telah berakhir. Silakan login ulang.');
  }
  return session;
}

function requireAdminSession_(body) {
  var session = requireStaffSession_(body);
  if (session.role !== 'admin') {
    throw new Error('Hanya Admin Sekolah aktif yang dapat melakukan operasi ini.');
  }
  return session;
}

function verifyFirebaseIdTokenIfPresent_(body) {
  var idToken = String(body.firebaseIdToken || '').trim();
  var apiKey = String(body.firebaseApiKey || '').trim();
  if (!idToken || !apiKey) return null;
  try {
    var res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + encodeURIComponent(apiKey), {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: idToken }),
      muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) return null;
    var parsed = JSON.parse(res.getContentText());
    var fbUser = parsed && parsed.users && parsed.users[0];
    if (!fbUser || !fbUser.email) return null;
    var cleanEmail = String(fbUser.email).trim().toLowerCase();
    if (cleanEmail === PRIMARY_ADMIN_EMAIL && fbUser.emailVerified) {
      return { uid: fbUser.localId, email: cleanEmail, role: 'admin', name: fbUser.displayName || 'Admin Utama' };
    }
    var ss = getOrCreateSpreadsheet();
    var staff = findStaffRowByEmail_(ss, cleanEmail);
    if (staff && staff.status === 'Aktif' && (staff.role === 'admin' || staff.role === 'humas')) {
      return { uid: staff.uid || fbUser.localId, email: cleanEmail, role: staff.role, name: staff.name };
    }
    // Izinkan sinkronisasi perdana bila staf belum sempat tersinkron ke sheet
    if (fbUser.emailVerified) {
      return { uid: fbUser.localId, email: cleanEmail, role: 'humas', name: fbUser.displayName || cleanEmail };
    }
    return null;
  } catch (e) {
    var errMsg = e && e.message ? e.message : String(e);
    if (/urlfetchapp|permission|izin untuk memanggil|specified permissions/i.test(errMsg)) {
      throw new Error(
        'Izin UrlFetchApp belum diberikan di Google Apps Script (' + errMsg + '). Jalankan fungsi "cekIzinDrive" di script.google.com lalu Deploy New version.'
      );
    }
    return null;
  }
}

function requireWriteAuthorization_(body, operationName) {
  if (body && body.sessionToken) {
    return requireStaffSession_(body);
  }
  if (body && body.firebaseIdToken) {
    var fb = verifyFirebaseIdTokenIfPresent_(body);
    if (fb) return fb;
    throw new Error('Token Firebase tidak valid untuk operasi ' + operationName + '.');
  }
  throw new Error('Autentikasi diperlukan untuk melakukan operasi ' + operationName + '.');
}

// ==================== SPREADSHEET STAFF & LOCK HELPERS ====================

function acquireLockOrThrow_(ms) {
  var lock = LockService.getScriptLock();
  try {
    var ok = lock.tryLock(ms || 15000);
    if (!ok) {
      throw new Error('Server Spreadsheet sedang sibuk oleh pengguna lain. Silakan coba lagi beberapa detik.');
    }
    return lock;
  } catch (e) {
    throw new Error('Server Spreadsheet sedang memproses permintaan lain. Silakan coba ulangi sesaat lagi.');
  }
}

function normalizeStaffRole_(rawRole) {
  var r = String(rawRole || '').trim().toLowerCase();
  if (!r) return '';
  if (r.indexOf('admin') !== -1) return 'admin';
  if (r.indexOf('humas') !== -1 || r.indexOf('staf') !== -1 && r.indexOf('calon') === -1) return 'humas';
  if (r.indexOf('calon') !== -1 || r.indexOf('pending') !== -1) return 'calon_staf';
  return r;
}

function normalizeStaffStatus_(rawStatus) {
  var s = String(rawStatus || '').trim();
  var lower = s.toLowerCase();
  if (!lower || lower === 'aktif' || lower === 'active') return 'Aktif';
  if (lower === 'nonaktif' || lower === 'inactive' || lower === 'disabled') return 'Nonaktif';
  if (lower.indexOf('menunggu persetujuan') !== -1 || lower === 'pending') return 'Menunggu Persetujuan';
  if (lower.indexOf('menunggu login') !== -1) return 'Menunggu Login Google';
  if (lower === 'ditolak' || lower === 'rejected') return 'Ditolak';
  return s;
}

function readStaffRows_(ss) {
  var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var lastCol = Math.max(sheet.getLastColumn(), HEADERS_STAFF.length);
  var values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var out = [];
  for (var i = 0; i < values.length; i++) {
    var row = values[i];
    var uid = String(row[0] || '').trim();
    var email = String(row[2] || '').trim().toLowerCase();
    if (!uid && !email) continue;
    out.push({
      rowIndex: i + 2,
      uid: uid || ('sheet_' + sha256Hex_(email).slice(0, 16)),
      name: String(row[1] || '').trim(),
      email: email,
      role: normalizeStaffRole_(row[3]),
      status: normalizeStaffStatus_(row[4]),
      updatedAt: String(row[5] || '').trim(),
      passwordHash: String(row[6] || '').trim(),
    });
  }
  return out;
}

function findStaffRowByEmail_(ss, email) {
  var clean = String(email || '').trim().toLowerCase();
  if (!clean) return null;
  var rows = readStaffRows_(ss);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].email === clean) return rows[i];
  }
  return null;
}

function findStaffRowByUid_(ss, uid) {
  var clean = String(uid || '').trim();
  if (!clean) return null;
  var rows = readStaffRows_(ss);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].uid === clean) return rows[i];
  }
  return null;
}

function hasPrimaryAdminPassword_(ss) {
  var row = findStaffRowByEmail_(ss, PRIMARY_ADMIN_EMAIL);
  return Boolean(row && row.passwordHash);
}

function writeStaffRowAt_(sheet, rowIndex, record) {
  var values = [[
    record.uid,
    record.name,
    record.email,
    record.role,
    record.status,
    record.updatedAt,
    record.passwordHash || '',
  ]];
  if (rowIndex > 0) {
    sheet.getRange(rowIndex, 1, 1, HEADERS_STAFF.length).setValues(values);
  } else {
    sheet.appendRow(values[0]);
  }
}

// ==================== AUTH HANDLERS ====================

function handleAuthStatus() {
  var ss = getOrCreateSpreadsheet();
  ensureAllSheetsStructure(ss);
  return jsonResponse({
    status: 'success',
    supportsAuth: true,
    primaryAdminEmail: PRIMARY_ADMIN_EMAIL,
    primaryAdminClaimed: hasPrimaryAdminPassword_(ss),
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
  });
}

function handleAuthClaimPrimary(body) {
  var lock = acquireLockOrThrow_(15000);
  try {
    var email = String(body.email || '').trim().toLowerCase();
    var password = String(body.password || '');
    var name = String(body.name || 'Admin Utama Sekolah').trim().slice(0, 100);
    if (email !== PRIMARY_ADMIN_EMAIL) {
      throw new Error('Aktivasi perdana hanya berlaku untuk Admin Utama terdaftar.');
    }
    if (password.length < 6 || password.length > 128) {
      throw new Error('Kata sandi minimal 6 karakter.');
    }

    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
    var existing = findStaffRowByEmail_(ss, PRIMARY_ADMIN_EMAIL);
    if (existing && existing.passwordHash) {
      throw new Error('Sandi Admin Utama di Spreadsheet sudah diaktifkan sebelumnya. Silakan login biasa.');
    }

    var nowStr = nowFormatted_();
    var uid = existing && existing.uid ? existing.uid : 'admin_primary_' + sha256Hex_(PRIMARY_ADMIN_EMAIL).slice(0, 12);
    var record = {
      uid: uid,
      name: name.length >= 2 ? name : (existing && existing.name ? existing.name : 'Admin Utama Sekolah'),
      email: PRIMARY_ADMIN_EMAIL,
      role: 'admin',
      status: 'Aktif',
      updatedAt: nowStr,
      passwordHash: hashPassword_(password),
    };
    writeStaffRowAt_(sheet, existing ? existing.rowIndex : -1, record);
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    var userPayload = {
      uid: record.uid,
      email: record.email,
      name: record.name,
      role: 'admin',
      isActive: true,
    };
    var sessionToken = createSessionToken_(userPayload);
    return jsonResponse({
      status: 'success',
      sessionToken: sessionToken,
      user: userPayload,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
    });
  } finally {
    lock.releaseLock();
  }
}

function findStaffRowByIdentifier_(ss, identifier) {
  var clean = String(identifier || '').trim().toLowerCase();
  if (!clean) return null;
  var rows = readStaffRows_(ss);
  for (var i = 0; i < rows.length; i++) {
    if (rows[i].email === clean) return rows[i];
  }
  if (clean.indexOf('@') === -1) {
    var matches = [];
    for (var j = 0; j < rows.length; j++) {
      var localPart = rows[j].email ? rows[j].email.split('@')[0] : '';
      var staffName = String(rows[j].name || '').trim().toLowerCase();
      if ((localPart && localPart === clean) || (staffName && staffName === clean)) {
        matches.push(rows[j]);
      }
    }
    if (matches.length === 1) return matches[0];
  }
  return null;
}

function handleAuthLogin(body) {
  var email = String(body.email || '').trim().toLowerCase();
  var password = String(body.password || '');
  if (!email || !password) {
    throw new Error('Email dan kata sandi wajib diisi.');
  }

  var ss = getOrCreateSpreadsheet();
  ensureAllSheetsStructure(ss);
  var staff = findStaffRowByIdentifier_(ss, email);
  var resolvedEmail = staff ? staff.email : email;

  if (resolvedEmail === PRIMARY_ADMIN_EMAIL && (!staff || !staff.passwordHash)) {
    return jsonResponse({
      status: 'error',
      code: 'primary_unclaimed',
      error: 'Sandi Admin Utama di Spreadsheet belum diaktifkan. Gunakan tombol "Aktifkan Sandi Admin Utama" untuk membuat sandi pertama kali.',
    });
  }

  if (!staff || !staff.passwordHash || !verifyPassword_(password, staff.passwordHash)) {
    return jsonResponse({
      status: 'error',
      code: 'invalid_credentials',
      error: 'Email atau kata sandi Spreadsheet belum sesuai.',
    });
  }

  if (staff.status === 'Menunggu Persetujuan' || staff.role === 'calon_staf') {
    return jsonResponse({
      status: 'error',
      code: 'pending_approval',
      error: 'Akun Anda masih menunggu persetujuan role oleh Admin Sekolah di Spreadsheet.',
    });
  }

  if (staff.status === 'Nonaktif') {
    return jsonResponse({
      status: 'error',
      code: 'account_disabled',
      error: 'Akun Anda sedang dinonaktifkan oleh Admin Sekolah.',
    });
  }

  if (staff.role !== 'admin' && staff.role !== 'humas') {
    return jsonResponse({
      status: 'error',
      code: 'pending_approval',
      error: 'Akun Anda belum memiliki role Admin atau Staf HUMAS aktif.',
    });
  }

  var userPayload = {
    uid: staff.uid,
    email: staff.email,
    name: staff.name || staff.email.split('@')[0],
    role: staff.role,
    isActive: true,
  };
  var sessionToken = createSessionToken_(userPayload);
  return jsonResponse({
    status: 'success',
    sessionToken: sessionToken,
    user: userPayload,
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
  });
}

function handleAuthRegister(body) {
  var lock = acquireLockOrThrow_(15000);
  try {
    var name = String(body.name || '').trim().slice(0, 100);
    var email = String(body.email || '').trim().toLowerCase();
    var password = String(body.password || '');
    if (name.length < 2) {
      throw new Error('Nama lengkap minimal 2 karakter.');
    }
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
      throw new Error('Format alamat email tidak valid.');
    }
    if (password.length < 6 || password.length > 128) {
      throw new Error('Kata sandi minimal 6 karakter.');
    }

    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
    var existing = findStaffRowByEmail_(ss, email);
    if (existing && existing.passwordHash) {
      throw new Error('Email ini sudah terdaftar di Spreadsheet. Silakan masuk dengan kata sandi Anda.');
    }

    var nowStr = nowFormatted_();
    var uid = existing && existing.uid && existing.uid.indexOf('invite:') !== 0
      ? existing.uid
      : 'usr_' + sha256Hex_(email + ':' + Date.now()).slice(0, 16);

    var record = {
      uid: uid,
      name: name,
      email: email,
      role: 'calon_staf',
      status: 'Menunggu Persetujuan',
      updatedAt: nowStr,
      passwordHash: hashPassword_(password),
    };
    writeStaffRowAt_(sheet, existing ? existing.rowIndex : -1, record);
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    return jsonResponse({
      status: 'success',
      message: 'Pendaftaran tersimpan ke Spreadsheet. Admin Sekolah dapat langsung menyetujui role Anda.',
      spreadsheetUrl: ss.getUrl(),
    });
  } finally {
    lock.releaseLock();
  }
}

function handleAuthLogout(body) {
  var token = String(body.sessionToken || '').trim();
  if (token) {
    PropertiesService.getScriptProperties().deleteProperty('SESSION_' + sha256Hex_(token));
  }
  return jsonResponse({ status: 'success' });
}

function formatStaffListsForAdmin_(ss) {
  var rows = readStaffRows_(ss);
  var staffAccounts = [];
  var roleInvites = [];
  var roleRequests = [];

  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (r.role === 'calon_staf' || r.status === 'Menunggu Persetujuan' || r.status === 'Ditolak') {
      roleRequests.push({
        uid: r.uid,
        email: r.email,
        name: r.name,
        requestedNote: 'Pendaftaran via Portal Spreadsheet',
        status: r.status === 'Ditolak' ? 'Ditolak' : 'Menunggu',
        createdAt: r.updatedAt,
      });
    } else if (r.status === 'Menunggu Login Google' || r.uid.indexOf('invite:') === 0) {
      roleInvites.push({
        email: r.email,
        name: r.name,
        role: r.role === 'admin' ? 'admin' : 'humas',
        createdBy: 'spreadsheet',
        createdAt: r.updatedAt,
      });
    } else if (r.role === 'admin' || r.role === 'humas') {
      staffAccounts.push({
        uid: r.uid,
        email: r.email,
        name: r.name,
        role: r.role === 'admin' ? 'admin' : 'humas',
        isActive: r.status !== 'Nonaktif',
        assignedBy: 'spreadsheet',
        createdAt: r.updatedAt,
        hasPassword: Boolean(r.passwordHash),
      });
    }
  }

  return {
    staffAccounts: staffAccounts,
    roleInvites: roleInvites,
    roleRequests: roleRequests,
  };
}

function handleAuthListUsers(body) {
  requireAdminSession_(body);
  var ss = getOrCreateSpreadsheet();
  ensureAllSheetsStructure(ss);
  var lists = formatStaffListsForAdmin_(ss);
  return jsonResponse({
    status: 'success',
    staffAccounts: lists.staffAccounts,
    roleInvites: lists.roleInvites,
    roleRequests: lists.roleRequests,
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
  });
}

function handleAuthUpsertUser(body) {
  requireAdminSession_(body);
  var lock = acquireLockOrThrow_(15000);
  try {
    var email = String(body.email || '').trim().toLowerCase();
    var name = String(body.name || '').trim().slice(0, 100);
    var role = String(body.role || 'humas').toLowerCase() === 'admin' ? 'admin' : 'humas';
    var password = String(body.password || '');
    var isActive = body.isActive !== false;

    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) {
      throw new Error('Alamat email tidak valid.');
    }
    if (name.length < 2) {
      throw new Error('Nama staf minimal 2 karakter.');
    }

    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
    var existing = findStaffRowByEmail_(ss, email);
    var nowStr = nowFormatted_();
    var uid = String(body.uid || '').trim() ||
      (existing && existing.uid && existing.uid.indexOf('invite:') !== 0
        ? existing.uid
        : 'usr_' + sha256Hex_(email + ':' + Date.now()).slice(0, 16));

    var nextHash = password.length >= 6
      ? hashPassword_(password)
      : (existing ? existing.passwordHash : '');

    var record = {
      uid: uid,
      name: name,
      email: email,
      role: role,
      status: isActive ? 'Aktif' : 'Nonaktif',
      updatedAt: nowStr,
      passwordHash: nextHash,
    };
    writeStaffRowAt_(sheet, existing ? existing.rowIndex : -1, record);
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    var lists = formatStaffListsForAdmin_(ss);
    return jsonResponse({
      status: 'success',
      uid: uid,
      staffAccounts: lists.staffAccounts,
      roleInvites: lists.roleInvites,
      roleRequests: lists.roleRequests,
      spreadsheetUrl: ss.getUrl(),
    });
  } finally {
    lock.releaseLock();
  }
}

function handleAuthUpdateUser(body) {
  requireAdminSession_(body);
  var lock = acquireLockOrThrow_(15000);
  try {
    var uid = String(body.uid || '').trim();
    var email = String(body.email || '').trim().toLowerCase();
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
    var existing = (uid && findStaffRowByUid_(ss, uid)) || (email && findStaffRowByEmail_(ss, email));
    if (!existing) {
      throw new Error('Data staf tidak ditemukan di Spreadsheet.');
    }
    if (existing.email === PRIMARY_ADMIN_EMAIL && (body.role === 'humas' || body.isActive === false)) {
      throw new Error('Admin Utama tidak dapat dinonaktifkan atau diturunkan rolenya.');
    }

    var nowStr = nowFormatted_();
    var password = String(body.password || '');
    var nextName = typeof body.name === 'string' && body.name.trim().length >= 2
      ? body.name.trim().slice(0, 100)
      : existing.name;
    var nextRole = body.role === 'admin' || body.role === 'humas' ? body.role : existing.role;
    var nextStatus = typeof body.isActive === 'boolean'
      ? (body.isActive ? 'Aktif' : 'Nonaktif')
      : existing.status;

    writeStaffRowAt_(sheet, existing.rowIndex, {
      uid: existing.uid,
      name: nextName,
      email: existing.email,
      role: nextRole,
      status: nextStatus,
      updatedAt: nowStr,
      passwordHash: password.length >= 6 ? hashPassword_(password) : existing.passwordHash,
    });
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    var lists = formatStaffListsForAdmin_(ss);
    return jsonResponse({
      status: 'success',
      staffAccounts: lists.staffAccounts,
      roleInvites: lists.roleInvites,
      roleRequests: lists.roleRequests,
      spreadsheetUrl: ss.getUrl(),
    });
  } finally {
    lock.releaseLock();
  }
}

function handleAuthApproveRequest(body) {
  requireAdminSession_(body);
  var lock = acquireLockOrThrow_(15000);
  try {
    var uid = String(body.uid || '').trim();
    var email = String(body.email || '').trim().toLowerCase();
    var role = String(body.role || 'humas').toLowerCase() === 'admin' ? 'admin' : 'humas';
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
    var existing = (uid && findStaffRowByUid_(ss, uid)) || (email && findStaffRowByEmail_(ss, email));
    if (!existing) {
      throw new Error('Permintaan akun tidak ditemukan di Spreadsheet.');
    }

    var nowStr = nowFormatted_();
    writeStaffRowAt_(sheet, existing.rowIndex, {
      uid: existing.uid,
      name: existing.name,
      email: existing.email,
      role: role,
      status: 'Aktif',
      updatedAt: nowStr,
      passwordHash: existing.passwordHash,
    });
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    var lists = formatStaffListsForAdmin_(ss);
    return jsonResponse({
      status: 'success',
      staffAccounts: lists.staffAccounts,
      roleInvites: lists.roleInvites,
      roleRequests: lists.roleRequests,
      spreadsheetUrl: ss.getUrl(),
    });
  } finally {
    lock.releaseLock();
  }
}

function handleAuthRejectRequest(body) {
  requireAdminSession_(body);
  var lock = acquireLockOrThrow_(15000);
  try {
    var uid = String(body.uid || '').trim();
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
    var existing = findStaffRowByUid_(ss, uid);
    if (!existing) {
      throw new Error('Permintaan akun tidak ditemukan di Spreadsheet.');
    }
    var nowStr = nowFormatted_();
    writeStaffRowAt_(sheet, existing.rowIndex, {
      uid: existing.uid,
      name: existing.name,
      email: existing.email,
      role: 'calon_staf',
      status: 'Ditolak',
      updatedAt: nowStr,
      passwordHash: existing.passwordHash,
    });
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    var lists = formatStaffListsForAdmin_(ss);
    return jsonResponse({
      status: 'success',
      staffAccounts: lists.staffAccounts,
      roleInvites: lists.roleInvites,
      roleRequests: lists.roleRequests,
      spreadsheetUrl: ss.getUrl(),
    });
  } finally {
    lock.releaseLock();
  }
}

function handleAuthDeleteUser(body) {
  var session = requireAdminSession_(body);
  var lock = acquireLockOrThrow_(15000);
  try {
    var uid = String(body.uid || '').trim();
    var email = String(body.email || '').trim().toLowerCase();
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var sheet = getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);
    var existing = (uid && findStaffRowByUid_(ss, uid)) || (email && findStaffRowByEmail_(ss, email));
    if (existing) {
      if (existing.email === PRIMARY_ADMIN_EMAIL || existing.uid === session.uid) {
        throw new Error('Akun Admin Utama atau akun yang sedang digunakan tidak dapat dihapus.');
      }
      sheet.deleteRow(existing.rowIndex);
    }
    var nowStr = nowFormatted_();
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    var lists = formatStaffListsForAdmin_(ss);
    return jsonResponse({
      status: 'success',
      staffAccounts: lists.staffAccounts,
      roleInvites: lists.roleInvites,
      roleRequests: lists.roleRequests,
      spreadsheetUrl: ss.getUrl(),
    });
  } finally {
    lock.releaseLock();
  }
}

// ==================== READ ALL PORTAL DATA FROM SPREADSHEET ====================

function handleReadAll(body) {
  var ss = getOrCreateSpreadsheet();
  ensureAllSheetsStructure(ss);

  var rawToken = body && body.sessionToken ? String(body.sessionToken).trim() : '';
  var session = rawToken ? validateSessionToken_(rawToken) : null;

  // 1. MoU Partners
  var mouSheet = getOrInitSheet(ss, SHEETS.MOU, HEADERS_MOU);
  var mouLast = mouSheet.getLastRow();
  var mouPartners = [];
  if (mouLast > 1) {
    var mouRows = mouSheet.getRange(2, 1, mouLast - 1, HEADERS_MOU.length).getValues();
    for (var i = 0; i < mouRows.length; i++) {
      var r = mouRows[i];
      if (!r[0] && !r[1]) continue;
      var rawLogoUrl = String(r[8] || '');
      var rawPdfUrl = String(r[9] || '');
      mouPartners.push({
        id: String(r[0] || ('mou_' + i)),
        partnerName: String(r[1] || ''),
        category: String(r[2] || 'DUDI / Perusahaan'),
        mouNumber: String(r[3] || ''),
        scope: String(r[4] || ''),
        startDate: formatCellDate_(r[5]),
        endDate: formatCellDate_(r[6]),
        status: String(r[7] || 'Aktif'),
        logoDriveId: extractDriveIdFromUrl_(rawLogoUrl),
        logoUrl: normalizeDriveImageUrl_(rawLogoUrl),
        pdfDriveId: extractDriveIdFromUrl_(rawPdfUrl),
        pdfPreviewUrl: normalizeDrivePdfUrl_(rawPdfUrl),
        createdAt: formatCellTimestamp_(r[10]),
        _rowOrder: i,
      });
    }
  }

  // 2. Activity Gallery
  var galSheet = getOrInitSheet(ss, SHEETS.GALLERY, HEADERS_GALLERY);
  var galLast = galSheet.getLastRow();
  var activityGallery = [];
  if (galLast > 1) {
    var galCols = Math.max(galSheet.getLastColumn(), HEADERS_GALLERY.length);
    var galRows = galSheet.getRange(2, 1, galLast - 1, galCols).getValues();
    for (var g = 0; g < galRows.length; g++) {
      var gr = galRows[g];
      if (!gr[0] && !gr[1]) continue;
      var parsedImages = [];
      if (gr[9]) {
        try {
          var arr = JSON.parse(String(gr[9]));
          if (Array.isArray(arr)) parsedImages = arr;
        } catch (e) {
          parsedImages = [];
        }
      }
      if (parsedImages.length === 0 && gr[7]) {
        parsedImages = [{ driveId: extractDriveIdFromUrl_(String(gr[7])), url: normalizeDriveImageUrl_(String(gr[7])) }];
      }
      activityGallery.push({
        id: String(gr[0] || ('gal_' + g)),
        title: String(gr[1] || ''),
        category: String(gr[2] || 'Penandatanganan MoU'),
        eventDate: formatCellDate_(gr[3]),
        location: String(gr[4] || ''),
        description: String(gr[5] || ''),
        images: parsedImages,
        createdAt: formatCellTimestamp_(gr[8]),
        _rowOrder: g,
      });
    }
  }

  // 3. Publication Proofs
  var pubSheet = getOrInitSheet(ss, SHEETS.PUBLICATIONS, HEADERS_PUBLICATIONS);
  var pubLast = pubSheet.getLastRow();
  var publicationProofs = [];
  if (pubLast > 1) {
    var pubRows = pubSheet.getRange(2, 1, pubLast - 1, HEADERS_PUBLICATIONS.length).getValues();
    for (var p = 0; p < pubRows.length; p++) {
      var pr = pubRows[p];
      if (!pr[0] && !pr[1]) continue;
      var rawShotUrl = String(pr[5] || '');
      publicationProofs.push({
        id: String(pr[0] || ('pub_' + p)),
        title: String(pr[1] || ''),
        mediaName: String(pr[2] || ''),
        publishedDate: formatCellDate_(pr[3]),
        articleUrl: String(pr[4] || ''),
        screenshotDriveId: extractDriveIdFromUrl_(rawShotUrl),
        screenshotUrl: normalizeDriveImageUrl_(rawShotUrl),
        createdAt: formatCellTimestamp_(pr[6]),
        _rowOrder: p,
      });
    }
  }

  // 4. Inquiries (hanya dikembalikan jika sesi staf/admin terverifikasi)
  var partnershipInquiries = [];
  if (session) {
    var inqSheet = getOrInitSheet(ss, SHEETS.INQUIRIES, HEADERS_INQUIRIES);
    var inqLast = inqSheet.getLastRow();
    if (inqLast > 1) {
      var inqRows = inqSheet.getRange(2, 1, inqLast - 1, HEADERS_INQUIRIES.length).getValues();
      for (var q = 0; q < inqRows.length; q++) {
        var qr = inqRows[q];
        if (!qr[0] && !qr[1]) continue;
        partnershipInquiries.push({
          id: String(qr[0] || ('inq_' + q)),
          organizationName: String(qr[1] || ''),
          picName: String(qr[2] || ''),
          email: String(qr[3] || ''),
          phone: String(qr[4] || ''),
          collaborationType: String(qr[5] || 'Prakerin / Magang Siswa'),
          message: String(qr[6] || ''),
          status: String(qr[7] || 'Baru'),
          createdAt: formatCellTimestamp_(qr[8]),
          _rowOrder: q,
        });
      }
    }
  }

  return jsonResponse({
    status: 'success',
    sessionChecked: Boolean(rawToken),
    sessionValid: Boolean(session),
    currentUser: session
      ? {
          uid: session.uid,
          email: session.email,
          name: session.name,
          role: session.role,
          isActive: true,
        }
      : null,
    mouPartners: sortRecordsNewestFirst_(mouPartners),
    activityGallery: sortRecordsNewestFirst_(activityGallery),
    publicationProofs: sortRecordsNewestFirst_(publicationProofs),
    partnershipInquiries: sortRecordsNewestFirst_(partnershipInquiries),
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
  });
}

function sortRecordsNewestFirst_(arr) {
  arr.sort(function (a, b) {
    var ta = String(a.createdAt || '');
    var tb = String(b.createdAt || '');
    if (ta !== tb) return tb > ta ? 1 : -1;
    return (a._rowOrder || 0) - (b._rowOrder || 0);
  });
  for (var i = 0; i < arr.length; i++) {
    delete arr[i]._rowOrder;
  }
  return arr;
}

function formatCellTimestamp_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  }
  return String(val);
}

function formatCellDate_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd');
  }
  return String(val).slice(0, 10);
}

function extractDriveIdFromUrl_(url) {
  if (!url) return '';
  var s = String(url);
  var m = s.match(new RegExp('/d/([a-zA-Z0-9_-]+)')) || s.match(new RegExp('[?&]id=([a-zA-Z0-9_-]+)'));
  return m ? m[1] : '';
}

function normalizeDriveImageUrl_(url) {
  if (!url) return '';
  var s = String(url).trim();
  if (s.indexOf('drive.google.com') !== -1) {
    var id = extractDriveIdFromUrl_(s);
    if (id) return 'https://lh3.googleusercontent.com/d/' + id;
  }
  return s;
}

function normalizeDrivePdfUrl_(url) {
  if (!url) return '';
  var s = String(url).trim();
  if (s.indexOf('drive.google.com') !== -1 && s.indexOf('/preview') === -1) {
    var id = extractDriveIdFromUrl_(s);
    if (id) return 'https://drive.google.com/file/d/' + id + '/preview';
  }
  return s;
}

// ==================== GOOGLE DRIVE HANDLERS ====================

function createBlobFileSafe_(folder, blob) {
  try {
    return folder.createFile(blob);
  } catch (err) {
    try {
      return DriveApp.getRootFolder().createFile(blob);
    } catch (rootErr) {
      var msg = rootErr && rootErr.message ? rootErr.message : String(rootErr);
      if (/akses ditolak|access denied|permission|izin/i.test(msg)) {
        throw new Error(
          'Akses Google Drive belum diizinkan pada Apps Script (' + msg + '). ' +
          'Buka script.google.com -> pilih fungsi "cekIzinDrive" di toolbar atas -> klik Run & beri izin (Allow), lalu Deploy -> Manage deployments -> Edit -> New version -> Deploy.'
        );
      }
      throw rootErr;
    }
  }
}

function applySafeDriveSharing_(file) {
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return { mode: 'anyone_with_link', warning: '' };
  } catch (errPublic) {
    try {
      file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
      return {
        mode: 'domain_with_link',
        warning: 'Domain sekolah membatasi berbagi publik; file disimpan dengan akses internal domain sekolah.',
      };
    } catch (errDomain) {
      return {
        mode: 'owner_only',
        warning: 'Kebijakan Google Drive membatasi ubah izin berbagi otomatis; file tetap tersimpan aman di Google Drive Anda.',
      };
    }
  }
}

function handleTestDrive() {
  var targetFolder = getOrCreateTargetFolder('mou_pdf');
  var probeBlob = Utilities.newBlob(
    'HumasLoka Drive Test ' + new Date().toISOString(),
    'text/plain',
    '__humasloka_test_' + Date.now() + '.txt'
  );
  var probeFile = createBlobFileSafe_(targetFolder, probeBlob);
  var shareInfo = applySafeDriveSharing_(probeFile);
  var folderName = targetFolder.getName();
  try {
    probeFile.setTrashed(true);
  } catch (e) {
    // Abaikan jika gagal memindahkan file uji ke sampah
  }
  return jsonResponse({
    status: 'success',
    driveReady: true,
    folderName: folderName,
    sharingMode: shareInfo.mode,
    sharingWarning: shareInfo.warning,
  });
}

function handleUpload(body) {
  var fileName = body.fileName || 'berkas_humas_' + Date.now();
  var mimeType = body.mimeType || 'application/octet-stream';
  var base64Data = body.base64Data;
  var folderKey = body.folder || 'mou_pdf';

  if (!base64Data) {
    throw new Error('Data Base64 berkas tidak ditemukan.');
  }

  var targetFolder = getOrCreateTargetFolder(folderKey);
  var decodedBytes = Utilities.base64Decode(base64Data);
  var blob = Utilities.newBlob(decodedBytes, mimeType, fileName);
  var file = createBlobFileSafe_(targetFolder, blob);
  var shareInfo = applySafeDriveSharing_(file);

  return jsonResponse({
    status: 'success',
    fileId: file.getId(),
    fileName: file.getName(),
    mimeType: file.getMimeType(),
    viewUrl: file.getUrl(),
    sharingMode: shareInfo.mode,
    sharingWarning: shareInfo.warning,
  });
}

function handleDelete(fileId) {
  if (!fileId) {
    throw new Error('fileId wajib diisi untuk operasi hapus.');
  }
  try {
    var file = DriveApp.getFileById(fileId);
    file.setTrashed(true);
  } catch (err) {
    // Non-blocking jika file sudah terhapus atau milik folder eksternal
  }
  return jsonResponse({
    status: 'success',
    deletedFileId: fileId,
  });
}

function getRootFolder() {
  if (ROOT_FOLDER_ID && ROOT_FOLDER_ID !== 'GANTI_DENGAN_ID_FOLDER_GOOGLE_DRIVE_SEKOLAH') {
    try {
      return DriveApp.getFolderById(ROOT_FOLDER_ID);
    } catch (err) {
      // Fallback ke My Drive jika ROOT_FOLDER_ID tidak dapat diakses akun penyebar skrip
    }
  }
  return DriveApp.getRootFolder();
}

function getOrCreateTargetFolder(folderKey) {
  var rootFolder = getRootFolder();
  var subfolderName = SUBFOLDER_MAP[folderKey] || '99_Lainnya_HumasLoka';
  try {
    var folders = rootFolder.getFoldersByName(subfolderName);
    if (folders.hasNext()) {
      return folders.next();
    }
    return rootFolder.createFolder(subfolderName);
  } catch (err) {
    try {
      var myDrive = DriveApp.getRootFolder();
      var fallbackFolders = myDrive.getFoldersByName(subfolderName);
      if (fallbackFolders.hasNext()) {
        return fallbackFolders.next();
      }
      return myDrive.createFolder(subfolderName);
    } catch (err2) {
      return rootFolder;
    }
  }
}

// ==================== GOOGLE SPREADSHEET SYNC & REKAP ====================

function getOrCreateSpreadsheet() {
  if (SPREADSHEET_ID && SPREADSHEET_ID !== 'OPSIONAL_ID_SPREADSHEET_GOOGLE') {
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  }

  var props = PropertiesService.getScriptProperties();
  var savedId = props.getProperty('HUMASLOKA_SHEET_ID');
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (e) {
      // Lanjut cari / buat ulang jika terhapus
    }
  }

  var rootFolder = getRootFolder();
  var existingFiles = rootFolder.getFilesByName(SPREADSHEET_NAME);
  if (existingFiles.hasNext()) {
    var existingFile = existingFiles.next();
    props.setProperty('HUMASLOKA_SHEET_ID', existingFile.getId());
    return SpreadsheetApp.openById(existingFile.getId());
  }

  var ss = SpreadsheetApp.create(SPREADSHEET_NAME);
  var ssFile = DriveApp.getFileById(ss.getId());
  try {
    rootFolder.addFile(ssFile);
    if (rootFolder.getId() !== DriveApp.getRootFolder().getId()) {
      DriveApp.getRootFolder().removeFile(ssFile);
    }
  } catch (e) {
    // Tetap gunakan file yang sudah dibuat jika pemindahan folder tidak diizinkan
  }
  props.setProperty('HUMASLOKA_SHEET_ID', ss.getId());
  return ss;
}

function getOrInitSheet(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  var isNew = false;
  if (!sheet) {
    sheet = ss.insertSheet(name);
    isNew = true;
  }
  if (headers && headers.length > 0) {
    var firstCell = !isNew && sheet.getLastRow() >= 1 ? String(sheet.getRange(1, 1).getValue() || '').trim() : '';
    var colCount = !isNew ? sheet.getLastColumn() : 0;
    if (isNew || !firstCell || colCount < headers.length) {
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      var headerRange = sheet.getRange(1, 1, 1, headers.length);
      headerRange.setBackground('#0F172A').setFontColor('#FFFFFF').setFontWeight('bold');
      sheet.setFrozenRows(1);
    }
  }
  return sheet;
}

function ensureAllSheetsStructure(ss) {
  getOrInitSheet(ss, SHEETS.REKAP, null);
  getOrInitSheet(ss, SHEETS.MOU, HEADERS_MOU);
  getOrInitSheet(ss, SHEETS.GALLERY, HEADERS_GALLERY);
  getOrInitSheet(ss, SHEETS.PUBLICATIONS, HEADERS_PUBLICATIONS);
  getOrInitSheet(ss, SHEETS.INQUIRIES, HEADERS_INQUIRIES);
  getOrInitSheet(ss, SHEETS.STAFF, HEADERS_STAFF);

  var defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }
}

function replaceSheetRows(ss, sheetName, headers, rows) {
  var sheet = getOrInitSheet(ss, sheetName, headers);
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (rows && rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
  sheet.autoResizeColumns(1, headers.length);
}

function mergeStaffSyncPreservingHashes_(ss, incomingStaffList, nowStr) {
  var existingRows = readStaffRows_(ss);
  var hashByEmail = {};
  for (var i = 0; i < existingRows.length; i++) {
    if (existingRows[i].email && existingRows[i].passwordHash) {
      hashByEmail[existingRows[i].email] = existingRows[i].passwordHash;
    }
  }

  var seen = {};
  var mergedRows = [];
  for (var j = 0; j < incomingStaffList.length; j++) {
    var s = incomingStaffList[j];
    var cleanEmail = String(s.email || '').trim().toLowerCase();
    if (cleanEmail) seen[cleanEmail] = true;
    var statusText = s.statusLabel
      ? s.statusLabel
      : (s.isActive === false ? 'Nonaktif' : 'Aktif');
    var pwHash = (s.password && String(s.password).length >= 6)
      ? hashPassword_(String(s.password))
      : (hashByEmail[cleanEmail] || '');
    mergedRows.push([
      s.uid || '', s.name || '', cleanEmail, s.role || '',
      statusText, nowStr, pwHash
    ]);
  }

  // Pertahankan akun Spreadsheet murni yang sudah memiliki sandi hash
  for (var k = 0; k < existingRows.length; k++) {
    var er = existingRows[k];
    if (er.email && !seen[er.email] && er.passwordHash) {
      mergedRows.push([
        er.uid, er.name, er.email, er.role, er.status, er.updatedAt || nowStr, er.passwordHash
      ]);
    }
  }
  return mergedRows;
}

function handleSyncAll(body) {
  var lock = acquireLockOrThrow_(20000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = nowFormatted_();

    var mouRows = (body.mouPartners || []).map(function (m) {
      return [
        m.id || '', m.partnerName || '', m.category || '', m.mouNumber || '',
        m.scope || '', m.startDate || '', m.endDate || '', m.status || '',
        m.logoUrl || '', m.pdfPreviewUrl || '', nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.MOU, HEADERS_MOU, mouRows);

    var galRows = (body.activityGallery || []).map(function (g) {
      var imgs = g.images || [];
      return [
        g.id || '', g.title || '', g.category || '', g.eventDate || '',
        g.location || '', g.description || '', imgs.length,
        imgs.length > 0 ? (imgs[0].url || '') : '', nowStr, JSON.stringify(imgs)
      ];
    });
    replaceSheetRows(ss, SHEETS.GALLERY, HEADERS_GALLERY, galRows);

    var pubRows = (body.publicationProofs || []).map(function (p) {
      return [
        p.id || '', p.title || '', p.mediaName || '', p.publishedDate || '',
        p.articleUrl || '', p.screenshotUrl || '', nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.PUBLICATIONS, HEADERS_PUBLICATIONS, pubRows);

    var inqRows = (body.partnershipInquiries || []).map(function (q) {
      return [
        q.id || '', q.organizationName || '', q.picName || '', q.email || '',
        q.phone || '', q.collaborationType || '', q.message || '', q.status || 'Baru', nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.INQUIRIES, HEADERS_INQUIRIES, inqRows);

    if (Array.isArray(body.staffAccounts)) {
      var staffRows = mergeStaffSyncPreservingHashes_(ss, body.staffAccounts, nowStr);
      replaceSheetRows(ss, SHEETS.STAFF, HEADERS_STAFF, staffRows);
    }

    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    return jsonResponse({
      status: 'success',
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      counts: {
        mouPartners: mouRows.length,
        activityGallery: galRows.length,
        publicationProofs: pubRows.length,
        partnershipInquiries: inqRows.length,
        staffAccounts: Array.isArray(body.staffAccounts) ? body.staffAccounts.length : null,
      },
      syncedAt: nowStr,
    });
  } finally {
    lock.releaseLock();
  }
}

function handleSyncStaff(body) {
  var lock = acquireLockOrThrow_(20000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = nowFormatted_();
    var list = Array.isArray(body.staffAccounts) ? body.staffAccounts : [];
    var staffRows = mergeStaffSyncPreservingHashes_(ss, list, nowStr);
    replaceSheetRows(ss, SHEETS.STAFF, HEADERS_STAFF, staffRows);
    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();
    return jsonResponse({
      status: 'success',
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      staffCount: staffRows.length,
      syncedAt: nowStr,
    });
  } finally {
    lock.releaseLock();
  }
}

function mapRecordToRow(collection, r, nowStr, ss) {
  if (collection === 'mou_partners') {
    return {
      sheetName: SHEETS.MOU,
      headers: HEADERS_MOU,
      row: [
        r.id || '', r.partnerName || '', r.category || '', r.mouNumber || '',
        r.scope || '', r.startDate || '', r.endDate || '', r.status || '',
        r.logoUrl || '', r.pdfPreviewUrl || '', nowStr
      ],
    };
  }
  if (collection === 'activity_gallery') {
    var imgs = r.images || [];
    return {
      sheetName: SHEETS.GALLERY,
      headers: HEADERS_GALLERY,
      row: [
        r.id || '', r.title || '', r.category || '', r.eventDate || '',
        r.location || '', r.description || '', imgs.length,
        imgs.length > 0 ? (imgs[0].url || '') : '', nowStr, JSON.stringify(imgs)
      ],
    };
  }
  if (collection === 'publication_proofs') {
    return {
      sheetName: SHEETS.PUBLICATIONS,
      headers: HEADERS_PUBLICATIONS,
      row: [
        r.id || '', r.title || '', r.mediaName || '', r.publishedDate || '',
        r.articleUrl || '', r.screenshotUrl || '', nowStr
      ],
    };
  }
  if (collection === 'partnership_inquiries') {
    return {
      sheetName: SHEETS.INQUIRIES,
      headers: HEADERS_INQUIRIES,
      row: [
        r.id || '', r.organizationName || '', r.picName || '', r.email || '',
        r.phone || '', r.collaborationType || '', r.message || '', r.status || 'Baru', nowStr
      ],
    };
  }
  if (collection === 'admins') {
    var cleanEmail = String(r.email || '').trim().toLowerCase();
    var existing = cleanEmail ? findStaffRowByEmail_(ss, cleanEmail) : null;
    var pwHash = (r.password && String(r.password).length >= 6)
      ? hashPassword_(String(r.password))
      : (existing ? existing.passwordHash : '');
    var staffStatus = r.statusLabel
      ? r.statusLabel
      : (r.isActive === false ? 'Nonaktif' : 'Aktif');
    return {
      sheetName: SHEETS.STAFF,
      headers: HEADERS_STAFF,
      row: [
        r.uid || r.id || '', r.name || '', cleanEmail, r.role || '',
        staffStatus, nowStr, pwHash
      ],
    };
  }
  return null;
}

function handleUpsertRecord(body) {
  var lock = acquireLockOrThrow_(15000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = nowFormatted_();
    var spec = mapRecordToRow(body.collection, body.record || {}, nowStr, ss);
    if (!spec || !spec.row[0]) {
      throw new Error('Koleksi atau ID data tidak valid.');
    }

    var sheet = getOrInitSheet(ss, spec.sheetName, spec.headers);
    var recordId = String(spec.row[0]);
    var lastRow = sheet.getLastRow();
    var targetRow = -1;

    if (lastRow > 1) {
      var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === recordId) {
          targetRow = i + 2;
          break;
        }
      }
    }

    if (targetRow > 0) {
      sheet.getRange(targetRow, 1, 1, spec.headers.length).setValues([spec.row]);
    } else {
      sheet.appendRow(spec.row);
    }

    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    return jsonResponse({
      status: 'success',
      recordId: recordId,
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      syncedAt: nowStr,
    });
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteRecord(body) {
  var lock = acquireLockOrThrow_(15000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = nowFormatted_();
    var sheetMap = {
      mou_partners: SHEETS.MOU,
      activity_gallery: SHEETS.GALLERY,
      publication_proofs: SHEETS.PUBLICATIONS,
      partnership_inquiries: SHEETS.INQUIRIES,
      admins: SHEETS.STAFF,
    };
    var sheetName = sheetMap[body.collection];
    var recordId = String(body.id || '');
    if (!sheetName || !recordId) {
      throw new Error('Koleksi atau ID hapus tidak valid.');
    }

    var sheet = ss.getSheetByName(sheetName);
    if (sheet && sheet.getLastRow() > 1) {
      var ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
      for (var i = ids.length - 1; i >= 0; i--) {
        if (String(ids[i][0]) === recordId) {
          sheet.deleteRow(i + 2);
        }
      }
    }

    buildRekapDashboard(ss, nowStr);
    SpreadsheetApp.flush();

    return jsonResponse({
      status: 'success',
      spreadsheetId: ss.getId(),
      spreadsheetUrl: ss.getUrl(),
      syncedAt: nowStr,
    });
  } finally {
    lock.releaseLock();
  }
}

function buildRekapDashboard(ss, nowStr) {
  var rekap = ss.getSheetByName(SHEETS.REKAP) || ss.insertSheet(SHEETS.REKAP, 0);
  rekap.clear();

  var rows = [
    ['REKAPITULASI DATABASE & TRANSPARANSI KEMITRAAN HUMASLOKA', '', ''],
    ['Terakhir Disinkronkan', nowStr, 'Otomatis dari Portal HumasLoka'],
    ['', '', ''],
    ['RINGKASAN UTAMA PORTAL', 'Jumlah', 'Keterangan'],
    ['Total Mitra Kemitraan (MoU)', '=COUNTA(\\'' + SHEETS.MOU + '\\'!A2:A)', 'Seluruh dokumen MoU terarsip'],
    ['MoU Status Aktif', '=COUNTIF(\\'' + SHEETS.MOU + '\\'!H2:H, "Aktif")', 'Kemitraan sedang berjalan'],
    ['MoU Segera Berakhir', '=COUNTIF(\\'' + SHEETS.MOU + '\\'!H2:H, "Segera Berakhir")', 'Perlu tindak lanjut perpanjangan'],
    ['MoU Berakhir', '=COUNTIF(\\'' + SHEETS.MOU + '\\'!H2:H, "Berakhir")', 'Arsip kemitraan selesai'],
    ['Total Kegiatan Dokumentasi', '=COUNTA(\\'' + SHEETS.GALLERY + '\\'!A2:A)', 'Entri galeri kegiatan'],
    ['Total Foto Dokumentasi', '=SUM(\\'' + SHEETS.GALLERY + '\\'!G2:G)', 'Akumulasi foto di Google Drive'],
    ['Total Bukti Publikasi Media', '=COUNTA(\\'' + SHEETS.PUBLICATIONS + '\\'!A2:A)', 'Liputan berita & media sosial'],
    ['Total Pengajuan Kerja Sama', '=COUNTA(\\'' + SHEETS.INQUIRIES + '\\'!A2:A)', 'Calon mitra dari formulir publik'],
    ['Pengajuan Baru (Belum Ditinjau)', '=COUNTIF(\\'' + SHEETS.INQUIRIES + '\\'!H2:H, "Baru")', 'Perlu respons tim HUMAS'],
    ['Total Staf & Admin Terdaftar', '=COUNTA(\\'' + SHEETS.STAFF + '\\'!A2:A)', 'Pengelola portal aktif'],
    ['', '', ''],
    ['REKAP MITRA PER KATEGORI', 'Jumlah Mitra', 'Persentase'],
    ['DUDI / Perusahaan', '=COUNTIF(\\'' + SHEETS.MOU + '\\'!C2:C, "DUDI / Perusahaan")', '=IF($B$5=0, 0, B17/$B$5)'],
    ['Instansi Pemerintah', '=COUNTIF(\\'' + SHEETS.MOU + '\\'!C2:C, "Instansi Pemerintah")', '=IF($B$5=0, 0, B18/$B$5)'],
    ['Perguruan Tinggi', '=COUNTIF(\\'' + SHEETS.MOU + '\\'!C2:C, "Perguruan Tinggi")', '=IF($B$5=0, 0, B19/$B$5)'],
    ['Komunitas', '=COUNTIF(\\'' + SHEETS.MOU + '\\'!C2:C, "Komunitas")', '=IF($B$5=0, 0, B20/$B$5)'],
    ['', '', ''],
    ['REKAP GALERI PER KATEGORI KEGIATAN', 'Jumlah Kegiatan', 'Total Foto'],
    ['Penandatanganan MoU', '=COUNTIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Penandatanganan MoU")', '=SUMIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Penandatanganan MoU", \\'' + SHEETS.GALLERY + '\\'!G2:G)'],
    ['Kunjungan Industri', '=COUNTIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Kunjungan Industri")', '=SUMIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Kunjungan Industri", \\'' + SHEETS.GALLERY + '\\'!G2:G)'],
    ['Expo & Karier', '=COUNTIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Expo & Karier")', '=SUMIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Expo & Karier", \\'' + SHEETS.GALLERY + '\\'!G2:G)'],
    ['Pengabdian Masyarakat', '=COUNTIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Pengabdian Masyarakat")', '=SUMIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Pengabdian Masyarakat", \\'' + SHEETS.GALLERY + '\\'!G2:G)'],
    ['Lainnya', '=COUNTIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Lainnya")', '=SUMIF(\\'' + SHEETS.GALLERY + '\\'!C2:C, "Lainnya", \\'' + SHEETS.GALLERY + '\\'!G2:G)'],
    ['', '', ''],
    ['REKAP STATUS PENGAJUAN MITRA', 'Jumlah', 'Keterangan'],
    ['Baru', '=COUNTIF(\\'' + SHEETS.INQUIRIES + '\\'!H2:H, "Baru")', 'Pengajuan baru masuk'],
    ['Ditinjau', '=COUNTIF(\\'' + SHEETS.INQUIRIES + '\\'!H2:H, "Ditinjau")', 'Sedang dipelajari tim HUMAS'],
    ['Ditindaklanjuti', '=COUNTIF(\\'' + SHEETS.INQUIRIES + '\\'!H2:H, "Ditindaklanjuti")', 'Dalam proses komunikasi / draf MoU'],
    ['Selesai', '=COUNTIF(\\'' + SHEETS.INQUIRIES + '\\'!H2:H, "Selesai")', 'Pengajuan telah tuntas'],
  ];

  rekap.getRange(1, 1, rows.length, 3).setValues(rows);

  // Styling header & section blocks
  rekap.getRange('A1:C1').merge().setBackground('#0F172A').setFontColor('#FFFFFF').setFontWeight('bold').setFontSize(12);
  [4, 16, 22, 29].forEach(function (r) {
    rekap.getRange(r, 1, 1, 3).setBackground('#0284C7').setFontColor('#FFFFFF').setFontWeight('bold');
  });
  rekap.getRange('C17:C20').setNumberFormat('0.0%');
  rekap.getRange('B5:B14').setHorizontalAlignment('center').setFontWeight('bold');
  rekap.getRange('B17:B20').setHorizontalAlignment('center');
  rekap.getRange('B23:C27').setHorizontalAlignment('center');
  rekap.getRange('B30:B33').setHorizontalAlignment('center');
  rekap.setColumnWidth(1, 340);
  rekap.setColumnWidth(2, 140);
  rekap.setColumnWidth(3, 280);
}

function jsonResponse(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}
`;
