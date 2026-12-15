/**
 * Cadangan data IbadahKu.
 *
 * - Salinan mingguan otomatis: spreadsheet database disalin ke folder Drive
 *   `IbadahKu/backup`; hanya 8 salinan terakhir yang disimpan, sisanya dibuang
 *   ke sampah Drive.
 * - Ekspor/impor JSON: seluruh sheet di SCHEMA ditulis ke satu berkas JSON dan
 *   bisa dipulihkan kembali. Impor mengganti isi semua sheet setelah validasi
 *   lengkap; tidak ada sheet yang ditulis bila ada satu baris tidak valid.
 */

var BACKUP_FORMAT = 'ibadahku-backup';
var BACKUP_VERSION = 1;
var BACKUP_KEEP = 8;
var BACKUP_FILE_PREFIX = 'IbadahKu Database — cadangan ';
var BACKUP_FOLDER_PARENT = 'IbadahKu';
var BACKUP_FOLDER_CHILD = 'backup';
var BACKUP_MAX_ROWS = 50000;
var BACKUP_MAX_CELL = 50000;

/** Sheet data yang ikut cadangan; cache internal tidak pernah diekspor. */
function backupSheetNames_() {
  return Object.keys(SCHEMA).filter(function (name) {
    return name !== 'Idempotency';
  });
}

/** Folder Drive `IbadahKu/backup`; dibuat bila belum ada. */
function backupFolder_() {
  var parents = DriveApp.getFoldersByName(BACKUP_FOLDER_PARENT);
  var parent = parents.hasNext() ? parents.next() : DriveApp.createFolder(BACKUP_FOLDER_PARENT);
  var children = parent.getFoldersByName(BACKUP_FOLDER_CHILD);
  return children.hasNext() ? children.next() : parent.createFolder(BACKUP_FOLDER_CHILD);
}

/** Sisakan BACKUP_KEEP salinan terbaru; sisanya dipindah ke sampah Drive. */
function pruneBackups_(folder) {
  var files = [];
  var it = folder.getFiles();
  while (it.hasNext()) {
    var file = it.next();
    if (file.isTrashed()) continue;
    if (String(file.getName()).indexOf(BACKUP_FILE_PREFIX) === 0) files.push(file);
  }
  files.sort(function (a, b) {
    var diff = b.getDateCreated().getTime() - a.getDateCreated().getTime();
    if (diff) return diff;
    return String(b.getName()).localeCompare(String(a.getName()));
  });
  var removed = 0;
  for (var i = BACKUP_KEEP; i < files.length; i++) {
    files[i].setTrashed(true);
    removed++;
  }
  return { kept: Math.min(BACKUP_KEEP, files.length), removed: removed };
}

/** Buat satu salinan spreadsheet di folder cadangan lalu rapikan yang lama. */
function createBackupCopy_() {
  var ss = db_();
  var folder = backupFolder_();
  var stamp = Utilities.formatDate(new Date(), APP.tz, 'yyyy-MM-dd HH.mm.ss');
  var name = BACKUP_FILE_PREFIX + stamp;
  var copy = ss.makeCopy(name, folder);
  var pruned = pruneBackups_(folder);
  return {
    name: copy.getName(),
    url: copy.getUrl(),
    kept: pruned.kept,
    removed: pruned.removed
  };
}

/** Job trigger mingguan (Minggu 03:30 WIB) — dipasang lewat `setupTriggers`. */
function backupWeeklyJob_() {
  return createBackupCopy_();
}

/** Ekspor seluruh sheet data menjadi satu objek JSON (tanpa cache Idempotency). */
function exportAllSheets_() {
  var sheets = {};
  backupSheetNames_().forEach(function (name) {
    sheets[name] = readTable_(name);
  });
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: APP.name,
    exportedAt: nowIso_(),
    sheets: sheets
  };
}

/** Nilai sel aman: teks yang diawali pemicu rumus diberi awalan apostrof. */
function backupCell_(value, sheetName, column) {
  if (value === undefined || value === null) return '';
  var type = typeof value;
  if (type === 'number') {
    if (!isFinite(value)) throw userError_('BAD_BACKUP', 'Nilai angka tidak valid di ' + sheetName + '.' + column + '.');
    return value;
  }
  if (type === 'boolean') return value;
  if (type !== 'string') throw userError_('BAD_BACKUP', 'Nilai tidak valid di ' + sheetName + '.' + column + '.');
  if (value.length > BACKUP_MAX_CELL) throw userError_('BAD_BACKUP', 'Teks terlalu panjang di ' + sheetName + '.' + column + '.');
  if (/^[=+\-@\t\r]/.test(value)) return "'" + value;
  return value;
}

/**
 * Validasi seluruh isi cadangan sebelum satu sel pun ditulis.
 * Semua sheet di SCHEMA wajib ada; nama sheet dan kolom asing ditolak.
 */
function parseBackupPayload_(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw userError_('BAD_BACKUP', 'Data cadangan tidak valid.');
  }
  if (String(payload.format || '') !== BACKUP_FORMAT) {
    throw userError_('BAD_BACKUP', 'Berkas ini bukan cadangan IbadahKu.');
  }
  if (Number(payload.version) !== BACKUP_VERSION) {
    throw userError_('BAD_BACKUP', 'Versi cadangan tidak didukung.');
  }
  var sheets = payload.sheets;
  if (!sheets || typeof sheets !== 'object' || Array.isArray(sheets)) {
    throw userError_('BAD_BACKUP', 'Isi cadangan tidak lengkap.');
  }

  var known = backupSheetNames_();
  Object.keys(sheets).forEach(function (name) {
    if (known.indexOf(name) < 0) throw userError_('BAD_BACKUP', 'Sheet tidak dikenal: ' + name + '.');
  });

  var rowsBySheet = {};
  var total = 0;
  known.forEach(function (name) {
    var rows = sheets[name];
    if (!Array.isArray(rows)) throw userError_('BAD_BACKUP', 'Sheet ' + name + ' tidak ada di cadangan.');
    if (rows.length > BACKUP_MAX_ROWS) {
      throw userError_('BAD_BACKUP', 'Sheet ' + name + ' terlalu besar (maksimal ' + BACKUP_MAX_ROWS + ' baris).');
    }
    var headers = SCHEMA[name];
    var out = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw userError_('BAD_BACKUP', 'Baris ke-' + (i + 2) + ' di sheet ' + name + ' tidak valid.');
      }
      var keys = Object.keys(row);
      for (var k = 0; k < keys.length; k++) {
        if (headers.indexOf(keys[k]) < 0) {
          throw userError_('BAD_BACKUP', 'Kolom tidak dikenal di sheet ' + name + ': ' + keys[k] + '.');
        }
      }
      var clean = {};
      for (var c = 0; c < headers.length; c++) {
        var header = headers[c];
        clean[header] = backupCell_(row[header], name, header);
      }
      out.push(clean);
    }
    rowsBySheet[name] = out;
    total += out.length;
  });

  return { rows: rowsBySheet, total: total };
}

/** Tulis ulang satu sheet: header SCHEMA lalu semua baris cadangan. */
function replaceSheet_(name, rows) {
  var sheet = sheet_(name);
  var headers = SCHEMA[name];
  var width = Math.max(headers.length, sheet.getLastColumn() || 0);
  var last = sheet.getLastRow();
  if (last > 0) sheet.getRange(1, 1, last, width).clearContent();

  var matrix = [headers];
  for (var i = 0; i < rows.length; i++) {
    var line = [];
    for (var c = 0; c < headers.length; c++) line.push(rows[i][headers[c]]);
    matrix.push(line);
  }
  sheet.getRange(1, 1, matrix.length, headers.length).setValues(matrix);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
}

/**
 * Pulihkan semua sheet dari cadangan JSON. Validasi selesai sebelum menulis;
 * penulisan dibungkus kunci agar tidak bertabrakan dengan simpanan lain.
 */
function importAllSheets_(payload) {
  var parsed = parseBackupPayload_(payload);
  withLock_(function () {
    backupSheetNames_().forEach(function (name) {
      replaceSheet_(name, parsed.rows[name]);
    });
    // Kunci lama tidak boleh ikut berlaku setelah data dipulihkan.
    replaceSheet_('Idempotency', []);
    TABLE_CACHE_ = {};
  });
  return {
    imported: true,
    sheets: backupSheetNames_().length,
    rows: parsed.total
  };
}
