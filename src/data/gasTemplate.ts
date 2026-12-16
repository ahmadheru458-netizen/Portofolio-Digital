export const GAS_CODE_GS_TEMPLATE = `/**
 * HumasLoka — Google Drive & Spreadsheet Database/Rekap Bridge (Google Apps Script)
 *
 * Fitur:
 * 1. Upload & hapus berkas fisik (PDF MoU, Logo Mitra, Foto Galeri, Screenshot) ke Google Drive.
 * 2. Rekap & sinkronisasi otomatis seluruh data ke Google Spreadsheet ("HumasLoka_Database_Rekap"):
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

function doGet() {
  var ss = getOrCreateSpreadsheet();
  return jsonResponse({
    status: 'ready',
    service: 'HumasLoka Drive & Spreadsheet Bridge',
    features: ['drive_upload', 'spreadsheet_sync', 'spreadsheet_rekap'],
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    timestamp: new Date().toISOString(),
  });
}

// Jalankan fungsi ini sekali di editor Apps Script untuk memberi izin Drive & Spreadsheet
function cekIzinDrive() {
  var folder = getOrCreateTargetFolder('mou_pdf');
  var ss = getOrCreateSpreadsheet();
  ensureAllSheetsStructure(ss);
  Logger.log('Akses Drive & Spreadsheet aktif. Folder: ' + folder.getName() + ' | Sheet: ' + ss.getUrl());
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('Payload request kosong.');
    }

    var body = JSON.parse(e.postData.contents);
    var action = body.action || 'upload';

    if (action === 'delete') {
      return handleDelete(body.fileId);
    }
    if (action === 'sync_all') {
      return handleSyncAll(body);
    }
    if (action === 'sync_staff') {
      return handleSyncStaff(body);
    }
    if (action === 'upsert_record') {
      return handleUpsertRecord(body);
    }
    if (action === 'delete_record') {
      return handleDeleteRecord(body);
    }

    return handleUpload(body);
  } catch (err) {
    return jsonResponse({
      status: 'error',
      error: err && err.message ? err.message : String(err),
    });
  }
}

// ==================== GOOGLE DRIVE HANDLERS ====================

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
  var file = targetFolder.createFile(blob);

  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return jsonResponse({
    status: 'success',
    fileId: file.getId(),
    fileName: file.getName(),
    mimeType: file.getMimeType(),
    viewUrl: file.getUrl(),
  });
}

function handleDelete(fileId) {
  if (!fileId) {
    throw new Error('fileId wajib diisi untuk operasi hapus.');
  }
  var file = DriveApp.getFileById(fileId);
  file.setTrashed(true);
  return jsonResponse({
    status: 'success',
    deletedFileId: fileId,
  });
}

function getRootFolder() {
  if (ROOT_FOLDER_ID && ROOT_FOLDER_ID !== 'GANTI_DENGAN_ID_FOLDER_GOOGLE_DRIVE_SEKOLAH') {
    return DriveApp.getFolderById(ROOT_FOLDER_ID);
  }
  return DriveApp.getRootFolder();
}

function getOrCreateTargetFolder(folderKey) {
  var rootFolder = getRootFolder();
  var subfolderName = SUBFOLDER_MAP[folderKey] || '99_Lainnya_HumasLoka';
  var folders = rootFolder.getFoldersByName(subfolderName);

  if (folders.hasNext()) {
    return folders.next();
  }
  return rootFolder.createFolder(subfolderName);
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
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (headers && headers.length > 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setBackground('#0F172A').setFontColor('#FFFFFF').setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureAllSheetsStructure(ss) {
  getOrInitSheet(ss, SHEETS.REKAP, null);
  getOrInitSheet(ss, SHEETS.MOU, [
    'ID', 'Nama Mitra', 'Kategori', 'Nomor MoU', 'Ruang Lingkup',
    'Tanggal Mulai', 'Tanggal Berakhir', 'Status', 'URL Logo', 'URL PDF Preview', 'Diperbarui'
  ]);
  getOrInitSheet(ss, SHEETS.GALLERY, [
    'ID', 'Judul Kegiatan', 'Kategori', 'Tanggal Kegiatan', 'Lokasi',
    'Deskripsi', 'Jumlah Foto', 'URL Foto Utama', 'Diperbarui'
  ]);
  getOrInitSheet(ss, SHEETS.PUBLICATIONS, [
    'ID', 'Judul Berita', 'Nama Media', 'Tanggal Terbit', 'Link Artikel Asli',
    'URL Screenshot', 'Diperbarui'
  ]);
  getOrInitSheet(ss, SHEETS.INQUIRIES, [
    'ID', 'Nama Instansi / DUDI', 'Nama PIC', 'Email', 'Telepon / WA',
    'Bentuk Kerja Sama', 'Pesan / Proposal', 'Status', 'Diperbarui'
  ]);
  getOrInitSheet(ss, SHEETS.STAFF, [
    'UID', 'Nama Staf', 'Email', 'Role', 'Status Akun', 'Diperbarui'
  ]);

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

function handleSyncAll(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');

    var mouRows = (body.mouPartners || []).map(function (m) {
      return [
        m.id || '', m.partnerName || '', m.category || '', m.mouNumber || '',
        m.scope || '', m.startDate || '', m.endDate || '', m.status || '',
        m.logoUrl || '', m.pdfPreviewUrl || '', nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.MOU, [
      'ID', 'Nama Mitra', 'Kategori', 'Nomor MoU', 'Ruang Lingkup',
      'Tanggal Mulai', 'Tanggal Berakhir', 'Status', 'URL Logo', 'URL PDF Preview', 'Diperbarui'
    ], mouRows);

    var galRows = (body.activityGallery || []).map(function (g) {
      var imgs = g.images || [];
      return [
        g.id || '', g.title || '', g.category || '', g.eventDate || '',
        g.location || '', g.description || '', imgs.length,
        imgs.length > 0 ? (imgs[0].url || '') : '', nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.GALLERY, [
      'ID', 'Judul Kegiatan', 'Kategori', 'Tanggal Kegiatan', 'Lokasi',
      'Deskripsi', 'Jumlah Foto', 'URL Foto Utama', 'Diperbarui'
    ], galRows);

    var pubRows = (body.publicationProofs || []).map(function (p) {
      return [
        p.id || '', p.title || '', p.mediaName || '', p.publishedDate || '',
        p.articleUrl || '', p.screenshotUrl || '', nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.PUBLICATIONS, [
      'ID', 'Judul Berita', 'Nama Media', 'Tanggal Terbit', 'Link Artikel Asli',
      'URL Screenshot', 'Diperbarui'
    ], pubRows);

    var inqRows = (body.partnershipInquiries || []).map(function (q) {
      return [
        q.id || '', q.organizationName || '', q.picName || '', q.email || '',
        q.phone || '', q.collaborationType || '', q.message || '', q.status || 'Baru', nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.INQUIRIES, [
      'ID', 'Nama Instansi / DUDI', 'Nama PIC', 'Email', 'Telepon / WA',
      'Bentuk Kerja Sama', 'Pesan / Proposal', 'Status', 'Diperbarui'
    ], inqRows);

    if (Array.isArray(body.staffAccounts)) {
      var staffRows = body.staffAccounts.map(function (s) {
        var statusText = s.statusLabel
          ? s.statusLabel
          : (s.isActive === false ? 'Nonaktif' : 'Aktif');
        return [
          s.uid || '', s.name || '', s.email || '', s.role || '',
          statusText, nowStr
        ];
      });
      replaceSheetRows(ss, SHEETS.STAFF, [
        'UID', 'Nama Staf', 'Email', 'Role', 'Status Akun', 'Diperbarui'
      ], staffRows);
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
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    var list = Array.isArray(body.staffAccounts) ? body.staffAccounts : [];
    var staffRows = list.map(function (s) {
      var statusText = s.statusLabel
        ? s.statusLabel
        : (s.isActive === false ? 'Nonaktif' : 'Aktif');
      return [
        s.uid || '', s.name || '', s.email || '', s.role || '',
        statusText, nowStr
      ];
    });
    replaceSheetRows(ss, SHEETS.STAFF, [
      'UID', 'Nama Staf', 'Email', 'Role', 'Status Akun', 'Diperbarui'
    ], staffRows);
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

function mapRecordToRow(collection, r, nowStr) {
  if (collection === 'mou_partners') {
    return {
      sheetName: SHEETS.MOU,
      headers: [
        'ID', 'Nama Mitra', 'Kategori', 'Nomor MoU', 'Ruang Lingkup',
        'Tanggal Mulai', 'Tanggal Berakhir', 'Status', 'URL Logo', 'URL PDF Preview', 'Diperbarui'
      ],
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
      headers: [
        'ID', 'Judul Kegiatan', 'Kategori', 'Tanggal Kegiatan', 'Lokasi',
        'Deskripsi', 'Jumlah Foto', 'URL Foto Utama', 'Diperbarui'
      ],
      row: [
        r.id || '', r.title || '', r.category || '', r.eventDate || '',
        r.location || '', r.description || '', imgs.length,
        imgs.length > 0 ? (imgs[0].url || '') : '', nowStr
      ],
    };
  }
  if (collection === 'publication_proofs') {
    return {
      sheetName: SHEETS.PUBLICATIONS,
      headers: [
        'ID', 'Judul Berita', 'Nama Media', 'Tanggal Terbit', 'Link Artikel Asli',
        'URL Screenshot', 'Diperbarui'
      ],
      row: [
        r.id || '', r.title || '', r.mediaName || '', r.publishedDate || '',
        r.articleUrl || '', r.screenshotUrl || '', nowStr
      ],
    };
  }
  if (collection === 'partnership_inquiries') {
    return {
      sheetName: SHEETS.INQUIRIES,
      headers: [
        'ID', 'Nama Instansi / DUDI', 'Nama PIC', 'Email', 'Telepon / WA',
        'Bentuk Kerja Sama', 'Pesan / Proposal', 'Status', 'Diperbarui'
      ],
      row: [
        r.id || '', r.organizationName || '', r.picName || '', r.email || '',
        r.phone || '', r.collaborationType || '', r.message || '', r.status || 'Baru', nowStr
      ],
    };
  }
  if (collection === 'admins') {
    var staffStatus = r.statusLabel
      ? r.statusLabel
      : (r.isActive === false ? 'Nonaktif' : 'Aktif');
    return {
      sheetName: SHEETS.STAFF,
      headers: ['UID', 'Nama Staf', 'Email', 'Role', 'Status Akun', 'Diperbarui'],
      row: [
        r.uid || r.id || '', r.name || '', r.email || '', r.role || '',
        staffStatus, nowStr
      ],
    };
  }
  return null;
}

function handleUpsertRecord(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
    var spec = mapRecordToRow(body.collection, body.record || {}, nowStr);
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

function handleDeleteRecord(body) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getOrCreateSpreadsheet();
    ensureAllSheetsStructure(ss);
    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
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
